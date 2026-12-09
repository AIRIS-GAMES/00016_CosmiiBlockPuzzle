/**
 * ゲーム全体の定数。
 * バランス調整はこのファイルだけを触れば済むようにしている。
 */

/* ---------------- 内部グリッド ---------------- */

/** 内部グリッドの最大範囲（横） */
export const GRID_W = 9;
/** 内部グリッドの最大範囲（縦） */
export const GRID_H = 12;

/**
 * 使用可能セル数の上限。
 * 内部グリッド(9x12)そのものが上限なので、実質的な制限は設けない。
 */
export const MAX_ACTIVE_CELLS = GRID_W * GRID_H;

/** 消去対象になる最短ライン長（これ未満のラインは消えない） */
export const MIN_LINE_LENGTH = 3;

/* ---------------- 描画（論理座標） ---------------- */

/**
 * 1セルの論理サイズ。描画は常にこの単位で行い、
 * 画面へのフィットは外側の transform:scale() だけで調整する。
 * こうすると盤面が広がってもタイル座標がずれない。
 */
export const LOGICAL_CELL = 100;

/**
 * 白いモコモコ1枚を論理セルより気持ち大きく描く。
 * 角丸は「隣にセルが無い外周の角」だけに付けるので、
 * この重なりはサブピクセルの継ぎ目を消すためだけの微量でよい。
 */
export const BLOB_OVERLAP = 0.5;
/** モコモコの角丸半径（論理px） */
export const BLOB_RADIUS = 34;
/** モコモコの影のオフセット（論理px） */
export const BLOB_SHADOW_OFFSET = { x: 0, y: 0 } as const; // 影のセルはフチ取りに使う（css の .blob-shadow）

/** タイル画像の描画倍率（画像自体に余白があるので少し大きめに描く） */
export const TILE_SCALE = 1.06;

/** 盤面の周囲に確保する余白（セル数）。拡張の余地を見せるため */
export const BOARD_VIEW_PADDING = 0.28;

/** 画面上でのセルの最小/最大サイズ(px)。最小はタッチ操作性の下限 */
export const MIN_CELL_PX = 26;
export const MAX_CELL_PX = 74;

/* ---------------- Cosmii の色 ---------------- */

/** 色ごとに別の Cosmii が割り当たっている（画像は Asset/cosmii/ から生成） */
export const COLORS = ['pink', 'blue', 'green', 'red', 'purpule'] as const;
export type ColorName = (typeof COLORS)[number];

/** 以前の色名 → 今の色名（中断データの読み込み用） */
export const LEGACY_COLORS: Readonly<Record<string, ColorName>> = { yellow: 'red' };

/** 保存データの色名を今の色名へ直す。知らない色なら null */
export function normalizeColor(color: string): ColorName | null {
  const mapped = LEGACY_COLORS[color] ?? color;
  return (COLORS as readonly string[]).includes(mapped) ? (mapped as ColorName) : null;
}

/** そろったとき / 置けないとき・ゲームオーバー の差し替え画像 */
export const IMG_RAINBOW = 'rainbow';
export const IMG_GRAY = 'gray';
/** おじゃまの「ねぼすけ」 */
export const IMG_JAMA = 'jama';
/** イベント「くろい雲」 */
export const IMG_KURO = 'kuro';

export const ASSET_DIR = 'Asset/opt/';

/**
 * タイル画像のパス。
 * レインボー/灰色はキャラごとに別画像なので、color を渡すと `rainbow-<color>` を返す。
 * （揃った瞬間に別のキャラへ入れ替わって見えないようにするため）
 */
export const imgSrc = (name: string, color?: string): string =>
  color && (name === IMG_RAINBOW || name === IMG_GRAY)
    ? `${ASSET_DIR}${name}-${color}.png`
    : `${ASSET_DIR}${name}.png`;

/* ---------------- スコア ---------------- */

export const SCORE = {
  /** タイル1マス配置 */
  TILE: 10,
  /** 同時完成ライン数ごとの基礎点（index = ライン数） */
  LINE: [0, 100, 300, 600] as readonly number[],
  /** 4ライン以上は 600 + 超過分 × これ */
  LINE_EXTRA: 300,
  /** モコモコ1マス拡張 */
  EXPAND_CELL: 50,
  /** 最大範囲到達後、拡張できなかった1マス分の代替ボーナス */
  MAX_AREA_CELL: 100,
} as const;

/* ---------------- フィーバー ---------------- */

/** ここまでゲージが溜まるとバグフィーバーに入る */
export const FEVER_MAX = 6;
/** バグフィーバーが続く手数 */
export const FEVER_TURNS = 3;

/**
 * コンボ倍率。
 * 1→等倍 / 2→1.2 / 3→1.5 / 4→2.0 / 5以上は 0.5 ずつ上昇。
 */
export function comboMultiplier(combo: number): number {
  if (combo <= 1) return 1;
  if (combo === 2) return 1.2;
  if (combo === 3) return 1.5;
  if (combo === 4) return 2.0;
  return 2.0 + (combo - 4) * 0.5;
}

/** 同時完成ライン数から基礎点を求める */
export function lineBaseScore(lineCount: number): number {
  if (lineCount <= 0) return 0;
  const table = SCORE.LINE[lineCount];
  if (table !== undefined) return table;
  const top = SCORE.LINE[SCORE.LINE.length - 1] ?? 0;
  return top + (lineCount - (SCORE.LINE.length - 1)) * SCORE.LINE_EXTRA;
}

/**
 * コンボ数に応じた拡張マス数。
 * 1コンボ→0 / 2・3→1 / 4以上→2（一度に3マス以上は広げない）
 */
export function expansionCountFor(combo: number): number {
  if (combo <= 1) return 0;
  if (combo <= 3) return 1;
  return 2;
}

/* ---------------- 演出タイミング(ms) ---------------- */

export const TIMING = {
  /** 1. 完成ラインの発光 */
  lineFlash: 260,
  /** 置いた直後、レインボー＋振動＋RGBずれを見せる時間（短いほどテンポが良い） */
  preBurstShake: 90,
  /** 中央から潰れてバブルになるまで */
  preBurstSquash: 90,
  /** バブルが飛び散ってからセルを空にするまで */
  burstHold: 240,
  /** ゲームオーバーで全タイルを順に灰色にする合計時間の目安 */
  gameOverFade: 900,
  /** 2-3. レインボー / 灰色への切り替えを見せる時間 */
  rainbowHold: 420,
  /** 5. ピクセル分解 */
  pixelDissolve: 480,
  /** 6. 対象外タイルを元の色へ戻すまでの間 */
  restoreDelay: 120,
  /** 10. モコモコ拡張アニメーション（1マスあたり） */
  expandPerCell: 220,
  /** 拡張後の新セル点滅 */
  newCellBlink: 500,
  /** 盤面ズームのトランジション */
  zoom: 450,
} as const;

/* ---------------- 初期モコモコ（5x5 の枠内, 15〜20マス） ---------------- */

/**
 * 開始時の形。完全ランダムだと詰み形状が出るので、
 * 安全性を検証済みのパターンから抽選する。
 * '#' = 使用可能セル / '.' = 存在しないセル
 */
export const INITIAL_SHAPES: readonly (readonly string[])[] = [
  // ふくらんだ十字（17マス）
  ['.###.', '#####', '#####', '.###.', '..#..'],
  // 縦長の卵（17マス）
  ['..##.', '.####', '#####', '.####', '..##.'],
  // 大きめの雲（19マス）
  ['.###.', '#####', '#####', '#####', '..#..'],
  // 左に寄った塊（16マス）
  ['###..', '####.', '#####', '.###.', '..#..'],
  // 逆三角（17マス）
  ['#####', '#####', '.###.', '.###.', '..#..'],
  // 右下へ流れる形（18マス）
  ['.##..', '####.', '#####', '#####', '..##.'],
] as const;

/** 初期形状を内部グリッドのどこへ置くか（中央付近） */
export const INITIAL_ORIGIN = {
  row: Math.floor((GRID_H - 5) / 2),
  col: Math.floor((GRID_W - 5) / 2),
} as const;

/* ---------------- 手持ちピース ---------------- */

/** 同時に表示するピース数 */
export const QUEUE_SIZE = 3;

/* ---------------- ランキング（Supabase） ---------------- */

/**
 * 公開鍵なのでクライアントに置いてよい。RLS で守っている。
 * service_role キーは絶対にここへ置かないこと。
 */
export const SUPABASE_URL = 'https://dtokebihzpnkkrzrttus.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_kwmTx8tgqhD8_CBIu400SQ_pvDgeX--';

/** ランキングに出す名前の最大文字数（DB側の CHECK と合わせる） */
export const PLAYER_NAME_MAX = 12;
export const DEFAULT_PLAYER_NAME = 'ななしのCosmii';

/* ---------------- コイン ---------------- */

/** 何点ごとに1コイン貯まるか */
export const COIN_PER_SCORE = 100;
/** 1プレイで最低これだけはもらえる */
export const COIN_MIN_REWARD = 1;
/** 復活に必要なコイン */
export const REVIVE_COST = 50;

/* ---------------- 保存キー ---------------- */

export const STORAGE = {
  weekly: 'bugneco.weeklyBest',
  allTime: 'bugneco.bestAllTime',
  options: 'bugneco.options',
  tutorial: 'bugneco.tutorialDone',
  session: 'bugneco.session',
  playerName: 'bugneco.playerName',
  coins: 'bugneco.coins',
  stats: 'bugneco.stats',
  run: 'bugneco.savedRun',
} as const;
