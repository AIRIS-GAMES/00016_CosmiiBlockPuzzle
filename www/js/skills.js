/* ==========================================================
   キャラの能力（ゲージ式）
   ・その色の Cosmii を消すほど、そのキャラのゲージがたまる
   ・満タンでアイコンが光り、タップすると能力が出る
   ・ばくはつは、そのあと盤面をタップして場所を選ぶ
   盤面を読むだけの関数と定数をここにまとめ、game.ts から使う。
   ========================================================== */
import { COLORS, GRID_W, GRID_H } from './config.js';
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
export const SKILL_DEFS = {
    red: { name: 'ばくはつ', text: 'えらんだマスのまわり3×3を消す', badge: '3×3', kind: 'aim', rescue: true },
    blue: { name: 'ほめほめ', text: `次に消した列の点が${HEART_MULT}倍`, badge: `×${HEART_MULT}`, kind: 'instant', rescue: false },
    green: { name: 'にょきにょき', text: `雲がすぐ${SPROUT_CELLS}マス広がる`, badge: `+${SPROUT_CELLS}`, kind: 'instant', rescue: true },
    purpule: { name: 'へんしん', text: '手持ちのピースがぜんぶ1〜2マスになる', badge: 'ミニ', kind: 'instant', rescue: true },
    pink: { name: 'ぽんっ', text: '1マスのピースを1こ出す', badge: '1マス', kind: 'instant', rescue: true },
};
export function emptyGauges() {
    return { pink: 0, blue: 0, green: 0, red: 0, purpule: 0 };
}
/** 保存データから読み戻す（壊れた値は0） */
export function normalizeGauges(raw) {
    const g = emptyGauges();
    if (raw && typeof raw === 'object') {
        for (const c of COLORS) {
            const v = Number(raw[c]);
            g[c] = Number.isFinite(v) ? Math.max(0, Math.min(GAUGE_NEED_MAX, Math.round(v))) : 0;
        }
    }
    return g;
}
/** 消した Cosmii の色ぶんゲージをためる。新しく満タンになった色を返す */
export function feedGauges(g, colors, need) {
    const filled = [];
    for (const c of colors) {
        const max = need?.[c] ?? GAUGE_MAX;
        if (g[c] >= max)
            continue;
        g[c] += 1;
        if (g[c] >= max && !filled.includes(c))
            filled.push(c);
    }
    return filled;
}
export const isReady = (g, c, need) => g[c] >= (need?.[c] ?? GAUGE_MAX);
/** 満タンに必要な数の、はじめの値 */
export function freshNeed() {
    return { pink: GAUGE_MAX, blue: GAUGE_MAX, green: GAUGE_MAX, red: GAUGE_MAX, purpule: GAUGE_MAX };
}
/** ばくはつ：(row,col) のまわり3×3 にある、置かれたマス */
export function blastCells(board, row, col) {
    const out = [];
    for (let r = row - 1; r <= row + 1; r++) {
        for (let c = col - 1; c <= col + 1; c++) {
            if (r < 0 || r >= GRID_H || c < 0 || c >= GRID_W)
                continue;
            const k = r * GRID_W + c;
            if (board.occupiedCells.has(k))
                out.push(k);
        }
    }
    return out;
}
/** ねらう場所として表示するマス（空いているマスも含めて範囲を見せる） */
export function aimArea(board, _color, row, col) {
    const out = [];
    for (const k of board.activeCells) {
        const r = Math.floor(k / GRID_W);
        const c = k % GRID_W;
        if (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1)
            out.push(k);
    }
    return out;
}
//# sourceMappingURL=skills.js.map