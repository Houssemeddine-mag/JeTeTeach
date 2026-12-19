import { BoardNode } from '../types';

/** Board geometry shared by the layouts, the connectors and the course view. */
/** Ink colours a teacher uses to tell roles apart on the board. */
export const CARD_COLORS = ['blue', 'red', 'green', 'amber', 'violet'] as const;
export type CardColor = (typeof CARD_COLORS)[number];

export const CARD_W = 420;
export const COL_GAP = 60;
export const ROW_GAP = 150;
export const BOARD_LEFT = 80;
export const BOARD_TOP = 90;

type Sized = Pick<BoardNode, 'type' | 'title' | 'text' | 'bullets' | 'items' | 'steps' | 'mermaid' | 'options' | 'explanation' | 'meta'>;

/** Rough rendered height of a card, so cards are placed before they are drawn. Errs on the tall side. */
export function estimateHeight(n: Partial<Sized>): number {
  const lines = (chars: number, perLine: number) => Math.ceil(chars / perLine);
  let h = 64;
  if (n.title) h += lines(n.title.length, 24) * 34 + 10;
  if (n.text) h += lines(n.text.length, 54) * 24 + 8;
  for (const b of [...(n.bullets || []), ...(n.items || [])]) h += lines(b.length, 50) * 22 + 8;
  for (const s of n.steps || []) h += lines(s.title.length + (s.description || '').length, 50) * 22 + 10;
  if (n.mermaid) h += 240;
  if (n.options?.length) h += n.options.length * 46 + 12;
  if (n.explanation) h += lines(n.explanation.length, 54) * 24 + 10;
  if (n.meta) h += 40;
  return Math.round(h * 1.12) + 20;
}

/** Grid of cards, row heights taken from the tallest card in each row. Origin is the top-left board corner. */
export function gridLayout(sizes: number[], columns: number): { x: number; y: number }[] {
  const rowH: number[] = [];
  sizes.forEach((h, i) => {
    const r = Math.floor(i / columns);
    rowH[r] = Math.max(rowH[r] || 0, h);
  });
  const rowY: number[] = [];
  let y = BOARD_TOP;
  rowH.forEach((h, r) => { rowY[r] = y; y += h + ROW_GAP; });
  return sizes.map((_, i) => ({
    x: BOARD_LEFT + (i % columns) * (CARD_W + COL_GAP),
    y: rowY[Math.floor(i / columns)],
  }));
}

/**
 * Mind-map / roadmap layout. parents[i] is the index of the card that card i hangs from (-1 for a root).
 * Each depth is a row, each parent is centred over its children, and sibling branches never overlap.
 */
export function treeLayout(sizes: number[], parents: number[]): { x: number; y: number }[] {
  const n = sizes.length;
  const kids: number[][] = Array.from({ length: n }, () => []);
  const roots: number[] = [];
  const depth = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const p = parents[i];
    if (p >= 0) { kids[p].push(i); depth[i] = depth[p] + 1; } else roots.push(i);
  }
  const rowH: number[] = [];
  sizes.forEach((h, i) => { rowH[depth[i]] = Math.max(rowH[depth[i]] || 0, h); });
  const rowY: number[] = [];
  let y = BOARD_TOP;
  rowH.forEach((h, d) => { rowY[d] = y; y += h + ROW_GAP; });

  const span = new Array<number>(n).fill(CARD_W); // horizontal room a card's branch needs
  const kidsSpan = new Array<number>(n).fill(0);
  const measure = (i: number): number => {
    const parts = kids[i].map(measure);
    kidsSpan[i] = parts.reduce((s, w) => s + w, 0) + COL_GAP * Math.max(0, parts.length - 1);
    span[i] = Math.max(CARD_W, kidsSpan[i]);
    return span[i];
  };
  roots.forEach(measure);

  const pos = new Array<{ x: number; y: number }>(n);
  const place = (i: number, left: number) => {
    pos[i] = { x: left + (span[i] - CARD_W) / 2, y: rowY[depth[i]] };
    let cursor = left + (span[i] - kidsSpan[i]) / 2;
    for (const k of kids[i]) { place(k, cursor); cursor += span[k] + COL_GAP; }
  };
  let cursor = BOARD_LEFT;
  for (const r of roots) { place(r, cursor); cursor += span[r] + COL_GAP * 2; }
  return pos;
}

/** Shifts freshly made cards so they start below everything already on the board. */
export function placeBelow(fresh: BoardNode[], board: BoardNode[]): BoardNode[] {
  if (!fresh.length) return fresh;
  const top = board.length ? boardBottom(board) + ROW_GAP : BOARD_TOP;
  const dy = top - Math.min(...fresh.map((n) => n.y));
  return fresh.map((n) => ({ ...n, y: n.y + dy }));
}

export function boardBottom(board: BoardNode[]): number {
  return Math.max(BOARD_TOP, ...board.map((n) => n.y + estimateHeight(n)));
}
