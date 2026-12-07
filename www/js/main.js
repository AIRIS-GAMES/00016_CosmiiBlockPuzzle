import { Game } from './game.js';
import { initJpWrap } from './jpwrap.js';
import { ranking } from './ranking.js';
import { analytics } from './analytics.js';
import { COLORS, IMG_RAINBOW, IMG_GRAY, imgSrc } from './config.js';
/** 演出中に画像取得で待たされないよう先読みしておく */
function preloadImages() {
    for (const color of COLORS) {
        for (const name of [color, IMG_RAINBOW, IMG_GRAY]) {
            const img = new Image();
            img.src = imgSrc(name, color);
        }
    }
}
/**
 * このゲームは Service Worker を使わない。
 *
 * ただし localhost はポートが同じなら同一オリジンなので、
 * 以前その番号で動かしていた別プロジェクトの Service Worker が残っていると、
 * そちらがリクエストを横取りして別のアプリを表示してしまう。
 * 起動できたときに見つけたら解除し、キャッシュも捨てて一度だけ読み直す。
 *
 * ナビゲーション自体を乗っ取られている場合はこのコードが動かないので、
 * そのときは DevTools の Application → Service Workers から解除する必要がある。
 */
async function purgeForeignServiceWorker() {
    if (!('serviceWorker' in navigator))
        return;
    try {
        const regs = await navigator.serviceWorker.getRegistrations();
        if (regs.length === 0)
            return;
        await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
        }
        // 解除が効かない環境で無限に読み直さないよう、1回だけに制限する
        const RELOADED = 'bugneco.swPurged';
        if (sessionStorage.getItem(RELOADED) === '1')
            return;
        sessionStorage.setItem(RELOADED, '1');
        console.warn('[bugneco] 別プロジェクトの Service Worker を解除しました。読み直します。');
        location.reload();
    }
    catch {
        /* 解除できなくてもゲームはそのまま動かす */
    }
}
/**
 * 起動時の「AIRIS GAMES」の画面。HTMLに最初から入れてあり、ゲームの準備ができたら少し見せて消す。
 * タップでとばせる。自動テスト（navigator.webdriver）のときはすぐ消す
 */
function hideStudioSplash() {
    const el = document.getElementById('studioSplash');
    if (!el)
        return;
    const close = () => {
        if (el.classList.contains('is-out'))
            return;
        el.classList.add('is-out');
        window.setTimeout(() => el.remove(), 500);
    };
    if (navigator.webdriver) {
        el.remove();
        return;
    }
    el.addEventListener('pointerdown', close, { once: true });
    window.setTimeout(close, 1900);
}
function boot() {
    void purgeForeignServiceWorker();
    preloadImages();
    analytics.init();
    void ranking.init();
    const game = new Game();
    game.start();
    initJpWrap();
    hideStudioSplash();
    // 開発時に触れるよう公開しておく
    window.game = game;
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
}
else {
    boot();
}
//# sourceMappingURL=main.js.map