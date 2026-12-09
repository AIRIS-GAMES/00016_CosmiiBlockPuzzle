import {
  GRID_W,
  GRID_H,
  MIN_LINE_LENGTH,
  MAX_ACTIVE_CELLS,
  INITIAL_SHAPES,
  INITIAL_ORIGIN,
  type ColorName,
} from './config.js';
import { key, rowOf, colOf, inGrid, pickRandom, NEIGHBORS_4 } from './util.js';
import type { Bounds, CellKey, LineResult, PieceShape, Placement } from './types.js';

/**
 * モコモコ盤面のデータモデル。
 * 見た目には一切関与せず、座標と状態だけを持つ。
 */
export class Board {
  /** 現在存在するモコモコセル */
  readonly activeCells = new Set<CellKey>();
  /** 猫タイルが置かれているセル -> 色 */
  readonly occupiedCells = new Map<CellKey, ColorName>();
  /**
   * おじゃまの「ねぼすけ」がいるマス（エンドレスで、広がったマスにときどき出る）。
   * occupiedCells にも入っていて、ピースは置けない。列がそろうと起きて消える。
   * 色はダミーなので、ゲージ・キャラそろい・色の目標には数えない。
   */
  readonly blockers = new Set<CellKey>();
  /** イベント「くろい雲」でふさがれたマス（これも occupiedCells に入っている。色はダミー） */
  readonly darkCells = new Set<CellKey>();

  /** ねぼすけ・くろい雲など、Cosmii ではないマス（ゲージ・そろい・色の目標に数えない） */
  isObstacle(k: CellKey): boolean {
    return this.blockers.has(k) || this.darkCells.has(k);
  }
  /** 拡張予定セル（アニメーション中のみ入る） */
  readonly pendingExpansionCells = new Set<CellKey>();

  /* ---------------- 初期化 ---------------- */

  /** 用意された安全な形状から抽選して初期化する */
  reset(pattern?: readonly string[]): void {
    this.activeCells.clear();
    this.occupiedCells.clear();
    this.blockers.clear();
    this.darkCells.clear();
    this.pendingExpansionCells.clear();

    const shape = pattern ?? pickRandom(INITIAL_SHAPES);
    shape.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) {
        if (line[c] !== '#') continue;
        const row = INITIAL_ORIGIN.row + r;
        const col = INITIAL_ORIGIN.col + c;
        if (inGrid(row, col)) this.activeCells.add(key(row, col));
      }
    });
  }

  /* ---------------- 状態の問い合わせ ---------------- */

  get activeCount(): number {
    return this.activeCells.size;
  }

  get isAtMaxArea(): boolean {
    return this.activeCells.size >= MAX_ACTIVE_CELLS;
  }

  isActive(k: CellKey): boolean {
    return this.activeCells.has(k);
  }

  /** モコモコが存在し、まだ猫が置かれていないセル */
  isFree(k: CellKey): boolean {
    return this.activeCells.has(k) && !this.occupiedCells.has(k);
  }

  freeCells(): CellKey[] {
    const out: CellKey[] = [];
    for (const k of this.activeCells) if (!this.occupiedCells.has(k)) out.push(k);
    return out;
  }

  /* ---------------- 配置可能判定 ---------------- */

  /** ピースが (row,col) に置けるか。はみ出し・重なり・部分的なはみ出しをすべて弾く */
  canPlace(shape: PieceShape, row: number, col: number): boolean {
    for (const [dr, dc] of shape.cells) {
      const r = row + dr;
      const c = col + dc;
      if (!inGrid(r, c)) return false;
      if (!this.isFree(key(r, c))) return false;
    }
    return true;
  }

  /** 実際に埋まるセル一覧（判定はしない） */
  placementCells(shape: PieceShape, row: number, col: number): CellKey[] {
    return shape.cells.map(([dr, dc]) => key(row + dr, col + dc));
  }

  /** 盤面のどこかに置けるか */
  canPlaceAnywhere(shape: PieceShape): boolean {
    return this.findPlacement(shape) !== null;
  }

  /** 置ける場所をひとつ返す（チュートリアルのお手本や詰み判定に使う） */
  findPlacement(shape: PieceShape): Placement | null {
    for (let r = 0; r <= GRID_H - shape.h; r++) {
      for (let c = 0; c <= GRID_W - shape.w; c++) {
        if (this.canPlace(shape, r, c)) return { row: r, col: c };
      }
    }
    return null;
  }

  /** 置ける場所をすべて返す */
  allPlacements(shape: PieceShape): Placement[] {
    const out: Placement[] = [];
    for (let r = 0; r <= GRID_H - shape.h; r++) {
      for (let c = 0; c <= GRID_W - shape.w; c++) {
        if (this.canPlace(shape, r, c)) out.push({ row: r, col: c });
      }
    }
    return out;
  }

  /* ---------------- 更新 ---------------- */

  place(shape: PieceShape, row: number, col: number, color: ColorName): CellKey[] {
    const cells = this.placementCells(shape, row, col);
    for (const k of cells) this.occupiedCells.set(k, color);
    return cells;
  }

  clearCells(cells: Iterable<CellKey>): void {
    for (const k of cells) {
      this.occupiedCells.delete(k);
      this.blockers.delete(k);
      this.darkCells.delete(k);
    }
  }

  addCell(k: CellKey): void {
    if (this.activeCells.size >= MAX_ACTIVE_CELLS) return;
    this.activeCells.add(k);
  }

  /* ---------------- ライン判定 ---------------- */

  /** 行 r に存在する使用可能セル */
  rowCells(r: number): CellKey[] {
    const out: CellKey[] = [];
    for (let c = 0; c < GRID_W; c++) {
      const k = key(r, c);
      if (this.activeCells.has(k)) out.push(k);
    }
    return out;
  }

  /** 列 c に存在する使用可能セル */
  colCells(c: number): CellKey[] {
    const out: CellKey[] = [];
    for (let r = 0; r < GRID_H; r++) {
      const k = key(r, c);
      if (this.activeCells.has(k)) out.push(k);
    }
    return out;
  }

  /**
   * 完成しているラインを返す。
   * - 判定対象は「現在存在する使用可能セル」のみ
   * - 存在セルが MIN_LINE_LENGTH 未満の短いラインは対象外
   * - 色は混在していてよい
   */
  completedLines(extraFilled?: ReadonlySet<CellKey>): LineResult {
    const filled = (k: CellKey): boolean =>
      this.occupiedCells.has(k) || (extraFilled?.has(k) ?? false);

    const rows: number[] = [];
    const cols: number[] = [];
    const cells = new Set<CellKey>();

    for (let r = 0; r < GRID_H; r++) {
      const line = this.rowCells(r);
      if (line.length < MIN_LINE_LENGTH) continue;
      if (line.every(filled)) {
        rows.push(r);
        for (const k of line) cells.add(k);
      }
    }
    for (let c = 0; c < GRID_W; c++) {
      const line = this.colCells(c);
      if (line.length < MIN_LINE_LENGTH) continue;
      if (line.every(filled)) {
        cols.push(c);
        for (const k of line) cells.add(k);
      }
    }
    return { rows, cols, cells: [...cells] };
  }

  /* ---------------- 形状の解析 ---------------- */

  /** 使用可能セルの外接矩形 */
  bounds(extra?: Iterable<CellKey>): Bounds {
    let minR = GRID_H;
    let maxR = -1;
    let minC = GRID_W;
    let maxC = -1;
    const visit = (k: CellKey): void => {
      const r = rowOf(k);
      const c = colOf(k);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (c < minC) minC = c;
      if (c > maxC) maxC = c;
    };
    for (const k of this.activeCells) visit(k);
    if (extra) for (const k of extra) visit(k);
    if (maxR < 0) return { minR: 0, maxR: 0, minC: 0, maxC: 0 };
    return { minR, maxR, minC, maxC };
  }

  /** 使用可能セルの重心（行, 列） */
  centroid(): { row: number; col: number } {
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
  activeNeighborCount(k: CellKey): number {
    const r = rowOf(k);
    const c = colOf(k);
    let n = 0;
    for (const [dr, dc] of NEIGHBORS_4) {
      const nr = r + dr;
      const nc = c + dc;
      if (inGrid(nr, nc) && this.activeCells.has(key(nr, nc))) n++;
    }
    return n;
  }

  /** デバッグ/テスト用のスナップショット */
  snapshot(): { active: CellKey[]; occupied: [CellKey, ColorName][] } {
    return {
      active: [...this.activeCells],
      occupied: [...this.occupiedCells.entries()],
    };
  }
}
