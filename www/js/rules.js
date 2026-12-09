/* ==========================================================
   追加ルール（キャラ揃え・フィーバー・コンボガード・雲のごほうび）
   キャラの能力（ゲージ式）は skills.ts
   盤面を読むだけの関数と定数をここにまとめ、game.ts から使う。
   ========================================================== */
import { GRID_W } from './config.js';
/* ---------------- キャラ ---------------- */
/** 色 → キャラ名（AIRIS GAMES 公式のキャラクター紹介より） */
export const CHARA_NAME = {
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
export function lineCells(board, lines) {
    const out = [];
    const active = [...board.activeCells];
    for (const r of lines.rows)
        out.push(active.filter((k) => Math.floor(k / GRID_W) === r));
    for (const c of lines.cols)
        out.push(active.filter((k) => k % GRID_W === c));
    return out;
}
/** 列がぜんぶ同じキャラならその色、違えば null */
export function uniformColor(board, cells) {
    let color = null;
    for (const k of cells) {
        const c = board.occupiedCells.get(k);
        if (!c || board.isObstacle(k))
            return null;
        if (color === null)
            color = c;
        else if (color !== c)
            return null;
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
/** モコモコがこの広さに届くたびにごほうび */
export const AREA_MILESTONES = [
    { cells: 30, level: 2, coins: 5, shuffle: 0 },
    { cells: 45, level: 3, coins: 15, shuffle: 0 },
    { cells: 60, level: 4, coins: 15, shuffle: 0 },
    { cells: 75, level: 5, coins: 30, shuffle: 0 },
];
/** いまの広さで新しく届いたごほうび（reached は届き済みの数） */
export function newMilestones(activeCount, reached) {
    return AREA_MILESTONES.slice(reached).filter((m) => activeCount >= m.cells);
}
//# sourceMappingURL=rules.js.map