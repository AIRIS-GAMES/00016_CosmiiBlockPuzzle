/* ==========================================================
   きせかえ（コインで空と雲のテーマを買って切り替える）
   ・見た目は body のクラス（sky-<id> / cloud-<id>）で切り替え、CSS 側で色を変える
   ・保存先は localStorage（bugneco.skins）
   ========================================================== */
import { loadCoins, saveCoins } from './storage.js';
export const SKINS = [
    { id: 'day', kind: 'sky', name: 'あおぞら', price: 0, swatch: ['#6ccbef', '#d2f4fc'] },
    { id: 'sunset', kind: 'sky', name: 'ゆうやけ', price: 80, swatch: ['#ff9a7a', '#ffe0a8'] },
    { id: 'sakura', kind: 'sky', name: 'さくら', price: 150, swatch: ['#ffb6d2', '#fff0f6'] },
    { id: 'night', kind: 'sky', name: 'ほしぞら', price: 250, swatch: ['#2b2f6b', '#6b5bb8'] },
    { id: 'white', kind: 'cloud', name: 'しろいくも', price: 0, swatch: ['#ffffff', '#f4fbff'] },
    { id: 'candy', kind: 'cloud', name: 'わたあめ', price: 60, swatch: ['#ffe4f1', '#ffd0e6'] },
    { id: 'mint', kind: 'cloud', name: 'ミントアイス', price: 120, swatch: ['#e6fbf4', '#c8f2e4'] },
    { id: 'star', kind: 'cloud', name: 'ほしくず', price: 200, swatch: ['#efeaff', '#d9cffc'] },
];
const STORAGE_KEY = 'bugneco.skins';
const DEFAULT = { owned: ['day', 'white'], sky: 'day', cloud: 'white' };
function read() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return { ...DEFAULT, owned: [...DEFAULT.owned] };
        const v = JSON.parse(raw);
        const owned = new Set([...(Array.isArray(v.owned) ? v.owned : []), ...DEFAULT.owned]);
        const valid = (id, kind, fallback) => typeof id === 'string' && owned.has(id) && SKINS.some((s) => s.id === id && s.kind === kind) ? id : fallback;
        return { owned: [...owned], sky: valid(v.sky, 'sky', 'day'), cloud: valid(v.cloud, 'cloud', 'white') };
    }
    catch {
        return { ...DEFAULT, owned: [...DEFAULT.owned] };
    }
}
function write(s) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    }
    catch {
        /* 保存できなくても遊べる */
    }
}
/** 選んでいるきせかえを画面に反映する（起動時と変更時） */
export function applySkins() {
    const s = read();
    const body = document.body;
    for (const item of SKINS)
        body.classList.remove(`${item.kind}-${item.id}`);
    body.classList.add(`sky-${s.sky}`, `cloud-${s.cloud}`);
}
export function buySkin(id) {
    const item = SKINS.find((s) => s.id === id);
    const s = read();
    if (!item)
        return 'short';
    if (s.owned.includes(id))
        return 'owned';
    const coins = loadCoins();
    if (coins < item.price)
        return 'short';
    saveCoins(coins - item.price);
    s.owned.push(id);
    s[item.kind] = id;
    write(s);
    applySkins();
    return 'ok';
}
export function useSkin(id) {
    const item = SKINS.find((x) => x.id === id);
    const s = read();
    if (!item || !s.owned.includes(id))
        return;
    s[item.kind] = id;
    write(s);
    applySkins();
}
export function skinState() {
    return read();
}
/* ---------------- ショップ画面 ---------------- */
const must = (id) => {
    const e = document.getElementById(id);
    if (!e)
        throw new Error(`#${id} not found`);
    return e;
};
export class Shop {
    constructor(onCoinsChanged) {
        this.onCoinsChanged = onCoinsChanged;
        const overlay = must('overlayShop');
        must('btnShop').addEventListener('click', () => {
            this.render();
            overlay.classList.remove('hidden');
        });
        must('btnCloseShop').addEventListener('click', () => overlay.classList.add('hidden'));
        applySkins();
    }
    render() {
        const state = read();
        must('shopCoins').textContent = String(loadCoins());
        const list = must('shopList');
        list.textContent = '';
        for (const kind of ['sky', 'cloud']) {
            const head = document.createElement('div');
            head.className = 'shop-head';
            head.textContent = kind === 'sky' ? '空' : '雲（盤面）';
            list.appendChild(head);
            const grid = document.createElement('div');
            grid.className = 'shop-grid';
            for (const item of SKINS.filter((s) => s.kind === kind)) {
                const owned = state.owned.includes(item.id);
                const using = state[kind] === item.id;
                const card = document.createElement('button');
                card.type = 'button';
                card.className = `shop-card${using ? ' is-using' : ''}${owned ? ' is-owned' : ''}`;
                const sw = document.createElement('i');
                sw.className = `shop-swatch shop-swatch-${kind}`;
                sw.style.background = `linear-gradient(180deg, ${item.swatch[0]}, ${item.swatch[1]})`;
                const name = document.createElement('span');
                name.className = 'shop-name';
                name.textContent = item.name;
                const tag = document.createElement('span');
                tag.className = 'shop-tag';
                if (using)
                    tag.textContent = 'つかってる';
                else if (owned)
                    tag.textContent = 'つかう';
                else {
                    const coin = document.createElement('i');
                    coin.className = 'coin';
                    coin.setAttribute('aria-hidden', 'true');
                    tag.append(coin, document.createTextNode(String(item.price)));
                    if (loadCoins() < item.price)
                        card.classList.add('is-short');
                }
                card.append(sw, name, tag);
                card.addEventListener('click', () => {
                    if (using)
                        return;
                    if (owned)
                        useSkin(item.id);
                    else if (buySkin(item.id) === 'short') {
                        card.classList.remove('is-shake');
                        void card.offsetWidth;
                        card.classList.add('is-shake');
                        return;
                    }
                    this.onCoinsChanged();
                    this.render();
                });
                grid.appendChild(card);
            }
            list.appendChild(grid);
        }
    }
}
//# sourceMappingURL=shop.js.map