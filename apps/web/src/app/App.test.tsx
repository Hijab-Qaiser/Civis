import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createTestEngine, expectOk, renderWithEngine } from '../tests/test-engine.tsx';
import { navigate } from '../routes/router.ts';
import { App } from './App.tsx';

describe('app navigation', () => {
  it('keeps the same game when moving between the city, workshop and dashboard', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock' }));
    const before = expectOk(engine.getGameState());
    renderWithEngine(<App />, engine);

    for (const path of ['/play', '/workshop', '/impact', '/play'] as const) {
      act(() => navigate(path));
      // Lazy pages (the city pulls in Three.js) can take a while to load under a full test run.
      await waitFor(() => expect(screen.getByRole('main')).toBeInTheDocument(), { timeout: 8000 });
      await waitFor(() => expect(screen.queryByText('No city in progress')).not.toBeInTheDocument(), { timeout: 8000 });
    }
    expect(expectOk(engine.getGameState())).toBe(before);
  });

  it('guards game screens when no game is active instead of starting one', async () => {
    const { engine } = createTestEngine();
    renderWithEngine(<App />, engine);
    act(() => navigate('/workshop'));
    expect(await screen.findByText('No city in progress')).toBeInTheDocument();
    expect(engine.getGameState().ok).toBe(false);
  });

  it('offers Continue on the home page only when a save exists', async () => {
    const { engine } = createTestEngine();
    renderWithEngine(<App />, engine);
    await screen.findByRole('link', { name: 'Build your city' });
    expect(screen.queryByRole('button', { name: /Continue/ })).not.toBeInTheDocument();
  });

  it('resumes the most recent save from the home page', async () => {
    const user = userEvent.setup();
    const { engine, storage } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'clean-air', difficulty: 'expert' }));
    expectOk(engine.advanceTurn());
    expectOk(engine.saveGame('manual', 'My Liberty plan'));
    // A fresh engine over the same storage, as after a page reload.
    const { engine: reloaded } = createTestEngine({ storage });
    renderWithEngine(<App />, reloaded);
    const resume = await screen.findByRole('button', { name: /Continue/ });
    await user.click(resume);
    await waitFor(() => expect(window.location.hash).toBe('#/play'));
    const state = expectOk(reloaded.getGameState());
    expect(state.scenarioId).toBe('clean-air');
    expect(state.difficulty).toBe('expert');
    expect(state.turn).toBe(1);
  });
});
