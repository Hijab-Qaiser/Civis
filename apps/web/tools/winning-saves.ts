/**
 * Writes one save per scenario, taken just before the turn that wins it: the engine's scripted
 * player (the balance tests' strategy) plays the real engine and data. The end-to-end tests
 * import these files through Settings and finish the challenge in the interface.
 *
 *   npx tsx tools/winning-saves.ts <output folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestEngine, expectOk, playScenario } from '../../../packages/engine/tests/helpers/engine.ts';
import { PLANS, spendingLimit } from '../../../packages/engine/tests/helpers/plans.ts';

const out = process.argv[2] ?? 'test-results/winning-saves';
mkdirSync(out, { recursive: true });
for (const [scenarioId, plan] of Object.entries(PLANS)) {
  const { engine } = createTestEngine();
  expectOk(await engine.createGame({ mode: 'scenario', scenarioId, difficulty: 'standard' }));
  let beforeTurn = '';
  const advance = engine.advanceTurn.bind(engine);
  engine.advanceTurn = () => {
    beforeTurn = expectOk(engine.exportGame());
    return advance();
  };
  const result = playScenario(engine, plan(engine), spendingLimit(scenarioId, 'standard'));
  if (result.status !== 'completed') throw new Error(`${scenarioId}: ${result.status}`);
  writeFileSync(join(out, `${scenarioId}.json`), beforeTurn);
  console.log(`${scenarioId}: completed on turn ${result.turns}`);
}
