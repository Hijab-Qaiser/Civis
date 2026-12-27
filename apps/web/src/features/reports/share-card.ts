/**
 * The shareable result: a plain-text summary and a 1200×630 PNG card drawn on a canvas in the
 * browser. Everything on it comes from the engine's city report; nothing is uploaded, and no
 * public link is created (there is none to share).
 */
import type { CityReport } from '@civis/engine';
import { METRIC_BY_ID } from '../../design-system/metrics.ts';
import { OSM_ATTRIBUTION_TEXT, SIMULATION_DISCLOSURE } from '../../components/Attribution.tsx';

export const CREATOR_CREDIT = 'Designed and developed by Hijab Qaiser';
export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${one(Math.abs(n))}`;

export function statusText(report: CityReport): string {
  if (report.mode === 'sandbox') return 'Sandbox city';
  return report.status === 'completed' ? 'Challenge completed' : report.status === 'failed' ? 'Challenge ended' : 'Challenge in progress';
}

export function locationText(report: CityReport): string {
  return `${report.region.name}, Lahore`;
}

/** Highlights: the engine's picks, or the three largest changes if it has none. */
export function highlightsOf(report: CityReport) {
  if (report.shareCard.highlights.length > 0) return report.shareCard.highlights.slice(0, 3);
  return (Object.keys(report.finalMetrics) as (keyof CityReport['finalMetrics'])[])
    .map((m) => ({ metric: m, from: report.initialMetrics[m], to: report.finalMetrics[m] }))
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from))
    .slice(0, 3);
}

/** A short, honest text version for the clipboard or a native share sheet. */
export function shareSummary(report: CityReport): string {
  const title = report.scenario ? report.scenario.name : 'Sandbox';
  const lines = [
    `civis. · ${title} in ${locationText(report)}`,
    `${statusText(report)} · ${report.mode === 'scenario' ? `${report.difficulty} difficulty · ` : ''}turn ${report.turn}`,
    `Score: ${Math.round(report.score.total)}/100`,
  ];
  if (report.achievements.length) lines.push(`Achievements: ${report.achievements.map((a) => a.name).join(', ')}`);
  const hl = highlightsOf(report).filter((h) => Math.abs(h.to - h.from) >= 0.05);
  if (hl.length) lines.push(`Simulated changes: ${hl.map((h) => `${METRIC_BY_ID[h.metric].label} ${one(h.from)} → ${one(h.to)} (${signed(h.to - h.from)})`).join('; ')}`);
  lines.push(`Infrastructure built: ${report.infrastructure.total}`);
  lines.push('', SIMULATION_DISCLOSURE, `Map data ${OSM_ATTRIBUTION_TEXT} (openstreetmap.org/copyright).`);
  return lines.join('\n');
}

export function cardFileName(report: CityReport): string {
  const slug = `${report.scenario?.id ?? 'sandbox'}-${report.region.id}-turn-${report.turn}`.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  return `civis-${slug}.png`;
}

/* ------------------------------------------------------------------------------------------ */

const C = { base: '#131110', ink: '#f3ede3', muted: '#bab1a5', faint: '#a0978b', mint: '#b5dfca', pink: '#f0bcc8', lavender: '#cbbdec' };
const shade = (alpha: number) => `rgba(19,17,16,${alpha})`;
const FONT = '"Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif';

async function fontsReady() {
  try {
    await Promise.all([document.fonts.load(`500 40px ${FONT}`), document.fonts.load(`400 16px ${FONT}`)]);
  } catch {
    /* system fonts are fine */
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const FOOT = 82;
const EDGE = 56;

/** Draws the share card and returns it as a PNG blob. `picture` is the player's city, or the neighbourhood before it. */
export async function renderShareCard(report: CityReport, opts: { picture?: string | null } = {}): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const [img] = await Promise.all([opts.picture ? loadImage(opts.picture) : null, fontsReady()]);

  const text = (value: string, x: number, y: number, size: number, color: string, { weight = 400, align = 'left', tracking = 0 }: { weight?: number; align?: CanvasTextAlign; tracking?: number } = {}) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking * size}px`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  };

  ctx.fillStyle = C.base;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // The city fills the card; the left and the foot fall into shadow to carry the words.
  const h = CARD_HEIGHT - FOOT;
  if (img) {
    const x0 = 300;
    const w = CARD_WIDTH - x0;
    const s = Math.max(w / img.width, h / img.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, w, h);
    ctx.clip();
    ctx.drawImage(img, x0 + (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.restore();
    const side = ctx.createLinearGradient(x0, 0, 760, 0);
    side.addColorStop(0, shade(1));
    side.addColorStop(0.45, shade(0.72));
    side.addColorStop(1, shade(0));
    ctx.fillStyle = side;
    ctx.fillRect(x0 - 1, 0, 761 - x0, h);
    const foot = ctx.createLinearGradient(0, h - 230, 0, h);
    foot.addColorStop(0, shade(0));
    foot.addColorStop(0.55, shade(0.8));
    foot.addColorStop(1, shade(1));
    ctx.fillStyle = foot;
    ctx.fillRect(0, h - 230, CARD_WIDTH, 231);
  }

  const mark = text('civis', EDGE, 82, 34, C.ink, { weight: 500, tracking: -0.04 });
  text('.', EDGE + mark, 82, 34, C.mint, { weight: 500 });

  // Name, place, score.
  text(report.scenario?.name ?? 'Sandbox', EDGE, 196, 60, C.ink, { weight: 500, tracking: -0.035 });
  text(locationText(report), EDGE, 230, 20, C.muted);
  text(`${statusText(report)}, turn ${report.turn}`, EDGE, 258, 20, report.status === 'failed' ? C.pink : C.muted);
  const score = text(`${Math.round(report.score.total)}`, EDGE - 8, 478, 208, C.ink, { weight: 500, tracking: -0.055 });
  text('/ 100', EDGE + score + 4, 478, 24, C.muted);
  const earned = report.achievements.slice(0, 2).map((a) => a.name);
  if (earned.length) text(earned.join('  ·  '), EDGE, 522, 17, C.lavender);

  // The three largest changes, over the foot of the picture.
  highlightsOf(report).forEach((item, i) => {
    const x = 612 + i * 184;
    const d = item.to - item.from;
    text(METRIC_BY_ID[item.metric].label, x, 440, 17, C.muted);
    text(`${Math.round(item.to)}`, x, 486, 44, C.ink, { weight: 500, tracking: -0.03 });
    text(signed(d), x, 514, 17, d > 0.05 ? C.mint : d < -0.05 ? C.pink : C.muted, { weight: 500 });
  });

  // Attribution, disclosure and credit are required on every copy.
  text(SIMULATION_DISCLOSURE, EDGE, h + 28, 13, C.faint);
  text(`Map data ${OSM_ATTRIBUTION_TEXT}, openstreetmap.org/copyright`, EDGE, h + 52, 13, C.muted);
  text(CREATOR_CREDIT, CARD_WIDTH - EDGE, h + 52, 13, C.muted, { align: 'right' });

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The image could not be created.'))), 'image/png'));
}
