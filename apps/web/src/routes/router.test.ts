import { describe, expect, it } from 'vitest';
import { href, navigate, parseHash } from './router.ts';

describe('hash router', () => {
  it('parses known paths and query parameters', () => {
    const r = parseHash('#/scenarios?scenario=gridlock');
    expect(r.path).toBe('/scenarios');
    expect(r.params.get('scenario')).toBe('gridlock');
  });

  it('falls back to home for empty or unknown paths', () => {
    expect(parseHash('').path).toBe('/');
    expect(parseHash('#').path).toBe('/');
    expect(parseHash('#/nowhere').path).toBe('/');
  });

  it('builds hrefs and navigates by hash', () => {
    expect(href('/play')).toBe('#/play');
    expect(href('/scenarios', { scenario: 'clean-air' })).toBe('#/scenarios?scenario=clean-air');
    navigate('/workshop');
    expect(window.location.hash).toBe('#/workshop');
  });
});
