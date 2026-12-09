/* ==========================================================
   デイリーログイン（ログインボーナス）
   ・その日はじめてタイトルを開いたら、7日ぶんのカードを出す
   ・1日1回うけとれる。休んでもリセットせず、うけとった日数で次へ進む
   ・7日目は大きなごほうび。7日をこえたら1日目にもどる
   ========================================================== */
import { todayKey } from './missions.js';
import { loadCoins, saveCoins } from './storage.js';
const KEY = 'cosmii.login';
/** 1〜7日目にもらえる Cosmo Coin */
export const LOGIN_REWARDS = [10, 10, 20, 20, 30, 30, 100];
/** その日を出してくれるキャラ（カードの絵） */
const DAY_FACE = ['green', 'blue', 'red', 'pink', 'purpule', 'green', 'blue'];
function load() {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const v = JSON.parse(raw);
            return { last: typeof v.last === 'string' ? v.last : '', days: Math.max(0, Math.round(Number(v.days) || 0)) };
        }
    }
    catch {
        /* 読めなければ はじめから */
    }
    return { last: '', days: 0 };
}
function save(s) {
    try {
        localStorage.setItem(KEY, JSON.stringify(s));
    }
    catch {
        /* 保存できなくても遊べる */
    }
}
/** 今日まだうけとっていないか */
export function canClaimToday() {
    return load().last !== todayKey();
}
/**
 * ログインボーナスの画面。タイトルを開いたときに、今日まだなら自動で出る
 */
export class LoginBonus {
    constructor(onCoins) {
        this.onCoins = onCoins;
        this.root = must('overlayLogin');
        must('btnLoginClose').addEventListener('click', () => this.close());
    }
    /** 今日まだうけとっていなければ開く。開いたら true */
    showIfNeeded() {
        if (!canClaimToday())
            return false;
        this.render();
        this.root.classList.remove('hidden');
        return true;
    }
    close() {
        this.root.classList.add('hidden');
    }
    render() {
        const st = load();
        const claimedToday = st.last === todayKey();
        // 今日が何日目か（1〜7）
        const todayIndex = (claimedToday ? st.days - 1 : st.days) % LOGIN_REWARDS.length;
        const grid = must('loginGrid');
        grid.textContent = '';
        LOGIN_REWARDS.forEach((coins, i) => {
            const card = document.createElement('div');
            const done = i < todayIndex || (claimedToday && i === todayIndex);
            const isToday = i === todayIndex;
            card.className = `login-day${done ? ' is-done' : ''}${isToday ? ' is-today' : ''}${i === 6 ? ' is-big' : ''}`;
            const label = document.createElement('span');
            label.className = 'login-label';
            label.textContent = `${i + 1}日目`;
            const face = document.createElement('img');
            face.src = `Asset/opt/chara-${DAY_FACE[i] ?? 'green'}.png`;
            face.alt = '';
            face.draggable = false;
            const reward = document.createElement('span');
            reward.className = 'login-reward';
            const c = document.createElement('i');
            c.className = 'coin';
            c.setAttribute('aria-hidden', 'true');
            reward.append(c, document.createTextNode(`×${coins}`));
            card.append(label, face, reward);
            if (done) {
                const stamp = document.createElement('b');
                stamp.className = 'login-stamp';
                stamp.textContent = 'GET';
                card.appendChild(stamp);
            }
            grid.appendChild(card);
        });
        const btn = must('btnLoginClaim');
        const todayCoins = LOGIN_REWARDS[todayIndex] ?? 10;
        must('btnLoginClose').textContent = claimedToday ? 'とじる' : 'あとで';
        if (claimedToday) {
            btn.textContent = 'またあしたね！';
            btn.disabled = true;
        }
        else {
            btn.textContent = '';
            const c = document.createElement('i');
            c.className = 'coin';
            btn.append(c, document.createTextNode(` ×${todayCoins} うけとる！`));
            btn.disabled = false;
            btn.onclick = () => {
                const now = load();
                if (now.last === todayKey())
                    return;
                saveCoins(loadCoins() + todayCoins);
                save({ last: todayKey(), days: now.days + 1 });
                this.onCoins();
                this.render();
                // もらった日のカードがぽんっと弾む
                grid.children[todayIndex]?.classList.add('is-pop');
                window.setTimeout(() => this.close(), 1100);
            };
        }
        must('loginLead').textContent = `${(st.days % 7) + (claimedToday ? 0 : 1) === 7 ? '今日は7日目！ 大きなごほうび' : '毎日ひらいて Cosmo Coin をもらおう'}`;
    }
}
function must(id) {
    const el = document.getElementById(id);
    if (!el)
        throw new Error(`要素が見つかりません: #${id}`);
    return el;
}
//# sourceMappingURL=login.js.map