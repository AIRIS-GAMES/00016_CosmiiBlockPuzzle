/* ==========================================================
   追加ルール（キャラ揃え・フィーバー・コンボガード・雲のごほうび）
   キャラの能力（ゲージ式）は skills.ts
   盤面を読むだけの関数と定数をここにまとめ、game.ts から使う。
   ========================================================== */

import type { Board } from './board.js';
import type { ColorName } from './config.js';
import { GRID_W } from './config.js';
import type { CellKey, LineResult } from './types.js';

/* ---------------- キャラ ---------------- */

/** 色 → キャラ名（AIRIS GAMES 公式のキャラクター紹介より） */
export const CHARA_NAME: Readonly<Record<ColorName, string>> = {
  green: 'フタバ',
  red: 'アカマル',
  blue: 'ジトメ',
  purpule: 'ビデル',
  pink: 'モモ',
};

/* ---------------- キャラ揃え ---------------- */

/** 1列ぜんぶが同じキャラなら、その列の得点をこの倍率にする */
export const SAME_LINE_MULT = 2;

/** 揃った列それぞれのセル */
export function lineCells(board: Board, lines: LineResult): CellKey[][] {
  const out: CellKey[][] = [];
  const active = [...board.activeCells];
  for (const r of lines.rows) out.push(active.filter((k) => Math.floor(k / GRID_W) === r));
  for (const c of lines.cols) out.push(active.filter((k) => k % GRID_W === c));
  return out;
}

/** 列がぜんぶ同じキャラならその色、違えば null */
export function uniformColor(board: Board, cells: readonly CellKey[]): ColorName | null {
  let color: ColorName | null = null;
  for (const k of cells) {
    const c = board.occupiedCells.get(k);
    if (!c || board.isObstacle(k)) return null;
    if (color === null) color = c;
    else if (color !== c) return null;
  }
  return color;
}

/* ---------------- シャッフル ---------------- */

/** シャッフルを持てる数の上限 */
export const SHUFFLE_MAX = 2;

/* ---------------- フィーバー・コンボガード ---------------- */

/** フィーバー中はすべての得点がこの倍率。コンボも切れない */
export const FEVER_SCORE_MULT = 2;
/** 揃わない手を打ってもコンボを守れる回数の上限 */
export const COMBO_GUARD_MAX = 2;

/* ---------------- 雲のごほうび ---------------- */

export interface AreaMilestone {
  cells: number;
  level: number;
  coins: number;
  shuffle: number;
}

/** モコモコがこの広さに届くたびにごほうび */
export const AREA_MILESTONES: readonly AreaMilestone[] = [
  { cells: 30, level: 2, coins: 5, shuffle: 0 },
  { cells: 45, level: 3, coins: 15, shuffle: 0 },
  { cells: 60, level: 4, coins: 15, shuffle: 0 },
  { cells: 75, level: 5, coins: 30, shuffle: 0 },
];

/** いまの広さで新しく届いたごほうび（reached は届き済みの数） */
export function newMilestones(activeCount: number, reached: number): AreaMilestone[] {
  return AREA_MILESTONES.slice(reached).filter((m) => activeCount >= m.cells);
}
