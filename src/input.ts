import { buildPieceElement } from './render.js';
import { imgSrc } from './config.js';
import type { Piece } from './types.js';

export interface DragHost {
  /** 今ドラッグを開始してよいか（演出中・一時停止中は false） */
  canStartDrag(): boolean;
  /** スロット番号からピースを取得 */
  pieceAt(slot: number): Piece | null;
  /** 画面上でのセルサイズ(px) */
  cellPx(): number;
  /** 画面座標 → グリッド座標（小数） */
  clientToGrid(x: number, y: number): { row: number; col: number };
  /** ドラッグ中のプレビュー更新 */
  onDragMove(piece: Piece, row: number, col: number): void;
  /** 指を離した */
  onDragEnd(slot: number, piece: Piece, row: number, col: number): void;
  /** 置ける位置なら、その位置のピース左上の画面座標（ピースをそこへ吸い付ける）。置けなければ null */
  snapPoint(piece: Piece, row: number, col: number): { x: number; y: number } | null;
  /** ドラッグ開始 */
  onDragStart(slot: number, piece: Piece): void;
  /** プレビューを消す */
  onDragCancel(): void;
}

/**
 * タッチ / マウス を Pointer Events で統一して扱うドラッグ操作。
 */
export class DragController {
  private active = false;
  /** ドラッグを開始した指のID。他の指のイベントは無視する */
  private pointerId = -1;
  private slot = -1;
  private piece: Piece | null = null;
  private el: HTMLDivElement | null = null;
  private sourceEl: HTMLElement | null = null;
  private offX = 0;
  private offY = 0;
  private row = 0;
  private col = 0;

  private readonly onMove = (ev: PointerEvent): void => {
    // 2本目以降の指が動いても、掴んでいるピースは動かさない
    if (!this.active || ev.pointerId !== this.pointerId) return;
    ev.preventDefault();
    this.move(ev.clientX, ev.clientY);
  };

  private readonly onUp = (ev: PointerEvent): void => {
    // 別の指が離れただけならドラッグは続ける
    if (ev.pointerId !== this.pointerId) return;
    this.finish();
  };

  constructor(
    private readonly tray: HTMLElement,
    private readonly dragLayer: HTMLElement,
    private readonly host: DragHost,
  ) {
    this.tray.addEventListener('pointerdown', (ev) => this.start(ev));
  }

  get isDragging(): boolean {
    return this.active;
  }

  private start(ev: PointerEvent): void {
    if (this.active) return;
    // ピースの外形ではなくスロット全体を当たり判定にする。
    // 1マスピースは見た目が小さいので、外形だけだと指を外しやすい。
    const holder = (ev.target as HTMLElement | null)?.closest<HTMLElement>('.tray-slot');
    if (!holder) return;
    if (!this.host.canStartDrag()) return;

    const slot = Number(holder.dataset['slot']);
    const piece = this.host.pieceAt(slot);
    if (!piece) return;

    const target = holder.querySelector<HTMLElement>('.tray-piece');
    if (!target) return;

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

  private move(clientX: number, clientY: number): void {
    if (!this.el || !this.piece) return;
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

  private finish(): void {
    if (!this.active) return;
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);

    const { slot, piece, row, col } = this;
    this.active = false;
    this.pointerId = -1;
    this.el?.remove();
    this.el = null;
    this.host.onDragCancel();

    if (piece) this.host.onDragEnd(slot, piece, row, col);
    this.piece = null;
  }

  /**
   * ドラッグ中のピースの画像を差し替える。
   * name に null を渡すと元の色へ戻る。
   * （揃う位置にかざしている間はレインボーにして、指の下でも結果が分かるようにする）
   */
  setPreviewImage(name: string | null): void {
    if (!this.el || !this.piece) return;
    const src = imgSrc(name ?? this.piece.color, this.piece.color);
    for (const img of this.el.querySelectorAll('img')) {
      if (!img.src.endsWith(src)) img.src = src;
    }
    this.el.classList.toggle('drag-match', name !== null);
  }

  /** 配置できずに戻す場合、トレイのピースを元に戻して揺らす */
  returnToTray(): void {
    const el = this.sourceEl;
    if (!el) return;
    el.classList.remove('is-dragging');
    el.classList.add('shake');
    window.setTimeout(() => el.classList.remove('shake'), 300);
  }

  /** 配置に成功したのでトレイから消す */
  consumeSource(): void {
    const el = this.sourceEl;
    this.sourceEl = null;
    if (!el) return;
    el.classList.add('is-spent');
    window.setTimeout(() => el.remove(), 200);
  }

  /** ドラッグ中なら強制終了する（リセット時など） */
  abort(): void {
    if (!this.active) return;
    this.finish();
  }
}
