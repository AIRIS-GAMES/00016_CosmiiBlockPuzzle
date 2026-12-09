import { COLORS, GRID_W, GRID_H, QUEUE_SIZE, type ColorName } from './config.js';
import type { Board } from './board.js';
import type { Coord, Piece, PieceShape } from './types.js';
import { pickRandom, pickWeighted, random } from './util.js';

/* ---------------- 形状の定義 ---------------- */

function normalize(cells: readonly Coord[]): Coord[] {
  const minR = Math.min(...cells.map((p) => p[0]));
  const minC = Math.min(...cells.map((p) => p[1]));
  return cells.map(([r, c]) => [r - minR, c - minC] as Coord);
}

function rotateCW(cells: readonly Coord[]): Coord[] {
  const maxR = Math.max(...cells.map((p) => p[0]));
  return normalize(cells.map(([r, c]) => [c, maxR - r] as Coord));
}

const shapeKey = (cells: readonly Coord[]): string =>
  cells
    .map(([r, c]) => `${r},${c}`)
    .sort()
    .join('|');

const SHAPES: PieceShape[] = [];

function addShape(id: string, cells: readonly Coord[], weight: number): void {
  const norm = normalize(cells);
  SHAPES.push({
    id,
    cells: norm,
    w: Math.max(...norm.map((p) => p[1])) + 1,
    h: Math.max(...norm.map((p) => p[0])) + 1,
    size: norm.length,
    weight,
  });
}

/** 回転させて重複しない向きだけを登録する */
function addRotations(id: string, cells: readonly Coord[], weight: number): void {
  const seen = new Set<string>();
  let cur = normalize(cells);
  for (let i = 0; i < 4; i++) {
    const k = shapeKey(cur);
    if (!seen.has(k)) {
      seen.add(k);
      addShape(`${id}${i}`, cur, weight);
    }
    cur = rotateCW(cur);
  }
}

// 1マス
addShape('dot', [[0, 0]], 10);
// 縦2 / 横2
addShape('v2', [[0, 0], [1, 0]], 11);
addShape('h2', [[0, 0], [0, 1]], 11);
// 縦3 / 横3
addShape('v3', [[0, 0], [1, 0], [2, 0]], 8);
addShape('h3', [[0, 0], [0, 1], [0, 2]], 8);
// 2x2
addShape('sq', [[0, 0], [0, 1], [1, 0], [1, 1]], 8);
// L字3マス（4方向）
addRotations('l3', [[0, 0], [1, 0], [1, 1]], 7);
// L字4マス（L と鏡像の J、それぞれ4方向）
addRotations('l4', [[0, 0], [1, 0], [2, 0], [2, 1]], 4);
addRotations('j4', [[0, 1], [1, 1], [2, 1], [2, 0]], 4);
// T字4マス（4方向）
addRotations('t4', [[0, 0], [0, 1], [0, 2], [1, 1]], 5);
// ジグザグ4マス（S と Z）
addRotations('s4', [[0, 1], [0, 2], [1, 0], [1, 1]], 4);
addRotations('z4', [[0, 0], [0, 1], [1, 1], [1, 2]], 4);

export const ALL_SHAPES: readonly PieceShape[] = SHAPES;

/** 小さいピース（1〜2マス）だけを抜き出したもの */
export const SMALL_SHAPES: readonly PieceShape[] = SHAPES.filter((s) => s.size <= 2);

/* ---------------- ピース生成 ---------------- */

let uidSeq = 0;

/**
 * 3つのピースを、どれかの順番で、列が消えないとしても全部置けるか（左上から詰める簡単な置き方で調べる）
 */
function allFit(board: Board, shapes: readonly PieceShape[]): boolean {
  const orders = shapes.length === 3
    ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    : [shapes.map((_, i) => i)];
  for (const order of orders) {
    const occ = new Set<number>(board.occupiedCells.keys());
    let fitAll = true;
    for (const i of order) {
      const shape = shapes[i];
      if (!shape) continue;
      let placed = false;
      for (let r = 0; r < GRID_H && !placed; r++) {
        for (let c = 0; c < GRID_W && !placed; c++) {
          const cells = shape.cells.map(([dr, dc]) => (r + dr) * GRID_W + (c + dc));
          const okHere = shape.cells.every(([dr, dc]) => r + dr < GRID_H && c + dc < GRID_W) &&
            cells.every((k) => board.activeCells.has(k) && !occ.has(k));
          if (okHere) {
            cells.forEach((k) => occ.add(k));
            placed = true;
          }
        }
      }
      if (!placed) {
        fitAll = false;
        break;
      }
    }
    if (fitAll) return true;
  }
  return false;
}

/** ストーリーの「〇〇を消す」ステージでは、その色を少し出やすくする */
let favored: { color: ColorName; rate: number } | null = null;
export function setFavoredColor(color: ColorName | null, rate = 0.18): void {
  favored = color ? { color, rate } : null;
}

function makePiece(shape: PieceShape, color?: ColorName): Piece {
  if (color) return { uid: ++uidSeq, shape, color };
  if (favored && random() < favored.rate) return { uid: ++uidSeq, shape, color: favored.color };
  return { uid: ++uidSeq, shape, color: pickRandom(COLORS) };
}

/**
 * 盤面の空き状況から抽選重みを補正する。
 * - 空きが少ない / 空きの塊が小さいときは小さいピースを厚くする
 * - 直前に大きいピースが続いていたら小さいピースを厚くする
 */
function weightFor(shape: PieceShape, ctx: GeneratorContext): number {
  let w = shape.weight;
  // pressure（0〜1）が高いほど「助け」を弱め、大きいピースを多くする
  const help = (x: number): number => 1 + (x - 1) * (1 - ctx.pressure * 0.85);

  // 置ける場所が少ない形は出しても仕方ないので減衰させる
  const spots = ctx.placementCount.get(shape.id) ?? 0;
  if (spots === 0) return 0;
  if (spots <= 2) w *= help(0.35);
  else if (spots <= 5) w *= help(0.7);

  // 空き全体が少ないときは小さいピース優先
  if (ctx.freeCount <= 10) {
    w *= help(shape.size <= 2 ? 2.4 : shape.size <= 3 ? 1.0 : 0.35);
  } else if (ctx.freeCount <= 18) {
    w *= help(shape.size <= 2 ? 1.5 : shape.size <= 3 ? 1.1 : 0.7);
  }

  // 大きいピースが続いた直後は小さいピースを厚くする
  if (ctx.bigStreak >= 2) {
    w *= help(shape.size <= 2 ? 2.5 : shape.size >= 4 ? 0.4 : 1);
  }

  // 点が上がるほど、大きいピースが増えて小さいピースが減る
  if (shape.size >= 5) w *= 1 + ctx.pressure * 3.5;
  else if (shape.size === 4) w *= 1 + ctx.pressure * 2;
  else if (shape.size <= 2) w *= 1 - ctx.pressure * 0.75;

  return w;
}

interface GeneratorContext {
  readonly placementCount: ReadonlyMap<string, number>;
  readonly freeCount: number;
  readonly bigStreak: number;
  readonly pressure: number;
}

/**
 * ピース生成器。
 * 「表示中の2ピースのうち最低1つは必ず置ける」ことを保証する。
 */
export class PieceGenerator {
  /** 直前に生成した組で「4マス以上」が続いた回数 */
  private bigStreak = 0;
  /** むずかしさ（0＝やさしい〜1＝きびしい）。エンドレスで点が上がるほど上げる。ストーリーは0 */
  private pressure = 0;

  reset(): void {
    this.bigStreak = 0;
  }

  setPressure(p: number): void {
    this.pressure = Math.max(0, Math.min(1, p));
  }

  private buildContext(board: Board): GeneratorContext {
    const placementCount = new Map<string, number>();
    for (const shape of ALL_SHAPES) {
      placementCount.set(shape.id, board.allPlacements(shape).length);
    }
    return {
      placementCount,
      freeCount: board.freeCells().length,
      bigStreak: this.bigStreak,
      pressure: this.pressure,
    };
  }

  /** 盤面にひとつでも置ける形があるか */
  hasAnyPlaceableShape(board: Board): boolean {
    return ALL_SHAPES.some((s) => board.canPlaceAnywhere(s));
  }

  /**
   * 次に表示する QUEUE_SIZE 個のピースを作る。
   * どれも置けない組み合わせになった場合は引き直す。
   * 盤面自体がもう詰んでいる場合は null を返す。
   */
  generateQueue(board: Board): Piece[] | null {
    if (!this.hasAnyPlaceableShape(board)) return null;

    const ctx = this.buildContext(board);
    const candidates = ALL_SHAPES.filter((s) => (ctx.placementCount.get(s.id) ?? 0) > 0);

    for (let attempt = 0; attempt < 40; attempt++) {
      const shapes: PieceShape[] = [];
      for (let i = 0; i < QUEUE_SIZE; i++) {
        shapes.push(pickWeighted(ALL_SHAPES, (s) => weightFor(s, ctx)));
      }
      // はじめの30回は「3つとも順に置ける」組み合わせだけにする（シャッフルなしでも、
      // 1つ置いたら残りが置けない、という理不尽な詰みを起こしにくくする）。
      // それでも決まらなければ、最低1つ置けること
      // むずかしくなるほど「3つとも置ける」保証を減らす（きびしいときは1つ置ければよい）
      const fairTries = Math.round(30 * Math.max(0, 1 - this.pressure * 1.6));
      const ok = attempt < fairTries ? allFit(board, shapes) : shapes.some((s) => board.canPlaceAnywhere(s));
      if (ok) {
        this.bigStreak = shapes.every((s) => s.size >= 4) ? this.bigStreak + 1 : 0;
        return shapes.map((s) => makePiece(s));
      }
    }

    // 引き直しで決まらなければ、確実に置ける形を1つ混ぜて確定させる
    const safe = pickRandom(candidates);
    const rest: PieceShape[] = [];
    for (let i = 1; i < QUEUE_SIZE; i++) {
      rest.push(pickWeighted(ALL_SHAPES, (s) => weightFor(s, ctx)));
    }
    this.bigStreak = 0;
    const shapes = [safe, ...rest];
    // 並び順は毎回同じにならないよう軽くシャッフル
    if (random() < 0.5) shapes.reverse();
    return shapes.map((s) => makePiece(s));
  }

  /** チュートリアル用に決め打ちのピースを作る */
  makeFixed(shapeId: string, color: ColorName): Piece {
    const shape = ALL_SHAPES.find((s) => s.id === shapeId) ?? ALL_SHAPES[0];
    if (!shape) throw new Error('形状が未登録');
    return makePiece(shape, color);
  }
}
