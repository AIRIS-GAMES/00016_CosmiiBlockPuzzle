import { SCORE, GRID_W, GRID_H, QUEUE_SIZE, IMG_RAINBOW, IMG_GRAY, TIMING, FEVER_MAX, FEVER_TURNS, comboMultiplier, lineBaseScore, expansionCountFor, imgSrc, normalizeColor, COIN_PER_SCORE, COIN_MIN_REWARD, REVIVE_COST, } from './config.js';
import { Board } from './board.js';
import { Renderer, buildPieceElement } from './render.js';
import { PieceGenerator, SMALL_SHAPES, setFavoredColor } from './pieces.js';
import { pickExpansionCells, pickRandomExpansionCells } from './expansion.js';
import { DragController } from './input.js';
import { Tutorial } from './tutorial.js';
import { Title } from './title.js';
import { StoryUI, goalIcon } from './story-ui.js';
import { EXTRA_MOVES, EXTRA_MOVES_COST, FIRST_CLEAR_COINS, MOVE_BONUS, STAR_COINS, CHAPTERS, findStage, recordClear, stageCells, } from './story.js';
import { audio } from './audio.js';
import { analytics } from './analytics.js';
import { trackMission } from './missions.js';
import { CHARA_NAME, COMBO_GUARD_MAX, FEVER_SCORE_MULT, SAME_LINE_MULT, SHUFFLE_MAX, lineCells, newMilestones, uniformColor, } from './rules.js';
import { GAUGE_MAX, GAUGE_NEED_MAX, GAUGE_STEP, freshNeed, HEART_MULT, SKILL_CELL_POINTS, SKILL_DEFS, SPROUT_MIN, SPROUT_MAX, aimArea, blastCells, emptyGauges, feedGauges, isReady, normalizeGauges, } from './skills.js';
import { countDailyPlay, dailyDay, dailyRandom, loadDailyBest, recordDaily } from './daily.js';
import * as fx from './effects.js';
import { ranking } from './ranking.js';
import { DataBubbleField, buildPalette, tuningFor } from './bubbles.js';
import { loadWeeklyBest, saveWeeklyBest, loadAllTimeBest, saveAllTimeBest, loadOptions, saveOptions, loadStats, saveStats, loadPlayerName, savePlayerName, loadCoins, saveCoins, saveRun, loadRun, clearRun, hasSavedRun, } from './storage.js';
import { key, wait, clamp, isConnected, setRng, pickRandom, random, SeededRandom, setWaitScale } from './util.js';
const el = (id) => {
    const found = document.getElementById(id);
    if (!found)
        throw new Error(`要素が見つかりません: #${id}`);
    return found;
};
/** 複数ライン同時消しの呼び名（2ライン以上） */
const MATCH_WORDS = ['DOUBLE', 'TRIPLE', 'QUAD', 'PENTA'];
/** タイルの色 → 演出で使う代表色（濃いめに取ってはっきり見せる） */
const TILE_BURST_COLORS = {
    pink: '#ff6fae',
    blue: '#3aa6f2',
    green: '#8cc63f',
    red: '#ff3348',
    purpule: '#b25cf0',
};
/** 能力ボタンの並び */
const SKILL_ORDER = ['red', 'blue', 'green', 'purpule', 'pink'];
/** おじゃまの「ねぼすけ」：出はじめる点・出る確率（広がるたび）・同時にいる最大数・起こしたときの点 */
const JAMA_FROM_SCORE = 2000;
const JAMA_CHANCE_MIN = 0.12;
const JAMA_CHANCE_MAX = 0.5;
const JAMA_MAX = 3;
const JAMA_WAKE_POINTS = 50;
/**
 * イベント（エンドレスだけ）。黒いコスミーが、ときどきいたずらしに来る。
 * ・ピースどろぼう：手持ちを1つ持っていく。THIEF_TURNS 手のうちに2コンボで取りかえす
 * ・くろい雲：雲のふちの2マスをふさぐ。CLOUD_TURNS 手のうちに1列そろえると晴れて、雲が広がる
 */
const EVENT_FROM_SCORE = 2000;
const EVENT_MAX_PER_RUN = 2;
const THIEF_TURNS = 3;
const CLOUD_TURNS = 4;
const CLOUD_CELLS = 2;
const EVENT_WIN_POINTS = 300;
const EVENT_WIN_COINS = 5;
/** エンドレスで、雲がこの大きさをこえると広がりにくくなる */
const GROW_SLOW_AT = 36;
const GROW_HARD_AT = 64;
/** 能力のカットインを見せてから効果を出すまでの時間 */
const CUTIN_HOLD_MS = 620;
/** エンドレスで、見た目が「よぞら」「ギャラクシー」にかわる点 */
const TIER1_SCORE = 10000;
const TIER2_SCORE = 30000;
/** エンドレスで、この点までは、始まってすぐ詰んだら手持ちをとりかえて助ける */
const EARLY_MERCY_SCORE = 1500;
/** エンドレスで、この点までは今までどおりやさしい */
const ENDLESS_EASY_UNTIL = 500;
/** そこからこの点数ぶんかけて、いちばんきびしくなる */
const ENDLESS_HARD_SPAN = 7000;
export class Game {
    constructor() {
        this.board = new Board();
        this.generator = new PieceGenerator();
        /** 表示中のピース（使用済みは null） */
        this.queue = [];
        /** トレイに描画済みのピースUID（差分描画用） */
        this.renderedUids = [];
        this.score = 0;
        this.comboCount = 0;
        this.maxCombo = 0;
        this.feverGauge = 0;
        this.feverTurns = 0;
        this.feverFresh = false;
        /** シャッフルはなくした（ボタンも出さない）。古い保存データとテストのために数だけ残す */
        this.shuffleItems = 0;
        /** 揃わない手を打ってもコンボを守れる残り回数 */
        this.comboGuards = 1;
        /** スキル・雲のごほうびで増えた、このプレイのコイン（ゲームオーバーで配る） */
        this.bonusCoins = 0;
        this.bonusAwarded = 0;
        /** 届いた雲のごほうびの数 */
        this.milestones = 0;
        /** きょうのチャレンジ中ならその日付、通常プレイなら null */
        this.dailyDayKey = null;
        /** ストーリーのステージ中なら、その状態 */
        this.stage = null;
        this.dailyRng = null;
        /** キャラの能力ゲージ（その色の Cosmii を消した数） */
        this.gauges = emptyGauges();
        /** 満タンに必要な数（エンドレスでは使うたびにふえる） */
        this.gaugeNeed = freshNeed();
        /** ばくはつで、盤面の場所を選んでいる最中のキャラ */
        this.aiming = null;
        /** 前の版の「ほめほめ」の待ち状態（中断データの読み戻しのために残す。新しくは立たない） */
        this.heartPending = false;
        /** 置ける手がなく、シャッフルか能力を待って止まっている状態 */
        this.pinch = false;
        /* --- コイン --- */
        this.coins = 0;
        /** このプレイで復活を使ったか（復活は1プレイに1回だけ） */
        this.revivedThisRun = false;
        /** このプレイで既に配ったコイン枚数（復活後に二重取りしないため） */
        this.coinsAwardedThisRun = 0;
        this.weeklyBest = 0;
        this.allTimeBest = 0;
        /** 演出中は操作を受け付けない */
        this.locked = false;
        this.over = false;
        /**
         * 1プレイごとに増える識別子。
         * 演出の途中でリセットされた場合、古い演出が新しい盤面へ書き込むのを防ぐ。
         */
        this.runId = 0;
        /* --- ランキング送信用に、この1プレイぶんだけを数える --- */
        this.runTurns = 0;
        this.runLines = 0;
        this.runStartedAt = Date.now();
        this.lastPreviewKey = '';
        /** 直前のライン消去で使ったデータバブルの色（テスト検証用） */
        this.lastBurstPalette = [];
        /** ドラッグ中に「揃う」予告としてレインボーへ差し替えたセル */
        this.previewRainbowCells = [];
        /** ストーリーで、詰んだときの手持ちとりかえを使ったか（1ステージ1回） */
        this.stageMercyUsed = false;
        /** このプレイを始めたときの自己ベスト（NEW BEST の判定用） */
        this.bestAtRunStart = 0;
        /** いま起きているイベント */
        this.event = null;
        this.eventsThisRun = 0;
        /** 次のイベントを起こしてよい手数（0＝まだ決めていない） */
        this.nextEventTurn = 0;
        /** エンドレスの見た目の段階（10000点・30000点でかわる） */
        this.tier = 0;
        this.cardColor = null;
        this.skillInfoTimer = 0;
        this.options = loadOptions();
        audio.bindOptions(this.options);
        audio.bindLifecycle();
        this.renderer = new Renderer(this.board);
        this.drag = new DragController(el('tray'), el('dragLayer'), this);
        this.bubbles = new DataBubbleField(el('fxCanvas'));
        this.tutorial = new Tutorial(this);
        this.title = new Title(this);
        this.story = new StoryUI(this);
        this.stats = loadStats();
        this.coins = loadCoins();
        this.weeklyBest = loadWeeklyBest();
        this.allTimeBest = loadAllTimeBest();
        this.bindUi();
        this.installResizeHandler();
    }
    /* ================= 起動 ================= */
    /** 起動時。盤面を用意したうえでタイトル画面を出す */
    start() {
        this.dailyDayKey = null;
        this.stage = null;
        this.reset();
        this.title.show();
    }
    /* ================= TitleHost ================= */
    /** タイトルの ▶。中断データがあれば再開、無ければ新規開始 */
    onPlay() {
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
    onNewGame() {
        this.dailyDayKey = null;
        this.stage = null;
        clearRun();
        this.stats.plays++;
        trackMission('plays', 1);
        saveStats(this.stats);
        this.reset();
        analytics.trackGameStart('new');
        if (Tutorial.shouldRun())
            this.tutorial.start();
    }
    /** きょうのチャレンジを始める（中断データは破棄） */
    onDaily() {
        clearRun();
        this.stage = null;
        this.dailyDayKey = dailyDay();
        countDailyPlay(this.dailyDayKey);
        this.stats.plays++;
        trackMission('plays', 1);
        saveStats(this.stats);
        this.reset();
        analytics.trackGameStart('new');
    }
    /** 初回入力などで名前が変わったら、設定画面の入力欄にも反映する */
    onPlayerNameChanged() {
        const input = document.getElementById('optPlayerName');
        if (input)
            input.value = loadPlayerName();
    }
    onOpenSettings() {
        this.refreshSettingsButtons();
        el('overlaySettings').classList.remove('hidden');
    }
    /** あそびかた：チュートリアルをもう一度見る */
    onReplayTutorial() {
        this.dailyDayKey = null;
        this.stage = null;
        this.reset();
        analytics.trackTutorialReplay();
        this.tutorial.start();
    }
    /** ゲームオーバーからタイトルへ戻る */
    returnToTitle() {
        el('overlayGameOver').classList.add('hidden');
        this.dailyDayKey = null;
        this.stage = null;
        this.reset();
        this.title.show();
    }
    /* ================= ストーリー（StoryHost） ================= */
    /** タイトルの「ストーリー」：マップを開く */
    onStory() {
        this.stage = null;
        this.story.open();
    }
    /** マップの「＜」：タイトルへ */
    storyToTitle() {
        this.stage = null;
        this.reset();
        this.title.show();
    }
    currentCoins() {
        this.coins = loadCoins();
        return this.coins;
    }
    /** ステージを始める。盤面の形・置いてある Cosmii はステージの決まりどおり */
    startStage(id) {
        const found = findStage(id);
        if (!found)
            return;
        this.dailyDayKey = null;
        this.stage = { chapter: found.chapter, def: found.stage, movesLeft: found.stage.moves, progress: 0, extended: false };
        for (const o of ['overlayStageClear', 'overlayStageFail', 'overlayStage'])
            el(o).classList.add('hidden');
        this.story.close();
        this.title.hide();
        trackMission('plays', 1);
        this.reset();
        // 盤面をステージの形に置きかえる
        const { active, filled } = stageCells(found.stage);
        this.board.activeCells.clear();
        this.board.occupiedCells.clear();
        this.board.blockers.clear();
        this.board.darkCells.clear();
        this.board.pendingExpansionCells.clear();
        for (const [r, c] of active)
            this.board.activeCells.add(key(r, c));
        for (const [r, c, color] of filled)
            this.board.occupiedCells.set(key(r, c), color);
        // 2編からは、3・6・9面のはじめに、ねぼすけが1体寝ころんでいる
        if (this.storyJama().start) {
            const free = [...this.board.activeCells].filter((k) => !this.board.occupiedCells.has(k));
            const k = free[Math.floor(random() * free.length)];
            if (k !== undefined) {
                this.board.occupiedCells.set(k, 'purpule');
                this.board.blockers.add(k);
            }
        }
        this.renderer.rebuild();
        this.renderer.fit(false);
        this.queue = [];
        this.renderedUids = [];
        this.refillQueue();
        this.renderTray(true);
        this.updateHud();
        analytics.trackGameStart('new');
    }
    /** しっぱいから、コインを払って手数を足す */
    continueStage() {
        const st = this.stage;
        if (!st || st.extended)
            return;
        this.coins = loadCoins();
        if (this.coins < EXTRA_MOVES_COST)
            return;
        this.coins -= EXTRA_MOVES_COST;
        saveCoins(this.coins);
        st.extended = true;
        st.movesLeft += EXTRA_MOVES;
        this.over = false;
        this.locked = false;
        // 置けなくてしっぱいしたときは、盤面の Cosmii を片づけてから続ける
        if (!this.hasPlayableMove()) {
            this.board.occupiedCells.clear();
            this.board.blockers.clear();
            this.board.darkCells.clear();
            this.renderer.syncTiles();
            el('tray').classList.remove('is-dead');
            this.queue = [];
            this.renderedUids = [];
            this.refillQueue();
        }
        this.renderTray(true);
        this.updateHud();
    }
    /** 目標の進みを数え直す（消した Cosmii・列は stageOnCleared で足す） */
    stageProgress() {
        const st = this.stage;
        if (!st)
            return 0;
        const g = st.def.goal;
        if (g.type === 'score')
            return this.score;
        if (g.type === 'area')
            return this.board.activeCount;
        return st.progress;
    }
    stageTarget() {
        return this.stage?.def.goal.target ?? 0;
    }
    /** 消した Cosmii と列の数を、ステージの目標に足す */
    stageOnCleared(colors, lineCount) {
        const st = this.stage;
        if (!st)
            return;
        const g = st.def.goal;
        if (g.type === 'color')
            st.progress += colors.filter((c) => c === g.color).length;
        else if (g.type === 'lines')
            st.progress += lineCount;
    }
    /**
     * 1手ごとのステージ判定。クリアかしっぱいで終わったら true
     */
    checkStageEnd() {
        const st = this.stage;
        if (!st)
            return false;
        if (this.stageProgress() >= this.stageTarget()) {
            void this.stageClear();
            return true;
        }
        if (st.movesLeft <= 0) {
            this.stageFail('moves');
            return true;
        }
        return false;
    }
    async stageClear() {
        const st = this.stage;
        if (!st)
            return;
        const run = this.runId;
        this.over = true;
        this.locked = true;
        this.pinch = false;
        fx.banner('クリア！', 'fever');
        audio.maxArea();
        // のこり手数をボーナス点に
        const moveBonus = st.movesLeft * MOVE_BONUS;
        if (moveBonus > 0) {
            await wait(500);
            if (run !== this.runId)
                return;
            this.score += moveBonus;
            el('scoreValue').textContent = String(this.score);
            this.toast(`のこり${st.movesLeft}手ボーナス +${moveBonus}`, 'fever');
        }
        const result = recordClear(st.def, this.score);
        const coins = (result.first ? FIRST_CLEAR_COINS : 0) + result.newStars * STAR_COINS;
        if (coins > 0) {
            this.coins = loadCoins() + coins;
            saveCoins(this.coins);
            el('coinCount').textContent = String(this.coins);
        }
        const isLast = st.chapter.stages[st.chapter.stages.length - 1] === st.def;
        this.stats.maxCombo = Math.max(this.stats.maxCombo, this.maxCombo);
        saveStats(this.stats);
        trackMission('score', this.score);
        await wait(900);
        if (run !== this.runId)
            return;
        this.story.showClear({
            stage: st.def,
            chapter: st.chapter,
            score: this.score,
            stars: result.stars,
            coins,
            moveBonus,
            chapterDone: isLast && result.first,
        });
    }
    stageFail(reason) {
        const st = this.stage;
        if (!st)
            return;
        this.over = true;
        this.locked = true;
        this.pinch = false;
        audio.gameOver();
        fx.banner(reason === 'moves' ? '手数ぎれ…' : '置けない…', 'lost');
        const info = {
            stage: st.def,
            reason,
            progress: this.stageProgress(),
            target: this.stageTarget(),
            canContinue: !st.extended,
        };
        window.setTimeout(() => this.story.showFail(info), 900);
    }
    /** ステージ中の上の表示（目標とのこり手数） */
    renderStageHud() {
        const st = this.stage;
        document.body.classList.toggle('is-stage', st !== null);
        // 編ごとのスキン（ほかのゲーム風の見た目）
        if (st?.chapter.skin)
            document.body.dataset['skin'] = st.chapter.skin;
        else
            delete document.body.dataset['skin'];
        if (!st)
            return;
        const goal = el('stageGoal');
        goal.textContent = '';
        const n = document.createElement('b');
        n.textContent = `${Math.min(this.stageProgress(), this.stageTarget())} / ${this.stageTarget()}`;
        goal.append(goalIcon(st.def.goal), n);
        goal.classList.toggle('is-done', this.stageProgress() >= this.stageTarget());
        el('stageMoves').textContent = String(st.movesLeft);
        el('stageHud').classList.toggle('is-low', st.movesLeft <= 3);
    }
    /**
     * 「保存してホームへ」。
     * 進行中なら盤面・手持ち・スコアを保存し、タイトルへ戻る。
     */
    saveAndGoHome() {
        // 演出中は盤面が確定していないので保存できない。
        // ボタン側で無効化しているが、念のためここでも弾いて取りこぼしを防ぐ。
        if (this.locked && !this.over)
            return;
        el('overlaySettings').classList.add('hidden');
        // ストーリーのステージは保存せず、マップへ戻る（エンドレスの中断データは消さない）
        if (this.stage) {
            this.stage = null;
            this.reset();
            this.story.open();
            return;
        }
        if (!this.over)
            saveRun(this.serializeRun());
        this.returnToTitle();
    }
    /**
     * 設定画面のボタンの有効/無効を現在の状態に合わせる。
     * 「保存してホームへ」は演出中に押されると保存できないので、そのあいだは無効化する。
     */
    refreshSettingsButtons() {
        const save = document.getElementById('btnSaveHome');
        if (!save)
            return;
        const busy = this.locked && !this.over;
        save.disabled = busy;
        save.title = busy ? '演出が終わるまで待ってください' : '';
    }
    /** 現在の進行状況を保存用の形に変換する */
    serializeRun() {
        return {
            v: 1,
            active: [...this.board.activeCells],
            // くろい雲（イベント）は続きからには持ちこさない
            occupied: [...this.board.occupiedCells.entries()]
                .filter(([k]) => !this.board.darkCells.has(k))
                .map(([k, color]) => [k, this.board.blockers.has(k) ? 'jama' : color]),
            // どろぼうに持っていかれた枠は、続きからでは元のピースに戻しておく
            queue: this.queue.map((q, i) => {
                const p = q ?? (this.event?.kind === 'thief' && this.event.slot === i ? this.event.stolen : null);
                if (!p)
                    return null;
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
            gauges: { ...this.gauges },
            gaugeNeed: { ...this.gaugeNeed },
            heart: this.heartPending,
            ...(this.dailyDayKey ? { daily: this.dailyDayKey } : {}),
            ...(this.dailyRng ? { rngState: this.dailyRng.state } : {}),
        };
    }
    /** 保存データから復元する。壊れていれば false を返して新規開始に任せる */
    restoreRun(saved) {
        try {
            this.runId++;
            this.drag.abort();
            this.board.activeCells.clear();
            this.board.occupiedCells.clear();
            this.board.blockers.clear();
            this.board.darkCells.clear();
            this.board.pendingExpansionCells.clear();
            for (const k of saved.active) {
                if (Number.isInteger(k) && k >= 0)
                    this.board.activeCells.add(k);
            }
            if (this.board.activeCells.size === 0)
                return false;
            for (const [k, color] of saved.occupied) {
                if (!this.board.activeCells.has(k))
                    continue;
                if (color === 'jama') {
                    this.board.occupiedCells.set(k, 'purpule');
                    this.board.blockers.add(k);
                    continue;
                }
                const fixed = normalizeColor(color);
                if (!fixed)
                    continue;
                this.board.occupiedCells.set(k, fixed);
            }
            this.queue = saved.queue.map((entry) => {
                if (!entry)
                    return null;
                const fixed = normalizeColor(entry.color);
                if (!fixed)
                    return null;
                const piece = this.generator.makeFixed(entry.shape, fixed);
                return piece;
            });
            if (this.queue.every((p) => p === null))
                this.refillQueue();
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
            this.shuffleItems = 0;
            this.comboGuards = clamp(Math.round(saved.comboGuards ?? 1), 0, COMBO_GUARD_MAX);
            this.bonusCoins = Math.max(0, Math.round(saved.bonusCoins ?? 0));
            this.bonusAwarded = 0;
            this.milestones = clamp(Math.round(saved.milestones ?? 0), 0, 99);
            this.gauges = normalizeGauges(saved.gauges);
            const need = normalizeGauges(saved.gaugeNeed);
            for (const c of SKILL_ORDER)
                need[c] = Math.max(GAUGE_MAX, need[c]);
            this.gaugeNeed = need;
            this.heartPending = saved.heart === true;
            this.event = null;
            this.eventsThisRun = 0;
            this.nextEventTurn = 0;
            // 続きから遊ぶときは、モードのカットインを出さずに見た目だけ合わせる
            this.updateTier(true);
            this.cancelAim();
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
            // 復元した盤面がもう詰んでいたら、シャッフルか能力が残っていれば使わせる
            if (!this.hasPlayableMove()) {
                if (this.canRescue())
                    this.enterPinch();
                else
                    this.gameOver();
            }
            return true;
        }
        catch {
            return false;
        }
    }
    reset() {
        // タイトルでミッション報酬を受け取っているかもしれないので、コインを読み直す
        this.coins = loadCoins();
        // 進行中の演出があれば、これ以降の処理を無効化する
        this.runId++;
        this.drag.abort();
        // 画面に残った粒子はすべてプールへ返す
        this.bubbles.clear();
        // きょうのチャレンジなら、盤面とピースを作る前に乱数を日付のものへ差し替える。
        // ストーリーのステージは、ステージごとに決まった順番のピースにする
        const goal = this.stage?.def.goal;
        setFavoredColor(goal?.type === 'color' ? goal.color : null);
        if (this.stage) {
            this.dailyRng = SeededRandom.fromText(`cosmii-stage-${this.stage.def.id}`);
            setRng(this.dailyRng.next);
        }
        else {
            this.applyRng(this.dailyDayKey);
        }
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
        this.shuffleItems = 0;
        this.comboGuards = 1;
        this.bonusCoins = 0;
        this.event = null;
        this.eventsThisRun = 0;
        this.nextEventTurn = 0;
        this.bestAtRunStart = this.allTimeBest;
        this.stageMercyUsed = false;
        this.bonusAwarded = 0;
        this.milestones = 0;
        this.gauges = emptyGauges();
        this.gaugeNeed = freshNeed();
        this.heartPending = false;
        this.cancelAim();
        this.closeSkillCard();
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
    applyRng(day, state) {
        if (!day) {
            this.dailyRng = null;
            setRng(null);
            return;
        }
        this.dailyRng = dailyRandom(day);
        if (typeof state === 'number' && Number.isFinite(state))
            this.dailyRng.state = state | 0;
        setRng(this.dailyRng.next);
    }
    /** 上のベスト表示：通常は今週ベスト、きょうのチャレンジ中はその日のベスト */
    shownBest() {
        return this.dailyDayKey ? Math.max(loadDailyBest(), this.score) : this.weeklyBest;
    }
    /** 盤面の上に小さく出すお知らせ（キャラスキルなど）。いくつか重なっても縦に並ぶ */
    toast(text, kind) {
        const box = document.getElementById('toasts');
        if (!box)
            return;
        const t = document.createElement('div');
        t.className = `toast toast-${kind}`;
        t.textContent = text;
        box.appendChild(t);
        window.setTimeout(() => t.classList.add('is-out'), 1500);
        window.setTimeout(() => t.remove(), 1900);
    }
    /* ================= HUD ================= */
    /**
     * 画面のまん中を横切る、大きなカットイン（能力・エンドレスのモード変化で使う）。
     * 演出だけで、待つかどうかは呼び出し側が決める
     */
    cutin(o) {
        document.querySelectorAll('.cutin').forEach((n) => n.remove());
        const root = document.createElement('div');
        root.className = `cutin ${o.kind}`;
        root.setAttribute('aria-hidden', 'true');
        const band = document.createElement('div');
        band.className = 'cutin-band';
        const lines = document.createElement('i');
        lines.className = 'cutin-lines';
        const chara = document.createElement('img');
        chara.className = 'cutin-chara';
        chara.src = o.img;
        chara.alt = '';
        const text = document.createElement('div');
        text.className = 'cutin-text';
        const t = document.createElement('b');
        t.textContent = o.title;
        const sub = document.createElement('span');
        sub.textContent = o.sub;
        text.append(t, sub);
        band.append(lines, chara, text);
        const flash = document.createElement('i');
        flash.className = 'cutin-flash';
        root.append(flash, band);
        document.body.appendChild(root);
        window.setTimeout(() => root.remove(), 1300);
    }
    updateTier(quiet = false) {
        const tier = this.stage || this.dailyDayKey ? 0 : this.score >= TIER2_SCORE ? 2 : this.score >= TIER1_SCORE ? 1 : 0;
        if (tier === this.tier)
            return;
        const up = tier > this.tier;
        this.tier = tier;
        if (tier > 0)
            document.body.dataset['tier'] = String(tier);
        else
            delete document.body.dataset['tier'];
        if (!up || this.over || quiet)
            return;
        this.cutin({
            kind: `tier tier-${tier}`,
            img: imgSrc(tier === 1 ? 'chara-purpule' : 'chara-green'),
            title: tier === 1 ? 'よぞらモード！' : 'ギャラクシーモード！',
            sub: tier === 1 ? `${TIER1_SCORE.toLocaleString('ja-JP')}点とっぱ！ ここからが本番` : `${TIER2_SCORE.toLocaleString('ja-JP')}点とっぱ！ 宇宙のはてまで`,
        });
        audio.maxArea();
    }
    updateHud() {
        this.updateTier();
        const chip = el('eventChip');
        const ev = this.event;
        chip.classList.toggle('hidden', !ev);
        if (ev) {
            chip.dataset['kind'] = ev.kind;
            chip.textContent = ev.kind === 'thief'
                ? `ピースどろぼう！ あと${ev.left}手で2コンボすると取りかえせる`
                : `くろい雲！ あと${ev.left}手で1列そろえると晴れる`;
        }
        el('weeklyBest').textContent = this.stage ? String(this.stage.def.no) : String(this.shownBest());
        const bestLabel = document.querySelector('.hud-best .hud-label');
        if (bestLabel) {
            bestLabel.textContent = this.stage ? 'ステージ' : this.dailyDayKey ? 'きょう' : 'ベスト';
        }
        document.body.classList.toggle('is-daily', this.dailyDayKey !== null);
        el('scoreValue').textContent = String(this.score);
        const badge = el('comboBadge');
        badge.className = `combo-badge ${fx.comboClass(this.comboCount)}`;
        if (this.comboCount >= 1) {
            badge.textContent = '';
            const n = document.createElement('b');
            n.textContent = String(this.comboCount);
            const w = document.createElement('span');
            w.textContent = ' コンボ';
            badge.append(n, w);
            // コンボのガード（揃わない手を何回まで許すか）をハートで出す
            if (this.comboGuards > 0) {
                const g = document.createElement('span');
                g.className = 'combo-guard';
                g.textContent = '♡'.repeat(this.comboGuards);
                badge.appendChild(g);
            }
            badge.classList.add('is-visible');
        }
        else {
            badge.classList.remove('is-visible');
            badge.textContent = '';
        }
        const feverFill = el('feverFill');
        const feverMeter = el('feverMeter');
        const feverLabel = el('feverLabel');
        const active = this.feverTurns > 0;
        const pct = active ? 100 : Math.round((this.feverGauge / FEVER_MAX) * 100);
        feverFill.style.width = `${Math.min(100, pct)}%`;
        feverMeter.classList.toggle('is-hot', this.feverGauge > 0 || active);
        feverMeter.classList.toggle('is-active', active);
        feverLabel.textContent = active ? `FEVER ×${FEVER_SCORE_MULT}・のこり${this.feverTurns}手` : 'FEVER';
        // たまり具合は 6 つのつぶで見せる
        const pips = el('feverPips');
        if (pips.childElementCount !== FEVER_MAX) {
            pips.textContent = '';
            for (let i = 0; i < FEVER_MAX; i++)
                pips.appendChild(document.createElement('i'));
        }
        Array.from(pips.children).forEach((p, i) => p.classList.toggle('on', active || i < this.feverGauge));
        document.body.classList.toggle('is-fever', active);
        const shuffle = el('btnShuffle');
        el('coinCount').textContent = String(this.coins);
        el('shuffleCount').textContent = String(this.shuffleItems);
        shuffle.disabled =
            this.shuffleItems <= 0 || this.over || this.isBlocked() || (this.locked && !this.pinch);
        shuffle.classList.toggle('is-urgent', this.pinch);
        this.renderSkillBar();
        this.renderStageHud();
        this.refreshSettingsButtons();
    }
    /** 得点を足す。フィーバー中は倍。実際に足した点を返す */
    addScore(points) {
        if (points <= 0)
            return 0;
        const gained = Math.round(points * (this.feverTurns > 0 ? FEVER_SCORE_MULT : 1));
        this.score += gained;
        // きょうのチャレンジ・ストーリーは週間ベスト・自己ベストとは別に記録する
        if (!this.dailyDayKey && !this.stage) {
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
        if (!this.stage)
            el('weeklyBest').textContent = String(this.shownBest());
        if (this.stage)
            this.renderStageHud();
        return gained;
    }
    /* ================= トレイ ================= */
    renderTray(force = false) {
        const trayEl = el('tray');
        for (let slot = 0; slot < QUEUE_SIZE; slot++) {
            const piece = this.queue[slot] ?? null;
            const uid = piece?.uid ?? null;
            if (!force && this.renderedUids[slot] === uid)
                continue;
            this.renderedUids[slot] = uid;
            let holder = trayEl.querySelector(`.tray-slot[data-slot="${slot}"]`);
            if (!holder) {
                holder = document.createElement('div');
                holder.className = 'tray-slot';
                holder.dataset['slot'] = String(slot);
                trayEl.appendChild(holder);
            }
            holder.textContent = '';
            holder.classList.toggle('is-stolen', this.event?.kind === 'thief' && this.event.slot === slot);
            if (!piece && this.event?.kind === 'thief' && this.event.slot === slot && this.event.stolen) {
                // 持っていかれたピースは、黒いかげで見せる（さわれない）
                const ghost = buildPieceElement(this.event.stolen, this.trayCellPx());
                ghost.classList.add('stolen-piece');
                const tag = document.createElement('span');
                tag.className = 'stolen-tag';
                tag.textContent = `どろぼう！ あと${this.event.left}手`;
                holder.append(ghost, tag);
                continue;
            }
            if (!piece)
                continue;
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
    trayCellPx() {
        const tray = el('tray');
        // 指で掴みやすいよう、スロットの余白を詰めて大きめに出す。
        // 3.15 はいちばん大きい形（3マス幅）ぶんの割り算で、残りが最小限の余白になる。
        const slotW = (tray.clientWidth / QUEUE_SIZE) * 0.94;
        const slotH = tray.clientHeight * 0.88;
        return clamp(Math.min(slotW, slotH) / 3.15, 20, 60);
    }
    /**
     * エンドレスのむずかしさ。点が上がるほど大きいピースが増え、「全部置ける」保証が減る。
     * ストーリーは手数と目標で難しさを決めているので、いつも0。
     */
    endlessPressure() {
        if (this.stage)
            return 0;
        return Math.max(0, Math.min(1, (this.score - ENDLESS_EASY_UNTIL) / ENDLESS_HARD_SPAN));
    }
    refillQueue() {
        this.generator.setPressure(this.endlessPressure());
        const next = this.generator.generateQueue(this.board);
        if (!next) {
            this.queue = [];
            return;
        }
        this.queue = next;
        // どろぼうに持っていかれた枠は、取りかえすまで空けておく
        if (this.event?.kind === 'thief') {
            const dropped = this.queue[this.event.slot] ?? null;
            this.queue[this.event.slot] = null;
            const stillOk = this.queue.some((p) => p && this.board.canPlaceAnywhere(p.shape));
            if (!stillOk && dropped) {
                const other = this.queue.findIndex((p, i) => p && i !== this.event?.slot);
                if (other >= 0)
                    this.queue[other] = dropped;
            }
        }
    }
    /** シャッフルで詰みを解消できるか（盤面自体が詰みならもう無理） */
    canRescueWithShuffle() {
        return this.shuffleItems > 0 && this.generator.hasAnyPlaceableShape(this.board);
    }
    /** ピンチを助けられる能力のゲージが満タンか */
    canRescueWithSkill() {
        return SKILL_ORDER.some((c) => this.skillUnlocked(c) && SKILL_DEFS[c].rescue && isReady(this.gauges, c, this.gaugeNeed));
    }
    /**
     * その能力が使えるか。エンドレスはぜんぶ使える。
     * ストーリーは、主人公フタバの能力から始まり、なかまが増えるたびに1つずつ増える
     * （その編より前の編で見つけたなかまの能力が使える）
     */
    skillUnlocked(c) {
        if (!this.stage)
            return true;
        if (c === 'green')
            return true;
        const idx = CHAPTERS.indexOf(this.stage.chapter);
        return CHAPTERS.slice(0, Math.max(0, idx)).some((ch) => ch.friend === c);
    }
    /** 置けなくなっても、まだ立て直す手段が残っているか */
    canRescue() {
        return this.canRescueWithShuffle() || this.canRescueWithSkill();
    }
    /**
     * 置ける手がなくなったが、シャッフルか能力がまだ残っている状態。
     * ここではゲームオーバーにせず、使ってもらうのを待つ。
     */
    enterPinch() {
        this.pinch = true;
        this.locked = false;
        fx.banner(this.canRescueWithShuffle() ? '置けない！ シャッフル' : '置けない！ 能力を使おう', 'lost');
        this.updateHud();
        this.refreshSettingsButtons();
    }
    useShuffleItem() {
        // ピンチ中は locked が立っていても使わせる（これが本来の使いどころ）
        if (this.shuffleItems <= 0 || this.over || this.isBlocked())
            return;
        if (this.locked && !this.pinch)
            return;
        this.shuffleItems--;
        this.pinch = false;
        this.generator.reset();
        this.refillQueue();
        this.renderedUids = [];
        this.renderTray(true);
        fx.banner('シャッフル', 'fever');
        audio.expand();
        // 引き直しても置けなければ、能力が残っていればそれを待ち、なければ終わり
        if (!this.hasPlayableMove()) {
            if (this.canRescue()) {
                this.enterPinch();
                return;
            }
            this.updateHud();
            this.gameOver();
            return;
        }
        this.locked = false;
        this.updateHud();
        this.refreshSettingsButtons();
    }
    /* ================= DragHost ================= */
    canStartDrag() {
        return !this.locked && !this.over && !this.isBlocked() && this.aiming === null;
    }
    /**
     * 操作をふさぐUIが出ているか。
     * フラグを持たずその都度DOMと状態から求めるので、同期ずれが起きない。
     */
    isBlocked() {
        if (this.title.isVisible)
            return true;
        if (!el('overlaySettings').classList.contains('hidden'))
            return true;
        if (!el('overlayRecords').classList.contains('hidden'))
            return true;
        if (!el('overlayRanking').classList.contains('hidden'))
            return true;
        if (!el('overlayName').classList.contains('hidden'))
            return true;
        // チュートリアルの説明中（実際に置いてもらう段階は操作させる）
        if (this.tutorial.active && !this.tutorial.waitingForPlacement)
            return true;
        return false;
    }
    pieceAt(slot) {
        return this.queue[slot] ?? null;
    }
    cellPx() {
        return this.renderer.cellPx;
    }
    clientToGrid(x, y) {
        return this.renderer.clientToGrid(x, y);
    }
    onDragStart() {
        this.closeSkillCard();
        audio.unlock();
        audio.pick();
    }
    snapPoint(piece, row, col) {
        if (!this.board.canPlace(piece.shape, row, col))
            return null;
        const c = this.renderer.gridToClient(row, col);
        const half = this.cellPx() / 2;
        return { x: c.x - half, y: c.y - half };
    }
    onDragMove(piece, row, col) {
        const k = `${piece.uid}:${row}:${col}`;
        if (k === this.lastPreviewKey)
            return;
        this.lastPreviewKey = k;
        // 直前の位置で出していたレインボー予告を戻す
        this.clearRainbowPreview();
        const ok = this.board.canPlace(piece.shape, row, col);
        const cells = piece.shape.cells.map(([dr, dc]) => [row + dr, col + dc]);
        // まだ離していないが、この位置に置いたら揃うかを先に判定する
        let willClear = false;
        if (ok) {
            const wouldFill = new Set(this.board.placementCells(piece.shape, row, col));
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
    clearRainbowPreview() {
        if (this.previewRainbowCells.length === 0)
            return;
        this.renderer.setMatchPreview(this.previewRainbowCells, false);
        this.renderer.restoreTileImages(this.previewRainbowCells);
        this.previewRainbowCells = [];
    }
    onDragCancel() {
        this.lastPreviewKey = '';
        this.renderer.clearGhost();
    }
    onDragEnd(slot, piece, row, col) {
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
    async hold(ms, run) {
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
    async resolveTurn(slot, piece, row, col) {
        const run = this.runId;
        this.locked = true;
        this.renderer.clearGhost();
        this.renderer.clearTargetHint();
        this.previewRainbowCells = [];
        this.runTurns++;
        if (this.stage)
            this.stage.movesLeft = Math.max(0, this.stage.movesLeft - 1);
        // 1. ピース配置
        const placed = this.board.place(piece.shape, row, col, piece.color);
        trackMission('place', 1);
        this.queue[slot] = null;
        this.renderer.syncTiles(new Set(placed));
        this.addScore(placed.length * SCORE.TILE);
        audio.place();
        // 2-3. ライン完成判定・確定
        const lines = this.board.completedLines();
        const lineCount = lines.rows.length + lines.cols.length;
        if (lineCount > 0) {
            if (!(await this.playLineClear(lines, lineCount, run)))
                return;
        }
        else {
            // 揃わなかったときは、置いた猫がひと呼吸沈むだけの小さな演出
            this.playPlacementFizzle(placed, piece.color);
            if (this.comboCount > 0) {
                if (this.feverTurns > 0) {
                    // フィーバー中はコンボが切れない
                    this.toast('フィーバー中！ コンボキープ', 'fever');
                }
                else if (this.comboGuards > 0) {
                    // ガードが残っていれば1回だけ守る
                    this.comboGuards--;
                    this.toast('あぶない！ コンボキープ', 'guard');
                }
                else {
                    fx.banner('コンボ終了', 'lost');
                    audio.comboLost();
                    this.comboCount = 0;
                }
            }
            this.updateHud();
        }
        if (run !== this.runId)
            return;
        // イベントの進み（取りかえした・晴れた・にげられた）
        if (!(await this.progressEvent(lineCount, run)))
            return;
        // 11. 新しいピース生成
        if (this.queue.every((p) => p === null))
            this.refillQueue();
        // イベントがなければ、そろそろ起こす
        if (!this.over)
            await this.maybeStartEvent(run);
        if (run !== this.runId)
            return;
        this.renderTray();
        // チュートリアルは「置けた」時点で完了させる。
        // ゲームオーバーで早期 return するとカードが出たまま残ってしまうため、
        // 判定より前に呼ぶ。
        this.tutorial.notifyPlacement();
        // ストーリー：目標に届いたか、手数がなくなったか
        if (this.checkStageEnd()) {
            this.updateHud();
            return;
        }
        // 12. ゲームオーバー判定
        // シャッフルが残っているうちは終わらせない。
        // すぐ終わらせるとボタンが無効になり、いちばん使いたい場面で使えなくなる。
        // どろぼう中に詰んだら、持っていったピースを落としていく（それで置ければ続けられる）
        if (!this.hasPlayableMove() && this.event?.kind === 'thief' && this.event.stolen) {
            const ev = this.event;
            this.queue[ev.slot] = this.generator.makeFixed(ev.stolen.shape.id, ev.stolen.color);
            this.event = null;
            this.renderedUids = [];
            this.renderTray(true);
            this.toast('どろぼうがピースを落としていった！', 'villain');
            this.updateHud();
        }
        if (!this.hasPlayableMove() && this.earlyMercy()) {
            this.toast('あぶない！ 手持ちをとりかえたよ', 'guard');
        }
        if (!this.hasPlayableMove()) {
            if (this.canRescue()) {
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
    async playLineClear(lines, lineCount, run) {
        // ---- 追加ルール：揃った列のキャラを先に読んでおく（消すと分からなくなる） ----
        const perLine = lineCells(this.board, lines);
        const sameColors = perLine
            .map((cells) => uniformColor(this.board, cells))
            .filter((c) => c !== null);
        const targets = [...lines.cells];
        const nextCombo = this.comboCount + 1;
        const burstPalette = this.lineBurstPalette(targets);
        const burstCenter = this.lineBurstCenter(targets);
        const tileColors = targets
            .filter((k) => !this.board.isObstacle(k))
            .map((k) => this.board.occupiedCells.get(k))
            .filter((c) => c !== undefined);
        const woke = targets.filter((k) => this.board.blockers.has(k)).length;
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
        if (!(await this.hold(TIMING.preBurstShake, run)))
            return false;
        // ---- 2. 中央から潰れる ----
        this.renderer.setTileEffect(targets, 'tile-jitter', false);
        this.renderer.setTileEffect(targets, 'tile-squash', true);
        if (!(await this.hold(TIMING.preBurstSquash, run)))
            return false;
        // ---- 5〜7. データバブルへ分解して飛び散り、上昇しながら消える ----
        this.renderer.hideTiles(targets);
        for (const k of targets) {
            const p = this.renderer.gridToClient(Math.floor(k / GRID_W), k % GRID_W);
            this.bubbles.emitTile(p.x, p.y, tuning);
        }
        // コンボ段階ごとの追い足し
        if (nextCombo >= 3)
            this.renderer.flashBlobOutline();
        if (nextCombo >= 4)
            this.showScanline();
        // 粒子はデータバブル(canvas)が担当するので、DOM側は閃光・肉球・紙吹雪・画面の弾みだけ
        fx.comboBurst(nextCombo, center.x, center.y, burstPalette, false);
        // ---- 9. コンボ表示（分解と同時に出す） ----
        this.showComboPop(nextCombo, lineCount);
        if (nextCombo >= 2)
            this.bubbles.emitAround(center.x, center.y * 0.62 + 40, 8, bubblePalette);
        if (!(await this.hold(TIMING.burstHold, run)))
            return false;
        // ---- 8. 対象セルを空き状態へ ----
        this.renderer.resetTileEffects(targets);
        this.board.clearCells(targets);
        this.renderer.syncTiles();
        if (!(await this.hold(TIMING.restoreDelay, run)))
            return false;
        // ---- スコア ----
        const base = lineBaseScore(lineCount);
        const lineScore = base * comboMultiplier(nextCombo);
        // キャラ揃え：同じキャラだけの列は、その列のぶんが SAME_LINE_MULT 倍
        const sameBonus = lineScore * (sameColors.length / lineCount) * (SAME_LINE_MULT - 1);
        // ほめほめ：この列の点を HEART_MULT 倍（キャラそろいのぶんも含める）
        const heart = this.heartPending ? HEART_MULT : 1;
        if (this.heartPending) {
            this.heartPending = false;
            this.toast(`ジトメのほめほめ！ ×${HEART_MULT}`, 'skill-blue');
        }
        const gained = this.addScore((lineScore + sameBonus) * heart + woke * JAMA_WAKE_POINTS);
        fx.scorePop(`+${gained}`, center.x, center.y);
        if (woke > 0)
            this.toast(`ねぼすけが起きた！ +${woke * JAMA_WAKE_POINTS}`, 'jama');
        for (const c of new Set(sameColors))
            this.toast(`${CHARA_NAME[c]}そろい！ ×${SAME_LINE_MULT}`, `same-${c}`);
        // 消した Cosmii の色ぶん、キャラのゲージをためる
        this.feedSkillGauges(tileColors);
        this.stageOnCleared(tileColors, lineCount);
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
        if (ok)
            this.checkMilestones();
        return ok;
    }
    /* ================= キャラの能力（ゲージ式） ================= */
    /** 消した Cosmii の色ぶんゲージをためる。満タンになったら知らせる */
    feedSkillGauges(colors) {
        const filled = feedGauges(this.gauges, colors.filter((c) => this.skillUnlocked(c)), this.gaugeNeed);
        for (const c of filled) {
            this.toast(`${CHARA_NAME[c]}の「${SKILL_DEFS[c].name}」が使える！ タップしてね`, `skill-${c}`);
        }
        if (filled.length > 0)
            audio.maxArea();
    }
    /** 下の能力ボタンを作る（1回だけ） */
    bindSkillUi() {
        const bar = el('skillBar');
        bar.querySelectorAll('.skill-btn').forEach((b) => b.remove());
        for (const c of SKILL_ORDER) {
            const def = SKILL_DEFS[c];
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `skill-btn skill-${c}`;
            btn.dataset['color'] = c;
            btn.setAttribute('aria-label', `${CHARA_NAME[c]}の${def.name}：${def.text}`);
            const ring = document.createElement('span');
            ring.className = 'skill-ring';
            const img = document.createElement('img');
            img.src = imgSrc(`chara-${c}`);
            img.alt = '';
            img.draggable = false;
            ring.appendChild(img);
            const badge = document.createElement('i');
            badge.className = 'skill-badge';
            badge.textContent = def.badge;
            ring.appendChild(badge);
            const name = document.createElement('span');
            name.className = 'skill-name';
            name.textContent = def.name;
            btn.append(ring, name);
            btn.addEventListener('click', () => this.onSkillButton(c));
            bar.appendChild(btn);
        }
        el('skillCardUse').addEventListener('click', () => {
            const c = this.cardColor;
            this.closeSkillCard();
            if (c)
                this.useSkill(c);
        });
        el('skillCardClose').addEventListener('click', () => this.closeSkillCard());
        // ばくはつの場所選び：押している間は範囲を見せ、離したところで発動
        const stage = el('boardStage');
        let aimCell = null;
        const aimAt = (ev) => {
            if (!this.aiming)
                return;
            const raw = this.renderer.clientToGrid(ev.clientX, ev.clientY);
            const g = { row: Math.floor(raw.row), col: Math.floor(raw.col) };
            const k = key(g.row, g.col);
            if (!this.board.activeCells.has(k)) {
                aimCell = null;
                this.renderer.clearTargetHint();
                return;
            }
            aimCell = g;
            this.renderer.showTargetHint(aimArea(this.board, this.aiming, g.row, g.col));
        };
        stage.addEventListener('pointerdown', (ev) => {
            if (!this.aiming)
                return;
            ev.preventDefault();
            aimAt(ev);
        });
        stage.addEventListener('pointermove', (ev) => {
            // マウスは押していなくても、カーソルの場所の範囲を見せる
            if (this.aiming && (ev.buttons || ev.pointerType === 'mouse'))
                aimAt(ev);
        });
        stage.addEventListener('pointerup', () => {
            const c = this.aiming;
            if (!c)
                return;
            this.renderer.clearTargetHint();
            if (aimCell)
                void this.runSkill(c, aimCell);
            aimCell = null;
        });
    }
    /** 能力ボタンのゲージと状態を描き直す */
    renderSkillBar() {
        const bar = document.getElementById('skillBar');
        if (!bar)
            return;
        for (const btn of bar.querySelectorAll('.skill-btn')) {
            const c = normalizeColor(btn.dataset['color'] ?? '');
            if (!c)
                continue;
            const ready = isReady(this.gauges, c, this.gaugeNeed);
            btn.classList.toggle('is-locked', !this.skillUnlocked(c));
            btn.style.setProperty('--p', `${Math.round((this.gauges[c] / this.gaugeNeed[c]) * 100)}%`);
            btn.classList.toggle('is-ready', ready);
            btn.classList.toggle('is-aiming', this.aiming === c);
            btn.classList.toggle('is-waiting', c === 'blue' && this.heartPending);
        }
        const hint = document.getElementById('skillHint');
        if (hint && !hint.classList.contains('is-info')) {
            if (this.aiming) {
                const def = SKILL_DEFS[this.aiming];
                hint.textContent = '';
                const b = document.createElement('b');
                b.textContent = `${def.name}：`;
                const cancel = document.createElement('button');
                cancel.type = 'button';
                cancel.className = 'skill-hint-cancel';
                cancel.textContent = 'やめる';
                cancel.addEventListener('click', () => {
                    this.cancelAim();
                    this.updateHud();
                });
                hint.append(b, document.createTextNode('盤面の消したい場所をタップ'), cancel);
                hint.classList.remove('hidden');
            }
            else {
                hint.classList.add('hidden');
            }
        }
    }
    /** 能力のアイコンを押した：ねらい中なら取り消し、それ以外は説明カードを出す */
    onSkillButton(c) {
        if (this.over || this.isBlocked() || this.drag.isDragging)
            return;
        if (this.aiming === c) {
            this.cancelAim();
            this.updateHud();
            return;
        }
        if (this.cardColor === c) {
            this.closeSkillCard();
            return;
        }
        this.openSkillCard(c);
    }
    /** 能力の説明カード：何ができるか、あと何こで使えるか、使えるなら「つかう！」 */
    openSkillCard(c) {
        const def = SKILL_DEFS[c];
        const card = el('skillCard');
        const unlocked = this.skillUnlocked(c);
        const ready = unlocked && isReady(this.gauges, c, this.gaugeNeed);
        this.cardColor = c;
        card.dataset['color'] = c;
        el('skillCardChara').src = imgSrc(`chara-${c}`);
        el('skillCardName').textContent = def.name;
        el('skillCardBadge').textContent = def.badge;
        el('skillCardWho').textContent = `${CHARA_NAME[c]}の能力`;
        el('skillCardText').textContent = def.text;
        const left = Math.max(0, this.gaugeNeed[c] - this.gauges[c]);
        const pct = Math.min(100, Math.round((this.gauges[c] / this.gaugeNeed[c]) * 100));
        el('skillCardFill').style.width = `${unlocked ? pct : 0}%`;
        let state;
        let canUse = ready;
        if (!unlocked)
            state = `${CHARA_NAME[c]}がなかまになると使える`;
        else if (!ready)
            state = `${CHARA_NAME[c]}をあと${left}こ消すと使える`;
        else if (this.pinch && !def.rescue) {
            state = 'いまは置けないので、この能力では助からない';
            canUse = false;
        }
        else if (this.locked && !this.pinch) {
            state = 'うごきが終わったら使えるよ';
            canUse = false;
        }
        else
            state = def.kind === 'aim' ? '使える！ このあと盤面で場所をえらぶ' : '使える！';
        el('skillCardLeft').textContent = state;
        card.classList.toggle('is-ready', canUse);
        card.classList.toggle('is-locked', !unlocked);
        el('skillCardUse').classList.toggle('hidden', !canUse);
        el('skillCardClose').textContent = canUse ? 'やめる' : 'とじる';
        card.classList.remove('hidden');
        // カードのしっぽを、押したアイコンの上に合わせる
        const btn = document.querySelector(`#skillBar .skill-${c}`);
        const cr = card.getBoundingClientRect();
        if (btn && cr.width > 0) {
            const br = btn.getBoundingClientRect();
            card.style.setProperty('--ax', `${br.left + br.width / 2 - cr.left}px`);
        }
        for (const b of document.querySelectorAll('#skillBar .skill-btn')) {
            b.classList.toggle('is-open', b.dataset['color'] === c);
        }
        audio.pick();
    }
    closeSkillCard() {
        this.cardColor = null;
        el('skillCard').classList.add('hidden');
        for (const b of document.querySelectorAll('#skillBar .skill-btn'))
            b.classList.remove('is-open');
    }
    /** カードの「つかう！」 */
    useSkill(c) {
        if (this.over || this.isBlocked() || this.drag.isDragging)
            return;
        const def = SKILL_DEFS[c];
        if (!this.skillUnlocked(c) || !isReady(this.gauges, c, this.gaugeNeed))
            return;
        if (this.locked && !this.pinch)
            return;
        if (this.pinch && !def.rescue)
            return;
        audio.unlock();
        if (def.kind === 'aim') {
            this.aiming = c;
            document.getElementById('skillHint')?.classList.remove('is-info');
            window.clearTimeout(this.skillInfoTimer);
            document.body.classList.add('is-aiming');
            audio.pick();
            this.updateHud();
            return;
        }
        void this.runSkill(c, null);
    }
    cancelAim() {
        this.aiming = null;
        document.body.classList.remove('is-aiming');
        this.renderer.clearTargetHint();
    }
    /** 能力を出す。at はばくはつで選んだマス */
    async runSkill(c, at) {
        if (!isReady(this.gauges, c, this.gaugeNeed) || this.over)
            return;
        const run = this.runId;
        const def = SKILL_DEFS[c];
        this.gauges[c] = 0;
        // エンドレスは、使うたびに次の満タンが遠くなる（ストーリーは手数が決まっているので一定）
        if (!this.stage)
            this.gaugeNeed[c] = Math.min(GAUGE_NEED_MAX, this.gaugeNeed[c] + GAUGE_STEP);
        this.cancelAim();
        this.locked = true;
        this.pinch = false;
        trackMission('skill', 1);
        this.updateHud();
        // キャラが大きく横切るカットイン（ここで少しだけ待ってから効果を出す）
        this.cutin({
            kind: `skill skill-${c}`,
            img: imgSrc(`chara-${c}`),
            title: `${def.name}！`,
            sub: `${CHARA_NAME[c]}の能力`,
        });
        audio.maxArea();
        if (!(await this.hold(CUTIN_HOLD_MS, run)))
            return;
        let sprouted = 0;
        switch (c) {
            case 'red': {
                if (!at)
                    break;
                const cells = blastCells(this.board, at.row, at.col);
                if (!(await this.clearBySkill(cells, c, run)))
                    return;
                break;
            }
            case 'blue': {
                // ひろがれ：雲がランダムに1マスか2マス広がる
                const n = SPROUT_MIN + Math.floor(random() * (SPROUT_MAX - SPROUT_MIN + 1));
                sprouted = n;
                const cells = pickRandomExpansionCells(this.board, n);
                const shortfall = n - cells.length;
                if (cells.length === 0) {
                    this.addScore(shortfall * SCORE.MAX_AREA_CELL);
                }
                else if (!(await this.animateExpansion(cells, shortfall, run))) {
                    return;
                }
                this.checkMilestones();
                break;
            }
            case 'purpule':
                // 手持ちをぜんぶ小さい（1〜2マス）ピースに変える。色はそのまま
                this.queue = this.queue.map((p) => p ? this.generator.makeFixed(pickRandom(SMALL_SHAPES).id, p.color) : null);
                this.renderedUids = [];
                audio.expand();
                break;
            case 'green': {
                // いれかえ：手持ち3つを、新しいランダムなピースに入れかえる（置けるものが入るようにえらぶ）
                const next = this.generator.generateQueue(this.board);
                if (next)
                    this.queue = next;
                this.renderedUids = [];
                audio.expand();
                break;
            }
            case 'pink': {
                // ももいろ：盤面の Cosmii をぜんぶピンクに変える（そろえやすくなり、キャラそろいも出やすい）
                const keys = [...this.board.occupiedCells.keys()].filter((k) => !this.board.isObstacle(k));
                // まん中から波のように、ひとつずつピンクにひっくり返す
                const mid = this.board.centroid();
                keys.sort((x, y) => {
                    const dx = Math.hypot(Math.floor(x / GRID_W) - mid.row, (x % GRID_W) - mid.col);
                    const dy = Math.hypot(Math.floor(y / GRID_W) - mid.row, (y % GRID_W) - mid.col);
                    return dx - dy;
                });
                for (const k of keys)
                    this.board.occupiedCells.set(k, 'pink');
                this.renderer.setTileEffect(keys, 'tile-flip', false);
                keys.forEach((k, i) => {
                    window.setTimeout(() => {
                        if (run !== this.runId)
                            return;
                        this.renderer.setTileImage([k], 'pink');
                        this.renderer.setTileEffect([k], 'tile-flip', true);
                    }, i * 28);
                });
                if (!(await this.hold(Math.min(700, keys.length * 28 + 220), run)))
                    return;
                this.renderer.setTileEffect(keys, 'tile-flip', false);
                this.renderer.syncTiles();
                this.renderer.flashLine(keys);
                break;
            }
        }
        if (run !== this.runId)
            return;
        // 何が起きたかを、ひとことで出す
        const DONE = {
            red: '2×2を消したよ',
            blue: `雲が${sprouted}マス広がったよ`,
            green: '手持ちのピースを入れかえたよ',
            purpule: '手持ちが小さいピースになったよ',
            pink: '盤面がピンクになったよ',
        };
        this.toast(`${def.name}：${DONE[c]}`, `skill-${c}`);
        this.renderTray(true);
        if (c === 'purpule' || c === 'green') {
            const tray = el('tray');
            tray.classList.remove('skill-flash');
            void tray.offsetWidth;
            tray.classList.add('skill-flash');
            window.setTimeout(() => tray.classList.remove('skill-flash'), 700);
        }
        if (this.checkStageEnd()) {
            this.updateHud();
            return;
        }
        if (!this.hasPlayableMove()) {
            if (this.canRescue())
                this.enterPinch();
            else
                this.gameOver();
            return;
        }
        this.locked = false;
        this.updateHud();
    }
    /** ばくはつで消す。列消しより短い演出。途中でリセットされたら false */
    async clearBySkill(cells, c, run) {
        if (cells.length === 0) {
            this.toast('からぶり…', `skill-${c}`);
            return true;
        }
        const centerCell = this.lineBurstCenter([...cells]);
        const center = this.renderer.gridToClient(centerCell.row, centerCell.col);
        const colors = cells
            .filter((k) => !this.board.isObstacle(k))
            .map((k) => this.board.occupiedCells.get(k))
            .filter((x) => x !== undefined);
        const palette = buildPalette(colors, 3);
        this.renderer.flashLine(cells);
        this.renderer.setTileImage(cells, IMG_RAINBOW);
        this.renderer.setTileEffect(cells, 'tile-jitter', true);
        audio.dataBurst(Math.max(1, Math.ceil(cells.length / 4)), 3);
        if (!(await this.hold(TIMING.preBurstShake + TIMING.preBurstSquash, run)))
            return false;
        this.renderer.hideTiles(cells);
        const tuning = tuningFor(3, palette);
        for (const k of cells) {
            const p = this.renderer.gridToClient(Math.floor(k / GRID_W), k % GRID_W);
            this.bubbles.emitTile(p.x, p.y, tuning);
        }
        fx.comboBurst(3, center.x, center.y, this.lineBurstPalette([...cells]), false);
        if (!(await this.hold(TIMING.burstHold, run)))
            return false;
        this.renderer.resetTileEffects(cells);
        this.board.clearCells([...cells]);
        this.renderer.syncTiles();
        this.stageOnCleared(colors, 0);
        const gained = this.addScore(cells.length * SKILL_CELL_POINTS);
        fx.scorePop(`+${gained}`, center.x, center.y);
        this.updateHud();
        return this.hold(TIMING.restoreDelay, run);
    }
    /** 雲のごほうび：広さが目標に届いたらコインとシャッフル */
    checkMilestones() {
        for (const m of newMilestones(this.board.activeCount, this.milestones)) {
            this.milestones++;
            this.bonusCoins += m.coins;
            if (m.shuffle > 0)
                this.shuffleItems = Math.min(SHUFFLE_MAX, this.shuffleItems + m.shuffle);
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
    showComboPop(combo, lineCount) {
        const label = lineCount >= 2
            ? `${MATCH_WORDS[Math.min(lineCount, MATCH_WORDS.length + 1) - 2] ?? 'MULTI'} MATCH`
            : `${combo} COMBO`;
        const pop = document.createElement('div');
        pop.className = combo >= 4 ? 'combo-pop is-rgb' : 'combo-pop';
        const bubble = document.createElement('div');
        bubble.className = 'combo-pop-bubble';
        const text = document.createElement('div');
        // 色はHUDのコンボバッジとは別物なので、専用クラスだけを使う
        text.className = 'combo-pop-text';
        if (lineCount >= 2) {
            text.textContent = label;
        }
        else {
            const n = document.createElement('b');
            n.textContent = String(combo);
            text.append(n, ' COMBO');
        }
        text.dataset['lv'] = String(Math.min(combo, 5));
        pop.append(bubble, text);
        el('fxScreen').appendChild(pop);
        window.setTimeout(() => pop.remove(), 820);
    }
    /** 4コンボ以上：薄い走査線を 0.2 秒だけ流す */
    showScanline() {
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
    playPlacementFizzle(cells, color) {
        if (cells.length === 0)
            return;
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
            if (run !== this.runId || this.over)
                return;
            this.renderer.setTileEffect(cells, 'tile-sink', false);
        }, 240);
    }
    lineBurstPalette(cells) {
        const palette = [];
        for (const k of cells) {
            const color = this.board.occupiedCells.get(k);
            if (!color)
                continue;
            const css = TILE_BURST_COLORS[color];
            if (!palette.includes(css))
                palette.push(css);
        }
        return palette;
    }
    lineBurstCenter(cells) {
        if (cells.length === 0)
            return this.board.centroid();
        let row = 0;
        let col = 0;
        for (const k of cells) {
            row += Math.floor(k / GRID_W);
            col += k % GRID_W;
        }
        return { row: row / cells.length, col: col / cells.length };
    }
    /** 8. 拡張数決定 → 9. 位置選定 → 10. 拡張アニメーション */
    async expandArea(lines, run) {
        const count = this.expansionCount(this.comboCount);
        if (count <= 0)
            return true;
        const cells = pickExpansionCells(this.board, count, {
            clearedRows: lines.rows,
            clearedCols: lines.cols,
        });
        // 広げられなかった分はスコアへ変換する（盤面の形の都合で置けないとき）
        const shortfall = count - cells.length;
        if (cells.length === 0) {
            if (shortfall > 0)
                this.addScore(shortfall * SCORE.MAX_AREA_CELL);
            return true;
        }
        return this.animateExpansion(cells, shortfall, run);
    }
    /**
     * 何マス広げるか。ストーリーはそのまま（2・3コンボ→1、4以上→2）。
     * エンドレスは雲が大きくなるほど広がりにくくする：
     *   〜35マス：そのまま / 36〜63マス：1マス少なく / 64マス〜：2マス少なく
     * なので大きくなったら、4コンボ以上をつながないと広がらない。
     */
    expansionCount(combo) {
        const base = expansionCountFor(combo);
        if (this.stage)
            return base;
        const size = this.board.activeCells.size;
        const cut = size >= GROW_HARD_AT ? 2 : size >= GROW_SLOW_AT ? 1 : 0;
        return Math.max(0, base - cut);
    }
    /** 選んだマスへ雲を広げる演出。途中でリセットされたら false */
    async animateExpansion(cells, shortfall, run) {
        // 10-1. 追加予定位置に小さな白い泡を出し、先にズームを合わせる
        for (const k of cells)
            this.board.pendingExpansionCells.add(k);
        this.renderer.showPendingBubbles(cells);
        this.renderer.fit(true);
        if (!(await this.hold(200, run)))
            return false;
        // 10-2〜4. ひとつずつ弾むように膨らませる
        for (let i = 0; i < cells.length; i++) {
            const k = cells[i];
            if (k === undefined)
                continue;
            this.board.pendingExpansionCells.delete(k);
            this.renderer.removePendingBubble(k);
            this.board.addCell(k);
            this.renderer.syncBlob(new Set([k]));
            audio.expand(i);
            if (!(await this.hold(TIMING.expandPerCell, run)))
                return false;
        }
        this.renderer.clearPendingBubbles();
        this.board.pendingExpansionCells.clear();
        // おじゃま：エンドレスでは、広がったマスにときどき「ねぼすけ」が寝ころぶ
        const jama = this.maybeSpawnBlocker(cells);
        if (jama !== null) {
            this.renderer.syncTiles(new Set([jama]));
            this.toast('ねぼすけが寝ころんだ！ 列をそろえて起こそう', 'jama');
            if (!(await this.hold(260, run)))
                return false;
        }
        // 10-5. 表示
        this.addScore(cells.length * SCORE.EXPAND_CELL);
        if (shortfall > 0)
            this.addScore(shortfall * SCORE.MAX_AREA_CELL);
        fx.banner('エリア拡張', 'area');
        this.renderer.fit(true);
        this.updateHud();
        return this.hold(TIMING.newCellBlink * 0.5, run);
    }
    /**
     * 広がったマスのどれかに、ねぼすけ（おじゃま）を置くかどうか。
     * エンドレスだけ。点が上がるほど出やすく、同時にいるのは JAMA_MAX まで。置いたマスを返す
     */
    maybeSpawnBlocker(cells) {
        if (cells.length === 0)
            return null;
        let chance;
        let max;
        if (this.stage) {
            const j = this.storyJama();
            chance = j.chance;
            max = j.max;
        }
        else {
            if (this.score < JAMA_FROM_SCORE)
                return null;
            chance = JAMA_CHANCE_MIN + (JAMA_CHANCE_MAX - JAMA_CHANCE_MIN) * this.endlessPressure();
            max = JAMA_MAX;
        }
        if (chance <= 0 || this.board.blockers.size >= max)
            return null;
        if (random() >= chance)
            return null;
        const free = cells.filter((k) => !this.board.occupiedCells.has(k));
        const k = free[Math.floor(random() * free.length)];
        if (k === undefined)
            return null;
        this.board.occupiedCells.set(k, 'purpule');
        this.board.blockers.add(k);
        return k;
    }
    /**
     * エンドレスのはじめ（EARLY_MERCY_SCORE 点まで）に、まだ盤面に置ける形があるのに
     * 手持ちが置けなくなったら、手持ちを置けるものにとりかえる（始まってすぐ終わるのを防ぐ）
     */
    earlyMercy() {
        if (this.dailyDayKey)
            return false;
        if (this.stage) {
            // ストーリーは1ステージに1回だけ、詰んだら手持ちをとりかえて助ける
            if (this.stageMercyUsed)
                return false;
            this.stageMercyUsed = true;
        }
        else if (this.score >= EARLY_MERCY_SCORE) {
            return false;
        }
        if (!this.generator.hasAnyPlaceableShape(this.board))
            return false;
        this.generator.setPressure(0);
        const next = this.generator.generateQueue(this.board);
        if (!next || !next.some((p) => this.board.canPlaceAnywhere(p.shape)))
            return false;
        this.queue = next;
        this.renderedUids = [];
        this.renderTray(true);
        return true;
    }
    /* ================= イベント（黒いコスミーのいたずら） ================= */
    /** エンドレスで、条件がそろったらイベントを起こす */
    async maybeStartEvent(run) {
        if (this.dailyDayKey || this.event || this.over)
            return;
        let kinds;
        if (this.stage) {
            // ストーリー：2編からの 4面（くろい雲）と 8面（どろぼう）で、1回だけ。4〜6手目のどこか
            const ch = CHAPTERS.indexOf(this.stage.chapter);
            const no = this.stage.def.no;
            if (ch < 1 || (no !== 4 && no !== 8) || this.eventsThisRun >= 1)
                return;
            if (this.nextEventTurn === 0) {
                this.nextEventTurn = 4 + Math.floor(random() * 3);
                return;
            }
            if (this.runTurns < this.nextEventTurn)
                return;
            kinds = no === 4 ? ['cloud', 'thief'] : ['thief', 'cloud'];
        }
        else {
            if (this.eventsThisRun >= EVENT_MAX_PER_RUN || this.score < EVENT_FROM_SCORE)
                return;
            if (this.nextEventTurn === 0) {
                // 2000点をこえてから、8〜16手のどこかで1回目
                this.nextEventTurn = this.runTurns + 8 + Math.floor(random() * 9);
                return;
            }
            if (this.runTurns < this.nextEventTurn)
                return;
            kinds = random() < 0.5 ? ['thief', 'cloud'] : ['cloud', 'thief'];
        }
        for (const kind of kinds) {
            if (kind === 'thief' ? this.startThief() : this.startCloud()) {
                this.eventsThisRun++;
                this.nextEventTurn = this.runTurns + 30 + Math.floor(random() * 16);
                this.cutin({
                    kind: 'villain',
                    img: imgSrc('chara-purpule'),
                    title: kind === 'thief' ? 'ピースどろぼう！' : 'くろい雲！',
                    sub: kind === 'thief'
                        ? `${THIEF_TURNS}手のうちに2コンボで取りかえせ！`
                        : `${CLOUD_TURNS}手のうちに1列そろえて晴らそう！`,
                });
                audio.comboLost();
                this.renderTray(true);
                this.updateHud();
                await this.hold(CUTIN_HOLD_MS, run);
                return;
            }
        }
    }
    /** どろぼう：手持ちを1つ持っていく。持っていっても置けるピースが残るときだけ */
    startThief() {
        const slots = this.queue.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
        if (slots.length < 2)
            return false;
        const pick = slots[Math.floor(random() * slots.length)];
        if (pick === undefined)
            return false;
        const rest = this.queue.filter((p, i) => p && i !== pick);
        if (!rest.some((p) => p && this.board.canPlaceAnywhere(p.shape)))
            return false;
        this.event = { kind: 'thief', left: THIEF_TURNS, slot: pick, stolen: this.queue[pick] ?? null };
        this.queue[pick] = null;
        this.renderedUids = [];
        return true;
    }
    /** くろい雲：雲のふちの空きマスを2つふさぐ。ふさいでも置ける場所が残るときだけ */
    startCloud() {
        const edge = [...this.board.activeCells].filter((k) => {
            if (this.board.occupiedCells.has(k))
                return false;
            const r = Math.floor(k / GRID_W);
            const c = k % GRID_W;
            const around = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
            return around.some(([rr, cc]) => rr === undefined || cc === undefined || rr < 0 || cc < 0 || rr >= GRID_H || cc >= GRID_W || !this.board.activeCells.has(rr * GRID_W + cc));
        });
        if (edge.length < CLOUD_CELLS + 4)
            return false;
        const picked = [];
        while (picked.length < CLOUD_CELLS) {
            const k = edge.splice(Math.floor(random() * edge.length), 1)[0];
            if (k === undefined)
                break;
            picked.push(k);
        }
        for (const k of picked) {
            this.board.occupiedCells.set(k, 'purpule');
            this.board.darkCells.add(k);
        }
        if (!this.hasPlayableMove()) {
            this.board.clearCells(picked);
            return false;
        }
        this.renderer.syncTiles(new Set(picked));
        this.event = { kind: 'cloud', left: CLOUD_TURNS, slot: -1, stolen: null };
        return true;
    }
    /** 1手ごとのイベントの進み。途中でリセットされたら false */
    async progressEvent(lineCount, run) {
        const ev = this.event;
        if (!ev)
            return true;
        if (ev.kind === 'thief' && lineCount > 0 && this.comboCount >= 2) {
            // 取りかえした！
            if (ev.stolen && this.queue[ev.slot] === null) {
                this.queue[ev.slot] = this.generator.makeFixed(ev.stolen.shape.id, ev.stolen.color);
            }
            this.event = null;
            this.winEvent('ピースを取りかえした！');
            this.renderedUids = [];
            return true;
        }
        if (ev.kind === 'cloud' && lineCount > 0) {
            // 晴れた！ くろい雲が消えて、雲が広がる
            const dark = [...this.board.darkCells];
            this.board.clearCells(dark);
            this.renderer.syncTiles();
            this.event = null;
            this.winEvent('くろい雲が晴れた！');
            const cells = pickRandomExpansionCells(this.board, CLOUD_CELLS);
            if (cells.length > 0 && !(await this.animateExpansion(cells, 0, run)))
                return false;
            return true;
        }
        ev.left--;
        if (ev.left > 0) {
            this.updateHud();
            return true;
        }
        // にげられた・けずられた
        this.event = null;
        if (ev.kind === 'thief') {
            this.toast('ピースどろぼうに、にげられた…', 'villain');
            this.renderedUids = [];
        }
        else {
            const dark = [...this.board.darkCells];
            this.board.clearCells(dark);
            // 雲のふちが2マスけずられる（つながりが切れるマスは残す）
            for (const k of dark) {
                const after = new Set(this.board.activeCells);
                after.delete(k);
                if (after.size >= 9 && isConnected(after))
                    this.board.activeCells.delete(k);
            }
            this.renderer.rebuild();
            this.renderer.fit(true);
            this.toast('くろい雲に、雲がけずられた…', 'villain');
        }
        audio.comboLost();
        this.updateHud();
        return true;
    }
    winEvent(text) {
        this.addScore(EVENT_WIN_POINTS);
        this.bonusCoins += EVENT_WIN_COINS;
        fx.banner(text, 'fever');
        this.toast(`${text} +${EVENT_WIN_POINTS}点・コイン+${EVENT_WIN_COINS}`, 'event-win');
        audio.maxArea();
    }
    /**
     * ストーリーのねぼすけ。1編（はじまりの草原）は出ない。
     * 2編から、広がるたびに出ることがあり、編が進むほど出やすい。3・6面ははじめから1体いる
     */
    storyJama() {
        const st = this.stage;
        if (!st)
            return { chance: 0, max: 0, start: false };
        const ch = CHAPTERS.indexOf(st.chapter);
        if (ch < 1)
            return { chance: 0, max: 0, start: false };
        return { chance: 0.1 + 0.05 * ch, max: 2, start: st.def.no === 3 || st.def.no === 6 };
    }
    feedFever(combo) {
        if (combo < 2 || this.feverTurns > 0)
            return;
        this.feverGauge = Math.min(FEVER_MAX, this.feverGauge + Math.min(combo - 1, 3));
        if (this.feverGauge >= FEVER_MAX) {
            this.feverGauge = 0;
            this.feverTurns = FEVER_TURNS;
            this.feverFresh = true;
            analytics.trackFeverStart(combo, this.score, this.board.activeCount);
            fx.feverBurst();
            this.cutin({ kind: 'fever', img: imgSrc('chara-pink'), title: 'FEVER TIME!', sub: `${FEVER_TURNS}手のあいだ 点数2倍！` });
            audio.maxArea();
        }
    }
    afterTurn() {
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
    hasPlayableMove() {
        const live = this.queue.filter((p) => p !== null);
        if (live.length === 0)
            return false;
        return live.some((p) => this.board.canPlaceAnywhere(p.shape));
    }
    gameOver() {
        // ストーリーのステージでは「置けなくなってしっぱい」
        if (this.stage) {
            this.stageFail('stuck');
            return;
        }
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
        }
        else {
            el('finalBest').textContent = String(this.allTimeBest);
        }
        // 自己ベストをこえたら NEW BEST! とよろこぶ顔。そうでなければ、点に合わせた顔
        const newBest = !this.dailyDayKey && this.score > 0 && this.score > this.bestAtRunStart;
        el('overHero').classList.toggle('is-best', newBest);
        el('overFace').src = imgSrc(newBest ? 'chara-pink' : this.score >= TIER1_SCORE ? 'chara-red' : this.score >= 3000 ? 'chara-green' : 'chara-purpule');
        this.awardCoins();
        this.refreshReviveButton();
        audio.gameOver();
        void this.playGameOverFade();
        if (!this.dailyDayKey)
            void this.submitRanking();
    }
    /**
     * ゲームオーバー演出。
     * 置かれているタイルを上の行から順に灰色へ落としていき、
     * 全部落ちてから結果画面を出す。
     */
    async playGameOverFade() {
        const run = this.runId;
        const cells = [...this.board.occupiedCells.keys()].sort((a, b) => a - b);
        // 1マスあたりの間隔。数が多いときは詰めて、全体が長引かないようにする
        const step = Math.max(24, Math.min(70, Math.round(TIMING.gameOverFade / Math.max(1, cells.length))));
        for (const k of cells) {
            if (run !== this.runId)
                return;
            this.renderer.setTileImage([k], IMG_GRAY);
            this.renderer.setTileEffect([k], 'tile-dim', true);
            await wait(step);
        }
        if (run !== this.runId)
            return;
        // 待機ピースも最後に灰色へ
        for (const img of el('tray').querySelectorAll('img.piece-tile')) {
            // 元の色を画像名から読み取り、そのキャラの灰色版にする
            const name = /\/([a-z]+)\.png$/.exec(img.src)?.[1] ?? '';
            img.src = imgSrc(IMG_GRAY, normalizeColor(name) ?? undefined);
        }
        el('tray').classList.add('is-dead');
        await wait(260);
        if (run !== this.runId)
            return;
        el('overlayGameOver').classList.remove('hidden');
    }
    /**
     * ランキングへスコアを送る。
     * 通信できなくてもゲームの進行には影響させない（結果表示だけ控えめに変える）。
     */
    async submitRanking() {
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
    awardCoins() {
        const total = Math.floor(this.score / COIN_PER_SCORE);
        let gain = Math.max(0, total - this.coinsAwardedThisRun);
        if (this.coinsAwardedThisRun === 0)
            gain = Math.max(COIN_MIN_REWARD, gain);
        this.coinsAwardedThisRun = Math.max(total, this.coinsAwardedThisRun);
        // スキル・雲のごほうびのぶん（復活後に二重取りしないよう差分だけ）
        gain += Math.max(0, this.bonusCoins - this.bonusAwarded);
        this.bonusAwarded = this.bonusCoins;
        if (gain <= 0)
            return;
        // ミッションの報酬などで増えている場合があるので、保存値から足す
        this.coins = loadCoins() + gain;
        saveCoins(this.coins);
        el('coinCount').textContent = String(this.coins);
        el('finalCoins').textContent = `+${gain}`;
    }
    /** いま復活できるか */
    canRevive() {
        this.coins = loadCoins();
        return !this.revivedThisRun && this.coins >= REVIVE_COST;
    }
    /** ゲームオーバー画面の復活ボタンの表示を状態に合わせる */
    refreshReviveButton() {
        const btn = document.getElementById('btnRevive');
        const label = document.getElementById('btnReviveLabel');
        const cost = document.getElementById('reviveCost');
        if (!btn || !label || !cost)
            return;
        cost.textContent = String(REVIVE_COST);
        if (this.revivedThisRun) {
            label.textContent = '復活は1回まで';
            btn.disabled = true;
        }
        else if (this.coins < REVIVE_COST) {
            label.textContent = 'コインが足りない';
            btn.disabled = true;
        }
        else {
            label.textContent = 'コインで復活';
            btn.disabled = false;
        }
    }
    /**
     * コインを払って続きから遊ぶ。
     * 盤面の猫だけを消し、スコア・エリア・コインの残高は引き継ぐ。
     */
    reviveWithCoins() {
        if (!this.canRevive())
            return;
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
    showPlacementHint() {
        const piece = this.queue.find((p) => p !== null);
        if (!piece)
            return;
        const spot = this.findCenteredPlacement(piece);
        if (!spot)
            return;
        this.renderer.showTargetHint(this.board.placementCells(piece.shape, spot.row, spot.col));
    }
    hidePlacementHint() {
        this.renderer.clearTargetHint();
    }
    /** 見本として分かりやすい、盤面中央に近い置き場所を選ぶ */
    findCenteredPlacement(piece) {
        const spots = this.board.allPlacements(piece.shape);
        if (spots.length === 0)
            return null;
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
    bindUi() {
        const settings = el('overlaySettings');
        const optSound = el('optSound');
        const optVibe = el('optVibe');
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
        this.bindSkillUi();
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
        const nameInput = el('optPlayerName');
        nameInput.value = loadPlayerName();
        const commitName = () => {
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
    installResizeHandler() {
        let timer = 0;
        const relayout = () => {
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
    debug() {
        return { board: this.board, cellKey: key };
    }
    /** テスト用: 指定スロットのピースが置ける場所を返す */
    testFindSpot(slot) {
        const piece = this.queue[slot] ?? null;
        if (!piece)
            return null;
        return this.findCenteredPlacement(piece);
    }
    /** テスト用: 形状を決め打ちして指定位置へ置き、通常の1手処理を走らせる */
    testPlaceAt(row, col, shapeId) {
        const piece = this.generator.makeFixed(shapeId, 'pink');
        this.queue[0] = piece;
        this.renderedUids[0] = null;
        this.renderTray();
        void this.resolveTurn(0, piece, row, col);
    }
    /** テスト用: 操作をブロックしている要因を返す */
    testState() {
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
    testHasSavedRun() {
        return hasSavedRun();
    }
    /** テスト用: 手持ちスロットのピースをその座標へ置けるか */
    testCanPlaceQueued(slot, row, col) {
        const piece = this.queue[slot] ?? null;
        if (!piece)
            return false;
        return this.board.canPlace(piece.shape, row, col);
    }
    /** テスト用: 直前の消去で使ったデータバブルの色 */
    testLastBurstPalette() {
        return this.lastBurstPalette;
    }
    /** テスト用: 内部が想定しているセル幅と、実際に画面に出ているセル幅 */
    testCellMetrics() {
        const inner = el('boardInner');
        const rect = inner.getBoundingClientRect();
        return { assumed: this.renderer.cellPx, shown: rect.width / GRID_W };
    }
    /** テスト用: 表示中の粒子数 */
    testBubbleCount() {
        return this.bubbles.activeCount;
    }
    /** テスト用: モコモコが連結しているか */
    testIsConnected() {
        return isConnected(this.board.activeCells);
    }
    /** テスト用: 盤面と手持ちを決め打ちで組み立てる */
    testSetup(active, occupied, queueShapeIds) {
        this.board.activeCells.clear();
        this.board.occupiedCells.clear();
        this.board.blockers.clear();
        this.board.darkCells.clear();
        this.board.pendingExpansionCells.clear();
        for (const [r, c] of active)
            this.board.activeCells.add(key(r, c));
        for (const [r, c] of occupied)
            this.board.occupiedCells.set(key(r, c), 'pink');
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
    testRules() {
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
    testPaint(cells) {
        for (const [r, c, color] of cells)
            this.board.occupiedCells.set(key(r, c), color);
        this.renderer.rebuild();
    }
    /** テスト用：置くピースの色を決めて置く */
    testPlaceColored(row, col, shapeId, color) {
        const piece = this.generator.makeFixed(shapeId, color);
        this.queue[0] = piece;
        this.renderedUids[0] = null;
        this.renderTray();
        void this.resolveTurn(0, piece, row, col);
    }
    /** テスト用：フィーバー・ガード・手持ちを直接決める */
    testSetRules(o) {
        if (o.fever !== undefined)
            this.feverTurns = o.fever;
        if (o.guards !== undefined)
            this.comboGuards = o.guards;
        if (o.combo !== undefined)
            this.comboCount = o.combo;
        if (o.queue) {
            this.queue = o.queue.map((id) => this.generator.makeFixed(id, 'blue'));
            this.renderedUids = [];
            this.renderTray(true);
        }
        this.updateHud();
    }
    /** テスト用：能力ゲージを直接決める */
    testSetGauge(c, n) {
        this.gauges[c] = clamp(Math.round(n), 0, Math.max(GAUGE_MAX, this.gaugeNeed[c]));
        this.updateHud();
    }
    /** テスト用：ステージの決まり（目標・手数）を書きかえられる、生のデータ */
    testStageDef(id) {
        return findStage(id)?.stage ?? null;
    }
    /** テスト用：演出の待ち時間を縮める（1 = ふつう） */
    testSpeed(scale) {
        setWaitScale(scale);
    }
    /** テスト用：盤面のマスの画面座標 */
    testGridToClient(row, col) {
        return this.renderer.gridToClient(row, col);
    }
    /** テスト用：手持ちピースのマス数 */
    testQueueSizes() {
        return this.queue.map((p) => (p ? p.shape.size : null));
    }
    /** テスト用：能力の状態 */
    testSkills() {
        return { gauges: { ...this.gauges }, aiming: this.aiming, heart: this.heartPending, pinch: this.pinch, locked: this.locked, over: this.over };
    }
    /** テスト用：置ける手がない状態で、ピンチ判定を走らせる */
    testCheckStuck() {
        if (!this.hasPlayableMove()) {
            if (this.canRescue())
                this.enterPinch();
            else
                this.gameOver();
        }
    }
    /** テスト用：雲のごほうびを判定する */
    testCheckMilestones() {
        this.checkMilestones();
    }
    /** テスト用: エリア上限まで一気に拡張する */
    /** テスト用：シャッフルの残数を直接決める */
    testSetShuffleItems(n) {
        this.shuffleItems = Math.max(0, Math.round(n));
        this.updateHud();
    }
    testFillArea() {
        let guard = 0;
        while (!this.board.isAtMaxArea && guard++ < 200) {
            const cells = pickExpansionCells(this.board, 3, { clearedRows: [], clearedCols: [] });
            if (cells.length === 0)
                break;
            for (const k of cells)
                this.board.addCell(k);
        }
        this.renderer.syncBlob();
        this.renderer.fit(true);
        this.updateHud();
    }
}
//# sourceMappingURL=game.js.map