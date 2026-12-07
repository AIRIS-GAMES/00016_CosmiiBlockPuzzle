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

/** にょきにょき：広がるマス数 */
export const SPROUT_CELLS = 3;

/** ほめほめ（ジトメ）：次に消した列の得点倍率 */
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
  red: { name: 'ばくはつ', text: 'えらんだマスのまわり3×3を消す', badge: '3×3', kind: 'aim', rescue: true },
  blue: { name: 'ほめほめ', text: `次に消した列の点が${HEART_MULT}倍`, badge: `×${HEART_MULT}`, kind: 'instant', rescue: false },
  green: { name: 'にょきにょき', text: `雲がすぐ${SPROUT_CELLS}マス広がる`, badge: `+${SPROUT_CELLS}`, kind: 'instant', rescue: true },
  purpule: { name: 'へんしん', text: '手持ちのピースがぜんぶ1〜2マスになる', badge: 'ミニ', kind: 'instant', rescue: true },
  pink: { name: 'ぽんっ', text: '1マスのピースを1こ出す', badge: '1マス', kind: 'instant', rescue: true },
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

/** ばくはつ：(row,col) のまわり3×3 にある、置かれたマス */
export function blastCells(board: Board, row: number, col: number): CellKey[] {
  const out: CellKey[] = [];
  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      if (r < 0 || r >= GRID_H || c < 0 || c >= GRID_W) continue;
      const k = r * GRID_W + c;
      if (board.occupiedCells.has(k)) out.push(k);
    }
  }
  return out;
}

/** ねらう場所として表示するマス（空いているマスも含めて範囲を見せる） */
export function aimArea(board: Board, _color: ColorName, row: number, col: number): CellKey[] {
  const out: CellKey[] = [];
  for (const k of board.activeCells) {
    const r = Math.floor(k / GRID_W);
    const c = k % GRID_W;
    if (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1) out.push(k);
  }
  return out;
}
