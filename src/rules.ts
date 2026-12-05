/* ==========================================================
   追加ルール（キャラ揃え・キャラスキル・フィーバー・コンボガード・雲のごほうび）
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
    if (!c) return null;
    if (color === null) color = c;
    else if (color !== c) return null;
  }
  return color;
}

/* ---------------- キャラスキル ---------------- */

/**
 * 列の半分以上を占めるキャラが、その列を消したときに能力を出す。
 * 1手で同じ能力は1回まで。
 */
export function skillColors(board: Board, lines: readonly (readonly CellKey[])[]): ColorName[] {
  const out = new Set<ColorName>();
  for (const cells of lines) {
    const count = new Map<ColorName, number>();
    for (const k of cells) {
      const c = board.occupiedCells.get(k);
      if (c) count.set(c, (count.get(c) ?? 0) + 1);
    }
    for (const [c, n] of count) {
      if (n * 2 >= cells.length) out.add(c);
    }
  }
  return [...out];
}

export interface SkillInfo {
  /** 能力の名前（演出で出す） */
  title: string;
  /** あそびかた・きろくで出す説明 */
  text: string;
}

export const SKILLS: Readonly<Record<ColorName, SkillInfo>> = {
  red: { title: 'アカマルのいたずら', text: 'となりのCosmiiも2つまでいっしょに消える' },
  green: { title: 'フタバのマイペース', text: 'コンボのガードが1つふえる（最大2）' },
  blue: { title: 'ジトメのそなえ', text: 'シャッフルが1回ふえる（最大2）' },
  purpule: { title: 'ビデルのすりかえ', text: '手持ちのいちばん大きいピースが1マスになる' },
  pink: { title: 'モモのおこづかい', text: 'このプレイのコインが+2' },
};

/** アカマル：消える列にとなり合う、置かれたセルを最大 n 個 */
export function neighborsToClear(board: Board, targets: readonly CellKey[], n: number): CellKey[] {
  const target = new Set(targets);
  const picked: CellKey[] = [];
  for (const k of targets) {
    const r = Math.floor(k / GRID_W);
    const c = k % GRID_W;
    const around: CellKey[] = [];
    if (r > 0) around.push(k - GRID_W);
    around.push(k + GRID_W);
    if (c > 0) around.push(k - 1);
    if (c < GRID_W - 1) around.push(k + 1);
    for (const m of around) {
      if (picked.length >= n) return picked;
      if (target.has(m) || picked.includes(m)) continue;
      if (board.occupiedCells.has(m)) picked.push(m);
    }
  }
  return picked;
}

export const AKAMARU_EXTRA = 2;
export const AKAMARU_POINTS = 30;
export const MOMO_COINS = 2;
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
  { cells: 45, level: 3, coins: 10, shuffle: 1 },
  { cells: 60, level: 4, coins: 15, shuffle: 0 },
  { cells: 75, level: 5, coins: 20, shuffle: 1 },
];

/** いまの広さで新しく届いたごほうび（reached は届き済みの数） */
export function newMilestones(activeCount: number, reached: number): AreaMilestone[] {
  return AREA_MILESTONES.slice(reached).filter((m) => activeCount >= m.cells);
}
