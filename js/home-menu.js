/* ==========================================================
   タイトル下のメニューのうち「ミッション」と「ほかのゲーム」
   ========================================================== */
import { MISSION_BONUS, bonusState, claimBonus, claimMission, hasClaimable, listMissions, remainingCount, } from './missions.js';
const must = (id) => {
    const e = document.getElementById(id);
    if (!e)
        throw new Error(`#${id} not found`);
    return e;
};
/**
 * AIRIS GAMES のほかのゲーム（App Store の開発者ページの新しい順）。
 * 名前とひとことは App Store の表示名・サブタイトルに合わせている。
 * リンクは App Store の正式な URL（短い /app/id… 形式はブラウザでエラーになるので使わない）。
 */
export const OTHER_GAMES = [
    {
        name: 'ころがれ！Cosmii',
        genre: 'アクション',
        text: 'iPhoneをかたむけて、ころころ転がそう',
        icon: 'korogare',
        appStore: 'https://apps.apple.com/jp/app/%E3%81%93%E3%82%8D%E3%81%8C%E3%82%8C-cosmii/id6829253493',
    },
    {
        name: 'Cosmii Catch',
        genre: 'カジュアル',
        text: 'ネギをキャッチして、自己ベストを更新',
        icon: 'catch',
        appStore: 'https://apps.apple.com/jp/app/cosmii-catch/id6828976380',
    },
    {
        name: '空飛ぶアクション！コスミーを救え！',
        genre: 'アクション',
        text: 'タップで飛んで、可愛い仲間と大脱出！',
        icon: 'rescue',
        appStore: 'https://apps.apple.com/jp/app/%E7%A9%BA%E9%A3%9B%E3%81%B6%E3%82%A2%E3%82%AF%E3%82%B7%E3%83%A7%E3%83%B3-%E3%82%B3%E3%82%B9%E3%83%9F%E3%83%BC%E3%82%92%E6%95%91%E3%81%88/id6811575619',
        web: 'https://cosmii-rescue.airis-games.com/',
    },
    {
        name: 'Cosmii Cannon',
        genre: 'カジュアル',
        text: 'ぶっ飛べ！コスミー',
        icon: 'cannon',
        appStore: 'https://apps.apple.com/jp/app/cosmii-cannon/id6809099787',
        web: 'http://cosmii-cannon.airis-games.com/',
    },
    {
        name: 'Cosmii ドパガキ Racing',
        genre: 'レース',
        text: '宇宙をぶっちぎるカートレース',
        icon: 'racing',
        appStore: 'https://apps.apple.com/jp/app/cosmii-%E3%83%89%E3%83%91%E3%82%AC%E3%82%AD-racing/id6800162558',
    },
    {
        name: 'Cosmii Sudoku -論理パズル',
        genre: 'パズル',
        text: '運ゼロ。ロジックだけで解ける',
        icon: 'sudoku',
        appStore: 'https://apps.apple.com/jp/app/cosmii-sudoku-%E8%AB%96%E7%90%86%E3%83%91%E3%82%BA%E3%83%AB/id6797260932',
        web: 'https://cosmii-sudoku.airis-games.com',
    },
    {
        name: 'コスミーリズムダッシュ',
        genre: 'リズム',
        text: 'ワンタップで遊べる可愛い簡単リズムゲーム',
        icon: 'rhythm',
        appStore: 'https://apps.apple.com/jp/app/%E3%82%B3%E3%82%B9%E3%83%9F%E3%83%BC%E3%83%AA%E3%82%BA%E3%83%A0%E3%83%80%E3%83%83%E3%82%B7%E3%83%A5-%E3%83%BC%E5%AE%87%E5%AE%99%E3%82%92%E3%81%8B%E3%81%91%E3%82%8B%E9%9F%B3%E3%82%B2%E3%83%BC%E3%83%A9%E3%83%B3%E3%83%8A%E3%83%BC%E3%83%BC/id6792287027',
        web: 'https://cosmii-rhythmdash.airis-games.com/',
    },
    {
        name: 'Cosmii Arcade',
        genre: 'ミニゲーム集',
        text: '1プレイ数十秒のミニゲームがいっぱい',
        icon: 'arcade',
        appStore: 'https://apps.apple.com/jp/app/cosmii-arcade-%E3%82%B3%E3%82%B9%E3%83%9F%E3%83%BC-%E3%82%A2%E3%83%BC%E3%82%B1%E3%83%BC%E3%83%88/id6790154239',
        web: 'https://cosmii-arcade.airis-games.com/',
    },
    {
        name: 'コスミー MOGU MOGU PANIC',
        genre: 'カジュアル',
        text: '吸い込んでゲーム世界を救おう',
        icon: 'mogu',
        appStore: 'https://apps.apple.com/jp/app/%E3%82%B3%E3%82%B9%E3%83%9F%E3%83%BC-mogu-mogu-panic/id6789935783',
        web: 'http://cosmii-mogumogu.airis-games.com/',
    },
    {
        name: 'Cosmii 3マッチパズル',
        genre: 'パズル',
        text: '同じキャラを3つ並べて消す、やさしいパズル',
        icon: 'match',
        appStore: 'https://apps.apple.com/jp/app/cosmii-3%E3%83%9E%E3%83%83%E3%83%81%E3%83%91%E3%82%BA%E3%83%AB-%E3%82%B3%E3%82%B9%E3%83%9F%E3%83%BC-%E3%83%91%E3%82%BA%E3%83%AB/id6784988703',
        web: 'https://cosmii-starmatchpuzzle.airis-games.com/',
    },
];
function link(href, label, cls) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.className = `game-link ${cls}`;
    a.textContent = label;
    const icon = document.createElement('img');
    icon.className = 'game-link-icon';
    icon.src = 'Asset/icons/link.svg';
    icon.alt = '';
    a.appendChild(icon);
    return a;
}
function renderGames() {
    const list = must('gamesList');
    if (list.childElementCount > 0)
        return;
    for (const g of OTHER_GAMES) {
        const card = document.createElement('div');
        card.className = 'game-card';
        const thumb = document.createElement('img');
        thumb.className = 'game-thumb';
        thumb.src = `Asset/games/${g.icon}.png`;
        thumb.loading = 'lazy';
        thumb.alt = '';
        thumb.draggable = false;
        const body = document.createElement('div');
        body.className = 'game-body';
        const name = document.createElement('div');
        name.className = 'game-name';
        name.textContent = g.name;
        const genre = document.createElement('span');
        genre.className = 'game-genre';
        genre.textContent = g.genre;
        const text = document.createElement('div');
        text.className = 'game-text';
        text.textContent = g.text;
        const links = document.createElement('div');
        links.className = 'game-links';
        if (g.appStore)
            links.appendChild(link(g.appStore, 'App Store', 'is-store'));
        if (g.web)
            links.appendChild(link(g.web, 'ブラウザ版', 'is-web'));
        body.append(name, genre, text, links);
        card.append(thumb, body);
        list.appendChild(card);
    }
}
/* ---------------- ミッション ---------------- */
function untilMidnight() {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const min = Math.max(0, Math.round((next.getTime() - now.getTime()) / 60000));
    const h = Math.floor(min / 60);
    const m = min % 60;
    return `あと ${h}時間${m}分 でいれかわるよ`;
}
/** ミッションの種類ごとに出すキャラ */
const MISSION_FACE = {
    lines: 'red',
    plays: 'green',
    place: 'pink',
    combo: 'purpule',
    score: 'blue',
    area: 'blue',
    skill: 'pink',
};
function coinLabel(n) {
    const span = document.createElement('span');
    span.className = 'mission-reward';
    const i = document.createElement('i');
    i.className = 'coin';
    i.setAttribute('aria-hidden', 'true');
    span.append(i, document.createTextNode(`×${n}`));
    return span;
}
export class HomeMenu {
    constructor(onCoinsChanged) {
        this.onCoinsChanged = onCoinsChanged;
        const missions = must('overlayMissions');
        const games = must('overlayMoreGames');
        must('btnMissions').addEventListener('click', () => {
            this.renderMissions();
            missions.classList.remove('hidden');
        });
        must('btnCloseMissions').addEventListener('click', () => {
            missions.classList.add('hidden');
            this.refreshBadge();
        });
        must('btnMoreGames').addEventListener('click', () => {
            renderGames();
            games.classList.remove('hidden');
        });
        must('btnCloseMoreGames').addEventListener('click', () => games.classList.add('hidden'));
        this.refreshBadge();
    }
    /** 下のメニューの赤い点（受け取れる報酬・残りのミッションがあるとき） */
    refreshBadge() {
        const left = remainingCount();
        const on = hasClaimable() || left > 0;
        must('missionBadge').classList.toggle('hidden', !on);
        must('btnMissions').setAttribute('aria-label', left > 0 ? `ミッション（のこり${left}）` : 'ミッション');
    }
    renderMissions() {
        must('missionReset').textContent = untilMidnight();
        const list = must('missionList');
        list.textContent = '';
        for (const m of listMissions()) {
            const row = document.createElement('div');
            row.className = `mission-card${m.done ? ' is-done' : ''}${m.claimed ? ' is-claimed' : ''}`;
            row.dataset['kind'] = m.def.kind;
            // 左：ミッションの種類ごとのキャラ
            const face = document.createElement('img');
            face.className = 'mission-face';
            face.src = `Asset/opt/chara-${MISSION_FACE[m.def.kind] ?? 'green'}.png`;
            face.alt = '';
            face.draggable = false;
            const main = document.createElement('div');
            main.className = 'mission-main';
            const title = document.createElement('div');
            title.className = 'mission-title';
            title.textContent = m.def.label;
            const bar = document.createElement('div');
            bar.className = 'mission-bar';
            const fill = document.createElement('i');
            fill.style.width = `${Math.min(100, Math.round((m.progress / m.def.target) * 100))}%`;
            bar.appendChild(fill);
            const count = document.createElement('span');
            count.className = 'mission-count';
            count.textContent = `${Math.min(m.progress, m.def.target)} / ${m.def.target}`;
            bar.appendChild(count);
            main.append(title, bar);
            // 右：ごほうび。クリアしたら「うけとる」、受けとったら CLEAR のはんこ
            const side = document.createElement('div');
            side.className = 'mission-side';
            if (m.done && !m.claimed) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'mission-btn is-ready';
                btn.append(coinLabel(m.def.reward), document.createTextNode('うけとる'));
                btn.addEventListener('click', () => {
                    if (claimMission(m.def.id) > 0) {
                        this.onCoinsChanged();
                        this.renderMissions();
                        this.refreshBadge();
                    }
                });
                side.appendChild(btn);
            }
            else {
                side.appendChild(coinLabel(m.def.reward));
            }
            if (m.claimed) {
                const stamp = document.createElement('b');
                stamp.className = 'mission-stamp';
                stamp.textContent = 'CLEAR';
                row.appendChild(stamp);
            }
            row.append(face, main, side);
            list.appendChild(row);
        }
        // 3つ全部でボーナス：3つのつぶと、たからばこ
        const bonus = must('missionBonus');
        bonus.textContent = '';
        const st = bonusState();
        const head = document.createElement('div');
        head.className = 'mission-bonus-head';
        const label = document.createElement('b');
        label.textContent = '3つ全部でボーナス';
        const dots = document.createElement('span');
        dots.className = 'mission-dots';
        for (let i = 0; i < 3; i++) {
            const d = document.createElement('i');
            if (i < st.count)
                d.className = 'on';
            dots.appendChild(d);
        }
        head.append(label, dots);
        const side = document.createElement('div');
        side.className = 'mission-side';
        if (st.ready && !st.claimed) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'mission-btn is-ready';
            btn.append(coinLabel(MISSION_BONUS), document.createTextNode('うけとる'));
            btn.addEventListener('click', () => {
                if (claimBonus() > 0) {
                    this.onCoinsChanged();
                    this.renderMissions();
                    this.refreshBadge();
                }
            });
            side.appendChild(btn);
        }
        else {
            side.appendChild(coinLabel(MISSION_BONUS));
        }
        bonus.classList.toggle('is-ready', st.ready && !st.claimed);
        bonus.classList.toggle('is-claimed', st.claimed);
        const chest = document.createElement('img');
        chest.className = 'mission-chest';
        chest.src = 'Asset/icons/returns.png';
        chest.alt = '';
        bonus.append(chest, head, side);
    }
}
//# sourceMappingURL=home-menu.js.map