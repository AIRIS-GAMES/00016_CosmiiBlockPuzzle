/* ==========================================================
   あそびかた：1ページずつ、小さな動く絵で説明する
   ・タイトルの「あそびかた」から開く（ゲームは始めない）
   ・はじめての人のチュートリアルも、同じ絵を使う
   ========================================================== */
import { ASSET_DIR } from './config.js';
import { CHARA_NAME } from './rules.js';
import { SKILL_DEFS } from './skills.js';
export const HOWTO_PAGES = [
    { kind: 'place', who: 'green', title: 'ピースを白いマスへ', body: 'ドラッグして置くだけ！' },
    { kind: 'clear', who: 'blue', title: '縦か横をそろえて消そう', body: 'まとめて消すと高得点！' },
    { kind: 'grow', who: 'green', title: '続けて消すと雲が広がる', body: 'コンボでマスがふえる！' },
    { kind: 'fever', who: 'pink', title: '6つたまるとフィーバー', body: '3手のあいだ点数2倍！' },
    { kind: 'skills', who: 'red', title: 'なかまの能力を使おう', body: '同じ色を消すとたまる！' },
    { kind: 'jama', who: 'purpule', title: 'おじゃまに気をつけて', body: 'そろえて追いはらおう！' },
    { kind: 'story', who: 'green', title: 'ストーリーは目標をクリア', body: '手数のうちに目標クリア！' },
];
const img = (name, cls = '') => {
    const i = document.createElement('img');
    i.src = `${ASSET_DIR}${name}.png`;
    i.alt = '';
    i.draggable = false;
    if (cls)
        i.className = cls;
    return i;
};
/** 小さな盤面。cells: [行, 列, 色 or null(空き)] */
const miniBoard = (cols, rows, cells) => {
    const b = document.createElement('div');
    b.className = 'ht-board';
    b.style.setProperty('--cols', String(cols));
    b.style.setProperty('--rows', String(rows));
    for (const [r, c, color] of cells) {
        const cell = document.createElement('i');
        cell.className = 'ht-cell';
        cell.style.setProperty('--r', String(r));
        cell.style.setProperty('--c', String(c));
        b.appendChild(cell);
        if (color) {
            const t = img(color, 'ht-tile');
            t.style.setProperty('--r', String(r));
            t.style.setProperty('--c', String(c));
            b.appendChild(t);
        }
    }
    return b;
};
const tile = (color, r, c, cls) => {
    const t = img(color, `ht-tile ${cls}`);
    t.style.setProperty('--r', String(r));
    t.style.setProperty('--c', String(c));
    return t;
};
const grid = (cols, rows, skip = []) => {
    const out = [];
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++)
            if (!skip.includes(`${r},${c}`))
                out.push([r, c, null]);
    return out;
};
/** ページの絵を作る */
export function buildIllust(kind) {
    const wrap = document.createElement('div');
    wrap.className = `ht-illust ht-k-${kind}`;
    if (kind === 'place') {
        const b = miniBoard(4, 4, grid(4, 4, ['0,0', '3,3']));
        // 置かれるL字ピース（下から入ってきてマスにくっつく）
        const piece = document.createElement('div');
        piece.className = 'ht-piece';
        for (const [r, c] of [[1, 1], [2, 1], [2, 2]])
            piece.appendChild(tile('pink', r, c, ''));
        b.appendChild(piece);
        const hand = document.createElement('img');
        hand.className = 'ht-hand';
        hand.src = 'Asset/icons/hand.svg';
        hand.alt = '';
        b.appendChild(hand);
        wrap.appendChild(b);
    }
    else if (kind === 'clear') {
        const cells = grid(4, 3).map(([r, c]) => [r, c, null]);
        const b = miniBoard(4, 3, cells);
        ['blue', 'green', 'blue'].forEach((col, i) => b.appendChild(tile(col, 1, i, 'ht-row')));
        b.appendChild(tile('red', 1, 3, 'ht-row ht-drop'));
        b.appendChild(tile('pink', 0, 0, ''));
        b.appendChild(tile('purpule', 2, 2, ''));
        const pop = document.createElement('b');
        pop.className = 'ht-pop';
        pop.textContent = '+100';
        b.appendChild(pop);
        wrap.appendChild(b);
    }
    else if (kind === 'grow') {
        const b = miniBoard(5, 4, grid(5, 4, ['0,0', '0,4', '3,0', '3,4', '0,3', '3,1']));
        for (const [r, c] of [['0', '4'], ['3', '0'], ['0', '0']]) {
            const n = document.createElement('i');
            n.className = 'ht-cell ht-new';
            n.style.setProperty('--r', r);
            n.style.setProperty('--c', c);
            b.appendChild(n);
        }
        const combo = document.createElement('b');
        combo.className = 'ht-combo';
        combo.innerHTML = '<span>2</span>COMBO';
        b.appendChild(combo);
        wrap.appendChild(b);
    }
    else if (kind === 'fever') {
        const meter = document.createElement('div');
        meter.className = 'ht-fever';
        const label = document.createElement('b');
        label.textContent = 'FEVER';
        const pips = document.createElement('span');
        pips.className = 'ht-pips';
        for (let i = 0; i < 6; i++) {
            const p = document.createElement('i');
            p.style.setProperty('--i', String(i));
            pips.appendChild(p);
        }
        const on = document.createElement('span');
        on.className = 'ht-fever-on';
        on.textContent = 'FEVER ×2';
        meter.append(label, pips, on);
        wrap.appendChild(meter);
        const note = document.createElement('div');
        note.className = 'ht-x2';
        note.innerHTML = '<span>100</span><i>→</i><b>200</b>';
        wrap.appendChild(note);
    }
    else if (kind === 'skills') {
        const list = document.createElement('div');
        list.className = 'ht-skills';
        for (const c of ['red', 'blue', 'green', 'purpule', 'pink']) {
            const row = document.createElement('div');
            row.className = `ht-skill ht-skill-${c}`;
            const name = document.createElement('b');
            name.textContent = SKILL_DEFS[c].name;
            const who = document.createElement('small');
            who.textContent = CHARA_NAME[c];
            const text = document.createElement('span');
            text.textContent = SKILL_DEFS[c].text;
            const head = document.createElement('div');
            head.className = 'ht-skill-head';
            head.append(name, who);
            const main = document.createElement('div');
            main.append(head, text);
            row.append(img(`chara-${c}`), main);
            list.appendChild(row);
        }
        wrap.appendChild(list);
    }
    else if (kind === 'jama') {
        const row = document.createElement('div');
        row.className = 'ht-jama';
        const card = (imgName, name, note, cls = '') => {
            const c = document.createElement('div');
            c.className = `ht-jama-card ${cls}`;
            const n = document.createElement('b');
            n.textContent = name;
            const t = document.createElement('small');
            t.textContent = note;
            c.append(img(imgName), n, t);
            return c;
        };
        row.append(card('jama', 'ねぼすけ', '列で起こす'), card('chara-purpule', 'どろぼう', '2コンボで返す', 'is-thief'), card('kuro', 'くろい雲', '1列で晴れる'));
        wrap.appendChild(row);
    }
    else {
        const chips = document.createElement('div');
        chips.className = 'ht-story';
        chips.innerHTML =
            `<span class="ht-chip"><img src="${ASSET_DIR}chara-green.png" alt=""><b>3 / 8</b></span>` +
                '<span class="ht-chip">あと <b class="ht-red">12</b> 手</span>';
        const stars = document.createElement('div');
        stars.className = 'ht-stars';
        stars.innerHTML = '<i>★</i><i>★</i><i>★</i>';
        const fut = img('chara-green', 'ht-futaba');
        wrap.append(fut, chips, stars);
    }
    return wrap;
}
/**
 * タイトルの「あそびかた」。ページをめくって読む（スワイプ・矢印・下の点）
 */
export class HowTo {
    constructor() {
        this.index = 0;
        this.startX = null;
        this.root = must('overlayHowTo');
        this.stage = must('howtoPage');
        this.dots = must('howtoDots');
        this.prev = must('howtoPrev');
        this.next = must('howtoNext');
        this.prev.addEventListener('click', () => this.go(this.index - 1));
        this.next.addEventListener('click', () => {
            if (this.index >= HOWTO_PAGES.length - 1)
                this.close();
            else
                this.go(this.index + 1);
        });
        must('howtoClose').addEventListener('click', () => this.close());
        HOWTO_PAGES.forEach((_, i) => {
            const d = document.createElement('button');
            d.type = 'button';
            d.setAttribute('aria-label', `${i + 1}ページ`);
            d.addEventListener('click', () => this.go(i));
            this.dots.appendChild(d);
        });
        // 横にスワイプしてめくる
        this.stage.addEventListener('pointerdown', (e) => { this.startX = e.clientX; });
        this.stage.addEventListener('pointerup', (e) => {
            if (this.startX === null)
                return;
            const dx = e.clientX - this.startX;
            this.startX = null;
            if (Math.abs(dx) < 40)
                return;
            this.go(this.index + (dx < 0 ? 1 : -1));
        });
    }
    open() {
        this.root.classList.remove('hidden');
        this.go(0);
    }
    close() {
        this.root.classList.add('hidden');
        this.stage.textContent = '';
    }
    go(i) {
        if (i < 0 || i >= HOWTO_PAGES.length)
            return;
        const dir = i >= this.index ? 1 : -1;
        this.index = i;
        const page = HOWTO_PAGES[i];
        if (!page)
            return;
        this.stage.textContent = '';
        const box = document.createElement('div');
        box.className = 'howto-slide';
        box.style.setProperty('--dir', String(dir));
        const num = document.createElement('div');
        num.className = 'howto-num';
        num.textContent = `${i + 1} / ${HOWTO_PAGES.length}`;
        const title = document.createElement('h2');
        title.className = 'howto-title';
        title.textContent = page.title;
        const body = document.createElement('p');
        body.className = 'howto-body';
        body.textContent = page.body;
        // キャラのふきだしで説明する
        const say = document.createElement('div');
        say.className = `howto-say howto-say-${page.who}`;
        const face = document.createElement('img');
        face.src = `${ASSET_DIR}chara-${page.who}.png`;
        face.alt = '';
        face.draggable = false;
        say.append(face, body);
        box.append(num, title, buildIllust(page.kind), say);
        this.stage.appendChild(box);
        [...this.dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
        this.prev.disabled = i === 0;
        this.next.textContent = i === HOWTO_PAGES.length - 1 ? 'とじる' : 'つぎへ';
    }
}
function must(id) {
    const el = document.getElementById(id);
    if (!el)
        throw new Error(`要素が見つかりません: #${id}`);
    return el;
}
//# sourceMappingURL=howto.js.map