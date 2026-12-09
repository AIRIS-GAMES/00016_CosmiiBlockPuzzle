import { GRID_W, GRID_H, MAX_ACTIVE_CELLS, MIN_LINE_LENGTH } from './config.js';
import { key, rowOf, colOf, inGrid, NEIGHBORS_4, NEIGHBORS_8 } from './util.js';
/** 追加位置の評価重み（優先度の高い順） */
const W = {
    nearOccupied: 5.0,
    outsideClearedLine: 4.0,
    nearCentroid: 3.0,
    createsNewLine: 2.5,
    roundSilhouette: 2.0,
    /** 複数追加するときに隣り合わせるためのボーナス */
    adjacentToPicked: 6.0,
    /** 縦横比が崩れることへのペナルティ */
    aspectPenalty: 4.0,
};
/** 追加後に許容する外接矩形の縦横比の上限 */
const MAX_ASPECT = 2.2;
/* ---------------- 補助 ---------------- */
function activeNeighbors(active, k, dirs = NEIGHBORS_4) {
    const r = rowOf(k);
    const c = colOf(k);
    let n = 0;
    for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (inGrid(nr, nc) && active.has(key(nr, nc)))
            n++;
    }
    return n;
}
function boundsOf(active) {
    let minR = GRID_H;
    let maxR = -1;
    let minC = GRID_W;
    let maxC = -1;
    for (const k of active) {
        const r = rowOf(k);
        const c = colOf(k);
        if (r < minR)
            minR = r;
        if (r > maxR)
            maxR = r;
        if (c < minC)
            minC = c;
        if (c > maxC)
            maxC = c;
    }
    if (maxR < 0)
        return { w: 0, h: 0 };
    return { w: maxC - minC + 1, h: maxR - minR + 1 };
}
const aspectOf = (w, h) => (h === 0 ? 1 : Math.max(w / h, h / w));
/** 行/列に存在する使用可能セル数 */
function lineLength(active, index, vertical) {
    let n = 0;
    const limit = vertical ? GRID_H : GRID_W;
    for (let i = 0; i < limit; i++) {
        const k = vertical ? key(i, index) : key(index, i);
        if (active.has(k))
            n++;
    }
    return n;
}
/**
 * 候補セルを追加すると、既存の非モコモコセルが完全に囲まれた「穴」になるか。
 * 穴ができる位置は配置不能な空間を生むので除外する。
 */
function createsEnclosedHole(active, candidate) {
    const probe = new Set(active);
    probe.add(candidate);
    const r = rowOf(candidate);
    const c = colOf(candidate);
    for (const [dr, dc] of NEIGHBORS_4) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inGrid(nr, nc))
            continue;
        const nk = key(nr, nc);
        if (probe.has(nk))
            continue;
        // この空きセルが四方をモコモコ（または盤外）に囲まれるなら穴
        let enclosed = true;
        for (const [dr2, dc2] of NEIGHBORS_4) {
            const mr = nr + dr2;
            const mc = nc + dc2;
            if (!inGrid(mr, mc))
                continue; // 盤外は壁扱い
            if (!probe.has(key(mr, mc))) {
                enclosed = false;
                break;
            }
        }
        if (enclosed)
            return true;
    }
    return false;
}
/**
 * 細長い1マス幅の通路を伸ばす位置か。
 * 直交する隣接が1つだけ、かつ斜めを含めても2つ以下なら「ひげ」とみなす。
 */
function isThinTendril(active, candidate) {
    const ortho = activeNeighbors(active, candidate, NEIGHBORS_4);
    const all = activeNeighbors(active, candidate, NEIGHBORS_8);
    return ortho <= 1 && all <= 2;
}
/* ---------------- 候補の列挙 ---------------- */
/** 現在のモコモコに上下左右で隣接する、追加可能なセルを列挙する */
export function expansionCandidates(active) {
    const seen = new Set();
    const out = [];
    for (const k of active) {
        const r = rowOf(k);
        const c = colOf(k);
        for (const [dr, dc] of NEIGHBORS_4) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inGrid(nr, nc))
                continue;
            const nk = key(nr, nc);
            if (active.has(nk) || seen.has(nk))
                continue;
            seen.add(nk);
            out.push(nk);
        }
    }
    return out;
}
/** 候補が満たすべき制約 */
function isValidCandidate(active, candidate) {
    // 盤外・既存セルは候補に入らない（列挙時に除外済み）
    if (createsEnclosedHole(active, candidate))
        return false;
    if (isThinTendril(active, candidate))
        return false;
    const probe = new Set(active);
    probe.add(candidate);
    const b = boundsOf(probe);
    if (b.w > GRID_W || b.h > GRID_H)
        return false;
    if (aspectOf(b.w, b.h) > MAX_ASPECT)
        return false;
    return true;
}
/* ---------------- 評価 ---------------- */
function evaluate(board, active, candidate, ctx, picked, centroid, baseAspect) {
    const r = rowOf(candidate);
    const c = colOf(candidate);
    let score = 0;
    // 1. 現在置かれている猫の近く
    let minDist = 99;
    for (const k of board.occupiedCells.keys()) {
        const d = Math.abs(rowOf(k) - r) + Math.abs(colOf(k) - c);
        if (d < minDist)
            minDist = d;
    }
    if (minDist < 99)
        score += W.nearOccupied * (1 - Math.min(minDist, 8) / 8);
    // 2. 完成ラインの外側（消えたラインを延長する位置）
    if (ctx.clearedRows.includes(r) || ctx.clearedCols.includes(c)) {
        score += W.outsideClearedLine;
    }
    // 3. モコモコ全体の重心から近い位置
    const dc = Math.hypot(r - centroid.row, c - centroid.col);
    score += W.nearCentroid * (1 - Math.min(dc, 8) / 8);
    // 4. 縦横どちらかに新しいライン（3マス以上）を作れる位置
    const rowLen = lineLength(active, r, false);
    const colLen = lineLength(active, c, true);
    if (rowLen + 1 === MIN_LINE_LENGTH || colLen + 1 === MIN_LINE_LENGTH) {
        score += W.createsNewLine;
    }
    // 5. シルエットが自然に丸くなる位置（周囲が埋まっているほど良い）
    score += W.roundSilhouette * (activeNeighbors(active, candidate, NEIGHBORS_8) / 8);
    // 複数追加時はなるべく隣り合わせる
    if (picked.size > 0) {
        for (const [dr, dcc] of NEIGHBORS_4) {
            if (picked.has(key(r + dr, c + dcc))) {
                score += W.adjacentToPicked;
                break;
            }
        }
    }
    // 一方向に偏らないよう、縦横比が悪化する位置を減点
    const probe = new Set(active);
    probe.add(candidate);
    const b = boundsOf(probe);
    const newAspect = aspectOf(b.w, b.h);
    if (newAspect > baseAspect)
        score -= W.aspectPenalty * (newAspect - baseAspect);
    return score;
}
/* ---------------- 選定 ---------------- */
/**
 * 拡張するセルを count 個選ぶ。
 * 上限に達している場合や候補が尽きた場合は、選べた分だけ返す。
 */
export function pickExpansionCells(board, count, ctx) {
    const picked = [];
    if (count <= 0)
        return picked;
    const active = new Set(board.activeCells);
    const pickedSet = new Set();
    const centroid = board.centroid();
    for (let i = 0; i < count; i++) {
        if (active.size >= MAX_ACTIVE_CELLS)
            break;
        const base = boundsOf(active);
        const baseAspect = aspectOf(base.w, base.h);
        let candidates = expansionCandidates(active).filter((k) => isValidCandidate(active, k));
        if (candidates.length === 0) {
            // 制約が厳しすぎて候補が無い場合は、穴を作らないことだけを条件に緩める
            candidates = expansionCandidates(active).filter((k) => !createsEnclosedHole(active, k));
        }
        if (candidates.length === 0)
            break;
        let best = null;
        let bestScore = -Infinity;
        for (const k of candidates) {
            const s = evaluate(board, active, k, ctx, pickedSet, centroid, baseAspect);
            if (s > bestScore) {
                bestScore = s;
                best = k;
            }
        }
        if (best === null)
            break;
        picked.push(best);
        pickedSet.add(best);
        active.add(best);
    }
    return picked;
}
/**
 * 能力「ひろがれ」用：雲のふちから、ランダムに count マス選ぶ。
 * 穴があかない・形がくずれない場所の中から選ぶのは、ふつうの拡張と同じ。
 */
export function pickRandomExpansionCells(board, count, rand = Math.random) {
    const picked = [];
    const active = new Set(board.activeCells);
    for (let i = 0; i < count; i++) {
        if (active.size >= MAX_ACTIVE_CELLS)
            break;
        let candidates = expansionCandidates(active).filter((k) => isValidCandidate(active, k));
        if (candidates.length === 0)
            candidates = expansionCandidates(active).filter((k) => !createsEnclosedHole(active, k));
        if (candidates.length === 0)
            break;
        const k = candidates[Math.floor(rand() * candidates.length)];
        if (k === undefined)
            break;
        picked.push(k);
        active.add(k);
    }
    return picked;
}
//# sourceMappingURL=expansion.js.map