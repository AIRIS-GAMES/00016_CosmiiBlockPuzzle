import type { ColorName } from './config.js';


/** セル座標は r * GRID_W + c にエンコードした整数で扱う */
export type CellKey = number;

export type Coord = readonly [row: number, col: number];

export interface PieceShape {
  readonly id: string;
  /** 正規化済み（最小行/列が0）の相対座標 */
  readonly cells: readonly Coord[];
  readonly w: number;
  readonly h: number;
  /** マス数 */
  readonly size: number;
  /** 抽選の基礎重み */
  readonly weight: number;
}

export interface Piece {
  readonly uid: number;
  readonly shape: PieceShape;
  readonly color: ColorName;
}

/** 完成したライン */
export interface LineResult {
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  /** 消去対象セル（重複なし） */
  readonly cells: readonly CellKey[];
}

export interface Placement {
  readonly row: number;
  readonly col: number;
}

export interface Bounds {
  readonly minR: number;
  readonly maxR: number;
  readonly minC: number;
  readonly maxC: number;
}

export interface GameOptions {
  sound: boolean;
  vibe: boolean;
}

/** タイトル画面の「記録」に出す累計データ */
export interface GameStats {
  /** これまでの最大コンボ */
  maxCombo: number;
  /** これまでの最大エリア（モコモコのマス数） */
  maxArea: number;
  /** 累計プレイ回数 */
  plays: number;
  /** 累計で消したライン数 */
  totalLines: number;
}

/** 「保存してホームへ」で中断したゲームの状態 */
export interface SavedRun {
  /** フォーマットのバージョン */
  readonly v: 1;
  /** モコモコのセル */
  readonly active: readonly number[];
  /** 置かれている猫（セル, 色） */
  readonly occupied: readonly (readonly [number, string])[];
  /** 手持ち（使用済みは null） */
  readonly queue: readonly ({ readonly shape: string; readonly color: string } | null)[];
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  /* --- ランキング送信用。古い保存データには無いので任意 --- */
  readonly runTurns?: number;
  readonly runLines?: number;
  readonly runElapsedMs?: number;
  /** このプレイで復活を使ったか */
  readonly revived?: boolean;
  readonly feverGauge?: number;
  readonly feverTurns?: number;
  readonly shuffleItems?: number;
  /* --- 追加ルール --- */
  readonly comboGuards?: number;
  readonly bonusCoins?: number;
  readonly milestones?: number;
  /** キャラの能力ゲージ（色 → たまった数） */
  readonly gauges?: Readonly<Record<string, number>>;
  /** 満タンに必要な数（エンドレスで使うたびにふえる） */
  readonly gaugeNeed?: Readonly<Record<string, number>>;
  /** ハートを使って、次の列消しを待っているか */
  readonly heart?: boolean;
  /** きょうのチャレンジの日付（通常プレイは無し） */
  readonly daily?: string;
  /** きょうのチャレンジの乱数の状態 */
  readonly rngState?: number;
}
