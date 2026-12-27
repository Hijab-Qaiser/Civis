import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BuildingFeature, RoadFeature } from '@civis/engine';
import { TEST_REGIONS } from '../../tests/test-engine.tsx';
import { buildFeatureIndex } from '../../scene/feature-index.ts';
import { useMapUi } from '../../stores/map-ui.ts';
import { useCamera, type CameraController } from '../../stores/camera.ts';
import { FeatureInspector, heightProvenance, widthProvenance } from './FeatureInspector.tsx';
import { buildFeatureEntries, FeatureList } from './FeatureList.tsx';
import { legendFacts, MapLegend } from './MapLegend.tsx';
import { compassRotation } from './CameraControls.tsx';
import { handleMapKey } from './map-keyboard.ts';

const kalma = TEST_REGIONS['kalma-chowk']!;
const index = buildFeatureIndex(kalma);
const centuryTower = kalma.buildings.find((b) => b.name === 'Century Tower')!;

function fakeCamera(): CameraController & { calls: string[] } {
  const calls: string[] = [];
  const rec = (name: string) => (...args: unknown[]) => void calls.push(`${name}(${args.join(',')})`);
  return { calls, reset: rec('reset'), setView: rec('setView'), focus: rec('focus'), zoom: rec('zoom'), rotate: rec('rotate'), tilt: rec('tilt'), pan: rec('pan'), heading: () => 0 };
}

afterEach(() => {
  useMapUi.setState({ selected: null, hovered: null });
  useCamera.setState({ controller: null, view: 'aerial', headingDeg: 0 });
});

describe('feature inspector', () => {
  it('states where each height and width comes from, and never presents an estimate as mapped', () => {
    for (const b of kalma.buildings) {
      const h = heightProvenance(b);
      expect(h.estimated).toBe(b.heightSource === 'estimated');
      expect(h.source.startsWith('Estimated')).toBe(b.heightSource === 'estimated');
    }
    const tagged: BuildingFeature = { ...centuryTower, heightSource: 'tag:building:levels', levels: 4, height: 12.8 };
    expect(heightProvenance(tagged)).toEqual({ value: '12.8 m', source: 'Mapped levels: 4 × 3.2 m', estimated: false });
    for (const r of kalma.roads) expect(widthProvenance(r).estimated).toBe(r.widthSource === 'estimated');
    const laned: RoadFeature = { ...kalma.roads[0]!, widthSource: 'tag:lanes', lanes: 3, width: 9.75 };
    expect(widthProvenance(laned).source).toBe('From mapped lanes: 3 × 3.25 m');
  });

  it('shows the selected real building with its OpenStreetMap link and closes', async () => {
    const user = userEvent.setup();
    render(<FeatureInspector index={index} />);
    expect(screen.queryByRole('region', { name: 'Selected map feature' })).toBeNull();

    useMapUi.getState().select({ id: centuryTower.id, kind: 'building' });
    const panel = await screen.findByRole('region', { name: 'Selected map feature' });
    expect(within(panel).getByRole('heading', { name: 'Century Tower' })).toBeInTheDocument();
    expect(within(panel).getByText('estimated')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /View on OpenStreetMap/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/way/341012982');

    await user.click(within(panel).getByRole('button', { name: 'Close the inspector' }));
    expect(useMapUi.getState().selected).toBeNull();
  });

  it('describes bridges as grade-separated', () => {
    const bridge = kalma.roads.find((r) => r.bridge)!;
    useMapUi.getState().select({ id: bridge.id, kind: 'road' });
    render(<FeatureInspector index={index} />);
    expect(screen.getByText('Bridge / flyover')).toBeInTheDocument();
    expect(screen.getByText(/does not connect to the roads it passes over or under/)).toBeInTheDocument();
  });
});

describe('map features list', () => {
  it('lists only mapped features, one entry per street name', () => {
    const groups = buildFeatureEntries(kalma);
    const all = groups.flatMap((g) => g.entries);
    for (const e of all) expect(index.get(e.id), e.id).toBeDefined();
    const streets = groups.find((g) => g.group === 'Streets')!.entries.map((e) => e.label);
    expect(new Set(streets).size).toBe(streets.length);
    expect(groups.find((g) => g.group === 'Bridges and underpasses')!.entries).toHaveLength(kalma.roads.filter((r) => r.bridge || r.tunnel).length);
  });

  it('searches, selects and moves the camera to the feature', async () => {
    const user = userEvent.setup();
    const cam = fakeCamera();
    useCamera.getState().register(cam);
    render(<FeatureList region={kalma} index={index} />);
    await user.type(screen.getByRole('textbox', { name: 'Search map features' }), 'century');
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Century Tower/ }));
    expect(useMapUi.getState().selected).toEqual({ id: centuryTower.id, kind: 'building' });
    expect(cam.calls[0]).toMatch(/^focus\(/);

    await user.clear(screen.getByRole('textbox', { name: 'Search map features' }));
    await user.type(screen.getByRole('textbox', { name: 'Search map features' }), 'zzzz-not-mapped');
    expect(screen.getByText(/No mapped feature matches/)).toBeInTheDocument();
  });
});

describe('legend', () => {
  it('reports the region facts from the data, including mapped building ground coverage', () => {
    const f = legendFacts(kalma);
    expect(f.buildings).toBe(113);
    expect(f.estimated).toBe(108);
    expect(f.tunnels).toBe(7);
    expect(f.water).toBe(0);
    render(<MapLegend region={kalma} />);
    expect(screen.getByText(/Mapped buildings cover 4% of the ground in this square/)).toBeInTheDocument();
    expect(screen.getByText(/No water is mapped in this area/)).toBeInTheDocument();
    expect(screen.getByText('108 of 113: height assumed from the building type, not measured')).toBeInTheDocument();
    // Illustrative massing is off by default and labelled when on.
    expect(screen.queryByText('Illustrative, not mapped')).toBeNull();
    expect(screen.getByRole('switch', { name: 'Illustrative massing' })).toHaveAttribute('aria-checked', 'false');
  });
});

describe('camera', () => {
  it('points the compass at true north (grid convergence applied)', () => {
    expect(compassRotation(0, 0.34)).toBeCloseTo(0.34);
    expect(compassRotation(90, 0.34)).toBeCloseTo(-89.66);
  });

  it('maps keyboard shortcuts to camera commands and Esc clears the selection', () => {
    const cam = fakeCamera();
    useCamera.getState().register(cam);
    const key = (k: string, shiftKey = false) => {
      const e = { key: k, shiftKey, preventDefault: vi.fn() };
      const handled = handleMapKey(e as never);
      return { handled, prevented: e.preventDefault.mock.calls.length > 0 };
    };
    expect(key('ArrowUp')).toEqual({ handled: true, prevented: true });
    expect(key('e').handled).toBe(true);
    expect(key('+').handled).toBe(true);
    expect(key('0').handled).toBe(true);
    expect(key('x')).toEqual({ handled: false, prevented: false });
    expect(cam.calls).toEqual(['pan(0,50)', 'rotate(15)', 'zoom(1)', 'reset()']);

    expect(key('Escape').handled).toBe(false); // nothing selected: leave Esc to the page
    useMapUi.getState().select({ id: centuryTower.id, kind: 'building' });
    expect(key('Escape').handled).toBe(true);
    expect(useMapUi.getState().selected).toBeNull();
  });
});
