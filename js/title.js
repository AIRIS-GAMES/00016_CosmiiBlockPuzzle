import { COLORS, imgSrc } from './config.js';
import { hasPlayerName, hasSavedRun, loadAllTimeBest, loadCoins, loadStats, loadWeeklyBest, savePlayerName, } from './storage.js';
import { pickRandom, randInt } from './util.js';
import { ranking } from './ranking.js';
import { HomeMenu } from './home-menu.js';
import { Shop } from './shop.js';
import { loadDailyBest } from './daily.js';
import { CHAPTERS, friendName, loadStory } from './story.js';
import { HowTo } from './howto.js';
import { LoginBonus } from './login.js';
/** ロゴ：大きなぷっくり文字（Cosmii）と、雲の上の「ブロックパズル」 */
const LOGO_WORD = 'Cosmii';
const LOGO_SUB = 'ブロックパズル';
/** 文字ごとの傾き（度）と上下のずれ（em）。おもちゃっぽく少しずつ崩す */
const LOGO_TILT = [-8, 4, -5, 6, -4, 7];
const LOGO_LIFT = [0.02, 0.06, -0.02, 0.04, -0.03, 0.03];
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
        this.login = null;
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
        must('btnStory').addEventListener('click', () => {
            this.hide();
            this.host.onStory();
        });
        must('btnTitleSettings').addEventListener('click', () => this.host.onOpenSettings());
        // あそびかた：ゲームは始めず、タイトルの上でページをめくって読む
        const howto = new HowTo();
        must('btnHowTo').addEventListener('click', () => howto.open());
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
        const word = document.createElement('div');
        word.className = 'toy-word';
        // 下から：落ち影 → こげ茶のフチ → 黄色の塗り（つや付き）
        for (const cls of ['toy-shadow', 'toy-edge', 'toy-fill']) {
            const layer = document.createElement('div');
            layer.className = `toy-layer ${cls}`;
            if (cls !== 'toy-fill')
                layer.setAttribute('aria-hidden', 'true');
            [...LOGO_WORD].forEach((ch, i) => {
                const span = document.createElement('span');
                span.className = `toy-ch tc-${i}`;
                span.textContent = ch;
                span.style.transform = `translateY(${-(LOGO_LIFT[i] ?? 0)}em) rotate(${LOGO_TILT[i] ?? 0}deg)`;
                // 「o」の穴にアカマルが入る（LINE TOYS の O の中のサリーのように）
                if (i === 1 && cls === 'toy-fill') {
                    const img = document.createElement('img');
                    img.className = 'toy-o-chara';
                    img.src = imgSrc('chara-red');
                    img.alt = '';
                    img.draggable = false;
                    span.appendChild(img);
                }
                // 「i」の点はアカマルのような目にする（塗りの層にだけ置く）
                if (ch === 'i' && cls === 'toy-fill') {
                    const eye = document.createElement('i');
                    eye.className = 'toy-eye';
                    span.appendChild(eye);
                }
                layer.appendChild(span);
            });
            word.appendChild(layer);
        }
        const cloud = document.createElement('div');
        cloud.className = 'toy-cloud';
        for (const cls of ['toy-sub-edge', 'toy-sub-fill']) {
            const sub = document.createElement('div');
            sub.className = `toy-sub ${cls}`;
            // 1文字ずつ色を変えられるよう span に分ける
            [...LOGO_SUB].forEach((ch, i) => {
                const span = document.createElement('span');
                span.className = `sub-ch sc-${i}`;
                span.textContent = ch;
                span.style.transform = `rotate(${i % 2 === 0 ? -4 : 4}deg)`;
                sub.appendChild(span);
            });
            if (cls !== 'toy-sub-fill')
                sub.setAttribute('aria-hidden', 'true');
            cloud.appendChild(sub);
        }
        host.append(word, cloud);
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
        must('recWeekly').textContent = loadWeeklyBest().toLocaleString('ja-JP');
        must('recAllTime').textContent = loadAllTimeBest().toLocaleString('ja-JP');
        must('recLines').textContent = stats.totalLines.toLocaleString('ja-JP');
        must('recCombo').textContent = String(stats.maxCombo);
        must('recArea').textContent = String(stats.maxArea);
        must('recPlays').textContent = String(stats.plays);
        must('recCoins').textContent = String(loadCoins());
        // ストーリー：★と、見つけたなかまの顔（まだの子はシルエット）
        {
            const prog = loadStory();
            const got = Object.values(prog.stars).reduce((n, v) => n + (v ?? 0), 0);
            must('recStars').textContent = String(got);
            must('recStarsMax').textContent = String(CHAPTERS.reduce((n, c) => n + c.stages.length * 3, 0));
            const row = must('recFriends');
            row.textContent = '';
            const add = (src, name, found) => {
                const f = document.createElement('span');
                f.className = `rec-friend${found ? ' is-found' : ''}`;
                const im = document.createElement('img');
                im.src = src;
                im.alt = '';
                im.draggable = false;
                const n = document.createElement('small');
                n.textContent = found ? name : '？？？';
                f.append(im, n);
                row.appendChild(f);
            };
            add('Asset/opt/chara-green.png', friendName('green'), true);
            for (const ch of CHAPTERS) {
                const last = ch.stages[ch.stages.length - 1];
                const found = !!last && (prog.stars[last.id] ?? 0) > 0;
                add(`Asset/opt/chara-${ch.friend}.png`, friendName(ch.friend), found);
            }
        }
        // 中断データがあれば ▶ は「つづきから」になり、「はじめから」が出る
        const saved = hasSavedRun();
        must('playLabel').classList.toggle('hidden', !saved);
        must('playMain').textContent = saved ? 'つづきから' : 'あそぶ';
        must('titleCoins').textContent = String(loadCoins());
        // ボタンの中に小さく：あそぶ＝今週のベスト、ストーリー＝あつめた★
        const weekly = loadWeeklyBest();
        const allTime = loadAllTimeBest();
        const best = must('playBest');
        const shown = weekly > 0 ? weekly : allTime;
        best.classList.toggle('hidden', shown <= 0);
        best.innerHTML = shown > 0 ? `${weekly > 0 ? '今週ベスト' : 'ベスト'}<b>${shown.toLocaleString('ja-JP')}</b>` : '';
        const story = loadStory();
        const got = Object.values(story.stars).reduce((n, v) => n + (v ?? 0), 0);
        const max = CHAPTERS.reduce((n, c) => n + c.stages.length * 3, 0);
        must('titleStoryStars').innerHTML = `★<b>${got}</b> / ${max}`;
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
        if (this.visible && !navigator.webdriver) {
            this.login ?? (this.login = new LoginBonus(() => this.refresh()));
            this.login.showIfNeeded();
        }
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
        // 名前を決めたあと、その日はじめてならログインボーナス（自動テストでは出さない）
        if (hasPlayerName() && !navigator.webdriver) {
            this.login ?? (this.login = new LoginBonus(() => this.refresh()));
            this.login.showIfNeeded();
        }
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