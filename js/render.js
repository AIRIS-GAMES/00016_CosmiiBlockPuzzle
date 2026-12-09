import { GRID_W, LOGICAL_CELL, BLOB_OVERLAP, BLOB_RADIUS, BLOB_SHADOW_OFFSET, TILE_SCALE, BOARD_VIEW_PADDING, MIN_CELL_PX, MAX_CELL_PX, IMG_GRAY, IMG_JAMA, IMG_KURO, IMG_RAINBOW, imgSrc, TIMING, } from './config.js';
import { key, rowOf, colOf, inGrid } from './util.js';
/** 論理座標での配置をそのまま style へ流し込む */
function place(el, row, col, size, offset) {
    el.style.left = `${col * LOGICAL_CELL - offset}px`;
    el.style.top = `${row * LOGICAL_CELL - offset}px`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
}
/** トレイやドラッグ中に使うピース要素を作る */
export function buildPieceElement(piece, cellPx, grayed = false) {
    const el = document.createElement('div');
    el.className = 'piece';
    el.style.width = `${piece.shape.w * cellPx}px`;
    el.style.height = `${piece.shape.h * cellPx}px`;
    const tileSize = cellPx * TILE_SCALE;
    const off = (tileSize - cellPx) / 2;
    for (const [r, c] of piece.shape.cells) {
        const img = document.createElement('img');
        img.className = 'piece-tile';
        img.src = imgSrc(grayed ? IMG_GRAY : piece.color, piece.color);
        img.alt = '';
        img.draggable = false;
        img.style.left = `${c * cellPx - off}px`;
        img.style.top = `${r * cellPx - off}px`;
        img.style.width = `${tileSize}px`;
        img.style.height = `${tileSize}px`;
        el.appendChild(img);
    }
    return el;
}
/**
 * 盤面の描画担当。
 * データ（Board）は一切書き換えず、与えられた状態を DOM に反映するだけ。
 */
export class Renderer {
    constructor(board) {
        this.board = board;
        this.blobEls = new Map();
        this.shadowEls = new Map();
        this.tileEls = new Map();
        this.ghostEls = [];
        /** 現在の拡大率（論理px → 画面px） */
        this.scale = 0.5;
        this.stage = this.must('boardStage');
        this.inner = this.must('boardInner');
        this.shadowLayer = this.must('layerShadow');
        this.blobLayer = this.must('layerBlob');
        this.tileLayer = this.must('layerTiles');
        this.ghostLayer = this.must('layerGhost');
        this.fxLayer = this.must('layerFx');
    }
    must(id) {
        const el = document.getElementById(id);
        if (!el)
            throw new Error(`要素が見つかりません: #${id}`);
        return el;
    }
    /** 画面上でのセルサイズ(px) */
    get cellPx() {
        return this.scale * LOGICAL_CELL;
    }
    /* ---------------- モコモコ ---------------- */
    makeBlobCell(k, layer, cls) {
        const el = document.createElement('div');
        el.className = cls;
        const size = LOGICAL_CELL + BLOB_OVERLAP * 2;
        place(el, rowOf(k), colOf(k), size, BLOB_OVERLAP);
        layer.appendChild(el);
        return el;
    }
    /**
     * 角丸を「隣にセルが無い外周の角」だけに付ける。
     * こうすると隣接セル同士は角が落ちないので継ぎ目なく融合し、
     * 全体の輪郭だけが丸い雲のシルエットになる。
     */
    cornerRadius(k) {
        const r = rowOf(k);
        const c = colOf(k);
        const has = (dr, dc) => inGrid(r + dr, c + dc) && this.board.activeCells.has(key(r + dr, c + dc));
        const up = has(-1, 0);
        const down = has(1, 0);
        const left = has(0, -1);
        const right = has(0, 1);
        const R = BLOB_RADIUS;
        const tl = !up && !left ? R : 0;
        const tr = !up && !right ? R : 0;
        const br = !down && !right ? R : 0;
        const bl = !down && !left ? R : 0;
        return `${tl}px ${tr}px ${br}px ${bl}px`;
    }
    /** 形が変わったら自分と周囲の角丸を計算し直す */
    refreshCorners() {
        for (const [k, el] of this.blobEls) {
            const radius = this.cornerRadius(k);
            el.style.borderRadius = radius;
            const shadow = this.shadowEls.get(k);
            if (shadow)
                shadow.style.borderRadius = radius;
        }
        for (const el of this.blobLayer.querySelectorAll('.blob-pending')) {
            el.style.borderRadius = `${BLOB_RADIUS}px`;
        }
    }
    /** モコモコのセルを DOM に同期する。新規セルはふくらむアニメーションで出す */
    syncBlob(newCells = new Set()) {
        for (const k of this.board.activeCells) {
            if (!this.blobEls.has(k)) {
                const blob = this.makeBlobCell(k, this.blobLayer, 'blob-cell');
                const shadow = this.makeBlobCell(k, this.shadowLayer, 'blob-shadow');
                // 影は transform ではなく座標でずらす（ふくらむアニメーションと衝突させないため）
                shadow.style.left = `${colOf(k) * LOGICAL_CELL - BLOB_OVERLAP + BLOB_SHADOW_OFFSET.x}px`;
                shadow.style.top = `${rowOf(k) * LOGICAL_CELL - BLOB_OVERLAP + BLOB_SHADOW_OFFSET.y}px`;
                this.blobEls.set(k, blob);
                this.shadowEls.set(k, shadow);
                if (newCells.has(k)) {
                    blob.classList.add('blob-grow');
                    shadow.classList.add('blob-grow');
                    window.setTimeout(() => {
                        blob.classList.remove('blob-grow');
                        shadow.classList.remove('blob-grow');
                        blob.classList.add('blob-blink');
                        window.setTimeout(() => blob.classList.remove('blob-blink'), TIMING.newCellBlink);
                    }, TIMING.expandPerCell);
                }
            }
        }
        for (const [k, el] of this.blobEls) {
            if (!this.board.activeCells.has(k)) {
                el.remove();
                this.blobEls.delete(k);
                this.shadowEls.get(k)?.remove();
                this.shadowEls.delete(k);
            }
        }
        this.refreshCorners();
    }
    /** 拡張予定セルの予告（小さな白い泡） */
    showPendingBubbles(cells) {
        for (const k of cells) {
            const el = document.createElement('div');
            el.className = 'blob-pending';
            const size = LOGICAL_CELL + BLOB_OVERLAP * 2;
            place(el, rowOf(k), colOf(k), size, BLOB_OVERLAP);
            el.style.borderRadius = `${BLOB_RADIUS}px`;
            el.dataset['cell'] = String(k);
            el.style.transformOrigin = 'center';
            this.blobLayer.appendChild(el);
        }
    }
    clearPendingBubbles() {
        this.blobLayer.querySelectorAll('.blob-pending').forEach((el) => el.remove());
    }
    /** 予告の泡をひとつだけ消す（実セルへ昇格したとき） */
    removePendingBubble(k) {
        this.blobLayer.querySelector(`.blob-pending[data-cell="${k}"]`)?.remove();
    }
    /* ---------------- 猫タイル ---------------- */
    /** マスに出す絵の名前（ねぼすけ・くろい雲はそれ専用の絵） */
    tileName(k, color) {
        if (this.board.blockers.has(k))
            return IMG_JAMA;
        if (this.board.darkCells.has(k))
            return IMG_KURO;
        return color;
    }
    makeTile(k, name) {
        const img = document.createElement('img');
        img.className = 'tile';
        img.src = imgSrc(name);
        img.alt = '';
        img.draggable = false;
        const size = LOGICAL_CELL * TILE_SCALE;
        place(img, rowOf(k), colOf(k), size, (size - LOGICAL_CELL) / 2);
        this.tileLayer.appendChild(img);
        return img;
    }
    /** 配置済みタイルを DOM に同期する */
    syncTiles(dropAnimation = new Set()) {
        for (const [k, color] of this.board.occupiedCells) {
            let img = this.tileEls.get(k);
            if (!img) {
                img = this.makeTile(k, this.tileName(k, color));
                if (this.board.blockers.has(k))
                    img.classList.add('tile-jama');
                if (this.board.darkCells.has(k))
                    img.classList.add('tile-kuro');
                this.tileEls.set(k, img);
                if (dropAnimation.has(k)) {
                    img.classList.add('tile-drop');
                    window.setTimeout(() => img?.classList.remove('tile-drop'), 260);
                }
            }
            else {
                const want = imgSrc(this.tileName(k, color));
                if (!img.src.endsWith(want))
                    img.src = want;
            }
        }
        for (const [k, img] of this.tileEls) {
            if (!this.board.occupiedCells.has(k)) {
                img.remove();
                this.tileEls.delete(k);
            }
        }
    }
    /** 指定セルの画像だけ差し替える（レインボー/灰色演出用） */
    setTileImage(cells, name) {
        for (const k of cells) {
            const img = this.tileEls.get(k);
            if (img)
                img.src = imgSrc(name, this.board.occupiedCells.get(k));
        }
    }
    /** 元の色へ戻す */
    restoreTileImages(cells) {
        for (const k of cells) {
            const img = this.tileEls.get(k);
            const color = this.board.occupiedCells.get(k);
            if (img && color)
                img.src = imgSrc(color);
        }
    }
    /** ドラッグ中の「揃う」予告として、対象ラインの既存タイルを光らせる */
    setMatchPreview(cells, on) {
        for (const k of cells)
            this.tileEls.get(k)?.classList.toggle('tile-match-preview', on);
    }
    /**
     * 分解演出用に、対象タイルへ一時的なクラスを付け外しする。
     * （小刻みな振動 / RGBずれ / 中央から潰れる / ワイヤーフレーム）
     */
    setTileEffect(cells, cls, on) {
        for (const k of cells)
            this.tileEls.get(k)?.classList.toggle(cls, on);
    }
    /** タイルを見えなくする（データへ分解された直後） */
    hideTiles(cells) {
        for (const k of cells) {
            const img = this.tileEls.get(k);
            if (img)
                img.style.visibility = 'hidden';
        }
    }
    /** 分解演出で付けたクラスとインラインスタイルを元へ戻す */
    resetTileEffects(cells) {
        for (const k of cells) {
            const img = this.tileEls.get(k);
            if (!img)
                continue;
            img.classList.remove('tile-jitter', 'tile-rgb', 'tile-squash', 'tile-wire', 'tile-sink', 'tile-dim');
            img.style.visibility = '';
        }
    }
    /** モコモコの輪郭を一瞬だけ発光させる（3コンボ以上） */
    flashBlobOutline(ms = 320) {
        const layer = document.getElementById('layerBlob');
        if (!layer)
            return;
        layer.classList.add('blob-surge');
        window.setTimeout(() => layer.classList.remove('blob-surge'), ms);
    }
    /** 完成ラインを短く発光させる */
    flashLine(cells) {
        for (const k of cells)
            this.tileEls.get(k)?.classList.add('tile-flash');
        window.setTimeout(() => {
            for (const k of cells)
                this.tileEls.get(k)?.classList.remove('tile-flash');
        }, TIMING.lineFlash);
    }
    /** タイルをピクセル状に分解して消す */
    pixelDissolve(cells, imageName) {
        const N = 4;
        for (const k of cells) {
            const img = this.tileEls.get(k);
            if (img)
                img.style.visibility = 'hidden';
            const host = document.createElement('div');
            host.className = 'dissolve';
            place(host, rowOf(k), colOf(k), LOGICAL_CELL, 0);
            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    const frag = document.createElement('div');
                    frag.className = 'dissolve-px';
                    frag.style.left = `${(c * LOGICAL_CELL) / N}px`;
                    frag.style.top = `${(r * LOGICAL_CELL) / N}px`;
                    frag.style.width = `${LOGICAL_CELL / N}px`;
                    frag.style.height = `${LOGICAL_CELL / N}px`;
                    frag.style.backgroundImage = `url(${imgSrc(imageName, this.board.occupiedCells.get(k))})`;
                    frag.style.backgroundSize = `${LOGICAL_CELL}px ${LOGICAL_CELL}px`;
                    frag.style.backgroundPosition = `${(-c * LOGICAL_CELL) / N}px ${(-r * LOGICAL_CELL) / N}px`;
                    const dx = (c - (N - 1) / 2) * 18 + (Math.random() - 0.5) * 26;
                    const dy = (r - (N - 1) / 2) * 18 + (Math.random() - 0.5) * 26 - 20;
                    frag.style.setProperty('--dx', `${dx}px`);
                    frag.style.setProperty('--dy', `${dy}px`);
                    frag.style.animationDelay = `${(r + c) * 22 + Math.random() * 40}ms`;
                    host.appendChild(frag);
                }
            }
            this.fxLayer.appendChild(host);
            window.setTimeout(() => host.remove(), TIMING.pixelDissolve + 260);
        }
        return new Promise((resolve) => window.setTimeout(resolve, TIMING.pixelDissolve));
    }
    /* ---------------- プレビュー ---------------- */
    /**
     * 配置予定セルの表示。
     * - 配置可能            : 元の色を半透明で置く
     * - 配置可能かつ揃う    : レインボーを半透明で置く（離す前に結果が分かる）
     * - 配置不可能          : 灰色バージョンを半透明で置く
     */
    showGhost(cells, color, ok, willClear = false) {
        this.clearGhost();
        const size = LOGICAL_CELL * TILE_SCALE;
        const off = (size - LOGICAL_CELL) / 2;
        const name = !ok ? IMG_GRAY : willClear ? IMG_RAINBOW : color;
        for (const [r, c] of cells) {
            const img = document.createElement('img');
            img.className = ok ? (willClear ? 'ghost ghost-ok ghost-match' : 'ghost ghost-ok') : 'ghost ghost-ng';
            img.src = imgSrc(name, color);
            img.alt = '';
            place(img, r, c, size, off);
            this.ghostLayer.appendChild(img);
            this.ghostEls.push(img);
        }
    }
    clearGhost() {
        for (const el of this.ghostEls)
            el.remove();
        this.ghostEls = [];
    }
    /** チュートリアルのお手本表示 */
    showTargetHint(cells) {
        this.clearTargetHint();
        for (const k of cells) {
            const el = document.createElement('div');
            el.className = 'target-hint';
            place(el, rowOf(k), colOf(k), LOGICAL_CELL - 10, -5);
            el.style.borderRadius = `${BLOB_RADIUS * 0.8}px`;
            this.fxLayer.appendChild(el);
        }
    }
    clearTargetHint() {
        this.fxLayer.querySelectorAll('.target-hint').forEach((el) => el.remove());
    }
    /* ---------------- レイアウト ---------------- */
    /**
     * 盤面全体が画面へ収まるよう transform を更新する。
     * セル位置は論理座標のままなので、拡大率が変わってもタイルはずれない。
     */
    fit(animate = true) {
        const b = this.board.bounds(this.board.pendingExpansionCells);
        const availW = this.stage.clientWidth;
        const availH = this.stage.clientHeight;
        if (availW <= 0 || availH <= 0)
            return;
        const cols = b.maxC - b.minC + 1;
        const rows = b.maxR - b.minR + 1;
        const computeScale = (pad) => Math.min(availW / ((cols + pad * 2) * LOGICAL_CELL), availH / ((rows + pad * 2) * LOGICAL_CELL));
        // ふだんは余白込みで収める。入らなければ余白を削る。
        const preferred = computeScale(BOARD_VIEW_PADDING) * LOGICAL_CELL;
        // 余白をぎりぎりまで削ったときの大きさ。これを超えると画面からはみ出す
        const maxFit = computeScale(0.15) * LOGICAL_CELL;
        let cellPx = preferred < MIN_CELL_PX ? MIN_CELL_PX : preferred;
        cellPx = Math.min(cellPx, MAX_CELL_PX);
        // 最小サイズを守るためにはみ出させるくらいなら、小さくしてでも収める。
        // （トレイが高い端末や背の低い画面で盤面がUIへかぶるのを防ぐ）
        cellPx = Math.min(cellPx, maxFit);
        this.scale = cellPx / LOGICAL_CELL;
        const cx = ((b.minC + b.maxC + 1) / 2) * LOGICAL_CELL;
        const cy = ((b.minR + b.maxR + 1) / 2) * LOGICAL_CELL;
        const tx = availW / 2 - cx * this.scale;
        const ty = availH / 2 - cy * this.scale;
        this.inner.style.transition = animate ? `transform ${TIMING.zoom}ms cubic-bezier(.22,1,.36,1)` : 'none';
        this.inner.style.transform = `translate(${tx}px, ${ty}px) scale(${this.scale})`;
        if (!animate) {
            // 次フレームからはアニメーションを戻す
            requestAnimationFrame(() => {
                this.inner.style.transition = `transform ${TIMING.zoom}ms cubic-bezier(.22,1,.36,1)`;
            });
        }
    }
    /** 画面座標 → グリッド座標（小数） */
    /**
     * いま画面に出ているセルの大きさ(px)。
     * #boardInner は論理 GRID_W*100 px 幅なので、実測幅を割れば現在の倍率が出る。
     * scale の値ではなく実測から求めるのが要点で、
     * ズームや画面の弾みのアニメーション中でも見た目と座標が一致する。
     */
    liveUnit(rect) {
        const unit = rect.width / GRID_W;
        return unit > 0 ? unit : LOGICAL_CELL * this.scale;
    }
    clientToGrid(clientX, clientY) {
        const rect = this.inner.getBoundingClientRect();
        const unit = this.liveUnit(rect);
        return {
            row: (clientY - rect.top) / unit,
            col: (clientX - rect.left) / unit,
        };
    }
    /** グリッド座標 → 画面座標（セル中心） */
    gridToClient(row, col) {
        const rect = this.inner.getBoundingClientRect();
        const unit = this.liveUnit(rect);
        return {
            x: rect.left + (col + 0.5) * unit,
            y: rect.top + (row + 0.5) * unit,
        };
    }
    /** 盤面上の座標へエフェクト用の要素を出す */
    fxAt(cell, el) {
        place(el, rowOf(cell), colOf(cell), LOGICAL_CELL, 0);
        this.fxLayer.appendChild(el);
    }
    /** すべての描画をゼロから作り直す */
    rebuild() {
        this.blobLayer.textContent = '';
        this.shadowLayer.textContent = '';
        this.tileLayer.textContent = '';
        this.ghostLayer.textContent = '';
        this.fxLayer.textContent = '';
        this.blobEls.clear();
        this.shadowEls.clear();
        this.tileEls.clear();
        this.ghostEls = [];
        this.syncBlob();
        this.syncTiles();
    }
    /** 中心セル（バナー表示位置の算出に使う） */
    centerCell() {
        const c = this.board.centroid();
        return key(Math.round(c.row), Math.round(c.col));
    }
}
//# sourceMappingURL=render.js.map