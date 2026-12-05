/**
 * バグ猫「データバブル」エフェクト。
 *
 * 猫タイルがデータへ分解されて飛び散る演出を、1枚の <canvas> と
 * オブジェクトプールで描画する。ゲームの判定ロジックからは完全に独立していて、
 * 「どこで・何色で・どれだけ強く」出すかだけを引数で受け取る。
 */
/* ---------------- 定数 ---------------- */
/** 同時に画面へ出す粒子の上限（超える分は小さい通常バブルから省略する） */
export const MAX_PARTICLES = 100;
/** タイル色が取れなかったときのフォールバック */
const BASE_COLORS = ['#ff5e9c', '#2bb6f0', '#8b5cf0', '#2fc48a', '#ffb020'];
/** RGBずれの残像に使う色（バグ猫らしさは残像だけで表現する） */
const CYAN = '#22e3ff';
const MAGENTA = '#ff3fa4';
/**
 * 猫の色ごとのバブル色。
 * 消したタイルの色そのものが泡になるよう、同系色の濃淡だけを並べる。
 */
const TILE_TINT = {
    pink: ['#ff6fae', '#ff94c3', '#ffbad8'],
    blue: ['#3aa6f2', '#6cbff6', '#a0d7fa'],
    green: ['#8cc63f', '#a9d867', '#c9e899'],
    red: ['#ff3348', '#ff6b78', '#ff9fa8'],
    purpule: ['#b25cf0', '#c987f5', '#dfb4f9'],
};
const makeParticle = () => ({
    active: false, kind: 'bubble',
    ox: 0, oy: 0, dx: 0, dy: 0, rise: 0, x: 0, y: 0,
    size: 10, rot: 0, rotEnd: 0, age: 0, life: 0.6, fadeAt: 0.35,
    color: CYAN,
    ghost: 0, stretchAt: -1, splitAt: -1, jump: false, jx: 0, jy: 0, mono: false,
});
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const pick = (list) => {
    const v = list[Math.floor(Math.random() * list.length)];
    if (v === undefined)
        throw new Error('pick: 空の配列');
    return v;
};
export function tuningFor(combo, palette) {
    if (combo >= 4) {
        return { perTile: 18, bigBubbleBoost: 1.5, splitChance: 0.22, palette, spread: 1.25 };
    }
    if (combo === 3) {
        return { perTile: 16, bigBubbleBoost: 1.2, splitChance: 0.16, palette, spread: 1.12 };
    }
    if (combo === 2) {
        return { perTile: 14, bigBubbleBoost: 1.35, splitChance: 0.08, palette, spread: 1 };
    }
    // 1コンボは小さめ・控えめ。色はタイル由来のものをそのまま使う
    return { perTile: 12, bigBubbleBoost: 1, splitChance: 0.05, palette, spread: 0.85 };
}
/**
 * 完成ラインに含まれる猫の色から、この消去で使う色を組み立てる。
 * どの消去でもシアンとマゼンタは必ず入れて、バグ猫のRGBエラー感を保つ。
 */
export function buildPalette(tileColors, _combo) {
    const out = [];
    for (const c of tileColors) {
        for (const tint of TILE_TINT[c] ?? [])
            out.push(tint);
    }
    // 色が取れなかったときだけ既定色にフォールバックする
    return out.length > 0 ? out : [...BASE_COLORS];
}
/* ---------------- 本体 ---------------- */
export class DataBubbleField {
    constructor(canvas) {
        this.pool = [];
        this.live = 0;
        this.raf = 0;
        this.lastTime = 0;
        /** 画面サイズに応じた倍率 */
        this.scale = 1;
        /**
         * canvas の位置とサイズ。
         * 毎フレーム getBoundingClientRect() を呼ぶとレイアウトを強制して重くなるので、
         * resize() のときだけ更新してキャッシュする。
         */
        this.rect = { left: 0, top: 0, width: 1, height: 1 };
        this.reduced = false;
        this.tick = (now) => {
            const dt = Math.min(0.05, (now - this.lastTime) / 1000);
            this.lastTime = now;
            this.update(dt);
            this.draw();
            if (this.live > 0) {
                this.raf = requestAnimationFrame(this.tick);
            }
            else {
                this.raf = 0;
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            }
        };
        this.canvas = canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            throw new Error('2Dコンテキストを取得できません');
        this.ctx = ctx;
        for (let i = 0; i < MAX_PARTICLES + 40; i++)
            this.pool.push(makeParticle());
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.reduced = mq.matches;
        mq.addEventListener('change', (e) => { this.reduced = e.matches; });
        this.resize();
    }
    /** 画面サイズに追従する。粒子サイズと移動量もここで補正する */
    resize() {
        const rect = this.canvas.getBoundingClientRect();
        this.rect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
        this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // 390px 幅を基準に、狭い端末では粒子も小さくする
        this.scale = Math.min(1.35, Math.max(0.72, rect.width / 390));
    }
    /** 画面座標 → canvas 内座標（キャッシュした矩形を使う） */
    toLocal(clientX, clientY) {
        return { x: clientX - this.rect.left, y: clientY - this.rect.top };
    }
    get activeCount() {
        return this.live;
    }
    /** 空いている粒子を1つ borrow する。上限に達していたら null */
    take() {
        if (this.live >= MAX_PARTICLES)
            return null;
        for (const p of this.pool) {
            if (!p.active) {
                p.active = true;
                this.live++;
                return p;
            }
        }
        return null;
    }
    release(p) {
        if (!p.active)
            return;
        p.active = false;
        this.live--;
    }
    /** すべての粒子をプールへ戻し、描画も消す */
    clear() {
        for (const p of this.pool)
            p.active = false;
        this.live = 0;
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        if (this.raf) {
            cancelAnimationFrame(this.raf);
            this.raf = 0;
        }
    }
    /* ---------------- 生成 ---------------- */
    /**
     * 猫タイル1枚がデータへ分解される。
     * 粒子は必ずそのタイルの位置から放射状に出る。
     */
    emitTile(clientX, clientY, tuning) {
        const { x, y } = this.toLocal(clientX, clientY);
        const factor = this.reduced ? 0.5 : 1;
        const count = Math.max(3, Math.round(tuning.perTile * factor));
        for (let i = 0; i < count; i++) {
            this.spawn(x, y, tuning, factor);
        }
        this.start();
    }
    /** コンボ文字のまわりに散らす小さな泡（2コンボ以上） */
    emitAround(clientX, clientY, count, palette) {
        const { x, y } = this.toLocal(clientX, clientY);
        const factor = this.reduced ? 0.5 : 1;
        const tuning = {
            perTile: count, bigBubbleBoost: 1.6, splitChance: 0, palette, spread: 0.8,
        };
        for (let i = 0; i < Math.round(count * factor); i++) {
            this.spawn(x + rand(-42, 42), y + rand(-16, 16), tuning, factor, true);
        }
        this.start();
    }
    /** ラインが揃わなかったときの、ごく小さな泡（2〜4個だけ） */
    emitSoftPuff(clientX, clientY, color = '#a9a3bd') {
        const { x, y } = this.toLocal(clientX, clientY);
        const n = this.reduced ? 2 : 2 + Math.floor(Math.random() * 3); // 2〜4個
        for (let i = 0; i < n; i++) {
            const p = this.take();
            if (!p)
                break;
            const a = rand(0, Math.PI * 2);
            p.kind = 'bubble';
            p.ox = x;
            p.oy = y;
            p.x = x;
            p.y = y;
            p.dx = Math.cos(a) * rand(8, 20) * this.scale;
            p.dy = Math.sin(a) * rand(6, 14) * this.scale;
            p.rise = rand(10, 22) * this.scale;
            p.size = rand(4, 8) * this.scale;
            p.rot = 0;
            p.rotEnd = 0;
            p.age = 0;
            p.life = rand(0.32, 0.46);
            p.fadeAt = p.life - 0.18;
            p.color = color;
            p.ghost = 0;
            p.stretchAt = -1;
            p.splitAt = -1;
            p.jump = false;
            p.jx = 0;
            p.jy = 0;
            p.mono = false;
        }
        this.start();
    }
    /** 粒子1個ぶんの初期化 */
    spawn(x, y, t, factor, small = false) {
        const p = this.take();
        if (!p)
            return;
        // 粒子はすべて丸いバブル
        const kind = 'bubble';
        // 上限が近いときは小さいバブルを省く
        if (this.live > MAX_PARTICLES * 0.88 && Math.random() < 0.6) {
            this.release(p);
            return;
        }
        // サイズ：小4〜8 / 中9〜16 / 大17〜26。大きい泡は増やしすぎない
        const roll = Math.random() / t.bigBubbleBoost;
        let size;
        if (small || roll < 0.45)
            size = rand(4, 8);
        else if (roll < 0.88)
            size = rand(9, 16);
        else
            size = rand(17, 26);
        const angle = rand(0, Math.PI * 2);
        const spread = t.spread * this.scale * factor;
        p.kind = kind;
        p.ox = x;
        p.oy = y;
        p.x = x;
        p.y = y;
        // 横 -60〜+60px、放射状
        p.dx = Math.cos(angle) * rand(14, 60) * spread;
        p.dy = Math.sin(angle) * rand(10, 42) * spread;
        // 上昇 20〜80px
        p.rise = rand(20, 80) * spread;
        p.size = size * this.scale;
        p.rot = 0;
        p.rotEnd = (rand(-90, 90) * Math.PI) / 180;
        p.age = 0;
        p.life = rand(0.45, 0.8);
        p.fadeAt = p.life - 0.25; // 最後の0.25秒で急速に透明化
        p.color = pick(t.palette);
        // --- バグ表現は低確率で個別に付与する ---
        p.ghost = Math.random() < 0.28 ? rand(1, 3) : 0;
        p.stretchAt = Math.random() < 0.18 ? rand(0.08, p.life * 0.55) : -1;
        p.splitAt = Math.random() >= t.splitChance ? -1 : rand(0.15, p.life * 0.5);
        // 一部のバブルだけ座標が瞬間的に飛ぶ（バグ表現）
        p.jump = Math.random() < 0.12;
        p.jx = 0;
        p.jy = 0;
        p.mono = Math.random() < 0.2;
    }
    /** 複製バグ：進行中の粒子から分身を作る */
    duplicate(src) {
        const p = this.take();
        if (!p)
            return;
        Object.assign(p, src);
        p.active = true;
        p.splitAt = -1;
        p.dx = src.dx * rand(0.5, 1.1) + rand(-14, 14);
        p.dy = src.dy * rand(0.5, 1.1) + rand(-10, 10);
        p.size = src.size * rand(0.55, 0.85);
        p.life = Math.max(0.28, src.life * rand(0.6, 0.85));
        p.fadeAt = Math.max(0.05, p.life - 0.22);
        p.age = src.age * 0.4;
    }
    /* ---------------- ループ ---------------- */
    start() {
        if (this.raf)
            return;
        this.lastTime = performance.now();
        this.raf = requestAnimationFrame(this.tick);
    }
    update(dt) {
        for (const p of this.pool) {
            if (!p.active)
                continue;
            p.age += dt;
            if (p.age >= p.life) {
                this.release(p);
                continue;
            }
            const t = p.age / p.life;
            const ease = 1 - (1 - t) * (1 - t); // easeOutQuad
            p.x = p.ox + p.dx * ease;
            p.y = p.oy + p.dy * ease - p.rise * ease;
            p.rot = p.rotEnd * ease;
            // データ片だけ瞬間的に座標が飛ぶ
            if (p.jump && Math.random() < 0.12) {
                p.jx = rand(-9, 9);
                p.jy = rand(-7, 7);
            }
            else if (p.jump && Math.random() < 0.3) {
                p.jx = 0;
                p.jy = 0;
            }
            // 一部の泡が途中で2つへ複製される
            if (p.splitAt >= 0 && p.age >= p.splitAt) {
                p.splitAt = -1;
                this.duplicate(p);
            }
        }
    }
    /* ---------------- 描画 ---------------- */
    draw() {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, this.rect.width, this.rect.height);
        for (const p of this.pool) {
            if (!p.active)
                continue;
            const t = p.age / p.life;
            // 最後の 0.25 秒で急速に透明化
            const alpha = p.age < p.fadeAt ? 1 : Math.max(0, 1 - (p.age - p.fadeAt) / (p.life - p.fadeAt));
            if (alpha <= 0)
                continue;
            // 一瞬だけ横へ引き伸ばす
            let sx = 1;
            if (p.stretchAt >= 0 && p.age >= p.stretchAt && p.age < p.stretchAt + 0.07)
                sx = 2.4;
            // 消える直前の1フレームだけ白黒
            const mono = p.mono && t > 0.9;
            const color = mono ? '#e8e8ee' : p.color;
            ctx.save();
            ctx.translate(p.x + p.jx, p.y + p.jy);
            ctx.rotate(p.rot);
            ctx.scale(sx, 1);
            ctx.globalAlpha = alpha;
            // シアンとマゼンタの残像を 1〜3px ずらす
            if (p.ghost > 0 && !mono) {
                ctx.globalAlpha = alpha * 0.5;
                ctx.translate(-p.ghost, 0);
                this.drawShape(p, CYAN);
                ctx.translate(p.ghost * 2, 0);
                this.drawShape(p, MAGENTA);
                ctx.translate(-p.ghost, 0);
                ctx.globalAlpha = alpha;
            }
            this.drawShape(p, color);
            ctx.restore();
        }
    }
    drawShape(p, color) {
        const ctx = this.ctx;
        const s = p.size;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, s, 0, Math.PI * 2);
        ctx.fill();
        // 泡らしいハイライト
        ctx.globalAlpha *= 0.55;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-s * 0.3, -s * 0.35, s * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha /= 0.55;
    }
}
//# sourceMappingURL=bubbles.js.map