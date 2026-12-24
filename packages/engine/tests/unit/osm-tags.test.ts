import { describe, expect, it } from 'vitest';
import {
  classifyHighway,
  isOneway,
  METRES_PER_LEVEL,
  parseHeightValue,
  parseLayer,
  parseLevelsValue,
  resolveBuildingHeight,
  resolveRoadWidth,
} from '../../src/geography/osm-tags.ts';

describe('height tags', () => {
  it('parses metres, feet and feet-inches', () => {
    expect(parseHeightValue('12')).toBe(12);
    expect(parseHeightValue('12.5 m')).toBe(12.5);
    expect(parseHeightValue('12,5')).toBe(12.5);
    expect(parseHeightValue("40'")).toBeCloseTo(12.192);
    expect(parseHeightValue('10 ft')).toBeCloseTo(3.048);
    expect(parseHeightValue('10\'6"')).toBeCloseTo(3.2004);
  });
  it('rejects missing, malformed, zero, negative and implausible heights', () => {
    for (const v of [undefined, '', 'tall', '-3', '0', '5 storeys', '1200', 'NaN']) {
      expect(parseHeightValue(v)).toBeNull();
    }
  });
  it('parses levels and rejects invalid levels', () => {
    expect(parseLevelsValue('3')).toBe(3);
    expect(parseLevelsValue('2.5')).toBe(2.5);
    expect(parseLevelsValue('0')).toBeNull();
    expect(parseLevelsValue('0', true)).toBe(0);
    for (const v of ['G+2', '2-3', 'three', '-1', '500', '1.3']) expect(parseLevelsValue(v)).toBeNull();
  });
});

describe('building height resolution', () => {
  it('prefers a valid height tag', () => {
    const r = resolveBuildingHeight({ building: 'yes', height: '20', 'building:levels': '4' });
    expect(r).toMatchObject({ height: 20, levels: 4, heightSource: 'tag:height', flags: [] });
  });
  it('uses levels when height is missing', () => {
    const r = resolveBuildingHeight({ building: 'apartments', 'building:levels': '6' });
    expect(r.height).toBeCloseTo(6 * METRES_PER_LEVEL);
    expect(r.heightSource).toBe('tag:building:levels');
  });
  it('falls back to levels and flags an invalid height tag', () => {
    const r = resolveBuildingHeight({ building: 'yes', height: 'unknown', 'building:levels': '3' });
    expect(r.heightSource).toBe('tag:building:levels');
    expect(r.flags).toContain('invalidHeightTag');
  });
  it('estimates deterministically and flags missing or invalid tags', () => {
    const a = resolveBuildingHeight({ building: 'house', 'building:levels': 'G+1' });
    const b = resolveBuildingHeight({ building: 'house', 'building:levels': 'G+1' });
    expect(a).toEqual(b);
    expect(a.heightSource).toBe('estimated');
    expect(a.flags).toEqual(expect.arrayContaining(['invalidLevelsTag', 'heightEstimated']));
    expect(resolveBuildingHeight({ building: 'yes' }).height).toBeCloseTo(2 * METRES_PER_LEVEL);
    expect(resolveBuildingHeight({ building: 'unheard_of_type' }).levels).toBe(2);
  });
  it('treats roofs as raised canopies and ignores min heights above the top', () => {
    const roof = resolveBuildingHeight({ building: 'roof' });
    expect(roof.minHeight).toBeGreaterThan(0);
    expect(roof.minHeight).toBeLessThan(roof.height);
    expect(resolveBuildingHeight({ building: 'yes', height: '5', min_height: '9' }).minHeight).toBe(0);
  });
});

describe('road classification and width', () => {
  it('classifies network highways and links, ignores non-network values', () => {
    expect(classifyHighway('primary')).toEqual({ roadClass: 'primary', isLink: false });
    expect(classifyHighway('secondary_link')).toEqual({ roadClass: 'secondary', isLink: true });
    expect(classifyHighway('proposed')).toBeNull();
    expect(classifyHighway('bus_stop')).toBeNull();
    expect(classifyHighway(undefined)).toBeNull();
  });
  it('uses width, then lanes, then a flagged estimate', () => {
    expect(resolveRoadWidth('primary', false, { width: '18 m' })).toMatchObject({ width: 18, widthSource: 'tag:width' });
    expect(resolveRoadWidth('primary', false, { lanes: '4' })).toMatchObject({ width: 13, widthSource: 'tag:lanes', lanes: 4 });
    const est = resolveRoadWidth('residential', false, { lanes: 'two' });
    expect(est).toMatchObject({ widthSource: 'estimated', flags: ['widthEstimated'] });
  });
  it('parses layer and oneway rules', () => {
    expect(parseLayer('-1')).toBe(-1);
    expect(parseLayer('1;2')).toBe(0);
    expect(parseLayer(undefined)).toBe(0);
    expect(isOneway({ junction: 'roundabout' }, 'primary')).toBe(true);
    expect(isOneway({ oneway: 'no' }, 'motorway')).toBe(false);
    expect(isOneway({}, 'residential')).toBe(false);
  });
});
