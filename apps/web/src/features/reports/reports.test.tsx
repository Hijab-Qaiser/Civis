import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CivisEngine } from '@civis/engine';
import { createTestEngine, expectOk, renderWithEngine, TEST_REGIONS } from '../../tests/test-engine.tsx';
import { useRecords, gameKey } from '../../stores/records.ts';
import { useSnapshot } from '../../stores/snapshot.ts';
import { useSettings } from '../../stores/settings.ts';
import { SIMULATION_DISCLOSURE } from '../../components/Attribution.tsx';
import { cardFileName, CREATOR_CREDIT, highlightsOf, shareSummary } from './share-card.ts';
import { planPaths } from '../scenarios/RegionPlan.tsx';
import { seriesFrom } from '../analytics/ImpactPage.tsx';
import ImpactPage from '../analytics/ImpactPage.tsx';
import ReportPage from './ReportPage.tsx';
import SettingsPage from '../settings/SettingsPage.tsx';
import { manualSlot } from '../../engine-adapter/autosave.ts';
import { Tutorial, TUTORIAL_STEPS, useTutorial } from '../onboarding/Tutorial.tsx';

async function finishedScenario(engine: CivisEngine) {
  expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock', difficulty: 'beginner' }));
  for (let i = 0; i < 40 && expectOk(engine.getGameState()).status === 'active'; i++) expectOk(engine.advanceTurn());
  return expectOk(engine.getGameState());
}

beforeEach(() => {
  useRecords.getState().clear();
  useSnapshot.setState({ image: null });
  window.location.hash = '';
});
afterEach(() => useTutorial.getState().close());

describe('share card and summary', () => {
  it('summarises the engine report honestly, with the disclosure and attribution, and no link', async () => {
    const { engine } = createTestEngine();
    await finishedScenario(engine);
    const report = expectOk(engine.generateCityReport());
    const text = shareSummary(report);
    expect(text).toContain('Gridlock');
    expect(text).toContain(`${report.region.name}, Lahore`);
    expect(text).toContain(`Score: ${Math.round(report.score.total)}/100`);
    expect(text).toContain(SIMULATION_DISCLOSURE);
    expect(text).toContain('© OpenStreetMap contributors');
    expect(text).not.toMatch(/https?:\/\//);
    expect(highlightsOf(report).length).toBeLessThanOrEqual(3);
    expect(cardFileName(report)).toMatch(/^civis-gridlock-[a-z-]+-turn-\d+\.png$/);
    expect(CREATOR_CREDIT).toBe('Designed and developed by Hijab Qaiser');
  });
});

describe('region plan previews', () => {
  it('draws the real mapped region: every building, north up, in local metres', () => {
    const region = TEST_REGIONS['lakshmi-chowk']!;
    const plan = planPaths(region);
    const b = region.bounds.local;
    expect(plan.viewBox.split(' ').map(Number)[0]).toBeCloseTo(b.minX, 0);
    const outerRings = region.buildings.reduce((n, x) => n + x.polygons.reduce((m, p) => m + p.length, 0), 0);
    expect((plan.buildings.match(/Z/g) ?? []).length).toBe(outerRings);
    expect(plan.major.length + plan.minor.length).toBeGreaterThan(0);
  });
});

describe('records and progression', () => {
  it('counts a finished challenge once and keeps the best score', async () => {
    const { engine } = createTestEngine();
    const state = await finishedScenario(engine);
    const report = expectOk(engine.generateCityReport());
    useRecords.getState().recordReport(report, gameKey(state));
    useRecords.getState().recordReport(report, gameKey(state));
    const rec = useRecords.getState().records['gridlock:beginner']!;
    expect(rec.plays).toBe(1);
    expect(rec.bestScore).toBe(report.score.total);
    expect(rec.completed).toBe(report.status === 'completed');
    useRecords.getState().recordReport({ ...report, score: { ...report.score, total: 1 } }, 'another-game');
    expect(useRecords.getState().records['gridlock:beginner']!.bestScore).toBe(report.score.total);
    expect(useRecords.getState().records['gridlock:beginner']!.plays).toBe(2);
  });

  it('ignores games in progress and the sandbox', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    useRecords.getState().recordReport(expectOk(engine.generateCityReport()), 'sandbox');
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air', difficulty: 'standard' }));
    useRecords.getState().recordReport(expectOk(engine.generateCityReport()), 'active');
    expect(useRecords.getState().records).toEqual({});
  });

  it('gives each scenario or sandbox region its own valid manual save slot', () => {
    expect(manualSlot({ scenarioId: 'clean-air', regionId: 'kalma-chowk' })).toBe('game-clean-air');
    expect(manualSlot({ scenarioId: null, regionId: 'gulberg-liberty' })).toBe('game-sandbox-gulberg-liberty');
    expect(manualSlot({ scenarioId: null, regionId: 'gulberg-liberty' })).toMatch(/^[a-z0-9_-]{1,40}$/);
  });
});

describe('impact dashboard', () => {
  it('shows current vs start for all six metrics, trends with a table view, finances and events', async () => {
    const user = userEvent.setup();
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof', difficulty: 'standard' }));
    expectOk(engine.advanceTurn());
    expectOk(engine.advanceTurn());
    renderWithEngine(<ImpactPage />, engine);
    expect(screen.getByRole('heading', { name: 'Impact' })).toBeInTheDocument();
    const perf = screen.getByRole('region', { name: 'Scores' });
    for (const label of ['Air quality', 'Mobility', 'Sustainability', 'Flood resilience', 'Accessibility', 'Satisfaction']) expect(within(perf).getByText(label)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Finances' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Simulated events' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show table' }));
    const table = screen.getByRole('table');
    // One row per snapshot turn (0, 1, 2), the last marked "now".
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getByRole('rowheader', { name: '2 (now)' })).toBeInTheDocument();
  });

  it('builds per-turn series from snapshots and puts the live value last', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    expectOk(engine.advanceTurn());
    const s = expectOk(engine.getGameState());
    const pts = seriesFrom(s, (h) => h?.balance ?? 0, 42);
    expect(pts.map((p) => p.turn)).toEqual(s.history.map((h) => h.turn));
    expect(pts.at(-1)).toEqual({ turn: s.turn, value: 42 });
  });
});

describe('city report', () => {
  it('shows the final score, before/after, money, and honest sharing actions, then records the result', async () => {
    const { engine } = createTestEngine();
    const state = await finishedScenario(engine);
    const report = expectOk(engine.generateCityReport());
    renderWithEngine(<ReportPage />, engine);
    expect(screen.getByRole('img', { name: `City score ${Math.round(report.score.total)} out of 100` })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gridlock' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /Simulated scores at the start and now/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download card' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy summary' })).toBeInTheDocument();
    // jsdom cannot share files, so no share button is offered.
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull();
    for (const name of ['Goals', 'Finances', 'Infrastructure']) expect(screen.getByRole('region', { name })).toBeInTheDocument();
    expect(screen.getByText('Designed and developed by Hijab Qaiser')).toBeInTheDocument();
    expect(screen.getByText(/Nothing is uploaded/)).toBeInTheDocument();
    await waitFor(() => expect(useRecords.getState().records['gridlock:beginner']?.plays).toBe(1));
    expect(gameKey(state)).toContain('gridlock:beginner');
  });

  it('compares the same view of the city before and after, and falls back to the unbuilt region', async () => {
    const { engine } = createTestEngine();
    const state = await finishedScenario(engine);
    const view = renderWithEngine(<ReportPage />, engine);
    expect(screen.getByRole('img', { name: /before you built anything/ })).toBeInTheDocument();
    expect(screen.queryByRole('slider')).toBeNull();
    view.unmount();

    useSnapshot.setState({ image: { after: 'data:image/jpeg;base64,AA', before: 'data:image/jpeg;base64,BB', gameKey: gameKey(state), turn: state.turn } });
    renderWithEngine(<ReportPage />, engine);
    expect(screen.getByRole('img', { name: /^Your city in/ })).toBeInTheDocument();
    const before = screen.getByRole('img', { name: 'The same view before you built.' });
    const slider = screen.getByRole('slider', { name: 'Compare before and after' });
    fireEvent.change(slider, { target: { value: '80' } });
    expect(slider).toHaveAttribute('aria-valuetext', '80% before, 20% after');
    expect(before.style.clipPath).toMatch(/^inset\(0(px)? 20% 0(px)? 0(px)?\)$/);
  });

  it('never shows the pictures of another game', async () => {
    const { engine } = createTestEngine();
    await finishedScenario(engine);
    useSnapshot.setState({ image: { after: 'data:image/jpeg;base64,AA', before: null, gameKey: 'another-game', turn: 3 } });
    renderWithEngine(<ReportPage />, engine);
    expect(screen.queryByRole('img', { name: /^Your city in/ })).toBeNull();
  });

  it('plays the same challenge again from the report', async () => {
    const user = userEvent.setup();
    const { engine } = createTestEngine();
    const before = await finishedScenario(engine);
    renderWithEngine(<ReportPage />, engine);
    await user.click(screen.getByRole('button', { name: 'Play again' }));
    await waitFor(() => expect(window.location.hash).toBe('#/play'));
    const after = expectOk(engine.getGameState());
    expect(after).toMatchObject({ scenarioId: 'gridlock', difficulty: 'beginner', turn: 0, status: 'active' });
    expect(after.seed === before.seed && after === before).toBe(false);
  });
});

describe('save management', () => {
  it('exports the current game and imports it back', async () => {
    const user = userEvent.setup();
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air', difficulty: 'expert' }));
    expectOk(engine.advanceTurn());
    const json = expectOk(engine.exportGame('test'));
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    renderWithEngine(<SettingsPage />, engine);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File([json], 'civis.json', { type: 'application/json' }));
    await waitFor(() => expect(expectOk(engine.getGameState())).toMatchObject({ scenarioId: 'clean-air', difficulty: 'expert', turn: 1 }));
    expect(window.location.hash).toBe('#/play');
  });

  it('continues a save from the list', async () => {
    const user = userEvent.setup();
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'floodproof', difficulty: 'standard' }));
    expectOk(engine.advanceTurn());
    expectOk(engine.saveGame('game-floodproof', 'Floodproof · turn 1'));
    expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
    renderWithEngine(<SettingsPage />, engine);
    await user.click(await screen.findByRole('button', { name: 'Continue Floodproof · turn 1' }));
    await waitFor(() => expect(expectOk(engine.getGameState())).toMatchObject({ scenarioId: 'floodproof', turn: 1 }));
  });
});

describe('onboarding tour', () => {
  it('starts for new players, walks the six steps and can be skipped for good', async () => {
    const user = userEvent.setup();
    useSettings.getState().update({ tutorialCompleted: false });
    const { engine } = createTestEngine();
    const state = expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air', difficulty: 'standard' }));
    renderWithEngine(<Tutorial state={state} />, engine);
    const dialog = await screen.findByRole('dialog', { name: TUTORIAL_STEPS[0]!.title });
    expect(within(dialog).getByText('Quick tour · 1 of 6')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog', { name: 'Know the goal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useSettings.getState().tutorialCompleted).toBe(true);
    // Replay from the help button.
    act(() => useTutorial.getState().start());
    expect(await screen.findByRole('dialog', { name: 'Look around' })).toBeInTheDocument();
  });
});
