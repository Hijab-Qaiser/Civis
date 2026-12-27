import { describe, expect, it } from 'vitest';
import { createTestEngine, expectOk } from '../tests/test-engine.tsx';
import { errorTone, presentErrors } from './errors.ts';

describe('engine error presentation', () => {
  it('shows every engine message for a rejected placement, in order, without inventing text', async () => {
    const { engine } = createTestEngine();
    expectOk(await engine.createGame({ mode: 'scenario', scenarioId: 'gridlock' }));
    const r = engine.validatePlacement({ definitionId: 'pocket-park', position: { x: 0, z: 0 } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const p = presentErrors(r.errors);
    expect(p.items.map((i) => i.message)).toEqual(r.errors.map((e) => e.message));
    expect(p.headline).toContain(r.errors[0]!.message);
    expect(p.items[0]!.tone).toBe(errorTone(r.errors[0]!.code));
  });

  it('maps codes to tones for icons and colour', () => {
    expect(errorTone('INSUFFICIENT_FUNDS')).toBe('money');
    expect(errorTone('COLLISION_BUILDING')).toBe('collision');
    expect(errorTone('OUTSIDE_EDITABLE_ZONE')).toBe('location');
    expect(errorTone('SOMETHING_NEW')).toBe('input');
  });
});
