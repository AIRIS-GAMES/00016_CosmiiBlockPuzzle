import { COLORS, imgSrc } from './config.js';
import { hasPlayerName, hasSavedRun, loadAllTimeBest, loadCoins, loadStats, loadWeeklyBest, savePlayerName, } from './storage.js';
import { pickRandom, randInt } from './util.js';
import { ranking } from './ranking.js';
import { HomeMenu } from './home-menu.js';
import { Shop } from './shop.js';
import { loadDailyBest } from './daily.js';
/** ロゴの文字列。色は2色を交互に割り当てる */
const LOGO_TEXT = 'Cosmiiブロックパズル';
/** 前半をコーラル、後半をミントにする境目 */
const LOGO_SPLIT = 6; // 1段目 "Cosmii" / 2段目 "ブロックパズル"
const must = (id) => {
    const el = document.getElementById(id);
    if (!el)
        throw new Error(`要素が見つかりません: #${id}`);
    return el;
};
/**
 * タイトル画面。
 * ロゴは同じ文字を4枚重ねて、ステッカーのような厚みを出す。
 */
export class Title {
    constructor(host) {
        this.host = host;
        this.visible = false;
        this.root = must('titleScreen');
        this.records = must('overlayRecords');
        this.buildLogo();
        // 下のメニューの「ミッション」「ほかのゲーム」
        this.menu = new HomeMenu(() => this.refresh());
        // 左上のコイン → きせかえ
        new Shop(() => this.refresh());
        this.buildBackdrop();
        must('btnPlay').addEventListener('click', () => {
            this.hide();
            this.host.onPlay();
        });
        must('btnNewGame').addEventListener('click', () => {
            this.hide();
            this.host.onNewGame();
        });
        must('btnDaily').addEventListener('click', () => {
            // 中断データがあるときは、消えてよいか確かめる
            if (hasSavedRun() && !window.confirm('中断中のゲームは消えます。きょうのチャレンジを始めますか？'))
                return;
            this.hide();
            this.host.onDaily();
        });
        must('btnTitleSettings').addEventListener('click', () => this.host.onOpenSettings());
        must('btnHowTo').addEventListener('click', () => {
            this.hide();
            this.host.onReplayTutorial();
        });
        must('btnRecords').addEventListener('click', () => {
            this.refresh();
            this.records.classList.remove('hidden');
        });
        must('btnCloseRecords').addEventListener('click', () => this.records.classList.add('hidden'));
        must('btnRanking').addEventListener('click', () => {
            void this.openRanking();
        });
        must('btnCloseRanking').addEventListener('click', () => must('overlayRanking').classList.add('hidden'));
        // --- 初回の名前入力 ---
        const nameInput = must('firstNameInput');
        const nameCount = must('firstNameCount');
        nameInput.addEventListener('input', () => {
            nameCount.textContent = String([...nameInput.value.trim()].length);
        });
        nameInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter')
                this.commitName(nameInput.value);
        });
        must('btnNameOk').addEventListener('click', () => this.commitName(nameInput.value));
        // 「あとで決める」でも既定名で確定させ、次回から聞かないようにする
        must('btnNameSkip').addEventListener('click', () => this.commitName(''));
    }
    get isVisible() {
        return this.visible;
    }
    /* ---------------- ロゴ ---------------- */
    buildLogo() {
        const host = must('titleLogo');
        host.textContent = '';
        // ふんわり影 → 白フチ → 色面 → 明るい芯
        const layers = ['logo-glow', 'logo-halo', 'logo-tube', 'logo-fill'];
        for (const cls of layers) {
            const layer = document.createElement('div');
            layer.className = `logo-layer ${cls}`;
            if (cls !== 'logo-fill')
                layer.setAttribute('aria-hidden', 'true');
            // 2段組み：1段目 Cosmii（5体の色）、2段目 ブロックパズル（黄色）
            const lineA = document.createElement('div');
            const lineB = document.createElement('div');
            lineA.className = 'logo-line logo-line-a';
            lineB.className = 'logo-line logo-line-b';
            layer.append(lineA, lineB);
            [...LOGO_TEXT].forEach((ch, i) => {
                const span = document.createElement('span');
                span.textContent = ch;
                // 1文字ずつ色を変えられるよう ch-N も付ける（Cosmii の5色を順に当てる）
                span.className = `${i < LOGO_SPLIT ? 'ink-a' : 'ink-b'} ch-${i}`;
                // 文字ごとにわずかに傾けて手描きらしさを出す
                span.style.transform = `rotate(${(i % 2 === 0 ? -1 : 1) * (1.5 + (i % 3) * 0.6)}deg)`;
                (i < LOGO_SPLIT ? lineA : lineB).appendChild(span);
            });
            host.appendChild(layer);
        }
    }
    /* ---------------- 背景を漂う Cosmii ---------------- */
    buildBackdrop() {
        const host = must('titleBg');
        host.textContent = '';
        for (let i = 0; i < 7; i++) {
            const img = document.createElement('img');
            img.className = 'drift-cat';
            // カードなしのキャラ単体画像（Asset/opt/chara-<色>.png）
            img.src = imgSrc(`chara-${pickRandom(COLORS)}`);
            img.alt = '';
            img.draggable = false;
            // ロゴやボタンに重ならないよう、中央の空き帯だけに配置する
            img.style.left = `${4 + randInt(88)}%`;
            img.style.top = `${40 + randInt(44)}%`;
            img.style.width = `${34 + randInt(26)}px`;
            img.style.animationDelay = `${-randInt(9000)}ms`;
            img.style.animationDuration = `${6500 + randInt(4500)}ms`;
            host.appendChild(img);
        }
    }
    /* ---------------- 表示 ---------------- */
    refresh() {
        const stats = loadStats();
        must('titleWeekly').textContent = String(loadWeeklyBest());
        must('titleAllTime').textContent = String(loadAllTimeBest());
        must('recWeekly').textContent = String(loadWeeklyBest());
        must('recAllTime').textContent = String(loadAllTimeBest());
        must('recCombo').textContent = String(stats.maxCombo);
        must('recArea').textContent = String(stats.maxArea);
        must('recPlays').textContent = String(stats.plays);
        must('recCoins').textContent = String(loadCoins());
        must('recLines').textContent = String(stats.totalLines);
        // 中断データがあれば ▶ は「つづきから」になり、「はじめから」が出る
        const saved = hasSavedRun();
        must('playLabel').classList.toggle('hidden', !saved);
        must('playMain').textContent = saved ? 'つづきから' : 'あそぶ';
        must('titleCoins').textContent = String(loadCoins());
        const db = loadDailyBest();
        must('dailyBest').textContent = db > 0 ? ` ★${db}` : '';
        this.menu?.refreshBadge();
        must('btnNewGame').classList.toggle('hidden', !saved);
    }
    /** タイトルの「今週の順位」を取り直す */
    refreshRank() {
        const box = must('titleRank');
        if (!ranking.isConfigured) {
            box.textContent = '';
            return;
        }
        void ranking.myRank().then((info) => {
            if (!info) {
                box.textContent = '';
                return;
            }
            box.innerHTML = info.rank === null
                ? `今週はまだ未参加（${info.total}人が挑戦中）`
                : `今週の順位 <b>${info.rank}位</b> / ${info.total}人`;
        });
    }
    /** ランキング画面を開いて一覧を読み込む */
    async openRanking() {
        const overlay = must('overlayRanking');
        const list = must('rankList');
        const me = must('rankMe');
        overlay.classList.remove('hidden');
        list.textContent = '';
        me.textContent = '読み込み中…';
        const [rows, mine] = await Promise.all([ranking.leaderboard(30), ranking.myRank()]);
        if (mine === null) {
            me.textContent = 'ランキングに接続できませんでした';
        }
        else if (mine.rank === null) {
            me.innerHTML = `今週はまだ未参加　${mine.total}人が挑戦中`;
        }
        else {
            me.innerHTML = `あなたは <b>${mine.rank}位</b> / ${mine.total}人　${mine.score ?? 0}点`;
        }
        list.textContent = '';
        if (!rows || rows.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'rank-empty';
            empty.textContent = rows ? '今週はまだ誰も登録していません' : '接続できませんでした';
            list.appendChild(empty);
            return;
        }
        for (const row of rows) {
            const item = document.createElement('div');
            item.className = row.isMe ? 'rank-row is-me' : 'rank-row';
            const no = document.createElement('span');
            no.className = 'rank-no';
            no.textContent = `${row.rank}位`;
            const name = document.createElement('span');
            name.className = 'rank-name';
            name.textContent = row.name;
            const score = document.createElement('span');
            score.className = 'rank-score';
            score.textContent = String(row.score);
            item.append(no, name, score);
            list.appendChild(item);
        }
    }
    /** 入力された名前を確定して画面を閉じる。空欄なら既定名になる */
    commitName(value) {
        savePlayerName(value);
        must('overlayName').classList.add('hidden');
        this.host.onPlayerNameChanged();
    }
    /** 初回だけ名前入力を出す */
    askNameIfFirstTime() {
        if (hasPlayerName())
            return;
        const input = must('firstNameInput');
        input.value = '';
        must('firstNameCount').textContent = '0';
        must('overlayName').classList.remove('hidden');
        // モバイルでいきなりキーボードが出ると驚くので、focus はユーザー操作に任せる
    }
    show() {
        this.refresh();
        this.refreshRank();
        this.askNameIfFirstTime();
        this.visible = true;
        this.root.classList.remove('hidden');
        document.body.classList.add('is-title');
    }
    hide() {
        this.visible = false;
        this.records.classList.add('hidden');
        must('overlayRanking').classList.add('hidden');
        must('overlayName').classList.add('hidden');
        this.root.classList.add('hidden');
        document.body.classList.remove('is-title');
    }
}
//# sourceMappingURL=title.js.map