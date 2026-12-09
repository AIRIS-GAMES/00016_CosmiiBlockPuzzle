/* ==========================================================
   ストーリーモード：データと進み具合
   ・「〜編」ごとに10ステージ。ステージには盤面の形・手数・目標がある
   ・クリアで★1、点数で★2・★3
   ・編のはじめとおわり（と途中）にキャラの会話
   お話：大風でバラバラになったなかまを、フタバがさがしに行く
   ========================================================== */

import { COLORS, GRID_W, GRID_H, type ColorName } from './config.js';
import { CHARA_NAME } from './rules.js';
import { STAGES_C1, STAGES_C2, STAGES_C3, STAGES_C4, STAGES_C5 } from './story-stages.js';

/* ---------------- 型 ---------------- */

export type StageGoal =
  | { readonly type: 'score'; readonly target: number }
  | { readonly type: 'lines'; readonly target: number }
  | { readonly type: 'color'; readonly color: ColorName; readonly target: number }
  | { readonly type: 'area'; readonly target: number };

export interface TalkLine {
  /** 話す人。キャラの色、'wind'（かぜのこ）、'narr'（ナレーション）、'voice'（なぞの声） */
  readonly who: ColorName | 'wind' | 'narr' | 'voice';
  readonly text: string;
}

export interface StageDef {
  /** 'c1-3' のような通し番号 */
  readonly id: string;
  /** 編の中での番号（1〜） */
  readonly no: number;
  /**
   * 盤面。1文字が1マスで、盤の中央に置く。
   * . = マスなし / o = 空きマス / p b g r v = はじめから置いてある Cosmii
   * （p=ピンク b=青 g=緑 r=赤 v=紫）
   */
  readonly shape: readonly string[];
  /** 置ける回数 */
  readonly moves: number;
  readonly goal: StageGoal;
  /** ★2・★3 に必要な点数 */
  readonly stars: readonly [number, number];
  /** ステージの前に出す会話 */
  readonly talk?: readonly TalkLine[];
}

export interface ChapterDef {
  readonly id: string;
  readonly title: string;
  /** この編で見つけるなかま（'wind' はさいごの編のかぜのこ） */
  readonly friend: ColorName | 'wind';
  /** マップの背景（CSS のクラス名） */
  readonly theme: string;
  /**
   * 見た目のスキン（AIRIS GAMES のほかのゲーム風）。マップとプレイ画面の両方にかかる
   * rhythm＝コスミーリズムダッシュ風 / racing＝ドパガキRacing風 / flappy＝Flappy Cosmii風
   */
  readonly skin?: 'rhythm' | 'racing' | 'flappy';
  readonly intro: readonly TalkLine[];
  readonly outro: readonly TalkLine[];
  readonly stages: readonly StageDef[];
  /** まだ遊べない（近日公開） */
  readonly soon?: boolean;
}

/* ---------------- 定数 ---------------- */

/** クリアしたとき、のこり1手ごとの点 */
export const MOVE_BONUS = 50;
/** 手数がなくなったとき、コインで足せる手数と値段 */
export const EXTRA_MOVES = 5;
export const EXTRA_MOVES_COST = 30;
/** はじめてクリアしたときのコイン／★が1つ増えるごとのコイン */
export const FIRST_CLEAR_COINS = 10;
export const STAR_COINS = 5;

/* ---------------- お話 ---------------- */

// フタバ：マイペースで、ちょっと気だるそう。でも責任感は強い
// ジトメ：世話焼きのお姉さん
const C1_INTRO: TalkLine[] = [
  { who: 'narr', text: 'ある日、雲の国に大きな風がふきました。' },
  { who: 'green', text: '……ん～。すごい風だったねぇ。' },
  { who: 'green', text: 'あれ……みんな、いない。ジトメも、アカマルも、モモも、ビデルも。' },
  { who: 'green', text: '……まぁ、そのうち帰ってくるかなぁ。' },
  { who: 'green', text: '……いや。こまってるかもしれないし、ほっとけないよね。' },
  { who: 'green', text: 'しかたない。……ゆっくり、さがしにいこっか。' },
  { who: 'narr', text: 'ブロックをそろえて雲を広げ、なかまをさがそう！' },
  { who: 'narr', text: 'みどりの Cosmii を消すと、フタバの能力「いれかえ」のゲージがたまるよ。' },
  { who: 'narr', text: 'なかまが見つかるたびに、使える能力がふえていくよ！' },
];

const C1_MID: TalkLine[] = [
  { who: 'voice', text: 'ちょっとー！ だれかいるのー？ みんな、ちゃんとごはん食べてるー？' },
  { who: 'green', text: '……あ。この声、ジトメだねぇ。' },
  { who: 'green', text: 'こんなときまで、みんなの心配してる……。……ちょっとだけ、いそごう。' },
];

const C1_LAST: TalkLine[] = [
  { who: 'voice', text: 'もう、草がからまって動けないじゃない。……フタバ、そこにいるの？ むりしちゃダメよ。' },
  { who: 'green', text: 'まっててねぇ。青い Cosmii をいっぱい消せば、とどくはず。' },
  { who: 'green', text: '……ちゃんと、つれて帰るから。' },
];

const C1_OUTRO: TalkLine[] = [
  { who: 'blue', text: 'フタバ！ ……もう、こんなところまでひとりで来て。けがしてない？' },
  { who: 'green', text: 'うん。……よかったぁ、ぶじで。' },
  { who: 'blue', text: 'ほら、頭に草がついてる。……来てくれて、ありがとね。' },
  { who: 'green', text: 'ふふ。じゃあ、のこりのみんなも、いっしょにさがそ。' },
  { who: 'blue', text: 'とうぜんよ。みんな、わたしがいないとダメなんだから。' },
  { who: 'narr', text: 'ジトメがなかまになった！' },
  { who: 'narr', text: '能力「ひろがれ」が使えるようになった！ 雲がランダムに1〜2マス広がるよ。' },
  { who: 'blue', text: 'そういえば、ネオンがピカピカの夜の町のほうに、赤い子がとんでいったわ。' },
  { who: 'green', text: 'アカマルかぁ……ひとりでさわいでそうだねぇ。' },
  { who: 'blue', text: 'まったく、あの子ったら。……行くわよ、フタバ。' },
  { who: 'narr', text: 'つぎは、夜の町「ミッドナイトビート」へ！' },
];

/* ---------------- ステージ ---------------- */

const CH1: ChapterDef = {
  id: 'c1',
  title: 'はじまりの草原編',
  friend: 'blue',
  theme: 'map-meadow',
  intro: C1_INTRO,
  outro: C1_OUTRO,
  stages: withTalks(STAGES_C1, { 5: C1_MID, 10: C1_LAST }),
};

/* ---------------- 2〜5編 ----------------
   アカマル：元気で熱血、ちょっとおっちょこちょい（オレ／〜だぜ）
   モモ：あまえんぼうで泣き虫、でも芯は強い（モモ／〜なの）
   ビデル：クールでちょっとかっこつけ（ボク／〜さ、ふっ）
   かぜのこ：大風の正体。ひとりぼっちでさみしかった雲の子 */

const CH2: ChapterDef = {
  id: 'c2',
  title: 'ミッドナイトビート編',
  friend: 'red',
  theme: 'map-sunset',
  skin: 'rhythm',
  intro: [
    { who: 'narr', text: 'フタバとジトメは、音楽が鳴りやまない夜の町「ミッドナイトビート」にやってきました。' },
    { who: 'blue', text: '足もと気をつけてね、フタバ。ここ、ライトがチカチカしてまぶしいから。' },
    { who: 'green', text: 'うん……。……アカマル、どこまでとばされたのかなぁ。' },
    { who: 'voice', text: 'うおおおー！ だれかー！ オレはここだぜー！' },
    { who: 'blue', text: '……あの声の大きさ、まちがいないわね。' },
    { who: 'green', text: 'ふふ、元気そうでよかった。……行こっか。' },
  ],
  outro: [
    { who: 'red', text: 'フタバー！ ジトメー！ 来てくれたのかよ！' },
    { who: 'green', text: 'うん。……けが、してない？' },
    { who: 'red', text: 'へっちゃらだぜ！ ……ちょっとだけ、こわかったけどな。' },
    { who: 'blue', text: 'まったく。ほら、ほっぺに紙ふぶきがついてるわよ。' },
    { who: 'narr', text: 'アカマルがなかまになった！' },
    { who: 'narr', text: '能力「ばくはつ」が使えるようになった！ えらんだ場所の2×2を消してくれるよ。' },
    { who: 'red', text: 'そういえば、モモがサーキットのほうへ、ふわふわとんでったぜ！' },
    { who: 'green', text: 'モモかぁ……きっと、心ぼそくしてるねぇ。……行こう。' },
  ],
  stages: withTalks(STAGES_C2, {
    5: [
      { who: 'voice', text: 'おーい！ オレはここだー！ ……あれ、どっちだっけ？' },
      { who: 'blue', text: 'もう、じっとしてなさいって言ってるのに。' },
      { who: 'green', text: 'アカマルらしいねぇ……。赤いのが見えたら、近いよ。' },
    ],
    10: [
      { who: 'voice', text: 'うおっ、スピーカーのすきまにはさまっちまった！ ぬけねぇー！' },
      { who: 'green', text: 'まってて。赤い Cosmii をいっぱい消せば、スピーカーが動くはず。' },
    ],
  }),
};

const CH3: ChapterDef = {
  id: 'c3',
  title: 'スターダッシュサーキット編',
  friend: 'pink',
  theme: 'map-sakura',
  skin: 'racing',
  intro: [
    { who: 'narr', text: 'つぎのなかまをさがして、スターダッシュサーキットへ。' },
    { who: 'red', text: 'うわー！ カートがビュンビュン走ってるぜ！' },
    { who: 'blue', text: 'アカマル、走らないの。ころぶわよ。' },
    { who: 'green', text: '……モモ、ないてないといいけど。' },
    { who: 'voice', text: '……ぐすっ……みんなぁ……どこぉ……' },
    { who: 'green', text: '……モモの声だ。……いそごう。' },
  ],
  outro: [
    { who: 'pink', text: 'みんなぁ……！ 来てくれたの……！' },
    { who: 'green', text: 'うん。……よくがんばったねぇ、モモ。' },
    { who: 'pink', text: 'ないてないの。……ちょっとしか、ないてないの。' },
    { who: 'red', text: 'へへっ、モモは強いもんな！' },
    { who: 'blue', text: 'ほら、なみだふいて。かわいい顔がだいなしよ。' },
    { who: 'narr', text: 'モモがなかまになった！' },
    { who: 'narr', text: '能力「ももいろ」が使えるようになった！ 盤面のCosmiiを、ぜんぶピンクに変えるよ。' },
    { who: 'pink', text: 'あのね、ビデルが「虹の上から星を見る」って、雲よりずっと高い空へとんでいったの。' },
    { who: 'green', text: '……ビデルらしいねぇ。……行こっか。' },
  ],
  stages: withTalks(STAGES_C3, {
    5: [
      { who: 'voice', text: 'モモ、ひとりでも、がんばるの……。……でも、やっぱりさみしいの……' },
      { who: 'red', text: 'モモー！ いま行くからなー！' },
      { who: 'blue', text: '大きな声出したら、びっくりするでしょ。……でも、聞こえたかしらね。' },
    ],
    10: [
      { who: 'voice', text: 'ゴールの旗の上から、おりられないの……。こわいの……' },
      { who: 'green', text: 'だいじょうぶ。ピンクの Cosmii を消して、はしごを作るからねぇ。' },
    ],
  }),
};

const CH4: ChapterDef = {
  id: 'c4',
  title: 'にじいろ大空編',
  friend: 'purpule',
  theme: 'map-night',
  skin: 'flappy',
  intro: [
    { who: 'narr', text: '雲の上の大空は、にじいろのリボンでいっぱいでした。' },
    { who: 'pink', text: 'わぁ……きれいなの……！' },
    { who: 'red', text: 'うおー、高ぇー！ 下が見えねぇぜ……。' },
    { who: 'blue', text: 'はぐれないように、みんなくっついて歩くのよ。' },
    { who: 'green', text: '……ビデル、どこかで空をながめてるのかなぁ。' },
  ],
  outro: [
    { who: 'purpule', text: '……やぁ、みんな。ずいぶん遅かったね。' },
    { who: 'pink', text: 'ビデルー！ 会いたかったのー！' },
    { who: 'purpule', text: '……ふっ。まぁ、ボクも少しだけ……さみしかった、かな。' },
    { who: 'red', text: '素直じゃねぇなー！' },
    { who: 'blue', text: 'はいはい。これで5人そろったわね。' },
    { who: 'narr', text: 'ビデルがなかまになった！' },
    { who: 'narr', text: '能力「へんしん」が使えるようになった！ これで5人の能力がそろったよ。' },
    { who: 'purpule', text: '……あの大風、星が教えてくれたよ。空のいちばん奥「ストームバレー」からふいてきたって。' },
    { who: 'green', text: '……みんなで、たしかめに行こうか。……もう、だれもとばされないように。' },
  ],
  stages: withTalks(STAGES_C4, {
    5: [
      { who: 'voice', text: 'ふっ……この大空、ボクのためにあるようなものさ。' },
      { who: 'red', text: 'ビデルのやつ、ぜったいこっちだぜ！' },
      { who: 'blue', text: 'のんきねぇ。……まぁ、無事ならいいけど。' },
    ],
    10: [
      { who: 'voice', text: '……ふっ。にじのリボンに、からまってしまったようだね。……べつに、こまってなんかいないさ。' },
      { who: 'green', text: '……むらさきの Cosmii を消せば、リボンがほどけるよ。……まっててねぇ。' },
    ],
  }),
};

const CH5: ChapterDef = {
  id: 'c5',
  title: 'ストームバレー編',
  friend: 'wind',
  theme: 'map-wind',
  intro: [
    { who: 'narr', text: '5人は、空のいちばん奥「ストームバレー」にやってきました。' },
    { who: 'red', text: 'うおっ、風が強ぇ！ とばされそうだぜ！' },
    { who: 'pink', text: 'モモ、みんなにくっついてるの……！' },
    { who: 'purpule', text: 'ふっ……風の音が、だれかの泣き声みたいだね。' },
    { who: 'blue', text: 'みんな、はなれちゃダメよ。' },
    { who: 'green', text: '……だいじょうぶ。今度は、みんないっしょだから。' },
  ],
  outro: [
    { who: 'wind', text: '……きみたち、ぼくのところまで来てくれたの……？' },
    { who: 'green', text: 'うん。……ずっと、ひとりだったんだねぇ。' },
    { who: 'wind', text: 'さみしくて、さけんだら、大風になっちゃって……みんなをとばしちゃった。……ごめんなさい。' },
    { who: 'pink', text: 'もう、さみしくないの！ モモたちが、友だちになるの！' },
    { who: 'red', text: 'そうだぜ！ いっしょに遊ぼうぜ！' },
    { who: 'blue', text: 'ふふ。これからは、さみしくなったら会いにきなさい。' },
    { who: 'purpule', text: '……ふっ。新しいなかま、か。悪くないね。' },
    { who: 'green', text: '……じゃあ、みんなで帰ろっか。……雲の国へ。' },
    { who: 'narr', text: 'かぜのこがなかまになった！' },
    { who: 'narr', text: 'こうして、雲の国に、おだやかな風がもどりました。' },
    { who: 'narr', text: 'おしまい。……あそんでくれて、ありがとう！' },
  ],
  stages: withTalks(STAGES_C5, {
    5: [
      { who: 'wind', text: '……だれ……？ ……こないで……' },
      { who: 'green', text: '……いまの声、風の中から聞こえたねぇ。' },
      { who: 'purpule', text: 'やっぱり、だれかいるようだね。' },
    ],
    10: [
      { who: 'wind', text: '……ひとりぼっちは、もういやだ……！' },
      { who: 'blue', text: '……あの子、さみしかったのね。' },
      { who: 'green', text: '……うん。……みんなで、会いに行こう。' },
    ],
  }),
};

/** ステージに会話を足す（番号 → 会話） */
function withTalks(stages: StageDef[], talks: Record<number, TalkLine[]>): StageDef[] {
  return stages.map((s) => {
    const talk = talks[s.no];
    return talk ? { ...s, talk } : s;
  });
}

export const CHAPTERS: readonly ChapterDef[] = [CH1, CH2, CH3, CH4, CH5];

/* ---------------- 便利関数 ---------------- */

export function findStage(id: string): { chapter: ChapterDef; stage: StageDef } | null {
  for (const chapter of CHAPTERS) {
    const stage = chapter.stages.find((s) => s.id === id);
    if (stage) return { chapter, stage };
  }
  return null;
}

/** 盤面の文字列を、盤のマス番号と置いてある色に直す（盤の中央に置く） */
export function stageCells(stage: StageDef): {
  active: [number, number][];
  filled: [number, number, ColorName][];
} {
  const h = stage.shape.length;
  const w = Math.max(...stage.shape.map((r) => r.length));
  const top = Math.floor((GRID_H - h) / 2);
  const left = Math.floor((GRID_W - w) / 2);
  const map: Record<string, ColorName> = { p: 'pink', b: 'blue', g: 'green', r: 'red', v: 'purpule' };
  const active: [number, number][] = [];
  const filled: [number, number, ColorName][] = [];
  stage.shape.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === '.' || ch === ' ') return;
      const row = top + r;
      const col = left + c;
      active.push([row, col]);
      const color = map[ch];
      if (color) filled.push([row, col, color]);
    });
  });
  return { active, filled };
}

/** 目標のひとこと（「アカマルを20こ消す」など） */
export function goalText(goal: StageGoal): string {
  switch (goal.type) {
    case 'score':
      return `${goal.target}点とる`;
    case 'lines':
      return `列を${goal.target}本消す`;
    case 'color':
      return `${CHARA_NAME[goal.color]}を${goal.target}こ消す`;
    case 'area':
      return `雲を${goal.target}マスまで広げる`;
  }
}

/** 点数から★の数（クリアしていれば最低1） */
export function starsFor(stage: StageDef, score: number): number {
  if (score >= stage.stars[1]) return 3;
  if (score >= stage.stars[0]) return 2;
  return 1;
}

export function talkName(who: TalkLine['who']): string {
  if (who === 'narr') return '';
  if (who === 'voice') return '？？？';
  if (who === 'wind') return 'かぜのこ';
  return CHARA_NAME[who];
}

/** なかまの名前（かぜのこも含む） */
export function friendName(f: ColorName | 'wind'): string {
  return f === 'wind' ? 'かぜのこ' : CHARA_NAME[f];
}

export const isColor = (v: string): v is ColorName => (COLORS as readonly string[]).includes(v);

/* ---------------- 進み具合（保存） ---------------- */

const KEY = 'bugneco.story';

export interface StoryProgress {
  /** ステージごとの最高★ */
  stars: Record<string, number>;
  /** ステージごとの最高点 */
  best: Record<string, number>;
  /** もう見た会話（'c1-intro' など） */
  seen: string[];
}

export function loadStory(): StoryProgress {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<StoryProgress> | null;
    return {
      stars: raw && typeof raw.stars === 'object' && raw.stars ? { ...raw.stars } : {},
      best: raw && typeof raw.best === 'object' && raw.best ? { ...raw.best } : {},
      seen: Array.isArray(raw?.seen) ? raw.seen.filter((s): s is string => typeof s === 'string') : [],
    };
  } catch {
    return { stars: {}, best: {}, seen: [] };
  }
}

export function saveStory(p: StoryProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* 保存できなくても遊べる */
  }
}

/** そのステージを遊べるか（前のステージをクリア済み） */
export function isUnlocked(p: StoryProgress, chapter: ChapterDef, index: number): boolean {
  if (chapter.soon) return false;
  const ci = CHAPTERS.indexOf(chapter);
  if (index === 0) {
    if (ci <= 0) return true;
    const prev = CHAPTERS[ci - 1];
    const last = prev?.stages[prev.stages.length - 1];
    return !!last && (p.stars[last.id] ?? 0) > 0;
  }
  const before = chapter.stages[index - 1];
  return !!before && (p.stars[before.id] ?? 0) > 0;
}

export function chapterStars(p: StoryProgress, chapter: ChapterDef): number {
  return chapter.stages.reduce((n, s) => n + (p.stars[s.id] ?? 0), 0);
}

/** クリアを記録する。増えた★の数と、はじめてのクリアかを返す */
export function recordClear(stage: StageDef, score: number): { stars: number; newStars: number; first: boolean } {
  const p = loadStory();
  const stars = starsFor(stage, score);
  const before = p.stars[stage.id] ?? 0;
  p.stars[stage.id] = Math.max(before, stars);
  p.best[stage.id] = Math.max(p.best[stage.id] ?? 0, score);
  saveStory(p);
  return { stars, newStars: Math.max(0, stars - before), first: before === 0 };
}

export function markSeen(id: string): void {
  const p = loadStory();
  if (!p.seen.includes(id)) {
    p.seen.push(id);
    saveStory(p);
  }
}
