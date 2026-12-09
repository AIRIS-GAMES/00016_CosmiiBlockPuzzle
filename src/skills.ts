/* ==========================================================
   キャラの能力（ゲージ式）
   ・その色の Cosmii を消すほど、そのキャラのゲージがたまる
   ・満タンでアイコンが光り、タップすると能力が出る
   ・ばくはつは、そのあと盤面をタップして場所を選ぶ
   盤面を読むだけの関数と定数をここにまとめ、game.ts から使う。
   ========================================================== */

import type { Board } from './board.js';
import { COLORS, GRID_W, GRID_H, type ColorName } from './config.js';
import type { CellKey } from './types.js';

/** ゲージ満タンに必要な、その色の Cosmii を消した数（はじめ） */
export const GAUGE_MAX = 10;
/** エンドレスでは、使うたびに次に必要な数がふえる（使いすぎで終わらなくならないように） */
export const GAUGE_STEP = 5;
export const GAUGE_NEED_MAX = 40;

/** 能力で消したマス1つぶんの得点 */
export const SKILL_CELL_POINTS = 20;

/** ひろがれ（ジトメ）：広がるマス数（この中からランダムに1つ。1マスか2マス） */
export const SPROUT_MIN = 1;
export const SPROUT_MAX = 2;

/** ばくはつ（アカマル）：消す正方形の一辺 */
export const BLAST_SIZE = 2;

/** 前の版の「ほめほめ」の倍率（中断データの読み戻しのためだけに残す） */
export const HEART_MULT = 3;

export type SkillKind = 'aim' | 'instant';

export interface SkillDef {
  /** 能力の名前（ボタン・お知らせで出す） */
  name: string;
  /** ひとことの説明 */
  text: string;
  /** ボタンにつける、効果のしるし（例 3×3） */
  badge: string;
  /** aim: 場所を選んでから出る / instant: すぐ出る */
  kind: SkillKind;
  /** ピンチ（置けない）を助けられるか */
  rescue: boolean;
}

export const SKILL_DEFS: Readonly<Record<ColorName, SkillDef>> = {
  red: { name: 'ばくはつ', text: 'えらんだ場所の2×2を消す', badge: '2×2', kind: 'aim', rescue: true },
  blue: { name: 'ひろがれ', text: `雲がランダムに${SPROUT_MIN}〜${SPROUT_MAX}マス広がる`, badge: `+${SPROUT_MIN}〜${SPROUT_MAX}`, kind: 'instant', rescue: true },
  green: { name: 'いれかえ', text: '手持ちのピース3つを、ランダムに入れかえる', badge: 'チェンジ', kind: 'instant', rescue: true },
  purpule: { name: 'へんしん', text: '手持ちのピースがぜんぶ1〜2マスになる', badge: 'ミニ', kind: 'instant', rescue: true },
  pink: { name: 'ももいろ', text: '盤面のCosmiiを、ぜんぶピンクに変える', badge: 'ピンク', kind: 'instant', rescue: false },
};

export type Gauges = Record<ColorName, number>;

export function emptyGauges(): Gauges {
  return { pink: 0, blue: 0, green: 0, red: 0, purpule: 0 };
}

/** 保存データから読み戻す（壊れた値は0） */
export function normalizeGauges(raw: unknown): Gauges {
  const g = emptyGauges();
  if (raw && typeof raw === 'object') {
    for (const c of COLORS) {
      const v = Number((raw as Record<string, unknown>)[c]);
      g[c] = Number.isFinite(v) ? Math.max(0, Math.min(GAUGE_NEED_MAX, Math.round(v))) : 0;
    }
  }
  return g;
}

/** 消した Cosmii の色ぶんゲージをためる。新しく満タンになった色を返す */
export function feedGauges(g: Gauges, colors: readonly ColorName[], need?: Gauges): ColorName[] {
  const filled: ColorName[] = [];
  for (const c of colors) {
    const max = need?.[c] ?? GAUGE_MAX;
    if (g[c] >= max) continue;
    g[c] += 1;
    if (g[c] >= max && !filled.includes(c)) filled.push(c);
  }
  return filled;
}

export const isReady = (g: Gauges, c: ColorName, need?: Gauges): boolean => g[c] >= (need?.[c] ?? GAUGE_MAX);

/** 満タンに必要な数の、はじめの値 */
export function freshNeed(): Gauges {
  return { pink: GAUGE_MAX, blue: GAUGE_MAX, green: GAUGE_MAX, red: GAUGE_MAX, purpule: GAUGE_MAX };
}

/**
 * ばくはつの 2×2 の左上。えらんだマスを左上にし、盤のはしでは内側へずらす。
 * 右か下が雲の外なら、反対がわへずらして、なるべく4マスとも雲の中に入るようにする。
 */
function blastOrigin(board: Board, row: number, col: number): { r0: number; c0: number } {
  let r0 = Math.min(row, GRID_H - BLAST_SIZE);
  let c0 = Math.min(col, GRID_W - BLAST_SIZE);
  if (!board.activeCells.has(row * GRID_W + col + 1) && col > 0) c0 = Math.min(c0, col - 1);
  if (!board.activeCells.has((row + 1) * GRID_W + col) && row > 0) r0 = Math.min(r0, row - 1);
  return { r0: Math.max(0, r0), c0: Math.max(0, c0) };
}

function blastSquare(board: Board, row: number, col: number): CellKey[] {
  const { r0, c0 } = blastOrigin(board, row, col);
  const out: CellKey[] = [];
  for (let r = r0; r < r0 + BLAST_SIZE; r++) {
    for (let c = c0; c < c0 + BLAST_SIZE; c++) out.push(r * GRID_W + c);
  }
  return out;
}

/** ばくはつ：えらんだ場所の 2×2 にある、置かれたマス */
export function blastCells(board: Board, row: number, col: number): CellKey[] {
  return blastSquare(board, row, col).filter((k) => board.occupiedCells.has(k));
}

/** ねらう場所として表示するマス（空いているマスも含めて範囲を見せる） */
export function aimArea(board: Board, _color: ColorName, row: number, col: number): CellKey[] {
  return blastSquare(board, row, col).filter((k) => board.activeCells.has(k));
}
