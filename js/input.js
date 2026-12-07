import { buildPieceElement } from './render.js';
import { imgSrc } from './config.js';
/**
 * タッチ / マウス を Pointer Events で統一して扱うドラッグ操作。
 */
export class DragController {
    constructor(tray, dragLayer, host) {
        this.tray = tray;
        this.dragLayer = dragLayer;
        this.host = host;
        this.active = false;
        /** ドラッグを開始した指のID。他の指のイベントは無視する */
        this.pointerId = -1;
        this.slot = -1;
        this.piece = null;
        this.el = null;
        this.sourceEl = null;
        this.offX = 0;
        this.offY = 0;
        this.row = 0;
        this.col = 0;
        this.onMove = (ev) => {
            // 2本目以降の指が動いても、掴んでいるピースは動かさない
            if (!this.active || ev.pointerId !== this.pointerId)
                return;
            ev.preventDefault();
            this.move(ev.clientX, ev.clientY);
        };
        this.onUp = (ev) => {
            // 別の指が離れただけならドラッグは続ける
            if (ev.pointerId !== this.pointerId)
                return;
            this.finish();
        };
        this.tray.addEventListener('pointerdown', (ev) => this.start(ev));
    }
    get isDragging() {
        return this.active;
    }
    start(ev) {
        if (this.active)
            return;
        // ピースの外形ではなくスロット全体を当たり判定にする。
        // 1マスピースは見た目が小さいので、外形だけだと指を外しやすい。
        const holder = ev.target?.closest('.tray-slot');
        if (!holder)
            return;
        if (!this.host.canStartDrag())
            return;
        const slot = Number(holder.dataset['slot']);
        const piece = this.host.pieceAt(slot);
        if (!piece)
            return;
        const target = holder.querySelector('.tray-piece');
        if (!target)
            return;
        ev.preventDefault();
        this.active = true;
        this.pointerId = ev.pointerId;
        this.slot = slot;
        this.piece = piece;
        this.sourceEl = target;
        target.classList.add('is-dragging');
        // ズームのアニメーション中でも見た目と一致するよう、実測値を使う
        const cellPx = this.host.cellPx();
        const el = buildPieceElement(piece, cellPx);
        el.classList.add('drag-piece');
        this.dragLayer.appendChild(el);
        this.el = el;
        // 指に隠れないよう、タッチではピースを指の少し上へずらす。
        // マウスは隠れないので、カーソルの真ん中にピースを持つ（ずらすと置く場所がずれて見える）
        this.offX = (piece.shape.w * cellPx) / 2;
        this.offY = ev.pointerType === 'mouse'
            ? (piece.shape.h * cellPx) / 2
            : piece.shape.h * cellPx + cellPx * 0.55;
        this.host.onDragStart(slot, piece);
        this.move(ev.clientX, ev.clientY);
        window.addEventListener('pointermove', this.onMove, { passive: false });
        window.addEventListener('pointerup', this.onUp);
        window.addEventListener('pointercancel', this.onUp);
    }
    move(clientX, clientY) {
        if (!this.el || !this.piece)
            return;
        const x = clientX - this.offX;
        const y = clientY - this.offY;
        const g = this.host.clientToGrid(x, y);
        this.row = Math.round(g.row);
        this.col = Math.round(g.col);
        this.host.onDragMove(this.piece, this.row, this.col);
        // 置ける位置では、持っているピースをそのマスへ吸い付けて「ここに置かれる」をはっきり見せる
        const snap = this.host.snapPoint(this.piece, this.row, this.col);
        this.el.classList.toggle('is-snapped', snap !== null);
        const p = snap ?? { x, y };
        this.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
    finish() {
        if (!this.active)
            return;
        window.removeEventListener('pointermove', this.onMove);
        window.removeEventListener('pointerup', this.onUp);
        window.removeEventListener('pointercancel', this.onUp);
        const { slot, piece, row, col } = this;
        this.active = false;
        this.pointerId = -1;
        this.el?.remove();
        this.el = null;
        this.host.onDragCancel();
        if (piece)
            this.host.onDragEnd(slot, piece, row, col);
        this.piece = null;
    }
    /**
     * ドラッグ中のピースの画像を差し替える。
     * name に null を渡すと元の色へ戻る。
     * （揃う位置にかざしている間はレインボーにして、指の下でも結果が分かるようにする）
     */
    setPreviewImage(name) {
        if (!this.el || !this.piece)
            return;
        const src = imgSrc(name ?? this.piece.color, this.piece.color);
        for (const img of this.el.querySelectorAll('img')) {
            if (!img.src.endsWith(src))
                img.src = src;
        }
        this.el.classList.toggle('drag-match', name !== null);
    }
    /** 配置できずに戻す場合、トレイのピースを元に戻して揺らす */
    returnToTray() {
        const el = this.sourceEl;
        if (!el)
            return;
        el.classList.remove('is-dragging');
        el.classList.add('shake');
        window.setTimeout(() => el.classList.remove('shake'), 300);
    }
    /** 配置に成功したのでトレイから消す */
    consumeSource() {
        const el = this.sourceEl;
        this.sourceEl = null;
        if (!el)
            return;
        el.classList.add('is-spent');
        window.setTimeout(() => el.remove(), 200);
    }
    /** ドラッグ中なら強制終了する（リセット時など） */
    abort() {
        if (!this.active)
            return;
        this.finish();
    }
}
//# sourceMappingURL=input.js.map