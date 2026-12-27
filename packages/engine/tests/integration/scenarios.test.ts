import { describe, expect, it } from 'vitest';
import { DEFAULT_SCENARIOS } from '../../src/index.ts';
import { createTestEngine, expectOk, playScenario } from '../helpers/engine.ts';
import { PLANS, spendingLimit } from '../helpers/plans.ts';

describe('every scenario can be completed through legitimate play', () => {
  for (const scenario of DEFAULT_SCENARIOS) {
    for (const difficulty of ['beginner', 'standard', 'expert'] as const) {
      it(`${scenario.id} (${difficulty})`, async () => {
        const { engine } = createTestEngine();
        const start = expectOk(await engine.createGame({ mode: 'scenario', scenarioId: scenario.id, difficulty }));
        expect(start.status).toBe('active');
        const before = expectOk(engine.calculateMetrics()).metrics;
        const result = playScenario(engine, PLANS[scenario.id]!(engine), spendingLimit(scenario.id, difficulty));
        const end = expectOk(engine.getGameState());
        const progress = expectOk(engine.getObjectiveProgress());
        const unmet = progress.filter((p) => p.required && !p.met).map((p) => `${p.id} ${p.condition.current}/${p.condition.target}`);
        const after = expectOk(engine.calculateMetrics()).metrics;
        console.log(`[completion] ${scenario.id}/${difficulty}: ${result.status} turn ${end.turn}/${end.maxTurns}, spent ${end.budget.spentConstruction} PC, maintenance ${end.budget.spentMaintenance} PC, balance ${end.budget.balance}, items ${end.infrastructure.length}, ${scenario.focusMetrics.map((m) => `${m} ${before[m]}→${after[m]}`).join(', ')}${unmet.length ? `; unmet ${unmet.join(', ')}; built ${result.built.join(', ')}` : ''}`);
        expect(result.status, `unmet: ${unmet.join(', ')}; built: ${result.built.join(', ')}`).toBe('completed');
        expect(end.budget.balance).toBeGreaterThanOrEqual(0);
        expect(end.turn).toBeLessThanOrEqual(end.maxTurns!);
        for (const m of scenario.focusMetrics.slice(0, 1)) expect(after[m]).toBeGreaterThan(before[m]);
        const report = expectOk(engine.generateCityReport());
        expect(report.status).toBe('completed');
        expect(report.score.total).toBeGreaterThan(40);
      }, 120_000);
    }
  }
});

describe('completion does not depend on one lucky event roll', () => {
  const SEEDS = [1, 2, 3, 42, 2026];
  for (const scenario of DEFAULT_SCENARIOS) {
    for (const difficulty of ['beginner', 'standard', 'expert'] as const) {
      it(`${scenario.id} (${difficulty}) completes for seeds ${SEEDS.join(', ')}`, async () => {
        const outcomes: string[] = [];
        for (const seed of SEEDS) {
          const { engine } = createTestEngine();
          expectOk(await engine.createGame({ mode: 'scenario', scenarioId: scenario.id, difficulty, seed }));
          const r = playScenario(engine, PLANS[scenario.id]!(engine), spendingLimit(scenario.id, difficulty));
          outcomes.push(`${seed}:${r.status}@${r.turns}`);
        }
        console.log(`[seeds] ${scenario.id}/${difficulty} ${outcomes.join(' ')}`);
        expect(outcomes.every((o) => o.includes('completed'))).toBe(true);
      }, 120_000);
    }
  }
});
