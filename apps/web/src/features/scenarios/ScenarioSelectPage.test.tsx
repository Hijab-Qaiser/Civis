import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithEngine, createTestEngine, expectOk } from '../../tests/test-engine.tsx';
import ScenarioSelectPage from './ScenarioSelectPage.tsx';

describe('scenario selection', () => {
  it('shows the three Lahore scenarios with engine budgets, turns and objectives per difficulty', async () => {
    const user = userEvent.setup();
    const { engine } = renderWithEngine(<ScenarioSelectPage />);
    const summaries = engine.getAvailableScenarios();
    expect(summaries.map((s) => s.id)).toEqual(['clean-air', 'floodproof', 'gridlock']);

    const card = screen.getByRole('article', { name: 'Gridlock' });
    const gridlock = summaries.find((s) => s.id === 'gridlock')!;
    // Standard by default: values straight from the engine.
    expect(within(card).getByText(`${gridlock.maxTurns.standard} months`)).toBeInTheDocument();
    for (const o of gridlock.objectives.filter((x) => x.required)) {
      expect(within(card).getByText(o.byDifficulty.standard.label)).toBeInTheDocument();
    }
    // Switching difficulty swaps in the expert values.
    await user.click(within(card).getByRole('radio', { name: 'Expert' }));
    expect(within(card).getByText(`${gridlock.maxTurns.expert} months`)).toBeInTheDocument();
    expect(within(card).getByText('2,500 PC')).toBeInTheDocument();
    expect(within(card).getByText('Mobility ≥ 68')).toBeInTheDocument();

    // Real region facts from the manifest, worded as mapped ground coverage.
    await waitFor(() => expect(within(card).getByText('4% mapped')).toBeInTheDocument());
    expect(within(card).getByText('Ground coverage')).toBeInTheDocument();
  });

  it('starts the chosen scenario and difficulty in the engine, then opens the city', async () => {
    const user = userEvent.setup();
    const { engine } = renderWithEngine(<ScenarioSelectPage />);
    const card = screen.getByRole('article', { name: 'Floodproof' });
    await user.click(within(card).getByRole('radio', { name: 'Beginner' }));
    await user.click(within(card).getByRole('button', { name: /Start Floodproof · Beginner/ }));
    await waitFor(() => expect(window.location.hash).toBe('#/play'));
    const state = expectOk(engine.getGameState());
    expect(state.scenarioId).toBe('floodproof');
    expect(state.difficulty).toBe('beginner');
    expect(state.budget.balance).toBe(3000);
  });

  it('opens the sandbox on the chosen region with an unlimited budget', async () => {
    const user = userEvent.setup();
    const { engine } = renderWithEngine(<ScenarioSelectPage />, createTestEngine().engine);
    const sandbox = screen.getByRole('region', { name: 'Sandbox' });
    await waitFor(() => expect(within(sandbox).getByRole('radio', { name: 'Kalma Chowk' })).toBeInTheDocument());
    await user.click(within(sandbox).getByRole('radio', { name: 'Kalma Chowk' }));
    await user.click(within(sandbox).getByRole('button', { name: 'Open sandbox' }));
    await waitFor(() => expect(window.location.hash).toBe('#/play'));
    const state = expectOk(engine.getGameState());
    expect(state.mode).toBe('sandbox');
    expect(state.regionId).toBe('kalma-chowk');
    expect(state.budget.unlimited).toBe(true);
  });
});
