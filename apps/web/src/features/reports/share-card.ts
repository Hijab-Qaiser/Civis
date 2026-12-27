/**
 * The shareable result: a plain-text summary and a 1200×630 PNG card drawn on a canvas in the
 * browser. Everything on it comes from the engine's city report; nothing is uploaded, and no
 * public link is created (there is none to share).
 */
import type { CityReport } from '@civis/engine';
import { METRIC_BY_ID } from '../../design-system/metrics.ts';
import { OSM_ATTRIBUTION_TEXT, SIMULATION_DISCLOSURE } from '../../components/Attribution.tsx';
import type { PlanPaths } from '../scenarios/RegionPlan.tsx';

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

const C = {
  midnight: '#101219',
  surface: '#161923',
  surface2: '#1c202c',
  line: 'rgba(255,255,255,0.09)',
  ink: '#f0f2f5',
  muted: '#a3aabc',
  faint: '#8b92a6',
  mint: '#b3e7d2',
  lavender: '#c9b8f5',
  pink: '#f4bbd0',
  blue: '#a9cef5',
};
const METRIC_HEX: Record<string, string> = { 'var(--color-mint)': C.mint, 'var(--color-blue)': C.blue, 'var(--color-lavender)': C.lavender };
const DISPLAY = '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif';
const UI = '"Inter Variable", Inter, system-ui, sans-serif';

async function fontsReady() {
  try {
    await Promise.all([document.fonts.load(`600 40px ${DISPLAY}`), document.fonts.load(`400 16px ${UI}`), document.fonts.load(`600 16px ${UI}`)]);
  } catch {
    /* system fonts are fine */
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawPlan(ctx: CanvasRenderingContext2D, plan: PlanPaths, x: number, y: number, w: number, h: number) {
  const [minX, minZ, vw, vh] = plan.viewBox.split(' ').map(Number) as [number, number, number, number];
  const s = Math.max(w / vw, h / vh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#171a25';
  ctx.fillRect(x, y, w, h);
  ctx.translate(x + (w - vw * s) / 2, y + (h - vh * s) / 2);
  ctx.scale(s, s);
  ctx.translate(-minX, -minZ);
  const px = 1 / s;
  const fill = (d: string, color: string, alpha = 1) => {
    if (!d) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  const stroke = (d: string, color: string, width: number) => {
    if (!d) return;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * px;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(new Path2D(d));
  };
  fill(plan.greens, '#5f7a57', 0.45);
  fill(plan.water, '#4f6f91', 0.7);
  stroke(plan.waterways, '#4f6f91', 2);
  stroke(plan.minor, '#3b4050', 1.4);
  stroke(plan.major, '#5b6173', 2.6);
  fill(plan.buildings, '#d9cfbd', 0.85);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Draws the share card and returns it as a PNG blob. */
export async function renderShareCard(report: CityReport, opts: { snapshot?: string | null; plan?: PlanPaths | null } = {}): Promise<Blob> {
  await fontsReady();
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');

  ctx.fillStyle = C.midnight;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Left: the city (live snapshot, else the mapped plan).
  const IMG_W = 540;
  const img = opts.snapshot ? await loadImage(opts.snapshot) : null;
  if (img) {
    const s = Math.max(IMG_W / img.width, CARD_HEIGHT / img.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, IMG_W, CARD_HEIGHT);
    ctx.clip();
    ctx.drawImage(img, (IMG_W - img.width * s) / 2, (CARD_HEIGHT - img.height * s) / 2, img.width * s, img.height * s);
    ctx.restore();
  } else if (opts.plan) {
    drawPlan(ctx, opts.plan, 0, 0, IMG_W, CARD_HEIGHT);
  } else {
    ctx.fillStyle = C.surface;
    ctx.fillRect(0, 0, IMG_W, CARD_HEIGHT);
  }
  const fade = ctx.createLinearGradient(IMG_W - 180, 0, IMG_W, 0);
  fade.addColorStop(0, 'rgba(16,18,25,0)');
  fade.addColorStop(1, C.midnight);
  ctx.fillStyle = fade;
  ctx.fillRect(IMG_W - 180, 0, 180, CARD_HEIGHT);
  // Location tag on the image.
  ctx.font = `500 15px ${UI}`;
  const loc = `${locationText(report)} · ${img ? 'simulated city view' : 'mapped plan'}`;
  const lw = ctx.measureText(loc).width + 28;
  roundRect(ctx, 28, CARD_HEIGHT - 60, lw, 34, 17);
  ctx.fillStyle = 'rgba(16,18,25,0.78)';
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.textBaseline = 'middle';
  ctx.fillText(loc, 42, CARD_HEIGHT - 43);

  // Right column.
  const X = IMG_W + 36;
  const W = CARD_WIDTH - X - 52;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 34px ${DISPLAY}`;
  ctx.fillStyle = C.ink;
  ctx.fillText('civis', X, 76);
  const ww = ctx.measureText('civis').width;
  ctx.fillStyle = C.mint;
  ctx.fillText('.', X + ww, 76);
  ctx.font = `400 15px ${UI}`;
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'right';
  ctx.fillText('Small decisions. Better cities.', CARD_WIDTH - 52, 72);
  ctx.textAlign = 'left';

  ctx.font = `600 13px ${UI}`;
  ctx.fillStyle = report.status === 'failed' ? C.pink : C.lavender;
  ctx.fillText(`${statusText(report).toUpperCase()}${report.mode === 'scenario' ? ` · ${report.difficulty.toUpperCase()}` : ''} · TURN ${report.turn}`, X, 132);
  ctx.font = `600 40px ${DISPLAY}`;
  ctx.fillStyle = C.ink;
  ctx.fillText(report.scenario?.name ?? 'Sandbox', X, 178);
  ctx.font = `400 18px ${UI}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(locationText(report), X, 208);

  // Score.
  ctx.font = `600 96px ${DISPLAY}`;
  ctx.fillStyle = C.mint;
  const score = `${Math.round(report.score.total)}`;
  ctx.fillText(score, X - 4, 314);
  const sw = ctx.measureText(score).width;
  ctx.font = `500 18px ${UI}`;
  ctx.fillStyle = C.muted;
  ctx.fillText('/ 100 city score', X + sw + 10, 312);

  // Highlights.
  let y = 362;
  for (const h of highlightsOf(report)) {
    const meta = METRIC_BY_ID[h.metric];
    const d = h.to - h.from;
    ctx.fillStyle = METRIC_HEX[meta.color] ?? C.mint;
    ctx.beginPath();
    ctx.arc(X + 5, y - 5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `500 17px ${UI}`;
    ctx.fillStyle = C.ink;
    ctx.fillText(meta.label, X + 20, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.fillText(`${one(h.from)} → `, X + W - 104, y);
    ctx.fillStyle = d > 0.05 ? C.mint : d < -0.05 ? C.pink : C.muted;
    ctx.font = `600 17px ${UI}`;
    ctx.fillText(`${one(h.to)}`, X + W - 52, y);
    ctx.font = `400 13px ${UI}`;
    ctx.fillText(signed(d), X + W, y);
    ctx.textAlign = 'left';
    y += 32;
  }

  // Achievements.
  const badges = report.achievements.map((a) => a.name).slice(0, 4);
  let bx = X;
  y += 8;
  ctx.font = `500 14px ${UI}`;
  for (const b of badges) {
    const bw = ctx.measureText(b).width + 26;
    if (bx + bw > X + W) break;
    roundRect(ctx, bx, y, bw, 30, 15);
    ctx.fillStyle = 'rgba(201,184,245,0.14)';
    ctx.fill();
    ctx.fillStyle = C.lavender;
    ctx.fillText(b, bx + 13, y + 20);
    bx += bw + 8;
  }

  // Footer: attribution, disclosure, credit.
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(X, 506);
  ctx.lineTo(X + W, 506);
  ctx.stroke();
  ctx.font = `400 12px ${UI}`;
  ctx.fillStyle = C.faint;
  const disc = wrap(ctx, SIMULATION_DISCLOSURE, W);
  disc.slice(0, 3).forEach((l, i) => ctx.fillText(l, X, 528 + i * 16));
  ctx.fillStyle = C.muted;
  ctx.fillText(`Map data ${OSM_ATTRIBUTION_TEXT} · openstreetmap.org/copyright`, X, 584);
  ctx.fillText(CREATOR_CREDIT, X, 604);

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The image could not be created.'))), 'image/png'));
}
