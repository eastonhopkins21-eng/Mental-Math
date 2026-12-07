import type { Answer } from './storage';
import { prettyDate, puzzleNumber } from './daily';

export type Tile = 'fast' | 'slow' | 'miss';

export function tileFor(a: Answer): Tile {
  if (!a.correct) return 'miss';
  return a.ms <= a.problem.par * 1000 ? 'fast' : 'slow';
}

const EMOJI: Record<Tile, string> = { fast: '🟩', slow: '🟨', miss: '⬛' };

export const appUrl = () => location.origin + import.meta.env.BASE_URL;

export const formatSeconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** Spoiler-free result text, NYT style. */
export function shareText(date: string, answers: Answer[], totalMs: number, streak: number, link: string = appUrl()): string {
  const score = answers.filter((a) => a.correct).length;
  const tiles = answers.map((a) => EMOJI[tileFor(a)]);
  const rows = [tiles.slice(0, 5).join(''), tiles.slice(5).join('')].filter(Boolean);
  return [
    `Mental Math #${puzzleNumber(date)} | ${score}/${answers.length} | ${formatSeconds(totalMs)}`,
    ...rows,
    streak > 1 ? `🔥 ${streak} day streak` : '',
    link,
  ]
    .filter(Boolean)
    .join('\n');
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export async function shareResults(text: string): Promise<ShareOutcome> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
      // fall through to clipboard
    }
  }
  return copyText(text);
}

export async function copyText(text: string): Promise<ShareOutcome> {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    // Very old Safari fallback
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok ? 'copied' : 'failed';
  }
}

// ───────────────────────── PNG result card ─────────────────────────

const COLORS = {
  fast: '#6aaa64',
  slow: '#c9b458',
  miss: '#3a3a3c',
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';

/** Draws a 1080×1350 (Instagram/Photos portrait) summary card. */
export function drawResultCard(date: string, answers: Answer[], totalMs: number, streak: number, dark: boolean): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const fg = dark ? '#f8f8f8' : '#121213';
  const muted = dark ? '#a1a1a6' : '#6e6e73';
  const line = dark ? '#3a3a3c' : '#d3d6da';

  ctx.fillStyle = dark ? '#121213' : '#ffffff';
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Title
  ctx.fillStyle = fg;
  ctx.font = `bold 92px ${SERIF}`;
  ctx.fillText('Mental Math', W / 2, 190);
  ctx.fillStyle = muted;
  ctx.font = `500 38px ${SANS}`;
  ctx.fillText(`#${puzzleNumber(date)} · ${prettyDate(date)}`, W / 2, 252);

  ctx.strokeStyle = line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(140, 310);
  ctx.lineTo(W - 140, 310);
  ctx.stroke();

  // Score + time
  const score = answers.filter((a) => a.correct).length;
  ctx.fillStyle = fg;
  ctx.font = `bold 200px ${SANS}`;
  ctx.fillText(`${score}/${answers.length}`, W / 2, 520);
  ctx.fillStyle = muted;
  ctx.font = `600 54px ${SANS}`;
  ctx.fillText(`${formatSeconds(totalMs)} total`, W / 2, 605);

  // Tiles (2 rows of 5)
  const size = 128;
  const gap = 20;
  const rowW = size * 5 + gap * 4;
  const x0 = (W - rowW) / 2;
  const y0 = 690;
  answers.forEach((a, i) => {
    const col = i % 5;
    const row = Math.floor(i / 5);
    const x = x0 + col * (size + gap);
    const y = y0 + row * (size + gap);
    const t = tileFor(a);
    ctx.fillStyle = t === 'miss' && !dark ? '#787c7e' : COLORS[t];
    roundRect(ctx, x, y, size, size, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 44px ${SANS}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(t === 'miss' ? '✕' : formatSeconds(a.ms).replace('s', ''), x + size / 2, y + size / 2 + 2);
    ctx.textBaseline = 'alphabetic';
  });

  // Legend
  const ly = y0 + 2 * size + gap + 90;
  ctx.font = `500 34px ${SANS}`;
  const legend: [Tile, string][] = [
    ['fast', 'fast'],
    ['slow', 'correct'],
    ['miss', 'missed'],
  ];
  const itemW = 230;
  const lx0 = W / 2 - (itemW * legend.length) / 2;
  legend.forEach(([t, label], i) => {
    const lx = lx0 + i * itemW + 30;
    ctx.fillStyle = t === 'miss' && !dark ? '#787c7e' : COLORS[t];
    roundRect(ctx, lx, ly - 30, 36, 36, 7);
    ctx.fill();
    ctx.fillStyle = muted;
    ctx.textAlign = 'left';
    ctx.fillText(label, lx + 50, ly - 1);
    ctx.textAlign = 'center';
  });

  // Footer
  if (streak > 1) {
    ctx.fillStyle = fg;
    ctx.font = `600 44px ${SANS}`;
    ctx.fillText(`🔥 ${streak} day streak`, W / 2, H - 150);
  }
  ctx.fillStyle = muted;
  ctx.font = `500 34px ${SANS}`;
  ctx.fillText(appUrl().replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, H - 80);

  return canvas;
}

/** Share the PNG via the iOS share sheet ("Save Image" → Photos), else download it. */
export async function shareImage(canvas: HTMLCanvasElement, filename: string): Promise<ShareOutcome> {
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return 'failed';
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'shared';
}
