import { GRID_W, GRID_H, MIN_LINE_LENGTH, MAX_ACTIVE_CELLS, INITIAL_SHAPES, INITIAL_ORIGIN, } from './config.js';
import { key, rowOf, colOf, inGrid, pickRandom, NEIGHBORS_4 } from './util.js';
/**
 * モコモコ盤面のデータモデル。
 * 見た目には一切関与せず、座標と状態だけを持つ。
 */
export class Board {
    constructor() {
        /** 現在存在するモコモコセル */
        this.activeCells = new Set();
        /** 猫タイルが置かれているセル -> 色 */
        this.occupiedCells = new Map();
        /**
         * おじゃまの「ねぼすけ」がいるマス（エンドレスで、広がったマスにときどき出る）。
         * occupiedCells にも入っていて、ピースは置けない。列がそろうと起きて消える。
         * 色はダミーなので、ゲージ・キャラそろい・色の目標には数えない。
         */
        this.blockers = new Set();
        /** イベント「くろい雲」でふさがれたマス（これも occupiedCells に入っている。色はダミー） */
        this.darkCells = new Set();
        /** 拡張予定セル（アニメーション中のみ入る） */
        this.pendingExpansionCells = new Set();
    }
    /** ねぼすけ・くろい雲など、Cosmii ではないマス（ゲージ・そろい・色の目標に数えない） */
    isObstacle(k) {
        return this.blockers.has(k) || this.darkCells.has(k);
    }
    /* ---------------- 初期化 ---------------- */
    /** 用意された安全な形状から抽選して初期化する */
    reset(pattern) {
        this.activeCells.clear();
        this.occupiedCells.clear();
        this.blockers.clear();
        this.darkCells.clear();
        this.pendingExpansionCells.clear();
        const shape = pattern ?? pickRandom(INITIAL_SHAPES);
        shape.forEach((line, r) => {
            for (let c = 0; c < line.length; c++) {
                if (line[c] !== '#')
                    continue;
                const row = INITIAL_ORIGIN.row + r;
                const col = INITIAL_ORIGIN.col + c;
                if (inGrid(row, col))
                    this.activeCells.add(key(row, col));
            }
        });
    }
    /* ---------------- 状態の問い合わせ ---------------- */
    get activeCount() {
        return this.activeCells.size;
    }
    get isAtMaxArea() {
        return this.activeCells.size >= MAX_ACTIVE_CELLS;
    }
    isActive(k) {
        return this.activeCells.has(k);
    }
    /** モコモコが存在し、まだ猫が置かれていないセル */
    isFree(k) {
        return this.activeCells.has(k) && !this.occupiedCells.has(k);
    }
    freeCells() {
        const out = [];
        for (const k of this.activeCells)
            if (!this.occupiedCells.has(k))
                out.push(k);
        return out;
    }
    /* ---------------- 配置可能判定 ---------------- */
    /** ピースが (row,col) に置けるか。はみ出し・重なり・部分的なはみ出しをすべて弾く */
    canPlace(shape, row, col) {
        for (const [dr, dc] of shape.cells) {
            const r = row + dr;
            const c = col + dc;
            if (!inGrid(r, c))
                return false;
            if (!this.isFree(key(r, c)))
                return false;
        }
        return true;
    }
    /** 実際に埋まるセル一覧（判定はしない） */
    placementCells(shape, row, col) {
        return shape.cells.map(([dr, dc]) => key(row + dr, col + dc));
    }
    /** 盤面のどこかに置けるか */
    canPlaceAnywhere(shape) {
        return this.findPlacement(shape) !== null;
    }
    /** 置ける場所をひとつ返す（チュートリアルのお手本や詰み判定に使う） */
    findPlacement(shape) {
        for (let r = 0; r <= GRID_H - shape.h; r++) {
            for (let c = 0; c <= GRID_W - shape.w; c++) {
                if (this.canPlace(shape, r, c))
                    return { row: r, col: c };
            }
        }
        return null;
    }
    /** 置ける場所をすべて返す */
    allPlacements(shape) {
        const out = [];
        for (let r = 0; r <= GRID_H - shape.h; r++) {
            for (let c = 0; c <= GRID_W - shape.w; c++) {
                if (this.canPlace(shape, r, c))
                    out.push({ row: r, col: c });
            }
        }
        return out;
    }
    /* ---------------- 更新 ---------------- */
    place(shape, row, col, color) {
        const cells = this.placementCells(shape, row, col);
        for (const k of cells)
            this.occupiedCells.set(k, color);
        return cells;
    }
    clearCells(cells) {
        for (const k of cells) {
            this.occupiedCells.delete(k);
            this.blockers.delete(k);
            this.darkCells.delete(k);
        }
    }
    addCell(k) {
        if (this.activeCells.size >= MAX_ACTIVE_CELLS)
            return;
        this.activeCells.add(k);
    }
    /* ---------------- ライン判定 ---------------- */
    /** 行 r に存在する使用可能セル */
    rowCells(r) {
        const out = [];
        for (let c = 0; c < GRID_W; c++) {
            const k = key(r, c);
            if (this.activeCells.has(k))
                out.push(k);
        }
        return out;
    }
    /** 列 c に存在する使用可能セル */
    colCells(c) {
        const out = [];
        for (let r = 0; r < GRID_H; r++) {
            const k = key(r, c);
            if (this.activeCells.has(k))
                out.push(k);
        }
        return out;
    }
    /**
     * 完成しているラインを返す。
     * - 判定対象は「現在存在する使用可能セル」のみ
     * - 存在セルが MIN_LINE_LENGTH 未満の短いラインは対象外
     * - 色は混在していてよい
     */
    completedLines(extraFilled) {
        const filled = (k) => this.occupiedCells.has(k) || (extraFilled?.has(k) ?? false);
        const rows = [];
        const cols = [];
        const cells = new Set();
        for (let r = 0; r < GRID_H; r++) {
            const line = this.rowCells(r);
            if (line.length < MIN_LINE_LENGTH)
                continue;
            if (line.every(filled)) {
                rows.push(r);
                for (const k of line)
                    cells.add(k);
            }
        }
        for (let c = 0; c < GRID_W; c++) {
            const line = this.colCells(c);
            if (line.length < MIN_LINE_LENGTH)
                continue;
            if (line.every(filled)) {
                cols.push(c);
                for (const k of line)
                    cells.add(k);
            }
        }
        return { rows, cols, cells: [...cells] };
    }
    /* ---------------- 形状の解析 ---------------- */
    /** 使用可能セルの外接矩形 */
    bounds(extra) {
        let minR = GRID_H;
        let maxR = -1;
        let minC = GRID_W;
        let maxC = -1;
        const visit = (k) => {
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
        };
        for (const k of this.activeCells)
            visit(k);
        if (extra)
            for (const k of extra)
                visit(k);
        if (maxR < 0)
            return { minR: 0, maxR: 0, minC: 0, maxC: 0 };
        return { minR, maxR, minC, maxC };
    }
    /** 使用可能セルの重心（行, 列） */
    centroid() {
        let sr = 0;
        let sc = 0;
        for (const k of this.activeCells) {
            sr += rowOf(k);
            sc += colOf(k);
        }
        const n = this.activeCells.size || 1;
        return { row: sr / n, col: sc / n };
    }
    /** 4近傍のうち使用可能セルである数 */
    activeNeighborCount(k) {
        const r = rowOf(k);
        const c = colOf(k);
        let n = 0;
        for (const [dr, dc] of NEIGHBORS_4) {
            const nr = r + dr;
            const nc = c + dc;
            if (inGrid(nr, nc) && this.activeCells.has(key(nr, nc)))
                n++;
        }
        return n;
    }
    /** デバッグ/テスト用のスナップショット */
    snapshot() {
        return {
            active: [...this.activeCells],
            occupied: [...this.occupiedCells.entries()],
        };
    }
}
//# sourceMappingURL=board.js.map