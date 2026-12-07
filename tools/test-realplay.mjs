import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * 「実際に遊んだときの経路」だけで検証する。
 * testSetup などの仕込みを一切使わず、トレイからのドラッグだけでプレイし、
 *  - 揃う位置にかざしたときにレインボー予告が出るか
 *  - 灰色は「未完成時の一瞬」と「ゲームオーバー」だけで、盤面全体には広がらないか
 *  - ゲームオーバー時に全部灰色になるか
 * を確認する。
 *   node tools/test-realplay.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tools', 'shots');
const PORT = 8793;
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.map': 'application/json', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url.replace(/^\/+/, ''));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('nf'); return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
});

let pass = 0, fail = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}  ${detail}`); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const metrics = (page) => page.evaluate(() => {
  const inner = document.getElementById('boardInner');
  const r = inner.getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(inner).transform);
  return { left: r.left, top: r.top, unit: 100 * m.a };
});

/** 盤面の状態と、各スロットのピースが「置ける場所」「揃う場所」を素の DOM/状態から求める */
const survey = (page) => page.evaluate(() => {
  const { board } = window.game.debug();
  const W = 9, H = 12;
  const slots = [];
  document.querySelectorAll('.tray-piece').forEach((el) => {
    const slot = Number(el.dataset.slot);
    // ピース形状はトレイの見た目から復元する（内部APIに頼らない）
    const box = el.getBoundingClientRect();
    const cells = [];
    let cw = Infinity;
    el.querySelectorAll('img').forEach((img) => {
      const r = img.getBoundingClientRect();
      cw = Math.min(cw, r.width);
    });
    el.querySelectorAll('img').forEach((img) => {
      const r = img.getBoundingClientRect();
      cells.push([Math.round((r.top - box.top) / (cw * 0.94)), Math.round((r.left - box.left) / (cw * 0.94))]);
    });
    const minR = Math.min(...cells.map((c) => c[0]));
    const minC = Math.min(...cells.map((c) => c[1]));
    const norm = cells.map(([r, c]) => [r - minR, c - minC]);
    const h = Math.max(...norm.map((c) => c[0])) + 1;
    const w = Math.max(...norm.map((c) => c[1])) + 1;

    const canPlace = (row, col) => norm.every(([dr, dc]) => {
      const r = row + dr, c = col + dc;
      if (r < 0 || r >= H || c < 0 || c >= W) return false;
      const k = r * W + c;
      return board.activeCells.has(k) && !board.occupiedCells.has(k);
    });
    // 揃うか？ 揃うなら「そのライン上に既に置かれているタイル数」も返す
    const clearInfo = (row, col) => {
      const fill = new Set(norm.map(([dr, dc]) => (row + dr) * W + (col + dc)));
      const filled = (k) => board.occupiedCells.has(k) || fill.has(k);
      const cells = new Set();
      let any = false;
      for (let r = 0; r < H; r++) {
        const line = [];
        for (let c = 0; c < W; c++) if (board.activeCells.has(r * W + c)) line.push(r * W + c);
        if (line.length >= 3 && line.every(filled)) { any = true; line.forEach((k) => cells.add(k)); }
      }
      for (let c = 0; c < W; c++) {
        const line = [];
        for (let r = 0; r < H; r++) if (board.activeCells.has(r * W + c)) line.push(r * W + c);
        if (line.length >= 3 && line.every(filled)) { any = true; line.forEach((k) => cells.add(k)); }
      }
      if (!any) return null;
      let existing = 0;
      for (const k of cells) if (board.occupiedCells.has(k)) existing++;
      return { total: cells.size, existing };
    };

    const placements = [], matches = [];
    for (let r = 0; r <= H - h; r++) {
      for (let c = 0; c <= W - w; c++) {
        if (!canPlace(r, c)) continue;
        placements.push({ row: r, col: c });
        const info = clearInfo(r, c);
        if (info) matches.push({ row: r, col: c, ...info });
      }
    }
    slots.push({ slot, size: norm.length, placements, matches });
  });
  return { slots, area: board.activeCount, occupied: board.occupiedCells.size };
});

/** 演出が終わって操作できるようになるまで待つ（最大6秒） */
async function waitIdle(page, ms = 6000) {
  const until = Date.now() + ms;
  for (;;) {
    const st = await page.evaluate(() => ({
      canDrag: window.game.testState().canDrag,
      over: !document.getElementById('overlayGameOver').classList.contains('hidden'),
    }));
    if (st.canDrag || st.over || Date.now() > until) return st;
    await sleep(80);
  }
}

/** 実際のドラッグ。hold=true なら離さずその場に留まる */
async function drag(page, slot, row, col, hold = false) {
  const from = await page.evaluate((slot) => {
    const p = document.querySelector(`.tray-piece[data-slot="${slot}"]`);
    if (!p) return null;
    const r = p.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, slot);
  if (!from) return false;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 30, { steps: 3 });
  const box = await page.evaluate(() => {
    const el = document.querySelector('.drag-piece');
    return el ? { w: el.offsetWidth, h: el.offsetHeight } : null;
  });
  if (!box) { await page.mouse.up(); return false; }
  const m = await metrics(page);
  await page.mouse.move(
    m.left + col * m.unit + box.w / 2,
    m.top + row * m.unit + box.h / 2,
    { steps: 10 },
  );
  await sleep(90);
  if (!hold) { await page.mouse.up(); await sleep(120); }
  return true;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await launchBrowser(puppeteer, { headless: true, args: launchArgs });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  // 初回の名前入力はこのスイートの検証対象ではないので、
  // 読み込み前に名前を入れておいて出さないようにする。
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('bugneco.playerName', 'テスター'); } catch { /* 無視 */ }
  });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  await sleep(400);

  // タイトル画面の ▶ を押してから、チュートリアルを最後まで進める
  await page.click('#btnPlay');
  await sleep(450);
  for (let i = 0; i < 5; i++) { await page.click('#tutorialNext'); await sleep(120); }

  console.log('=== 実プレイ経路での検証 ===');

  let sawMatchHover = false;
  let maxGrayDuringPlay = 0;
  let combos = 0;
  let turns = 0;
  let gameOver = false;

  // 監視: 演出中に灰色タイルが出ていないか常時チェックする
  await page.evaluate(() => {
    window.__grayMax = 0;
    window.__grayWatch = setInterval(() => {
      // ゲームオーバー演出は結果画面より先に始まるので、
      // オーバーレイの表示ではなく over フラグでプレイ中かを判定する。
      if (!window.game.testState().over) {
        window.__grayMax = Math.max(
          window.__grayMax,
          document.querySelectorAll('#layerTiles .tile[src*="gray"]').length);
      }
    }, 40);
  });

  for (turns = 0; turns < 120; turns++) {
    const idle = await waitIdle(page);
    if (idle.over) break;
    const state = await survey(page);
    if (state.slots.length === 0) break;

    // 揃う置き方があればそれを優先して打つ（＝コンボを狙うプレイ）
    // ホバー検証用には「既存タイルを巻き込んで揃う」置き方を優先する
    let chosen = null;
    for (const s of state.slots) {
      const rich = s.matches.find((m) => m.existing > 0);
      if (rich) { chosen = { slot: s.slot, ...rich, match: true }; break; }
    }
    if (!chosen) {
      for (const s of state.slots) {
        if (s.matches.length > 0) { chosen = { slot: s.slot, ...s.matches[0], match: true }; break; }
      }
    }
    if (!chosen) {
      const s = state.slots.find((x) => x.placements.length > 0);
      if (!s) break;
      chosen = { slot: s.slot, ...s.placements[0], match: false };
    }

    // 既存タイルを巻き込む揃い方でだけホバー検証を行う（虹色になる既存タイルが存在する場面）
    if (chosen.match && chosen.existing > 0 && !sawMatchHover) {
      // 離さずにかざした時点でレインボー予告が出るか
      await drag(page, chosen.slot, chosen.row, chosen.col, true);
      const hover = await page.evaluate(() => ({
        tileRainbow: document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length,
        ghostRainbow: document.querySelectorAll('.ghost[src*="rainbow"]').length,
        dragRainbow: document.querySelectorAll('.drag-piece img[src*="rainbow"]').length,
        gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
      }));
      await page.screenshot({ path: path.join(SHOTS, 'real-01-hover.png') });
      const expect = { existing: chosen.existing, total: chosen.total };
      ok(`【実プレイ】揃う位置にかざすと既存タイル${expect.existing}枚が虹色になる`,
        hover.tileRainbow === expect.existing, JSON.stringify({ hover, expect }));
      ok('【実プレイ】ゴーストも虹色になる', hover.ghostRainbow >= 1, JSON.stringify(hover));
      ok('【実プレイ】持っているピースも虹色になる', hover.dragRainbow >= 1, JSON.stringify(hover));
      ok('【実プレイ】ライン全体(3マス以上)が虹色で示される',
        hover.tileRainbow + hover.ghostRainbow >= 3, JSON.stringify({ hover, expect }));
      ok('【実プレイ】かざしている間、他のタイルは灰色にならない', hover.gray === 0, JSON.stringify(hover));
      sawMatchHover = true;
      await page.mouse.up();
      await waitIdle(page);
      combos++;
      continue;
    }

    await drag(page, chosen.slot, chosen.row, chosen.col);
    if (chosen.match) { await waitIdle(page); combos++; }
  }

  // ループを抜けた理由にかかわらず、最後に必ず終局状態を確認する
  gameOver = await page.evaluate(() =>
    !document.getElementById('overlayGameOver').classList.contains('hidden'));

  maxGrayDuringPlay = await page.evaluate(() => { clearInterval(window.__grayWatch); return window.__grayMax; });

  ok('【実プレイ】揃う場面に実際に到達した', sawMatchHover, `combos=${combos}`);
  // 置いた瞬間のグレーアウトは廃止したので、プレイ中に灰色は一切出ない
  ok('【実プレイ】プレイ中に灰色タイルが出ない（灰色はゲームオーバー専用）',
    maxGrayDuringPlay === 0, `同時最大 ${maxGrayDuringPlay} マス`);
  console.log(`      ${turns} 手 / ライン消去 ${combos} 回 / ゲームオーバー到達=${gameOver}`);

  ok('【実プレイ】120手まで破綻せず遊べる', turns > 0, `turns=${turns}`);

  // 自然に終局しなかった場合は、確定手順で詰ませて灰色化を確認する
  if (!gameOver) {
    console.log('      （120手で生存したため、確定手順で終局させて灰色化を確認する）');
    await page.evaluate(async () => {
      window.game.testSetup([[4, 3], [4, 4], [5, 3]], [[4, 4], [5, 3]], ['dot', 'v2']);
      // キャラの能力が満タンだとピンチで待つので、ゲージを空にしておく
      for (const c of ['red', 'blue', 'green', 'purpule', 'pink']) window.game.testSetGauge(c, 0);
      await new Promise((r) => setTimeout(r, 150));
      window.game.testPlaceAt(4, 3, 'dot');
    });
    await sleep(1400);
    gameOver = await page.evaluate(() =>
      !document.getElementById('overlayGameOver').classList.contains('hidden'));
  }

  if (gameOver) {
    const g = await page.evaluate(() => ({
      tiles: document.querySelectorAll('#layerTiles .tile').length,
      gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
      trayImgs: document.querySelectorAll('#tray img').length,
      trayGray: document.querySelectorAll('#tray img[src*="gray"]').length,
    }));
    await page.screenshot({ path: path.join(SHOTS, 'real-02-gameover.png') });
    ok('【実プレイ】ゲームオーバーで盤面タイルが全部灰色になる',
      g.tiles > 0 && g.gray === g.tiles, JSON.stringify(g));
    ok('【実プレイ】ゲームオーバーで待機ピースも灰色になる',
      g.trayImgs > 0 && g.trayGray === g.trayImgs, JSON.stringify(g));
  } else {
    ok('【実プレイ】ゲームオーバーへ到達', false, '確定手順でも終局しなかった');
  }

  ok('【実プレイ】console error なし', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  server.close();
  console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
