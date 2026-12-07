import { GRID_W, GRID_H } from './config.js';
import type { CellKey } from './types.js';

/* ---------------- セル座標エンコード ---------------- */

export const key = (row: number, col: number): CellKey => row * GRID_W + col;
export const rowOf = (k: CellKey): number => Math.floor(k / GRID_W);
export const colOf = (k: CellKey): number => k % GRID_W;

export const inGrid = (row: number, col: number): boolean =>
  row >= 0 && row < GRID_H && col >= 0 && col < GRID_W;

/** 上下左右の4近傍 */
export const NEIGHBORS_4: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/** 斜めを含む8近傍 */
export const NEIGHBORS_8: readonly (readonly [number, number])[] = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

/* ---------------- 汎用 ---------------- */

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

/* ---------------- 乱数 ----------------
   ゲームの進行に関わる乱数（ピース・最初の盤面）はここを通す。
   デイリーチャレンジでは日付から作った乱数に差し替え、全員が同じ並びで始める。
   演出の乱数（泡の飛び方など）は Math.random のままでよい。 */

let rng: () => number = Math.random;

/** ゲーム進行用の 0 以上 1 未満の乱数 */
export const random = (): number => rng();

/** 乱数の出どころを差し替える（null で Math.random に戻す） */
export function setRng(fn: (() => number) | null): void {
  rng = fn ?? Math.random;
}

/** 状態を保存・復元できる小さな乱数（mulberry32） */
export class SeededRandom {
  constructor(public state: number) {}
  next = (): number => {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** 文字列（日付など）から種を作る */
  static fromText(text: string): SeededRandom {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return new SeededRandom(h | 0);
  }
}

export const randInt = (n: number): number => Math.floor(random() * n);

export function pickRandom<T>(list: readonly T[]): T {
  const v = list[randInt(list.length)];
  if (v === undefined) throw new Error('pickRandom: 空の配列');
  return v;
}

/** 重み付き抽選 */
export function pickWeighted<T>(list: readonly T[], weightOf: (item: T) => number): T {
  let total = 0;
  for (const item of list) total += Math.max(0, weightOf(item));
  if (total <= 0) return pickRandom(list);
  let t = random() * total;
  for (const item of list) {
    t -= Math.max(0, weightOf(item));
    if (t <= 0) return item;
  }
  return pickRandom(list);
}

/** 演出の待ち時間の倍率（テストで速く回すときだけ小さくする） */
let waitScale = 1;
export function setWaitScale(n: number): void {
  waitScale = Math.max(0, n);
}
export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms * waitScale));

/** 連結成分のサイズを数える（4近傍） */
export function componentSizes(cells: ReadonlySet<CellKey>): number[] {
  const seen = new Set<CellKey>();
  const sizes: number[] = [];
  for (const start of cells) {
    if (seen.has(start)) continue;
    let size = 0;
    const stack: CellKey[] = [start];
    seen.add(start);
    while (stack.length > 0) {
      const k = stack.pop() as CellKey;
      size++;
      const r = rowOf(k);
      const c = colOf(k);
      for (const [dr, dc] of NEIGHBORS_4) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inGrid(nr, nc)) continue;
        const nk = key(nr, nc);
        if (cells.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    sizes.push(size);
  }
  return sizes;
}

/** すべてのセルが4近傍でつながっているか */
export function isConnected(cells: ReadonlySet<CellKey>): boolean {
  if (cells.size === 0) return true;
  const sizes = componentSizes(cells);
  return sizes.length === 1;
}
