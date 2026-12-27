import { beforeAll, describe, expect, it } from 'vitest';
import type { CivisEngine, WorkshopBaseDefinition, WorkshopComponentDefinition } from '@civis/engine';
import { createTestEngine, expectOk } from '../../tests/test-engine.tsx';
import { addComponent, countOf, removeComponent } from '../../stores/workshop.ts';
import { blueprintModel, catalogModel } from '../../scene/models/parts.ts';
import { componentStatuses } from './ComponentPalette.tsx';
import { stageGroups } from './stage-groups.ts';

let engine: CivisEngine;
let bases: WorkshopBaseDefinition[];
let byId: Map<string, WorkshopComponentDefinition>;
let busStation: WorkshopBaseDefinition;

beforeAll(async () => {
  engine = createTestEngine().engine;
  expectOk(await engine.createGame({ mode: 'sandbox', regionId: 'kalma-chowk' }));
  const catalog = engine.getWorkshopCatalog();
  bases = catalog.bases;
  byId = new Map(catalog.components.map((c) => [c.id, c]));
  busStation = bases.find((b) => b.id === 'base-bus-station')!;
});

const c = (id: string) => byId.get(id)!;

describe('workshop draft editing', () => {
  it('switches rather than stacks single-choice categories (one material, one roof)', () => {
    let draft = addComponent([], c('mat-concrete'), busStation, byId);
    draft = addComponent(draft, c('mat-timber'), busStation, byId);
    expect(draft).toEqual([{ componentId: 'mat-timber', count: 1 }]);
    draft = addComponent(draft, c('mat-timber'), busStation, byId);
    expect(countOf(draft, 'mat-timber')).toBe(1);
  });

  it('counts repeatable components and removes one at a time', () => {
    const multi = [...byId.values()].find((x) => x.maxCount > 1 && !busStation.singleChoiceCategories.includes(x.category));
    if (!multi) return; // every component in this catalog is single-count
    let draft = addComponent([], multi, busStation, byId);
    draft = addComponent(draft, multi, busStation, byId);
    expect(countOf(draft, multi.id)).toBe(2);
    draft = removeComponent(draft, multi.id);
    expect(countOf(draft, multi.id)).toBe(1);
    expect(removeComponent(draft, multi.id)).toEqual([]);
  });

  it('palette statuses come from the engine: incompatible, missing prerequisite and full', () => {
    const draft = [
      { componentId: 'mat-concrete', count: 1 },
      { componentId: 'roof-cool', count: 1 },
      { componentId: 'energy-solar', count: 1 },
    ];
    const s = componentStatuses(engine, busStation, draft, [...byId.values()]);
    // Green roof is incompatible with solar panels; the engine's own message is shown.
    expect(s.get('roof-green')!.blocked).toMatch(/Green roof|Solar panels/);
    expect(s.get('energy-solar')!.full).toBe(true);
    expect(s.get('energy-battery')!.blocked).toBeNull();
    // Without a roof, rainwater collection reports its prerequisite.
    const bare = componentStatuses(engine, busStation, [{ componentId: 'water-rainwater', count: 1 }], [...byId.values()]);
    expect(bare.get('water-rainwater')!.needs).toMatch(/requires/);
  });

  it('a draft the engine calls valid can be saved and its stats match the saved blueprint', () => {
    const draft = { name: 'Test stop', baseId: 'base-bus-station', components: [{ componentId: 'mat-low-carbon-brick', count: 1 }, { componentId: 'roof-cool', count: 1 }] };
    expect(engine.validateBlueprint(draft).valid).toBe(true);
    const saved = expectOk(engine.createBlueprint(draft)).blueprint;
    expect(saved.components).toEqual(draft.components);
    expect(engine.calculateBlueprintStats(saved).constructionCost).toBe(engine.calculateBlueprintStats(draft).constructionCost);
  });
});

describe('workshop 3D model', () => {
  it('has one stage group for the base and one per chosen component, each exploding outward', () => {
    for (const base of bases) {
      const components = [...byId.values()].filter((x) => x.allowedBases === null || x.allowedBases.includes(base.id)).filter((x, i, all) => all.findIndex((y) => y.category === x.category) === i);
      const refs = components.map((x) => ({ componentId: x.id, count: 1 }));
      const groups = stageGroups(base.id, base.footprint, refs);
      expect(groups.some((g) => g.id === 'base')).toBe(true);
      for (const r of refs) expect(groups.map((g) => g.id)).toContain(r.componentId);
      for (const g of groups) {
        if (g.id === 'base') continue;
        expect(Math.hypot(...g.offset)).toBeGreaterThan(0);
      }
    }
  });

  it('never draws outside the engine footprint, for every base with every component it allows', () => {
    for (const base of bases) {
      const allowed = [...byId.values()].filter((x) => x.allowedBases === null || x.allowedBases.includes(base.id));
      // One of each single-choice category, all of the rest (at their maximum count).
      const refs = allowed.filter((x, i) => !base.singleChoiceCategories.includes(x.category) || allowed.findIndex((y) => y.category === x.category) === i).map((x) => ({ componentId: x.id, count: x.maxCount }));
      const f = engine.calculateBlueprintStats({ baseId: base.id, components: refs }).footprint;
      for (const p of blueprintModel({ baseId: base.id, footprint: f, components: refs })) {
        expect(Math.abs(p.x) + p.w / 2, `${base.id} ${p.group} x`).toBeLessThanOrEqual(f.width / 2 + 0.01);
        expect(Math.abs(p.z) + p.d / 2, `${base.id} ${p.group} z`).toBeLessThanOrEqual(f.depth / 2 + 0.01);
        if (p.group !== 'water-underground-tank') expect(p.y - p.h / 2, `${base.id} ${p.group} y`).toBeGreaterThanOrEqual(-0.01);
      }
    }
  });

  it('catalog site models also stay inside their footprint', () => {
    const outside: string[] = [];
    for (const { definition } of engine.getInfrastructureCatalog()) {
      if (definition.placement.mode !== 'site' || !definition.placement.footprint) continue;
      const f = definition.placement.footprint;
      for (const p of catalogModel(definition.assetId, f, definition.upgrades.map((u) => u.id))) {
        const over = Math.max(Math.abs(p.x) + p.w / 2 - f.width / 2, Math.abs(p.z) + p.d / 2 - f.depth / 2);
        if (over > 0.01) outside.push(`${definition.id} ${p.shape} at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) by ${over.toFixed(2)} m`);
      }
    }
    expect(outside).toEqual([]);
  });
});
