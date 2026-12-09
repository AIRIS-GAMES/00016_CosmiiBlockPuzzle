/* ==========================================================
   ストーリーモードの画面
   ・道のりマップ（ステージのボタンが下から上へつづく）
   ・ステージ開始パネル（目標・手数・★）
   ・キャラの会話
   ・クリア／しっぱいの結果
   ゲームの進行そのものは game.ts（StoryHost）がやる
   ========================================================== */
import { CHAPTERS, EXTRA_MOVES, EXTRA_MOVES_COST, chapterStars, findStage, goalText, isUnlocked, loadStory, markSeen, talkName, friendName, } from './story.js';
import { imgSrc } from './config.js';
import { CHARA_NAME } from './rules.js';
const must = (id) => {
    const e = document.getElementById(id);
    if (!e)
        throw new Error(`#${id} がありません`);
    return e;
};
/** 目標のアイコン（キャラの顔、または記号） */
export function goalIcon(goal) {
    if (goal.type === 'color') {
        const img = document.createElement('img');
        img.className = 'goal-icon';
        img.src = imgSrc(`chara-${goal.color}`);
        img.alt = CHARA_NAME[goal.color];
        return img;
    }
    const s = document.createElement('span');
    s.className = `goal-icon goal-${goal.type}`;
    s.textContent = goal.type === 'score' ? '点' : goal.type === 'lines' ? '列' : '雲';
    return s;
}
/**
 * マップの中の位置（%）。1画面に10ステージとなかまの島が収まるよう、下から上へくねくね進む
 * [0] がステージ1、さいごがなかまの島
 */
const MAP_POS = [
    [24, 91], [54, 85], [80, 75], [54, 66], [24, 59],
    [34, 46], [67, 45], [80, 33], [44, 29], [18, 19],
    [68, 10],
];
const starRow = (n, max = 3) => '★'.repeat(n) + '☆'.repeat(Math.max(0, max - n));
/** 浮島のSVG（index.html の <symbol> を使う） */
function islandSvg(id, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 160 130');
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', `#${id}`);
    svg.appendChild(use);
    return svg;
}
export class StoryUI {
    constructor(host) {
        this.host = host;
        this.root = must('storyScreen');
        this.chapterIndex = 0;
        this.pendingStage = null;
        must('btnStoryBack').addEventListener('click', () => {
            this.close();
            this.host.storyToTitle();
        });
        must('btnStagePanelClose').addEventListener('click', () => must('overlayStage').classList.add('hidden'));
        must('btnStageStart').addEventListener('click', () => void this.startPending());
        must('btnClearMap').addEventListener('click', () => {
            must('overlayStageClear').classList.add('hidden');
            this.open();
        });
        must('btnFailMap').addEventListener('click', () => {
            must('overlayStageFail').classList.add('hidden');
            this.open();
        });
        must('btnFailRetry').addEventListener('click', () => {
            must('overlayStageFail').classList.add('hidden');
            if (this.pendingStage)
                this.host.startStage(this.pendingStage);
        });
        must('btnFailContinue').addEventListener('click', () => {
            must('overlayStageFail').classList.add('hidden');
            this.host.continueStage();
        });
        must('btnTalkList').addEventListener('click', () => this.openTalkList());
        must('btnTalkListClose').addEventListener('click', () => must('overlayTalkList').classList.add('hidden'));
        must('btnChapterPrev').addEventListener('click', () => this.switchChapter(-1));
        must('btnChapterNext').addEventListener('click', () => this.switchChapter(1));
    }
    get isOpen() {
        return !this.root.classList.contains('hidden');
    }
    /* ---------------- マップ ---------------- */
    /** マップを開く。はじめてなら編のはじまりの会話を出す */
    open() {
        // 遊べる中でいちばん進んでいる編を出す
        const p = loadStory();
        let idx = 0;
        CHAPTERS.forEach((c, i) => {
            if (!c.soon && isUnlocked(p, c, 0))
                idx = i;
        });
        this.chapterIndex = idx;
        this.render();
        this.root.classList.remove('hidden');
        document.body.classList.add('is-story');
        const ch = CHAPTERS[this.chapterIndex];
        if (ch && ch.intro.length > 0 && !p.seen.includes(`${ch.id}-intro`)) {
            void this.playTalk(ch.intro).then(() => markSeen(`${ch.id}-intro`));
        }
    }
    /** いま開いている編の、もう見たおはなしの一覧。押すともう一度流れる */
    openTalkList() {
        const ch = CHAPTERS[this.chapterIndex];
        if (!ch)
            return;
        const p = loadStory();
        must('talkListChapter').textContent = ch.title;
        const list = must('talkList');
        list.textContent = '';
        const cleared = (id) => !!id && (p.stars[id] ?? 0) > 0;
        const last = ch.stages[ch.stages.length - 1];
        // 見た記録がなくても、そのステージをクリアしていれば見たことにする
        const items = [];
        if (ch.intro.length > 0)
            items.push({ key: `${ch.id}-intro`, label: 'はじまり', lines: ch.intro, done: ch.stages.some((st) => cleared(st.id)) });
        for (const st of ch.stages) {
            if (st.talk && st.talk.length > 0)
                items.push({ key: `${st.id}-talk`, label: `ステージ${st.no}のおはなし`, lines: st.talk, done: cleared(st.id) });
        }
        if (ch.outro.length > 0)
            items.push({ key: `${ch.id}-outro`, label: `${friendName(ch.friend)}が なかまに`, lines: ch.outro, done: cleared(last?.id) });
        for (const it of items) {
            const seen = it.done || p.seen.includes(it.key);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `talk-list-item${seen ? '' : ' is-locked'}`;
            const label = document.createElement('b');
            label.textContent = seen ? it.label : '？？？';
            const sub = document.createElement('span');
            sub.textContent = seen ? (it.lines[0]?.text ?? '') : 'まだ見ていないおはなし';
            btn.append(label, sub);
            btn.disabled = !seen;
            btn.addEventListener('click', () => {
                must('overlayTalkList').classList.add('hidden');
                void this.playTalk(it.lines).then(() => must('overlayTalkList').classList.remove('hidden'));
            });
            list.appendChild(btn);
        }
        must('overlayTalkList').classList.remove('hidden');
    }
    close() {
        delete document.body.dataset['mapskin'];
        this.root.classList.add('hidden');
        document.body.classList.remove('is-story');
    }
    switchChapter(d) {
        const next = this.chapterIndex + d;
        if (next < 0 || next >= CHAPTERS.length)
            return;
        this.chapterIndex = next;
        this.render();
    }
    /** マップを描き直す */
    render() {
        const ch = CHAPTERS[this.chapterIndex];
        if (!ch)
            return;
        const p = loadStory();
        for (const c of CHAPTERS)
            this.root.classList.remove(c.theme);
        this.root.classList.add(ch.theme);
        // マップと、マップの上に出るパネル用のスキン
        if (ch.skin)
            document.body.dataset['mapskin'] = ch.skin;
        else
            delete document.body.dataset['mapskin'];
        must('storyTitle').textContent = ch.title;
        const max = ch.stages.length * 3;
        must('storyStars').textContent = ch.soon ? '' : `★ ${chapterStars(p, ch)} / ${max}`;
        must('btnChapterPrev').disabled = this.chapterIndex === 0;
        must('btnChapterNext').disabled = this.chapterIndex >= CHAPTERS.length - 1;
        const path = must('storyPath');
        path.textContent = '';
        if (ch.soon) {
            const soon = document.createElement('div');
            soon.className = 'story-soon';
            const img = document.createElement('img');
            img.src = imgSrc(`chara-${ch.friend}`);
            img.alt = '';
            const t = document.createElement('p');
            t.textContent = 'この編は もうすぐ あそべるよ！';
            soon.append(img, t);
            path.appendChild(soon);
            return;
        }
        // 偶数番目の編は、左右を反対にして道の形を変える
        const mirror = this.chapterIndex % 2 === 1;
        // 浮島どうしをつなぐ吊り橋（あとで位置を測って描く）
        const svgNS = 'http://www.w3.org/2000/svg';
        const bridges = document.createElementNS(svgNS, 'svg');
        bridges.classList.add('story-bridges');
        bridges.setAttribute('aria-hidden', 'true');
        path.appendChild(bridges);
        // ゴール：見つけるなかま（いちばん上の大きな島）
        const goal = document.createElement('div');
        goal.className = 'story-friend';
        const lastId = ch.stages[ch.stages.length - 1]?.id ?? '';
        const found = (p.stars[lastId] ?? 0) > 0;
        goal.classList.toggle('is-found', found);
        goal.appendChild(islandSvg('island-tree', 'island island-big'));
        const fimg = document.createElement('img');
        fimg.className = 'friend-chara';
        fimg.src = imgSrc(`chara-${ch.friend}`);
        fimg.alt = friendName(ch.friend);
        const ftag = document.createElement('span');
        ftag.className = 'friend-tag';
        ftag.textContent = found
            ? `${friendName(ch.friend)} なかまになった！`
            : ch.friend === 'wind'
                ? '大風のなぞをとけ！'
                : `${friendName(ch.friend)}をさがせ！`;
        goal.append(fimg, ftag);
        const fpos = MAP_POS[MAP_POS.length - 1] ?? [50, 8];
        goal.style.left = `${mirror ? 100 - fpos[0] : fpos[0]}%`;
        goal.style.top = `${fpos[1]}%`;
        path.appendChild(goal);
        // ステージ：上が最後、下が1。左右にジグザグの浮島
        const kinds = ['island-flower', 'island-rock', 'island-tree', 'island-mush'];
        const nodes = [];
        for (let i = ch.stages.length - 1; i >= 0; i--) {
            const st = ch.stages[i];
            if (!st)
                continue;
            const unlocked = isUnlocked(p, ch, i);
            const stars = p.stars[st.id] ?? 0;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'stage-node';
            const pos = MAP_POS[i] ?? [50, 90 - i * 8];
            btn.style.left = `${mirror ? 100 - pos[0] : pos[0]}%`;
            btn.style.top = `${pos[1]}%`;
            btn.dataset['stage'] = st.id;
            btn.disabled = !unlocked;
            btn.setAttribute('aria-label', `ステージ ${st.no}`);
            if (!unlocked)
                btn.classList.add('is-locked');
            if (unlocked && stars === 0)
                btn.classList.add('is-current');
            if (st.talk)
                btn.classList.add('has-talk');
            btn.appendChild(islandSvg(kinds[i % kinds.length] ?? 'island-base', 'island'));
            const badge = document.createElement('span');
            badge.className = 'node-badge';
            badge.textContent = unlocked ? String(st.no) : '';
            btn.appendChild(badge);
            const srow = document.createElement('span');
            srow.className = 'node-stars';
            for (let k = 0; k < 3; k++) {
                const s = document.createElement('i');
                s.textContent = '★';
                if (k < stars)
                    s.className = 'is-on';
                srow.appendChild(s);
            }
            btn.appendChild(srow);
            // いま遊ぶステージには、主人公のフタバが立っている
            if (unlocked && stars === 0) {
                const hero = document.createElement('img');
                hero.className = 'node-hero';
                hero.src = imgSrc('chara-green');
                hero.alt = '';
                btn.appendChild(hero);
            }
            btn.addEventListener('click', () => this.showStagePanel(st.id));
            path.appendChild(btn);
            nodes.push(btn);
        }
        // 雲の飾り
        for (const [k, y] of [14, 38, 62, 84].entries()) {
            const c = document.createElement('i');
            c.className = `map-cloud ${k % 2 ? 'is-right' : 'is-left'}`;
            c.style.top = `${y}%`;
            path.appendChild(c);
        }
        requestAnimationFrame(() => {
            this.drawBridges(path, bridges, [goal, ...nodes], p, ch);
        });
    }
    /** 浮島のあいだに吊り橋を描く。まだ行けない区間は色をうすく */
    drawBridges(path, svg, items, p, ch) {
        const box = path.getBoundingClientRect();
        svg.setAttribute('width', String(box.width));
        svg.setAttribute('height', String(path.scrollHeight));
        svg.textContent = '';
        const svgNS = 'http://www.w3.org/2000/svg';
        const center = (el) => {
            const isl = el.querySelector('.island') ?? el;
            const r = isl.getBoundingClientRect();
            return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height * 0.36 };
        };
        for (let i = 0; i < items.length - 1; i++) {
            const a = items[i];
            const b = items[i + 1];
            if (!a || !b)
                continue;
            const pa = center(a);
            const pb = center(b);
            // 上の島（a）が開いていれば、そこまでの橋は渡れる
            const stageId = a.dataset['stage'];
            const lastId = ch.stages[ch.stages.length - 1]?.id ?? '';
            const open = stageId ? !a.classList.contains('is-locked') : (p.stars[lastId] ?? 0) > 0;
            const midX = (pa.x + pb.x) / 2;
            const midY = (pa.y + pb.y) / 2 + 18;
            const d = `M${pa.x} ${pa.y} Q${midX} ${midY} ${pb.x} ${pb.y}`;
            const g = document.createElementNS(svgNS, 'g');
            g.setAttribute('class', open ? 'bridge is-open' : 'bridge');
            for (const [cls, dy] of [['rope', -6], ['planks', 0], ['rope', 6]]) {
                const el = document.createElementNS(svgNS, 'path');
                el.setAttribute('d', dy === 0 ? d : `M${pa.x + dy} ${pa.y} Q${midX + dy} ${midY} ${pb.x + dy} ${pb.y}`);
                el.setAttribute('class', cls);
                g.appendChild(el);
            }
            svg.appendChild(g);
        }
    }
    /* ---------------- ステージ開始パネル ---------------- */
    showStagePanel(id) {
        const found = findStage(id);
        if (!found)
            return;
        const { chapter, stage } = found;
        this.pendingStage = id;
        const p = loadStory();
        must('stagePanelTitle').textContent = `${chapter.title}  ステージ ${stage.no}`;
        const goal = must('stagePanelGoal');
        goal.textContent = '';
        const text = document.createElement('span');
        text.textContent = goalText(stage.goal);
        goal.append(goalIcon(stage.goal), text);
        must('stagePanelMoves').textContent = String(stage.moves);
        must('stagePanelStars').textContent = starRow(p.stars[id] ?? 0);
        must('stagePanelStar2').textContent = String(stage.stars[0]);
        must('stagePanelStar3').textContent = String(stage.stars[1]);
        const best = p.best[id] ?? 0;
        must('stagePanelBest').textContent = best > 0 ? String(best) : '—';
        must('overlayStage').classList.remove('hidden');
    }
    async startPending() {
        const id = this.pendingStage;
        if (!id)
            return;
        must('overlayStage').classList.add('hidden');
        const found = findStage(id);
        const p = loadStory();
        if (found?.stage.talk && !p.seen.includes(`${id}-talk`)) {
            await this.playTalk(found.stage.talk);
            markSeen(`${id}-talk`);
        }
        this.close();
        this.host.startStage(id);
    }
    /* ---------------- 会話 ---------------- */
    /** 会話を1行ずつ出す。タップで次へ、「スキップ」で全部とばす */
    playTalk(lines) {
        const box = must('overlayTalk');
        const face = must('talkFace');
        const name = must('talkName');
        const text = must('talkText');
        const skip = must('btnTalkSkip');
        return new Promise((resolve) => {
            let i = 0;
            const show = () => {
                const line = lines[i];
                if (!line) {
                    finish();
                    return;
                }
                const chara = line.who !== 'narr' && line.who !== 'voice';
                box.classList.toggle('is-narr', line.who === 'narr');
                box.classList.toggle('is-voice', line.who === 'voice');
                face.classList.toggle('hidden', !chara);
                if (chara)
                    face.src = imgSrc(`chara-${line.who}`);
                box.dataset['who'] = line.who;
                name.textContent = talkName(line.who);
                name.classList.toggle('hidden', name.textContent === '');
                text.textContent = line.text;
                // 1行ごとに小さくはずませる
                text.classList.remove('pop');
                void text.offsetWidth;
                text.classList.add('pop');
            };
            const next = (ev) => {
                if (ev.target === skip)
                    return;
                i++;
                show();
            };
            const finish = () => {
                box.removeEventListener('click', next);
                skip.removeEventListener('click', onSkip);
                box.classList.add('hidden');
                resolve();
            };
            const onSkip = (ev) => {
                ev.stopPropagation();
                finish();
            };
            box.addEventListener('click', next);
            skip.addEventListener('click', onSkip);
            box.classList.remove('hidden');
            show();
        });
    }
    /* ---------------- 結果 ---------------- */
    showClear(info) {
        this.pendingStage = info.stage.id;
        must('clearTitle').textContent = `ステージ ${info.stage.no} クリア！`;
        const stars = must('clearStars');
        stars.textContent = '';
        for (let i = 0; i < 3; i++) {
            const s = document.createElement('i');
            s.className = i < info.stars ? 'is-on' : '';
            s.style.animationDelay = `${0.25 + i * 0.22}s`;
            s.textContent = '★';
            stars.appendChild(s);
        }
        must('clearScore').textContent = String(info.score);
        must('clearBonus').textContent = info.moveBonus > 0 ? `+${info.moveBonus}` : '0';
        must('clearCoins').textContent = info.coins > 0 ? `+${info.coins}` : '0';
        const next = must('btnClearNext');
        const nextIdx = info.chapter.stages.indexOf(info.stage) + 1;
        const nextStage = info.chapter.stages[nextIdx];
        must('clearNextLabel').textContent = nextStage ? 'つぎのステージへ' : 'マップへ';
        next.onclick = async () => {
            must('overlayStageClear').classList.add('hidden');
            if (info.chapterDone && info.chapter.outro.length > 0) {
                await this.playTalk(info.chapter.outro);
                markSeen(`${info.chapter.id}-outro`);
            }
            this.open();
            if (nextStage)
                this.showStagePanel(nextStage.id);
        };
        must('overlayStageClear').classList.remove('hidden');
    }
    showFail(info) {
        this.pendingStage = info.stage.id;
        must('failTitle').textContent = info.reason === 'moves' ? '手数がなくなった…' : 'もう置けない…';
        const goal = must('failGoal');
        goal.textContent = '';
        const t = document.createElement('span');
        t.textContent = `${goalText(info.stage.goal)}  ${Math.min(info.progress, info.target)} / ${info.target}`;
        goal.append(goalIcon(info.stage.goal), t);
        const btn = must('btnFailContinue');
        btn.classList.toggle('hidden', !info.canContinue);
        const coins = this.host.currentCoins();
        btn.disabled = coins < EXTRA_MOVES_COST;
        must('failContinueLabel').textContent =
            coins < EXTRA_MOVES_COST ? 'コインが足りない' : `あと${EXTRA_MOVES}手 つづける`;
        must('failContinueCost').textContent = String(EXTRA_MOVES_COST);
        must('overlayStageFail').classList.remove('hidden');
    }
}
//# sourceMappingURL=story-ui.js.map