/**
 * 画面全体に出す演出テキスト（DATA MATCH / コンボ / エリア拡張 …）。
 * 盤面座標に依存しないものはここへ集約する。
 */
function layer() {
    const el = document.getElementById('fxScreen');
    if (!el)
        throw new Error('要素が見つかりません: #fxScreen');
    return el;
}
function spawn(el, lifetime) {
    layer().appendChild(el);
    window.setTimeout(() => el.remove(), lifetime);
}
/** 「にゃんマッチ」など、中央の大きなバナー */
export function banner(text, variant) {
    const el = document.createElement('div');
    el.className = `banner banner-${variant}`;
    el.textContent = text;
    if (variant === 'lost') {
        // コンボ切れは「小さく」表示する
        el.classList.add('banner-small');
    }
    spawn(el, variant === 'lost' ? 900 : 1200);
}
/** 獲得点の小さなポップ */
export function scorePop(text, x, y) {
    const el = document.createElement('div');
    el.className = 'score-pop';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    spawn(el, 950);
}
/** キラキラ */
const SPARK_COLORS = ['#ffc61a', '#ff4d94', '#25b3ef', '#4fd97e', '#a985f5'];
const DEFAULT_BURST_COLORS = ['#ff5e9c', '#2bb6f0', '#2fc48a', '#ffb020', '#8b5cf0'];
export function sparkle(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'spark';
        const a = Math.random() * Math.PI * 2;
        const dist = 26 + Math.random() * 44;
        el.style.setProperty('--dx', `${Math.cos(a) * dist}px`);
        el.style.setProperty('--dy', `${Math.sin(a) * dist}px`);
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.background = SPARK_COLORS[i % SPARK_COLORS.length] ?? '#fff';
        spawn(el, 620);
    }
}
/** 肉球スタンプ。コンボ時に盤面へポンポン出す */
export function pawStamp(x, y, count = 3) {
    for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'paw-stamp';
        const dx = (Math.random() - 0.5) * 150;
        const dy = (Math.random() - 0.5) * 110;
        el.style.left = `${x + dx}px`;
        el.style.top = `${y + dy}px`;
        el.style.animationDelay = `${i * 70}ms`;
        el.style.setProperty('--rot', `${-18 + Math.random() * 36}deg`);
        spawn(el, 880 + i * 70);
    }
}
/**
 * 画面上から落ちる紙吹雪。
 * 1枚ずつ appendChild するとその都度レイアウトが走るので、
 * DocumentFragment にまとめて1回で差し込む。
 */
export function confetti(count = 32, palette = DEFAULT_BURST_COLORS) {
    const colors = palette.length > 0 ? palette : DEFAULT_BURST_COLORS;
    const root = layer();
    const width = Math.max(1, root.clientWidth || window.innerWidth);
    const frag = document.createDocumentFragment();
    const made = [];
    for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = 'confetti';
        el.style.left = `${Math.random() * width}px`;
        el.style.background = colors[i % colors.length] ?? '#fffaf6';
        el.style.animationDelay = `${Math.random() * 180}ms`;
        el.style.setProperty('--fall', `${180 + Math.random() * 340}px`);
        el.style.setProperty('--drift', `${-80 + Math.random() * 160}px`);
        el.style.setProperty('--rot', `${180 + Math.random() * 540}deg`);
        frag.appendChild(el);
        made.push(el);
    }
    root.appendChild(frag);
    window.setTimeout(() => { for (const el of made)
        el.remove(); }, 1300);
}
/**
 * はじけた瞬間の閃光。
 * 淡い背景でも「今はじけた」と分かるよう、白い芯＋色のにじみを一拍だけ出す。
 */
export function impactFlash(x, y, color, combo = 1) {
    const el = document.createElement('div');
    el.className = 'impact-flash';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.setProperty('--size', `${Math.min(150 + combo * 46, 340)}px`);
    el.style.setProperty('--flash-color', color);
    spawn(el, 520);
}
/**
 * @param withParticles 粒とリボンを出すか。
 *   データバブル（canvas側）が粒子を担当する場面では false にして重複を避ける。
 */
export function colorPopBurst(x, y, palette = DEFAULT_BURST_COLORS, combo = 1, withParticles = true) {
    const colors = palette.length > 0 ? palette : DEFAULT_BURST_COLORS;
    // 1. まず閃光で「はじけた」瞬間を作る
    impactFlash(x, y, colors[0] ?? '#ff8db7', combo);
    // 2. 粒とリボンが放射状に飛び、そのあと重力で落ちる
    const count = withParticles ? Math.min(30 + combo * 10, 84) : 0;
    for (let i = 0; i < count; i++) {
        const el = document.createElement('div');
        el.className = i % 4 === 0 ? 'burst-ribbon' : 'burst-pop';
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
        const dist = 66 + Math.random() * (combo >= 4 ? 190 : 140);
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.background = colors[i % colors.length] ?? '#ff8db7';
        el.style.setProperty('--dx', `${Math.cos(a) * dist}px`);
        el.style.setProperty('--dy', `${Math.sin(a) * dist}px`);
        // 落下量。上へ飛んだ粒ほど大きく落ちるようにして弧を描かせる
        el.style.setProperty('--gy', `${46 + Math.random() * 70}px`);
        el.style.setProperty('--rot', `${-320 + Math.random() * 640}deg`);
        el.style.animationDelay = `${Math.random() * 70}ms`;
        spawn(el, 1050);
    }
    // 3. 衝撃波のリング（コンボが伸びるほど二重になる）
    const rings = combo >= 3 ? 2 : 1;
    for (let i = 0; i < rings; i++) {
        const ring = document.createElement('div');
        ring.className = 'burst-ring';
        ring.style.left = `${x}px`;
        ring.style.top = `${y}px`;
        ring.style.setProperty('--ring-color', colors[i % colors.length] ?? '#ff8db7');
        ring.style.animationDelay = `${i * 110}ms`;
        spawn(ring, 960 + i * 110);
    }
}
/**
 * コンボ段階ごとの盛り上げ。
 * @param withParticles DOM側の粒とリボンを出すか（データバブル併用時は false）
 */
export function comboBurst(combo, x, y, palette = DEFAULT_BURST_COLORS, withParticles = true) {
    colorPopBurst(x, y, palette, combo, withParticles);
    if (combo >= 2)
        pawStamp(x, y, Math.min(2 + combo, 7));
    // 粒子の主役はデータバブル(canvas)なので、DOMの紙吹雪は控えめに保つ
    if (combo >= 3)
        confetti(Math.min(18 + combo * 6, 44), palette);
    // 画面の弾みは2コンボから。伸びるほど強くする
    if (combo >= 2) {
        const cls = combo >= 4 ? 'combo-jolt combo-jolt-hard' : 'combo-jolt';
        document.body.classList.add(...cls.split(' '));
        window.setTimeout(() => document.body.classList.remove('combo-jolt', 'combo-jolt-hard'), combo >= 4 ? 460 : 380);
    }
}
/** フィーバー突入時の大きなごほうび */
export function feverBurst() {
    // 文字はカットイン（game.ts）が出すので、ここでは紙吹雪と光だけ
    confetti(72);
    document.body.classList.add('is-fever-pop');
    window.setTimeout(() => document.body.classList.remove('is-fever-pop'), 900);
}
/** コンボ数に応じた HUD の見た目クラス */
export function comboClass(combo) {
    if (combo <= 1)
        return 'combo-lv1';
    if (combo === 2)
        return 'combo-lv2';
    if (combo === 3)
        return 'combo-lv3';
    return 'combo-lv4';
}
//# sourceMappingURL=effects.js.map