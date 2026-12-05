import {
  SCORE,
  GRID_W,
  QUEUE_SIZE,
  IMG_RAINBOW,
  IMG_GRAY,
  TIMING,
  FEVER_MAX,
  FEVER_TURNS,
  comboMultiplier,
  lineBaseScore,
  expansionCountFor,
  imgSrc,
  normalizeColor,
  COIN_PER_SCORE,
  COIN_MIN_REWARD,
  REVIVE_COST,
  type ColorName,
} from './config.js';
import { Board } from './board.js';
import { Renderer, buildPieceElement } from './render.js';
import { PieceGenerator } from './pieces.js';
import { pickExpansionCells } from './expansion.js';
import { DragController, type DragHost } from './input.js';
import { Tutorial, type TutorialHost } from './tutorial.js';
import { Title, type TitleHost } from './title.js';
import { audio } from './audio.js';
import { analytics } from './analytics.js';
import { trackMission } from './missions.js';
import {
  AKAMARU_EXTRA,
  AKAMARU_POINTS,
  CHARA_NAME,
  COMBO_GUARD_MAX,
  FEVER_SCORE_MULT,
  MOMO_COINS,
  SAME_LINE_MULT,
  SHUFFLE_MAX,
  SKILLS,
  lineCells,
  neighborsToClear,
  newMilestones,
  skillColors,
  uniformColor,
} from './rules.js';
import { countDailyPlay, dailyDay, dailyRandom, loadDailyBest, recordDaily } from './daily.js';
import * as fx from './effects.js';
import { ranking } from './ranking.js';
import { DataBubbleField, buildPalette, tuningFor } from './bubbles.js';
import {
  loadWeeklyBest,
  saveWeeklyBest,
  loadAllTimeBest,
  saveAllTimeBest,
  loadOptions,
  saveOptions,
  loadStats,
  saveStats,
  loadPlayerName,
  savePlayerName,
  loadCoins,
  saveCoins,
  saveRun,
  loadRun,
  clearRun,
  hasSavedRun,
} from './storage.js';
import { key, wait, clamp, isConnected, setRng, type SeededRandom } from './util.js';
import type {
  CellKey,
  Coord,
  GameOptions,
  GameStats,
  LineResult,
  Piece,
  SavedRun,
} from './types.js';

const el = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`要素が見つかりません: #${id}`);
  return found;
};

/** 複数ライン同時消しの呼び名（2ライン以上） */
const MATCH_WORDS = ['DOUBLE', 'TRIPLE', 'QUAD', 'PENTA'] as const;

/** タイルの色 → 演出で使う代表色（濃いめに取ってはっきり見せる） */
const TILE_BURST_COLORS: Record<ColorName, string> = {
  pink: '#ff6fae',
  blue: '#3aa6f2',
  green: '#8cc63f',
  red: '#ff3348',
  purpule: '#b25cf0',
};

export class Game implements DragHost, TutorialHost, TitleHost {
  private readonly board = new Board();
  private readonly renderer: Renderer;
  private readonly generator = new PieceGenerator();
  private readonly drag: DragController;
  private readonly bubbles: DataBubbleField;
  private readonly tutorial: Tutorial;
  private readonly title: Title;
  private readonly options: GameOptions;
  private stats: GameStats;

  /** 表示中のピース（使用済みは null） */
  private queue: (Piece | null)[] = [];
  /** トレイに描画済みのピースUID（差分描画用） */
  private renderedUids: (number | null)[] = [];

  private score = 0;
  private comboCount = 0;
  private maxCombo = 0;
  private feverGauge = 0;
  private feverTurns = 0;
  private feverFresh = false;
  private shuffleItems = 1;
  /** 揃わない手を打ってもコンボを守れる残り回数 */
  private comboGuards = 1;
  /** スキル・雲のごほうびで増えた、このプレイのコイン（ゲームオーバーで配る） */
  private bonusCoins = 0;
  private bonusAwarded = 0;
  /** 届いた雲のごほうびの数 */
  private milestones = 0;
  /** きょうのチャレンジ中ならその日付、通常プレイなら null */
  private dailyDayKey: string | null = null;
  private dailyRng: SeededRandom | null = null;
  /** 置ける手がなく、シャッフル待ちで止まっている状態 */
  private pinch = false;
  /* --- コイン --- */
  private coins = 0;
  /** このプレイで復活を使ったか（復活は1プレイに1回だけ） */
  private revivedThisRun = false;
  /** このプレイで既に配ったコイン枚数（復活後に二重取りしないため） */
  private coinsAwardedThisRun = 0;
  private weeklyBest = 0;
  private allTimeBest = 0;

  /** 演出中は操作を受け付けない */
  private locked = false;
  private over = false;
  /**
   * 1プレイごとに増える識別子。
   * 演出の途中でリセットされた場合、古い演出が新しい盤面へ書き込むのを防ぐ。
   */
  private runId = 0;

  /* --- ランキング送信用に、この1プレイぶんだけを数える --- */
  private runTurns = 0;
  private runLines = 0;
  private runStartedAt = Date.now();

  private lastPreviewKey = '';
  /** 直前のライン消去で使ったデータバブルの色（テスト検証用） */
  private lastBurstPalette: readonly string[] = [];
  /** ドラッグ中に「揃う」予告としてレインボーへ差し替えたセル */
  private previewRainbowCells: CellKey[] = [];

  constructor() {
    this.options = loadOptions();
    audio.bindOptions(this.options);
    this.renderer = new Renderer(this.board);
    this.drag = new DragController(el('tray'), el('dragLayer'), this);
    this.bubbles = new DataBubbleField(el('fxCanvas') as HTMLCanvasElement);
    this.tutorial = new Tutorial(this);
    this.title = new Title(this);
    this.stats = loadStats();

    this.coins = loadCoins();
    this.weeklyBest = loadWeeklyBest();
    this.allTimeBest = loadAllTimeBest();

    this.bindUi();
    this.installResizeHandler();
  }

  /* ================= 起動 ================= */

  /** 起動時。盤面を用意したうえでタイトル画面を出す */
  start(): void {
    this.dailyDayKey = null;
    this.reset();
    this.title.show();
  }

  /* ================= TitleHost ================= */

  /** タイトルの ▶。中断データがあれば再開、無ければ新規開始 */
  onPlay(): void {
    const saved = loadRun();
    if (saved && this.restoreRun(saved)) {
      // タイトルでミッション報酬を受け取っていれば反映する
      this.coins = loadCoins();
      el('coinCount').textContent = String(this.coins);
      analytics.trackGameStart('resume');
      clearRun();
      return;
    }
    this.onNewGame();
  }

  /** 「はじめから」。中断データは破棄する */
  onNewGame(): void {
    this.dailyDayKey = null;
    clearRun();
    this.stats.plays++;
    trackMission('plays', 1);
    saveStats(this.stats);
    this.reset();
    analytics.trackGameStart('new');
    if (Tutorial.shouldRun()) this.tutorial.start();
  }

  /** きょうのチャレンジを始める（中断データは破棄） */
  onDaily(): void {
    clearRun();
    this.dailyDayKey = dailyDay();
    countDailyPlay(this.dailyDayKey);
    this.stats.plays++;
    trackMission('plays', 1);
    saveStats(this.stats);
    this.reset();
    analytics.trackGameStart('new');
  }

  /** 初回入力などで名前が変わったら、設定画面の入力欄にも反映する */
  onPlayerNameChanged(): void {
    const input = document.getElementById('optPlayerName') as HTMLInputElement | null;
    if (input) input.value = loadPlayerName();
  }

  onOpenSettings(): void {
    this.refreshSettingsButtons();
    el('overlaySettings').classList.remove('hidden');
  }

  /** あそびかた：チュートリアルをもう一度見る */
  onReplayTutorial(): void {
    this.dailyDayKey = null;
    this.reset();
    analytics.trackTutorialReplay();
    this.tutorial.start();
  }

  /** ゲームオーバーからタイトルへ戻る */
  returnToTitle(): void {
    el('overlayGameOver').classList.add('hidden');
    this.dailyDayKey = null;
    this.reset();
    this.title.show();
  }

  /**
   * 「保存してホームへ」。
   * 進行中なら盤面・手持ち・スコアを保存し、タイトルへ戻る。
   */
  saveAndGoHome(): void {
    // 演出中は盤面が確定していないので保存できない。
    // ボタン側で無効化しているが、念のためここでも弾いて取りこぼしを防ぐ。
    if (this.locked && !this.over) return;
    if (!this.over) saveRun(this.serializeRun());
    el('overlaySettings').classList.add('hidden');
    this.returnToTitle();
  }

  /**
   * 設定画面のボタンの有効/無効を現在の状態に合わせる。
   * 「保存してホームへ」は演出中に押されると保存できないので、そのあいだは無効化する。
   */
  private refreshSettingsButtons(): void {
    const save = document.getElementById('btnSaveHome') as HTMLButtonElement | null;
    if (!save) return;
    const busy = this.locked && !this.over;
    save.disabled = busy;
    save.title = busy ? '演出が終わるまで待ってください' : '';
  }

  /** 現在の進行状況を保存用の形に変換する */
  private serializeRun(): SavedRun {
    return {
      v: 1,
      active: [...this.board.activeCells],
      occupied: [...this.board.occupiedCells.entries()].map(
        ([k, color]) => [k, color] as [number, string],
      ),
      queue: this.queue.map((p) => {
        if (!p) return null;
        return { shape: p.shape.id, color: p.color };
      }),
      score: this.score,
      combo: this.comboCount,
      maxCombo: this.maxCombo,
      runTurns: this.runTurns,
      runLines: this.runLines,
      runElapsedMs: Date.now() - this.runStartedAt,
      feverGauge: this.feverGauge,
      feverTurns: this.feverTurns,
      shuffleItems: this.shuffleItems,
      revived: this.revivedThisRun,
      comboGuards: this.comboGuards,
      bonusCoins: this.bonusCoins,
      milestones: this.milestones,
      ...(this.dailyDayKey ? { daily: this.dailyDayKey } : {}),
      ...(this.dailyRng ? { rngState: this.dailyRng.state } : {}),
    };
  }

  /** 保存データから復元する。壊れていれば false を返して新規開始に任せる */
  private restoreRun(saved: SavedRun): boolean {
    try {
      this.runId++;
      this.drag.abort();
      this.board.activeCells.clear();
      this.board.occupiedCells.clear();
      this.board.pendingExpansionCells.clear();

      for (const k of saved.active) {
        if (Number.isInteger(k) && k >= 0) this.board.activeCells.add(k);
      }
      if (this.board.activeCells.size === 0) return false;

      for (const [k, color] of saved.occupied) {
        if (!this.board.activeCells.has(k)) continue;
        const fixed = normalizeColor(color);
        if (!fixed) continue;
        this.board.occupiedCells.set(k, fixed);
      }

      this.queue = saved.queue.map((entry) => {
        if (!entry) return null;
        const fixed = normalizeColor(entry.color);
        if (!fixed) return null;
        const piece = this.generator.makeFixed(entry.shape, fixed);
        return piece;
      });
      if (this.queue.every((p) => p === null)) this.refillQueue();

      this.score = Math.max(0, Math.round(saved.score));
      this.comboCount = Math.max(0, Math.round(saved.combo));
      this.maxCombo = Math.max(0, Math.round(saved.maxCombo));
      this.runTurns = Math.max(0, Math.round(saved.runTurns ?? 0));
      this.runLines = Math.max(0, Math.round(saved.runLines ?? 0));
      // 中断していた時間はプレイ時間に含めない
      this.runStartedAt = Date.now() - Math.max(0, Math.round(saved.runElapsedMs ?? 0));
      this.feverGauge = clamp(Math.round(saved.feverGauge ?? 0), 0, FEVER_MAX);
      this.feverTurns = clamp(Math.round(saved.feverTurns ?? 0), 0, FEVER_TURNS);
      this.feverFresh = false;
      this.shuffleItems = clamp(Math.round(saved.shuffleItems ?? 1), 0, SHUFFLE_MAX);
      this.comboGuards = clamp(Math.round(saved.comboGuards ?? 1), 0, COMBO_GUARD_MAX);
      this.bonusCoins = Math.max(0, Math.round(saved.bonusCoins ?? 0));
      this.bonusAwarded = 0;
      this.milestones = clamp(Math.round(saved.milestones ?? 0), 0, 99);
      // きょうのチャレンジは同じ日のうちだけ続きから遊べる（日付が変われば通常プレイに戻す）
      this.dailyDayKey = saved.daily && saved.daily === dailyDay() ? saved.daily : null;
      this.applyRng(this.dailyDayKey, saved.rngState);
      this.revivedThisRun = saved.revived === true;
      this.pinch = false;
      // 中断データにコインの支払い記録はない。コインを配るのはゲームオーバーの時だけで、
      // 中断した時点ではまだ一度も配っていないので 0 に戻す。
      this.coinsAwardedThisRun = 0;
      this.locked = false;
      this.over = false;
      this.previewRainbowCells = [];

      this.renderedUids = [];
      this.renderer.rebuild();
      this.renderer.fit(false);
      this.renderTray(true);
      this.updateHud();
      el('tray').classList.remove('is-dead');
      el('overlayGameOver').classList.add('hidden');

      // 復元した盤面がもう詰んでいたら、シャッフルが残っていれば使わせる
      if (!this.hasPlayableMove()) {
        if (this.canRescueWithShuffle()) this.enterPinch();
        else this.gameOver();
      }
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    // タイトルでミッション報酬を受け取っているかもしれないので、コインを読み直す
    this.coins = loadCoins();
    // 進行中の演出があれば、これ以降の処理を無効化する
    this.runId++;
    this.drag.abort();
    // 画面に残った粒子はすべてプールへ返す
    this.bubbles.clear();
    // きょうのチャレンジなら、盤面とピースを作る前に乱数を日付のものへ差し替える
    this.applyRng(this.dailyDayKey);
    this.board.reset();
    this.generator.reset();
    this.score = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.runTurns = 0;
    this.runLines = 0;
    this.runStartedAt = Date.now();
    this.feverGauge = 0;
    this.feverTurns = 0;
    this.feverFresh = false;
    this.shuffleItems = 1;
    this.comboGuards = 1;
    this.bonusCoins = 0;
    this.bonusAwarded = 0;
    this.milestones = 0;
    this.pinch = false;
    this.revivedThisRun = false;
    this.coinsAwardedThisRun = 0;
    this.locked = false;
    this.over = false;
    this.lastPreviewKey = '';

    this.renderer.rebuild();
    this.renderer.fit(false);

    this.queue = [];
    this.renderedUids = [];
    this.refillQueue();
    this.renderTray(true);

    this.previewRainbowCells = [];
    el('tray').classList.remove('is-dead');
    this.updateHud();
    el('overlayGameOver').classList.add('hidden');
  }

  /** 乱数を通常（Math.random）か、きょうのチャレンジの乱数に切り替える */
  private applyRng(day: string | null, state?: number): void {
    if (!day) {
      this.dailyRng = null;
      setRng(null);
      return;
    }
    this.dailyRng = dailyRandom(day);
    if (typeof state === 'number' && Number.isFinite(state)) this.dailyRng.state = state | 0;
    setRng(this.dailyRng.next);
  }

  /** 上のベスト表示：通常は今週ベスト、きょうのチャレンジ中はその日のベスト */
  private shownBest(): number {
    return this.dailyDayKey ? Math.max(loadDailyBest(), this.score) : this.weeklyBest;
  }

  /** 盤面の上に小さく出すお知らせ（キャラスキルなど）。いくつか重なっても縦に並ぶ */
  private toast(text: string, kind: string): void {
    const box = document.getElementById('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = `toast toast-${kind}`;
    t.textContent = text;
    box.appendChild(t);
    window.setTimeout(() => t.classList.add('is-out'), 1500);
    window.setTimeout(() => t.remove(), 1900);
  }

  /* ================= HUD ================= */

  private updateHud(): void {
    el('weeklyBest').textContent = String(this.shownBest());
    const bestLabel = document.querySelector('.hud-best .hud-label');
    if (bestLabel) bestLabel.textContent = this.dailyDayKey ? 'きょうのベスト' : '今週ベスト';
    document.body.classList.toggle('is-daily', this.dailyDayKey !== null);
    el('scoreValue').textContent = String(this.score);

    const badge = el('comboBadge');
    badge.className = `combo-badge ${fx.comboClass(this.comboCount)}`;
    if (this.comboCount >= 1) {
      badge.textContent = this.comboText(this.comboCount, false);
      // コンボのガード（揃わない手を何回まで許すか）をハートで出す
      if (this.comboGuards > 0) {
        const g = document.createElement('span');
        g.className = 'combo-guard';
        g.textContent = '♡'.repeat(this.comboGuards);
        badge.appendChild(g);
      }
      badge.classList.add('is-visible');
    } else {
      badge.classList.remove('is-visible');
      badge.textContent = '';
    }

    const feverFill = el('feverFill') as HTMLElement;
    const feverMeter = el('feverMeter');
    const feverLabel = el('feverLabel');
    const active = this.feverTurns > 0;
    const pct = active ? 100 : Math.round((this.feverGauge / FEVER_MAX) * 100);
    feverFill.style.width = `${Math.min(100, pct)}%`;
    feverMeter.classList.toggle('is-hot', this.feverGauge > 0 || active);
    feverLabel.textContent = active ? `フィーバー×${FEVER_SCORE_MULT} あと${this.feverTurns}手` : 'フィーバー';
    document.body.classList.toggle('is-fever', active);

    const shuffle = el('btnShuffle') as HTMLButtonElement;
    el('coinCount').textContent = String(this.coins);
    el('shuffleCount').textContent = String(this.shuffleItems);
    shuffle.disabled =
      this.shuffleItems <= 0 || this.over || this.isBlocked() || (this.locked && !this.pinch);
    shuffle.classList.toggle('is-urgent', this.pinch);
    this.refreshSettingsButtons();
  }

  private comboText(combo: number, withMark = true): string {
    return withMark ? `コンボ ×${combo}` : `${combo} コンボ`;
  }

  /** 得点を足す。フィーバー中は倍。実際に足した点を返す */
  private addScore(points: number): number {
    if (points <= 0) return 0;
    const gained = Math.round(points * (this.feverTurns > 0 ? FEVER_SCORE_MULT : 1));
    this.score += gained;
    // きょうのチャレンジは週間ベスト・自己ベストとは別に記録する
    if (!this.dailyDayKey) {
      if (this.score > this.weeklyBest) {
        this.weeklyBest = this.score;
        saveWeeklyBest(this.weeklyBest);
      }
      if (this.score > this.allTimeBest) {
        this.allTimeBest = this.score;
        saveAllTimeBest(this.allTimeBest);
      }
    }
    const scoreEl = el('scoreValue');
    scoreEl.textContent = String(this.score);
    scoreEl.classList.add('bump');
    window.setTimeout(() => scoreEl.classList.remove('bump'), 140);
    el('weeklyBest').textContent = String(this.shownBest());
    return gained;
  }

  /* ================= トレイ ================= */

  private renderTray(force = false): void {
    const trayEl = el('tray');
    for (let slot = 0; slot < QUEUE_SIZE; slot++) {
      const piece = this.queue[slot] ?? null;
      const uid = piece?.uid ?? null;
      if (!force && this.renderedUids[slot] === uid) continue;
      this.renderedUids[slot] = uid;

      let holder = trayEl.querySelector<HTMLElement>(`.tray-slot[data-slot="${slot}"]`);
      if (!holder) {
        holder = document.createElement('div');
        holder.className = 'tray-slot';
        holder.dataset['slot'] = String(slot);
        trayEl.appendChild(holder);
      }
      holder.textContent = '';
      if (!piece) continue;

      const pieceEl = buildPieceElement(piece, this.trayCellPx());
      pieceEl.classList.add('tray-piece');
      pieceEl.dataset['slot'] = String(slot);
      pieceEl.style.animationDelay = `${slot * 60}ms`;
      holder.appendChild(pieceEl);
    }
  }

  /**
   * トレイのピースサイズ。
   * 盤面のズーム率に連動させると、拡張のたびにスロットごとで
   * 大きさがバラバラになるため、トレイ自身の寸法だけから決める。
   */
  private trayCellPx(): number {
    const tray = el('tray');
    // 指で掴みやすいよう、スロットの余白を詰めて大きめに出す。
    // 3.15 はいちばん大きい形（3マス幅）ぶんの割り算で、残りが最小限の余白になる。
    const slotW = (tray.clientWidth / QUEUE_SIZE) * 0.94;
    const slotH = tray.clientHeight * 0.88;
    return clamp(Math.min(slotW, slotH) / 3.15, 20, 60);
  }

  private refillQueue(): void {
    const next = this.generator.generateQueue(this.board);
    if (!next) {
      this.queue = [];
      return;
    }
    this.queue = next;
  }

  /** シャッフルで詰みを解消できるか（盤面自体が詰みならもう無理） */
  private canRescueWithShuffle(): boolean {
    return this.shuffleItems > 0 && this.generator.hasAnyPlaceableShape(this.board);
  }

  /**
   * 置ける手がなくなったが、シャッフルはまだ残っている状態。
   * ここではゲームオーバーにせず、シャッフルを促して待つ。
   */
  private enterPinch(): void {
    this.pinch = true;
    this.locked = false;
    fx.banner('置けない！ シャッフル', 'lost');
    this.updateHud();
    this.refreshSettingsButtons();
  }

  private useShuffleItem(): void {
    // ピンチ中は locked が立っていても使わせる（これが本来の使いどころ）
    if (this.shuffleItems <= 0 || this.over || this.isBlocked()) return;
    if (this.locked && !this.pinch) return;

    this.shuffleItems--;
    this.pinch = false;
    this.generator.reset();
    this.refillQueue();
    this.renderedUids = [];
    this.renderTray(true);
    fx.banner('シャッフル', 'fever');
    audio.expand();

    // 引き直しても置けなければ、そこで終わり
    if (!this.hasPlayableMove()) {
      this.updateHud();
      this.gameOver();
      return;
    }
    this.locked = false;
    this.updateHud();
    this.refreshSettingsButtons();
  }

  /* ================= DragHost ================= */

  canStartDrag(): boolean {
    return !this.locked && !this.over && !this.isBlocked();
  }

  /**
   * 操作をふさぐUIが出ているか。
   * フラグを持たずその都度DOMと状態から求めるので、同期ずれが起きない。
   */
  private isBlocked(): boolean {
    if (this.title.isVisible) return true;
    if (!el('overlaySettings').classList.contains('hidden')) return true;
    if (!el('overlayRecords').classList.contains('hidden')) return true;
    if (!el('overlayRanking').classList.contains('hidden')) return true;
    if (!el('overlayName').classList.contains('hidden')) return true;
    // チュートリアルの説明中（実際に置いてもらう段階は操作させる）
    if (this.tutorial.active && !this.tutorial.waitingForPlacement) return true;
    return false;
  }

  pieceAt(slot: number): Piece | null {
    return this.queue[slot] ?? null;
  }

  cellPx(): number {
    return this.renderer.cellPx;
  }

  clientToGrid(x: number, y: number): { row: number; col: number } {
    return this.renderer.clientToGrid(x, y);
  }

  onDragStart(): void {
    audio.unlock();
    audio.pick();
  }

  onDragMove(piece: Piece, row: number, col: number): void {
    const k = `${piece.uid}:${row}:${col}`;
    if (k === this.lastPreviewKey) return;
    this.lastPreviewKey = k;

    // 直前の位置で出していたレインボー予告を戻す
    this.clearRainbowPreview();

    const ok = this.board.canPlace(piece.shape, row, col);
    const cells: Coord[] = piece.shape.cells.map(([dr, dc]) => [row + dr, col + dc] as Coord);

    // まだ離していないが、この位置に置いたら揃うかを先に判定する
    let willClear = false;
    if (ok) {
      const wouldFill = new Set<CellKey>(this.board.placementCells(piece.shape, row, col));
      const lines = this.board.completedLines(wouldFill);
      if (lines.rows.length + lines.cols.length > 0) {
        willClear = true;
        // 揃う対象のうち「すでに置かれているタイル」をレインボーへ差し替える
        const existing = lines.cells.filter((c) => this.board.occupiedCells.has(c));
        this.renderer.setTileImage(existing, IMG_RAINBOW);
        this.renderer.setMatchPreview(existing, true);
        this.previewRainbowCells = existing;
      }
    }

    this.renderer.showGhost(cells, piece.color, ok, willClear);
    // 指の下に隠れても分かるよう、持っているピース自体もレインボーにする
    this.drag.setPreviewImage(willClear ? IMG_RAINBOW : null);
  }

  /** レインボー予告を元の色へ戻す */
  private clearRainbowPreview(): void {
    if (this.previewRainbowCells.length === 0) return;
    this.renderer.setMatchPreview(this.previewRainbowCells, false);
    this.renderer.restoreTileImages(this.previewRainbowCells);
    this.previewRainbowCells = [];
  }

  onDragCancel(): void {
    this.lastPreviewKey = '';
    this.renderer.clearGhost();
  }

  onDragEnd(slot: number, piece: Piece, row: number, col: number): void {
    if (!this.board.canPlace(piece.shape, row, col)) {
      // 置けなかったら元の位置へ戻す
      this.clearRainbowPreview();
      this.drag.returnToTray();
      audio.invalid();
      return;
    }
    // 有効な配置なら、予告で虹色にしたタイルはそのまま消去演出へ引き継ぐ
    this.renderer.setMatchPreview(this.previewRainbowCells, false);
    this.previewRainbowCells = [];
    this.drag.consumeSource();
    void this.resolveTurn(slot, piece, row, col);
  }

  /**
   * 演出の待機。待っている間にリセットされていたら false を返す。
   * 呼び出し側は false なら即座に打ち切る。
   */
  private async hold(ms: number, run: number): Promise<boolean> {
    await wait(ms);
    return run === this.runId;
  }

  /* ================= 1手の処理 ================= */

  /**
   * 仕様どおりの順序で1手を解決する。
   * 1.配置 → 2.ライン判定 → 3.確定 → 4.レインボー/灰色演出 → 5.消去
   * → 6.スコア → 7.コンボ → 8.拡張数 → 9.拡張位置 → 10.拡張演出
   * → 11.ピース生成 → 12.ゲームオーバー判定 → 13.操作再開
   */
  private async resolveTurn(slot: number, piece: Piece, row: number, col: number): Promise<void> {
    const run = this.runId;
    this.locked = true;
    this.renderer.clearGhost();
    this.renderer.clearTargetHint();
    this.previewRainbowCells = [];

    this.runTurns++;

    // 1. ピース配置
    const placed = this.board.place(piece.shape, row, col, piece.color);
    trackMission('place', 1);
    this.queue[slot] = null;
    this.renderer.syncTiles(new Set(placed));
    this.addScore(placed.length * SCORE.TILE);
    audio.place();

    // 2-3. ライン完成判定・確定
    const lines: LineResult = this.board.completedLines();
    const lineCount = lines.rows.length + lines.cols.length;

    if (lineCount > 0) {
      if (!(await this.playLineClear(lines, lineCount, run))) return;
    } else {
      // 揃わなかったときは、置いた猫がひと呼吸沈むだけの小さな演出
      this.playPlacementFizzle(placed, piece.color);
      if (this.comboCount > 0) {
        if (this.feverTurns > 0) {
          // フィーバー中はコンボが切れない
          this.toast('フィーバー中！ コンボキープ', 'fever');
        } else if (this.comboGuards > 0) {
          // ガードが残っていれば1回だけ守る
          this.comboGuards--;
          this.toast('あぶない！ コンボキープ', 'guard');
        } else {
          fx.banner('コンボ終了', 'lost');
          audio.comboLost();
          this.comboCount = 0;
        }
      }
      this.updateHud();
    }

    if (run !== this.runId) return;

    // 11. 新しいピース生成
    if (this.queue.every((p) => p === null)) this.refillQueue();
    this.renderTray();

    // チュートリアルは「置けた」時点で完了させる。
    // ゲームオーバーで早期 return するとカードが出たまま残ってしまうため、
    // 判定より前に呼ぶ。
    this.tutorial.notifyPlacement();

    // 12. ゲームオーバー判定
    // シャッフルが残っているうちは終わらせない。
    // すぐ終わらせるとボタンが無効になり、いちばん使いたい場面で使えなくなる。
    if (!this.hasPlayableMove()) {
      if (this.canRescueWithShuffle()) {
        this.enterPinch();
        return;
      }
      this.gameOver();
      return;
    }

    // 13. 操作再開
    this.afterTurn();
    this.locked = false;
    this.refreshSettingsButtons();
  }

  /** 4〜10 のライン完成演出。途中でリセットされたら false を返す */
  private async playLineClear(
    lines: LineResult,
    lineCount: number,
    run: number,
  ): Promise<boolean> {
    // ---- 追加ルール：揃った列のキャラを先に読んでおく（消すと分からなくなる） ----
    const perLine = lineCells(this.board, lines);
    const sameColors = perLine
      .map((cells) => uniformColor(this.board, cells))
      .filter((c): c is ColorName => c !== null);
    const skills = skillColors(this.board, perLine);
    // アカマル：となりのCosmiiもいっしょに消える
    const extra = skills.includes('red') ? neighborsToClear(this.board, lines.cells, AKAMARU_EXTRA) : [];
    const targets = [...lines.cells, ...extra];
    const nextCombo = this.comboCount + 1;
    const burstPalette = this.lineBurstPalette(targets);
    const burstCenter = this.lineBurstCenter(targets);

    const tileColors = targets
      .map((k) => this.board.occupiedCells.get(k))
      .filter((c): c is ColorName => c !== undefined);
    const bubblePalette = buildPalette(tileColors, nextCombo);
    this.lastBurstPalette = bubblePalette;
    const tuning = tuningFor(nextCombo, bubblePalette);
    const center = this.renderer.gridToClient(burstCenter.row, burstCenter.col);

    // ---- 1. 置いた瞬間にレインボーへ。振動とRGBずれも同時に始める ----
    //   テンポ重視で、待たずに重ねてから一気にはじけさせる。
    this.renderer.flashLine(targets);
    this.renderer.setTileImage(targets, IMG_RAINBOW);
    this.renderer.setTileEffect(targets, 'tile-jitter', true);
    this.renderer.setTileEffect(targets, 'tile-rgb', true);
    audio.dataBurst(lineCount, nextCombo);
    // バグ表現：3コンボ以上は輪郭が一瞬ワイヤーフレーム風になる
    if (nextCombo >= 3) {
      this.renderer.setTileEffect(targets, 'tile-wire', true);
      window.setTimeout(() => this.renderer.setTileEffect(targets, 'tile-wire', false), 90);
    }
    if (!(await this.hold(TIMING.preBurstShake, run))) return false;

    // ---- 2. 中央から潰れる ----
    this.renderer.setTileEffect(targets, 'tile-jitter', false);
    this.renderer.setTileEffect(targets, 'tile-squash', true);
    if (!(await this.hold(TIMING.preBurstSquash, run))) return false;

    // ---- 5〜7. データバブルへ分解して飛び散り、上昇しながら消える ----
    this.renderer.hideTiles(targets);
    for (const k of targets) {
      const p = this.renderer.gridToClient(Math.floor(k / GRID_W), k % GRID_W);
      this.bubbles.emitTile(p.x, p.y, tuning);
    }
    // コンボ段階ごとの追い足し
    if (nextCombo >= 3) this.renderer.flashBlobOutline();
    if (nextCombo >= 4) this.showScanline();
    // 粒子はデータバブル(canvas)が担当するので、DOM側は閃光・肉球・紙吹雪・画面の弾みだけ
    fx.comboBurst(nextCombo, center.x, center.y, burstPalette, false);

    // ---- 9. コンボ表示（分解と同時に出す） ----
    this.showComboPop(nextCombo, lineCount);
    if (nextCombo >= 2) this.bubbles.emitAround(center.x, center.y * 0.62 + 40, 8, bubblePalette);

    if (!(await this.hold(TIMING.burstHold, run))) return false;

    // ---- 8. 対象セルを空き状態へ ----
    this.renderer.resetTileEffects(targets);
    this.board.clearCells(targets);
    this.renderer.syncTiles();
    if (!(await this.hold(TIMING.restoreDelay, run))) return false;

    // ---- スコア ----
    const base = lineBaseScore(lineCount);
    const lineScore = base * comboMultiplier(nextCombo);
    // キャラ揃え：同じキャラだけの列は、その列のぶんが SAME_LINE_MULT 倍
    const sameBonus = lineScore * (sameColors.length / lineCount) * (SAME_LINE_MULT - 1);
    const extraScore = extra.length * AKAMARU_POINTS;
    const gained = this.addScore(lineScore + sameBonus + extraScore);
    fx.scorePop(`+${gained}`, center.x, center.y);
    for (const c of new Set(sameColors)) this.toast(`${CHARA_NAME[c]}そろい！ ×${SAME_LINE_MULT}`, `same-${c}`);
    this.applySkills(skills, extra.length);

    // 7. コンボ更新
    this.stats.totalLines += lineCount;
    trackMission('lines', lineCount);
    trackMission('combo', nextCombo);
    this.runLines += lineCount;
    this.comboCount = nextCombo;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);
    analytics.trackLineClear(nextCombo, lineCount, gained, this.board.activeCount);
    this.feedFever(nextCombo);
    this.updateHud();

    // 揃ったのでコンボのガードを1つ戻す（フタバで増えたぶんはそのまま）
    this.comboGuards = Math.max(this.comboGuards, 1);
    this.updateHud();

    // 8-10. モコモコ拡張
    const ok = await this.expandArea(lines, run);
    if (ok) this.checkMilestones();
    return ok;
  }

  /** キャラスキル（アカマルの追加消去は消す前に済ませてある） */
  private applySkills(colors: readonly ColorName[], akamaruCleared: number): void {
    for (const c of colors) {
      switch (c) {
        case 'red':
          if (akamaruCleared > 0) this.toast(`${SKILLS.red.title}！ +${akamaruCleared}こ`, 'skill-red');
          break;
        case 'green':
          if (this.comboGuards < COMBO_GUARD_MAX) {
            this.comboGuards++;
            this.toast(`${SKILLS.green.title}！ ガード+1`, 'skill-green');
          }
          break;
        case 'blue':
          if (this.shuffleItems < SHUFFLE_MAX) {
            this.shuffleItems++;
            this.toast(`${SKILLS.blue.title}！ シャッフル+1`, 'skill-blue');
          }
          break;
        case 'purpule': {
          // 手持ちのいちばん大きいピースを1マスにする
          let best = -1;
          let bestSize = 1;
          this.queue.forEach((p, i) => {
            if (p && p.shape.size > bestSize) {
              best = i;
              bestSize = p.shape.size;
            }
          });
          const target = best >= 0 ? this.queue[best] : null;
          if (target) {
            this.queue[best] = this.generator.makeFixed('dot', target.color);
            this.toast(`${SKILLS.purpule.title}！`, 'skill-purpule');
          }
          break;
        }
        case 'pink':
          this.bonusCoins += MOMO_COINS;
          this.toast(`${SKILLS.pink.title}！ コイン+${MOMO_COINS}`, 'skill-pink');
          break;
      }
    }
    this.updateHud();
  }

  /** 雲のごほうび：広さが目標に届いたらコインとシャッフル */
  private checkMilestones(): void {
    for (const m of newMilestones(this.board.activeCount, this.milestones)) {
      this.milestones++;
      this.bonusCoins += m.coins;
      if (m.shuffle > 0) this.shuffleItems = Math.min(SHUFFLE_MAX, this.shuffleItems + m.shuffle);
      const extra = m.shuffle > 0 ? `・シャッフル+${m.shuffle}` : '';
      this.toast(`雲レベル${m.level}！ コイン+${m.coins}${extra}`, 'milestone');
      audio.maxArea();
    }
    this.updateHud();
  }

  /**
   * コンボ表示。半透明の猫耳バブルを後ろに敷いて 0.8 秒で消す。
   * 複数ライン同時なら DOUBLE / TRIPLE MATCH を優先する。
   */
  private showComboPop(combo: number, lineCount: number): void {
    const label =
      lineCount >= 2
        ? `${MATCH_WORDS[Math.min(lineCount, MATCH_WORDS.length + 1) - 2] ?? 'MULTI'} MATCH`
        : `${combo} COMBO`;

    const pop = document.createElement('div');
    pop.className = combo >= 4 ? 'combo-pop is-rgb' : 'combo-pop';
    const bubble = document.createElement('div');
    bubble.className = 'combo-pop-bubble';
    const text = document.createElement('div');
    // 色はHUDのコンボバッジとは別物なので、専用クラスだけを使う
    text.className = 'combo-pop-text';
    text.textContent = label;
    pop.append(bubble, text);
    el('fxScreen').appendChild(pop);
    window.setTimeout(() => pop.remove(), 820);
  }

  /** 4コンボ以上：薄い走査線を 0.2 秒だけ流す */
  private showScanline(): void {
    const line = el('scanline');
    line.classList.remove('is-on');
    void line.offsetWidth; // アニメーションを確実に再生させる
    line.classList.add('is-on');
    window.setTimeout(() => line.classList.remove('is-on'), 240);
  }

  /**
   * ラインが揃わなかったときの控えめな演出。
   * 沈む → 灰色を0.1秒 → 小さな灰色の泡2〜4個 → 元の色へ戻す。
   */
  private playPlacementFizzle(cells: readonly CellKey[], color: ColorName): void {
    if (cells.length === 0) return;
    // 置いた猫が軽く沈むだけ。色は変えない（グレーアウトしない）
    this.renderer.setTileEffect(cells, 'tile-sink', true);
    audio.failPuff();

    const first = cells[0];
    if (first !== undefined) {
      const p = this.renderer.gridToClient(Math.floor(first / GRID_W), first % GRID_W);
      this.bubbles.emitSoftPuff(p.x, p.y, TILE_BURST_COLORS[color]);
    }
    const run = this.runId;
    window.setTimeout(() => {
      if (run !== this.runId || this.over) return;
      this.renderer.setTileEffect(cells, 'tile-sink', false);
    }, 240);
  }

  private lineBurstPalette(cells: readonly CellKey[]): string[] {
    const palette: string[] = [];
    for (const k of cells) {
      const color = this.board.occupiedCells.get(k);
      if (!color) continue;
      const css = TILE_BURST_COLORS[color];
      if (!palette.includes(css)) palette.push(css);
    }
    return palette;
  }

  private lineBurstCenter(cells: readonly CellKey[]): { row: number; col: number } {
    if (cells.length === 0) return this.board.centroid();
    let row = 0;
    let col = 0;
    for (const k of cells) {
      row += Math.floor(k / GRID_W);
      col += k % GRID_W;
    }
    return { row: row / cells.length, col: col / cells.length };
  }

  /** 8. 拡張数決定 → 9. 位置選定 → 10. 拡張アニメーション */
  private async expandArea(lines: LineResult, run: number): Promise<boolean> {
    const count = expansionCountFor(this.comboCount);
    if (count <= 0) return true;

    const cells = pickExpansionCells(this.board, count, {
      clearedRows: lines.rows,
      clearedCols: lines.cols,
    });

    // 広げられなかった分はスコアへ変換する（盤面の形の都合で置けないとき）
    const shortfall = count - cells.length;
    if (cells.length === 0) {
      if (shortfall > 0) this.addScore(shortfall * SCORE.MAX_AREA_CELL);
      return true;
    }

    // 10-1. 追加予定位置に小さな白い泡を出し、先にズームを合わせる
    for (const k of cells) this.board.pendingExpansionCells.add(k);
    this.renderer.showPendingBubbles(cells);
    this.renderer.fit(true);
    if (!(await this.hold(200, run))) return false;

    // 10-2〜4. ひとつずつ弾むように膨らませる
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i];
      if (k === undefined) continue;
      this.board.pendingExpansionCells.delete(k);
      this.renderer.removePendingBubble(k);
      this.board.addCell(k);
      this.renderer.syncBlob(new Set([k]));
      audio.expand(i);
      if (!(await this.hold(TIMING.expandPerCell, run))) return false;
    }
    this.renderer.clearPendingBubbles();
    this.board.pendingExpansionCells.clear();

    // 10-5. 表示
    this.addScore(cells.length * SCORE.EXPAND_CELL);
    if (shortfall > 0) this.addScore(shortfall * SCORE.MAX_AREA_CELL);
    fx.banner('エリア拡張', 'area');

    this.renderer.fit(true);
    this.updateHud();
    return this.hold(TIMING.newCellBlink * 0.5, run);
  }

  private feedFever(combo: number): void {
    if (combo < 2 || this.feverTurns > 0) return;
    this.feverGauge = Math.min(FEVER_MAX, this.feverGauge + Math.min(combo - 1, 3));
    if (this.feverGauge >= FEVER_MAX) {
      this.feverGauge = 0;
      this.feverTurns = FEVER_TURNS;
      this.feverFresh = true;
      analytics.trackFeverStart(combo, this.score, this.board.activeCount);
      fx.feverBurst();
      audio.maxArea();
    }
  }

  private afterTurn(): void {
    if (this.feverTurns <= 0) {
      this.updateHud();
      return;
    }
    if (this.feverFresh) {
      this.feverFresh = false;
      this.updateHud();
      return;
    }
    this.feverTurns = Math.max(0, this.feverTurns - 1);
    this.updateHud();
  }


  /* ================= ゲームオーバー ================= */

  private hasPlayableMove(): boolean {
    const live = this.queue.filter((p): p is Piece => p !== null);
    if (live.length === 0) return false;
    return live.some((p) => this.board.canPlaceAnywhere(p.shape));
  }

  private gameOver(): void {
    this.over = true;
    this.locked = true;
    this.pinch = false;
    // 決着がついたので中断データは破棄する
    clearRun();
    // 累計記録を更新する
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.maxCombo);
    this.stats.maxArea = Math.max(this.stats.maxArea, this.board.activeCount);
    saveStats(this.stats);
    trackMission('score', this.score);
    trackMission('area', this.board.activeCount);
    analytics.trackGameOver(this.score, this.maxCombo, this.board.activeCount, this.stats.totalLines);
    this.title.refresh();
    // 待機ピースがどこにも置けなくなった状態を、灰色バージョンで表す
    el('finalScore').textContent = String(this.score);
    el('finalCombo').textContent = String(this.maxCombo);
    el('finalArea').textContent = String(this.board.activeCount);
    el('finalRank').textContent = '—';
    if (this.dailyDayKey) {
      // きょうのチャレンジはその日のベストだけ記録し、週間ランキングには送らない
      const updated = recordDaily(this.dailyDayKey, this.score);
      el('finalBest').textContent = String(loadDailyBest());
      el('finalRank').textContent = updated ? 'きょうのベスト更新！' : 'きょうのチャレンジ';
    } else {
      el('finalBest').textContent = String(this.allTimeBest);
    }
    this.awardCoins();
    this.refreshReviveButton();
    audio.gameOver();
    void this.playGameOverFade();
    if (!this.dailyDayKey) void this.submitRanking();
  }

  /**
   * ゲームオーバー演出。
   * 置かれているタイルを上の行から順に灰色へ落としていき、
   * 全部落ちてから結果画面を出す。
   */
  private async playGameOverFade(): Promise<void> {
    const run = this.runId;
    const cells = [...this.board.occupiedCells.keys()].sort((a, b) => a - b);

    // 1マスあたりの間隔。数が多いときは詰めて、全体が長引かないようにする
    const step = Math.max(24, Math.min(70, Math.round(TIMING.gameOverFade / Math.max(1, cells.length))));

    for (const k of cells) {
      if (run !== this.runId) return;
      this.renderer.setTileImage([k], IMG_GRAY);
      this.renderer.setTileEffect([k], 'tile-dim', true);
      await wait(step);
    }
    if (run !== this.runId) return;

    // 待機ピースも最後に灰色へ
    for (const img of el('tray').querySelectorAll<HTMLImageElement>('img.piece-tile')) {
      // 元の色を画像名から読み取り、そのキャラの灰色版にする
      const name = /\/([a-z]+)\.png$/.exec(img.src)?.[1] ?? '';
      img.src = imgSrc(IMG_GRAY, normalizeColor(name) ?? undefined);
    }
    el('tray').classList.add('is-dead');

    await wait(260);
    if (run !== this.runId) return;
    el('overlayGameOver').classList.remove('hidden');
  }

  /**
   * ランキングへスコアを送る。
   * 通信できなくてもゲームの進行には影響させない（結果表示だけ控えめに変える）。
   */
  private async submitRanking(): Promise<void> {
    if (!ranking.isConfigured) {
      el('finalRank').textContent = '—';
      return;
    }
    el('finalRank').textContent = '送信中…';

    const result = await ranking.submit({
      name: loadPlayerName(),
      score: this.score,
      maxCombo: this.maxCombo,
      area: this.board.activeCount,
      linesCleared: this.runLines,
      turns: this.runTurns,
      durationMs: Date.now() - this.runStartedAt,
    });

    const cell = el('finalRank');
    if (!result) {
      cell.textContent = 'オフライン';
      return;
    }
    if (result.status === 'rate_limited') {
      cell.textContent = 'あとで再挑戦';
      return;
    }
    if (result.status === 'rejected') {
      cell.textContent = '記録対象外';
      return;
    }
    if (result.status === 'error') {
      cell.textContent = '登録できません';
      return;
    }
    cell.textContent =
      result.rank !== null && result.total !== null
        ? `${result.rank}位 / ${result.total}人`
        : '登録しました';
    this.title.refreshRank();
  }

  /**
   * このプレイで得たコインを配る。
   * 復活して続けた場合に二重取りしないよう、既に配った分との差だけを足す。
   */
  private awardCoins(): void {
    const total = Math.floor(this.score / COIN_PER_SCORE);
    let gain = Math.max(0, total - this.coinsAwardedThisRun);
    if (this.coinsAwardedThisRun === 0) gain = Math.max(COIN_MIN_REWARD, gain);
    this.coinsAwardedThisRun = Math.max(total, this.coinsAwardedThisRun);
    // スキル・雲のごほうびのぶん（復活後に二重取りしないよう差分だけ）
    gain += Math.max(0, this.bonusCoins - this.bonusAwarded);
    this.bonusAwarded = this.bonusCoins;
    if (gain <= 0) return;

    // ミッションの報酬などで増えている場合があるので、保存値から足す
    this.coins = loadCoins() + gain;
    saveCoins(this.coins);
    el('coinCount').textContent = String(this.coins);
    el('finalCoins').textContent = `+${gain}`;
  }

  /** いま復活できるか */
  private canRevive(): boolean {
    this.coins = loadCoins();
    return !this.revivedThisRun && this.coins >= REVIVE_COST;
  }

  /** ゲームオーバー画面の復活ボタンの表示を状態に合わせる */
  private refreshReviveButton(): void {
    const btn = document.getElementById('btnRevive') as HTMLButtonElement | null;
    const label = document.getElementById('btnReviveLabel');
    const cost = document.getElementById('reviveCost');
    if (!btn || !label || !cost) return;

    cost.textContent = String(REVIVE_COST);
    if (this.revivedThisRun) {
      label.textContent = '復活は1回まで';
      btn.disabled = true;
    } else if (this.coins < REVIVE_COST) {
      label.textContent = 'コインが足りない';
      btn.disabled = true;
    } else {
      label.textContent = 'コインで復活';
      btn.disabled = false;
    }
  }

  /**
   * コインを払って続きから遊ぶ。
   * 盤面の猫だけを消し、スコア・エリア・コインの残高は引き継ぐ。
   */
  private reviveWithCoins(): void {
    if (!this.canRevive()) return;

    this.coins = loadCoins() - REVIVE_COST;
    saveCoins(this.coins);
    this.revivedThisRun = true;

    // 進行中の後始末が残っていても、ここから先は新しい状態として扱う
    this.runId++;
    this.bubbles.clear();

    el('overlayGameOver').classList.add('hidden');
    el('tray').classList.remove('is-dead');

    // 置かれている猫をすべて消す。モコモコの広さとスコアはそのまま
    this.board.clearCells([...this.board.occupiedCells.keys()]);
    this.renderer.rebuild();
    this.renderer.fit(true);

    this.over = false;
    this.locked = false;
    this.pinch = false;
    this.comboCount = 0;
    this.previewRainbowCells = [];
    this.lastPreviewKey = '';

    this.queue = [];
    this.renderedUids = [];
    this.refillQueue();
    this.renderTray(true);
    this.updateHud();

    fx.banner('ふっかつ', 'fever');
    audio.expand();
    analytics.trackRevive(this.score, REVIVE_COST);
  }

  /* ================= TutorialHost ================= */

  showPlacementHint(): void {
    const piece = this.queue.find((p): p is Piece => p !== null);
    if (!piece) return;
    const spot = this.findCenteredPlacement(piece);
    if (!spot) return;
    this.renderer.showTargetHint(this.board.placementCells(piece.shape, spot.row, spot.col));
  }

  hidePlacementHint(): void {
    this.renderer.clearTargetHint();
  }

  /** 見本として分かりやすい、盤面中央に近い置き場所を選ぶ */
  private findCenteredPlacement(piece: Piece): { row: number; col: number } | null {
    const spots = this.board.allPlacements(piece.shape);
    if (spots.length === 0) return null;
    const c = this.board.centroid();
    let best = spots[0] ?? null;
    let bestD = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.row + piece.shape.h / 2 - c.row, s.col + piece.shape.w / 2 - c.col);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  /* ================= UI 配線 ================= */

  private bindUi(): void {
    const settings = el('overlaySettings');
    const optSound = el('optSound') as HTMLInputElement;
    const optVibe = el('optVibe') as HTMLInputElement;
    optSound.checked = this.options.sound;
    optVibe.checked = this.options.vibe;

    el('btnSettings').addEventListener('click', () => {
      this.refreshSettingsButtons();
      settings.classList.remove('hidden');
    });
    el('btnCloseSettings').addEventListener('click', () => settings.classList.add('hidden'));
    el('btnSaveHome').addEventListener('click', () => this.saveAndGoHome());
    el('btnRestart').addEventListener('click', () => {
      settings.classList.add('hidden');
      this.tutorial.skip();
      this.title.hide();
      clearRun();
      this.stats.plays++;
      trackMission('plays', 1);
      saveStats(this.stats);
      this.reset();
    });
    el('btnRetry').addEventListener('click', () => {
      clearRun();
      this.stats.plays++;
      trackMission('plays', 1);
      saveStats(this.stats);
      this.reset();
    });
    el('btnRevive').addEventListener('click', () => this.reviveWithCoins());
    el('btnToTitle').addEventListener('click', () => this.returnToTitle());
    el('btnShuffle').addEventListener('click', () => this.useShuffleItem());

    optSound.addEventListener('change', () => {
      this.options.sound = optSound.checked;
      saveOptions(this.options);
      analytics.trackSetting('sound', this.options.sound);
      audio.unlock();
    });
    optVibe.addEventListener('change', () => {
      this.options.vibe = optVibe.checked;
      saveOptions(this.options);
      analytics.trackSetting('vibe', this.options.vibe);
    });

    // ランキングに出す名前。空なら既定名に戻す
    const nameInput = el('optPlayerName') as HTMLInputElement;
    nameInput.value = loadPlayerName();
    const commitName = (): void => {
      savePlayerName(nameInput.value);
      nameInput.value = loadPlayerName();
    };
    nameInput.addEventListener('change', commitName);
    nameInput.addEventListener('blur', commitName);
    // 最初のユーザー操作で AudioContext を解錠する（タイトルの ▶ を含む）
    document.addEventListener('pointerdown', () => audio.unlock(), { once: true });

    // iOS のダブルタップズーム抑止
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  private installResizeHandler(): void {
    let timer = 0;
    const relayout = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        this.bubbles.resize();
        this.renderer.fit(false);
        this.renderTray(true);
      }, 90);
    };
    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', relayout);
    window.visualViewport?.addEventListener('resize', relayout);
  }

  /* ================= テスト用フック ================= */

  /** デバッグ用（テストから盤面を触るため） */
  debug(): { board: Board; cellKey: typeof key } {
    return { board: this.board, cellKey: key };
  }

  /** テスト用: 指定スロットのピースが置ける場所を返す */
  testFindSpot(slot: number): { row: number; col: number } | null {
    const piece = this.queue[slot] ?? null;
    if (!piece) return null;
    return this.findCenteredPlacement(piece);
  }

  /** テスト用: 形状を決め打ちして指定位置へ置き、通常の1手処理を走らせる */
  testPlaceAt(row: number, col: number, shapeId: string): void {
    const piece = this.generator.makeFixed(shapeId, 'pink');
    this.queue[0] = piece;
    this.renderedUids[0] = null;
    this.renderTray();
    void this.resolveTurn(0, piece, row, col);
  }

  /** テスト用: 操作をブロックしている要因を返す */
  testState(): {
    locked: boolean;
    blocked: boolean;
    over: boolean;
    titleVisible: boolean;
    canDrag: boolean;
    queue: number;
  } {
    return {
      locked: this.locked,
      blocked: this.isBlocked(),
      over: this.over,
      titleVisible: this.title.isVisible,
      canDrag: this.canStartDrag(),
      queue: this.queue.filter((p) => p !== null).length,
    };
  }

  /** テスト用: 中断データが存在するか */
  testHasSavedRun(): boolean {
    return hasSavedRun();
  }

  /** テスト用: 手持ちスロットのピースをその座標へ置けるか */
  testCanPlaceQueued(slot: number, row: number, col: number): boolean {
    const piece = this.queue[slot] ?? null;
    if (!piece) return false;
    return this.board.canPlace(piece.shape, row, col);
  }

  /** テスト用: 直前の消去で使ったデータバブルの色 */
  testLastBurstPalette(): readonly string[] {
    return this.lastBurstPalette;
  }

  /** テスト用: 内部が想定しているセル幅と、実際に画面に出ているセル幅 */
  testCellMetrics(): { assumed: number; shown: number } {
    const inner = el('boardInner');
    const rect = inner.getBoundingClientRect();
    return { assumed: this.renderer.cellPx, shown: rect.width / GRID_W };
  }

  /** テスト用: 表示中の粒子数 */
  testBubbleCount(): number {
    return this.bubbles.activeCount;
  }

  /** テスト用: モコモコが連結しているか */
  testIsConnected(): boolean {
    return isConnected(this.board.activeCells);
  }

  /** テスト用: 盤面と手持ちを決め打ちで組み立てる */
  testSetup(
    active: readonly (readonly [number, number])[],
    occupied: readonly (readonly [number, number])[],
    queueShapeIds: readonly string[],
  ): void {
    this.board.activeCells.clear();
    this.board.occupiedCells.clear();
    this.board.pendingExpansionCells.clear();
    for (const [r, c] of active) this.board.activeCells.add(key(r, c));
    for (const [r, c] of occupied) this.board.occupiedCells.set(key(r, c), 'pink');
    this.queue = queueShapeIds.map((id) => this.generator.makeFixed(id, 'blue'));
    this.renderedUids = [];
    this.over = false;
    this.locked = false;
    // 盤面を組み直したらコンボも0に戻す（検証を毎回同じ条件から始められるように）
    this.comboCount = 0;
    this.renderer.rebuild();
    this.renderer.fit(false);
    this.renderTray(true);
    this.updateHud();
  }

  /** テスト用：追加ルールの状態 */
  testRules(): {
    comboGuards: number;
    shuffleItems: number;
    bonusCoins: number;
    milestones: number;
    feverTurns: number;
    score: number;
    combo: number;
    daily: string | null;
    queue: (string | null)[];
    area: number;
    occupied: number;
  } {
    return {
      comboGuards: this.comboGuards,
      shuffleItems: this.shuffleItems,
      bonusCoins: this.bonusCoins,
      milestones: this.milestones,
      feverTurns: this.feverTurns,
      score: this.score,
      combo: this.comboCount,
      daily: this.dailyDayKey,
      queue: this.queue.map((p) => (p ? p.shape.id : null)),
      area: this.board.activeCount,
      occupied: this.board.occupiedCells.size,
    };
  }

  /** テスト用：セルの色を決める */
  testPaint(cells: readonly (readonly [number, number, ColorName])[]): void {
    for (const [r, c, color] of cells) this.board.occupiedCells.set(key(r, c), color);
    this.renderer.rebuild();
  }

  /** テスト用：置くピースの色を決めて置く */
  testPlaceColored(row: number, col: number, shapeId: string, color: ColorName): void {
    const piece = this.generator.makeFixed(shapeId, color);
    this.queue[0] = piece;
    this.renderedUids[0] = null;
    this.renderTray();
    void this.resolveTurn(0, piece, row, col);
  }

  /** テスト用：フィーバー・ガード・手持ちを直接決める */
  testSetRules(o: { fever?: number; guards?: number; queue?: string[]; combo?: number }): void {
    if (o.fever !== undefined) this.feverTurns = o.fever;
    if (o.guards !== undefined) this.comboGuards = o.guards;
    if (o.combo !== undefined) this.comboCount = o.combo;
    if (o.queue) {
      this.queue = o.queue.map((id) => this.generator.makeFixed(id, 'blue'));
      this.renderedUids = [];
      this.renderTray(true);
    }
    this.updateHud();
  }

  /** テスト用：雲のごほうびを判定する */
  testCheckMilestones(): void {
    this.checkMilestones();
  }

  /** テスト用: エリア上限まで一気に拡張する */
  /** テスト用：シャッフルの残数を直接決める */
  testSetShuffleItems(n: number): void {
    this.shuffleItems = Math.max(0, Math.round(n));
    this.updateHud();
  }

  testFillArea(): void {
    let guard = 0;
    while (!this.board.isAtMaxArea && guard++ < 200) {
      const cells = pickExpansionCells(this.board, 3, { clearedRows: [], clearedCols: [] });
      if (cells.length === 0) break;
      for (const k of cells) this.board.addCell(k);
    }
    this.renderer.syncBlob();
    this.renderer.fit(true);
    this.updateHud();
  }
}
