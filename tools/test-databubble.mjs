import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * バグ猫「データバブル」エフェクトの検証。
 *   node tools/test-databubble.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tools', 'shots');
const PORT = 8807;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.map': 'application/json', '.png': 'image/png',
};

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

/** 横3マスのラインを2マス埋め、残り1マスへ dot を置いて必ず揃えさせる */
const LINE = [[4, 3], [4, 4], [4, 5]];
const BOARD = [...LINE, [5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [6, 5]];

async function clearOneLine(page, colors = ['pink', 'blue']) {
  await page.evaluate((board, line, cols) => {
    const { board: b } = window.game.debug();
    b.activeCells.clear();
    b.occupiedCells.clear();
    for (const [r, c] of board) b.activeCells.add(r * 9 + c);
    line.slice(0, 2).forEach(([r, c], i) => b.occupiedCells.set(r * 9 + c, cols[i % cols.length]));
    window.game.testPlaceAt(line[2][0], line[2][1], 'dot');
  }, BOARD, LINE, colors);
}

/** ピースを置いてもラインが揃わない状況を作る */
async function placeWithoutLine(page) {
  await page.evaluate((board) => {
    const { board: b } = window.game.debug();
    b.activeCells.clear();
    b.occupiedCells.clear();
    for (const [r, c] of board) b.activeCells.add(r * 9 + c);
    window.game.testPlaceAt(6, 3, 'dot'); // 行も列も揃わない位置
  }, BOARD);
}

/** 演出中の各指標のピークを拾う */
async function watch(page, ms) {
  const best = {
    bubbles: 0, jitter: 0, rgb: 0, squash: 0, wire: 0, sink: 0,
    gray: 0, comboPop: 0, comboText: '', scan: 0, surge: 0, canvasInk: 0,
  };
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const s = await page.evaluate(() => {
      const cv = document.getElementById('fxCanvas');
      let ink = 0;
      try {
        const g = cv.getContext('2d');
        const w = cv.width, h = cv.height;
        const d = g.getImageData(0, 0, w, h).data;
        // 透明でない画素をざっくり数える（間引き）
        for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 8) ink++;
      } catch { /* 取得できなくても検証は続ける */ }
      const pop = document.querySelector('.combo-pop');
      return {
        bubbles: window.game.testBubbleCount(),
        jitter: document.querySelectorAll('.tile-jitter').length,
        rgb: document.querySelectorAll('.tile-rgb').length,
        squash: document.querySelectorAll('.tile-squash').length,
        wire: document.querySelectorAll('.tile-wire').length,
        sink: document.querySelectorAll('.tile-sink').length,
        gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
        comboPop: document.querySelectorAll('.combo-pop').length,
        comboText: pop ? (pop.querySelector('.combo-pop-text')?.textContent ?? '') : '',
        scan: document.querySelectorAll('#scanline.is-on').length,
        surge: document.querySelectorAll('#layerBlob.blob-surge').length,
        canvasInk: ink,
        locked: window.game.testState().locked,
      };
    });
    for (const k of Object.keys(best)) {
      if (k === 'comboText') { if (s.comboText) best.comboText = s.comboText; }
      else if (s[k] > best[k]) best[k] = s[k];
    }
    await sleep(40);
  }
  return best;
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
  await sleep(500);
  await page.click('#btnPlay');
  await sleep(400);
  for (let i = 0; i < 5; i++) {
    const has = await page.evaluate(() =>
      !document.getElementById('tutorial').classList.contains('hidden') &&
      !document.getElementById('tutorialNext').classList.contains('hidden'));
    if (!has) break;
    await page.click('#tutorialNext');
    await sleep(140);
  }
  await page.evaluate(() => document.getElementById('tutorial')?.classList.add('hidden'));

  console.log('=== 1. canvas の準備 ===');
  const cv = await page.evaluate(() => {
    const c = document.getElementById('fxCanvas');
    const r = c.getBoundingClientRect();
    return { exists: !!c, w: c.width, h: c.height, cssW: Math.round(r.width),
             pe: getComputedStyle(c).pointerEvents };
  });
  ok('粒子用 canvas が用意されている', cv.exists && cv.w > 0 && cv.h > 0, JSON.stringify(cv));
  ok('canvas は入力を奪わない', cv.pe === 'none', cv.pe);
  ok('DPR を考慮した解像度になっている', cv.w >= cv.cssW, JSON.stringify(cv));

  console.log('\n=== 2. 分解の順番（1コンボ） ===');
  const order = await page.evaluate(async (board, line) => {
    const seen = [];
    const mark = (name) => { if (!seen.includes(name)) seen.push(name); };
    const { board: b } = window.game.debug();
    b.activeCells.clear(); b.occupiedCells.clear();
    for (const [r, c] of board) b.activeCells.add(r * 9 + c);
    b.occupiedCells.set(line[0][0] * 9 + line[0][1], 'pink');
    b.occupiedCells.set(line[1][0] * 9 + line[1][1], 'blue');
    window.game.testPlaceAt(line[2][0], line[2][1], 'dot');
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => setTimeout(r, 20));
      if (document.querySelector('#layerTiles .tile[src*="rainbow"]')) mark('rainbow');
      if (document.querySelector('.tile-jitter')) mark('jitter');
      if (document.querySelector('.tile-rgb')) mark('rgb');
      if (document.querySelector('.tile-squash')) mark('squash');
      if (window.game.testBubbleCount() > 0) mark('bubbles');
      if (document.querySelector('.combo-pop')) mark('combo');
    }
    return seen;
  }, BOARD, LINE);
  const idx = (n) => order.indexOf(n);
  ok('レインボー → 振動 → RGBずれ → 潰れる → 分解 の順に進む',
    idx('rainbow') >= 0 && idx('rainbow') < idx('jitter') &&
    idx('jitter') < idx('rgb') && idx('rgb') < idx('squash') &&
    idx('squash') < idx('bubbles'),
    order.join(' → '));
  ok('分解と同時にコンボ表示が出る', idx('combo') >= 0, order.join(' → '));
  await sleep(1600);

  console.log('\n=== 3. コンボ段階ごとの強さ ===');
  // 直前の順番検証で1コンボ消化しているので、揃わない手を挟んでコンボを0へ戻す
  // （コンボのガードが1回守るので、2回はさむ）
  await placeWithoutLine(page);
  await sleep(700);
  await placeWithoutLine(page);
  await sleep(1000);
  const results = [];
  for (let combo = 1; combo <= 4; combo++) {
    await clearOneLine(page, ['pink', 'blue']);
    const w = watch(page, 1500);
    await sleep(560);
    await page.screenshot({ path: path.join(SHOTS, `db-combo${combo}.png`) });
    const r = await w;
    results.push(r);
    console.log(`  ${combo}コンボ:`, JSON.stringify(r));
    await sleep(1500);
  }
  const [b1, b2, b3, b4] = results;

  ok('各タイルからバブルが発生する', b1.bubbles >= 12, JSON.stringify(b1));
  ok('canvas に実際に描画されている', b1.canvasInk > 0, `ink=${b1.canvasInk}`);
  // 4コンボ以降は1タイル18個で頭打ち＋同時100個の上限があるため、増加は3コンボまでで見る
  ok('コンボが増えるほど粒子が増える（上限で頭打ち）',
    b2.bubbles > b1.bubbles && b3.bubbles > b2.bubbles && b4.bubbles >= b3.bubbles - 10,
    results.map((r) => r.bubbles).join(' → '));
  ok('粒子は同時100個を超えない',
    results.every((r) => r.bubbles <= 100), results.map((r) => r.bubbles).join(','));
  ok('1コンボは走査線を出さない', b1.scan === 0, `scan=${b1.scan}`);
  ok('3コンボでモコモコの輪郭が発光する', b3.surge > 0, `surge=${b3.surge}`);
  ok('4コンボで走査線が出る', b4.scan > 0, `scan=${b4.scan}`);
  ok('3コンボ以上でワイヤーフレームが出る', b3.wire > 0 || b4.wire > 0, `${b3.wire}/${b4.wire}`);

  console.log('\n=== 4. コンボ表示 ===');
  ok('1回目は「1 COMBO」', b1.comboText === '1 COMBO', b1.comboText);
  ok('2回目は「2 COMBO」', b2.comboText === '2 COMBO', b2.comboText);
  const popStyle = await page.evaluate(async (board, line) => {
    const { board: b } = window.game.debug();
    b.activeCells.clear(); b.occupiedCells.clear();
    for (const [r, c] of board) b.activeCells.add(r * 9 + c);
    b.occupiedCells.set(line[0][0] * 9 + line[0][1], 'pink');
    b.occupiedCells.set(line[1][0] * 9 + line[1][1], 'blue');
    window.game.testPlaceAt(line[2][0], line[2][1], 'dot');
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const pop = document.querySelector('.combo-pop');
      if (pop) {
        return {
          hasBubble: !!pop.querySelector('.combo-pop-bubble'),
          rgb: pop.classList.contains('is-rgb'),
          text: pop.querySelector('.combo-pop-text')?.textContent ?? '',
        };
      }
    }
    return null;
  }, BOARD, LINE);
  ok('コンボ文字の後ろに猫耳バブルがある', popStyle?.hasBubble === true, JSON.stringify(popStyle));
  ok('4コンボ以上はコンボ文字がRGBずれする', popStyle?.rgb === true, JSON.stringify(popStyle));
  await sleep(2000);

  console.log('\n=== 5. 複数ライン同時 ===');
  const dbl = await page.evaluate(async () => {
    const { board: b } = window.game.debug();
    b.activeCells.clear(); b.occupiedCells.clear();
    // 3x3。row4 と row5 を1マスずつ空けて、縦2マスピースで同時に埋める
    for (let r = 4; r <= 6; r++) for (let c = 3; c <= 5; c++) b.activeCells.add(r * 9 + c);
    for (const k of [4 * 9 + 3, 4 * 9 + 4, 5 * 9 + 3, 5 * 9 + 4]) b.occupiedCells.set(k, 'pink');
    window.game.testPlaceAt(4, 5, 'v2');
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 20));
      const t = document.querySelector('.combo-pop-text');
      if (t) return t.textContent;
    }
    return null;
  });
  ok('2ライン同時は「DOUBLE MATCH」', dbl === 'DOUBLE MATCH', String(dbl));
  await sleep(2200);

  console.log('\n=== 6. 未完成時（揃わなかったとき） ===');
  await placeWithoutLine(page);
  const fizzle = await watch(page, 900);
  await page.screenshot({ path: path.join(SHOTS, 'db-fizzle.png') });
  ok('置いた猫が軽く沈む', fizzle.sink > 0, JSON.stringify(fizzle));
  ok('置いた瞬間にグレーアウトしない', fizzle.gray === 0, JSON.stringify(fizzle));
  ok('小さな泡が2〜4個だけ出る',
    fizzle.bubbles >= 2 && fizzle.bubbles <= 4, `bubbles=${fizzle.bubbles}`);
  ok('未完成時は大量の泡を出さない', fizzle.bubbles < 12, `bubbles=${fizzle.bubbles}`);
  ok('未完成時はコンボ表示を出さない', fizzle.comboPop === 0, `pop=${fizzle.comboPop}`);
  await sleep(500);
  const restored = await page.evaluate(() =>
    document.querySelectorAll('#layerTiles .tile[src*="gray"]').length);
  ok('未完成時に灰色タイルは出ない', restored === 0, `gray=${restored}`);

  console.log('\n=== 7. 入力ロックと後始末 ===');
  await clearOneLine(page);
  await sleep(260);
  const during = await page.evaluate(() => window.game.testState());
  ok('エフェクト中はドラッグできない', during.locked === true && during.canDrag === false,
    JSON.stringify(during));
  await sleep(3200);
  const after = await page.evaluate(() => ({
    bubbles: window.game.testBubbleCount(),
    pops: document.querySelectorAll('.combo-pop').length,
    jitter: document.querySelectorAll('.tile-jitter,.tile-rgb,.tile-squash,.tile-wire,.tile-sink').length,
    hidden: [...document.querySelectorAll('#layerTiles .tile')].filter((t) => t.style.visibility === 'hidden').length,
    canDrag: window.game.testState().canDrag,
  }));
  ok('演出後に粒子が残らない', after.bubbles === 0, JSON.stringify(after));
  ok('コンボ表示が残らない', after.pops === 0, JSON.stringify(after));
  ok('タイルの一時クラスが残らない', after.jitter === 0, JSON.stringify(after));
  ok('非表示のまま残るタイルがない', after.hidden === 0, JSON.stringify(after));
  ok('演出後に操作が再開する', after.canDrag === true, JSON.stringify(after));

  console.log('\n=== 8. 繰り返してもメモリが増えない ===');
  const before = await page.evaluate(() => document.querySelectorAll('*').length);
  for (let i = 0; i < 6; i++) {
    await clearOneLine(page);
    await sleep(2100);
  }
  const grew = await page.evaluate(() => document.querySelectorAll('*').length);
  ok('6回消してもDOM要素が増え続けない', grew <= before + 12, `${before} -> ${grew}`);
  ok('粒子はプールへ戻っている', await page.evaluate(() => window.game.testBubbleCount()) === 0);

  console.log('\n=== 9. reduced-motion ===');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  await page.click('#btnPlay');
  await sleep(500);
  await clearOneLine(page);
  const reduced = await watch(page, 1400);
  ok('reduced-motion で粒子数が半減する', reduced.bubbles > 0 && reduced.bubbles < b1.bubbles,
    `${b1.bubbles} -> ${reduced.bubbles}`);
  await sleep(2000);

  console.log('\n=== 10. ゲームオーバーの順次グレーアウト ===');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  await page.click('#btnPlay');
  await sleep(500);
  const go = await page.evaluate(async () => {
    // 4x4の市松模様。空きセルが互いに隣接しないので、1マス埋めても
    // どの行・列も揃わず、残る v2 / sq はどこにも置けない＝確実に詰む。
    const active = [], occupied = [];
    for (let r = 4; r < 8; r++) for (let c = 3; c < 7; c++) {
      active.push([r, c]);
      if ((r + c) % 2 === 1) occupied.push([r, c]);
    }
    window.game.testSetShuffleItems(0); // シャッフルで救われないようにしておく
    window.game.testSetup(active, occupied, ['dot', 'v2', 'sq']);
    await new Promise((r) => setTimeout(r, 250));

    const samples = [];
    const timer = setInterval(() => samples.push({
      t: Math.round(performance.now()),
      gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
      over: !document.getElementById('overlayGameOver').classList.contains('hidden'),
    }), 40);
    window.game.testPlaceAt(4, 4, 'dot');
    await new Promise((r) => setTimeout(r, 3200));
    clearInterval(timer);

    const counts = [...new Set(samples.map((x) => x.gray))].sort((a, b) => a - b);
    const firstGray = samples.find((x) => x.gray > 0);
    const firstOver = samples.find((x) => x.over);
    return {
      counts,
      finalGray: samples[samples.length - 1]?.gray ?? 0,
      total: document.querySelectorAll('#layerTiles .tile').length,
      grayAt: firstGray?.t ?? null,
      overAt: firstOver?.t ?? null,
      trayGray: document.querySelectorAll('#tray img[src*="gray"]').length,
      trayImgs: document.querySelectorAll('#tray img').length,
    };
  });
  ok('タイルが一気にではなく順々に灰色になる', go.counts.length >= 4, JSON.stringify(go.counts));
  ok('最終的に全タイルが灰色になる', go.finalGray === go.total && go.total > 0, JSON.stringify(go));
  ok('待機ピースも灰色になる', go.trayImgs > 0 && go.trayGray === go.trayImgs, JSON.stringify(go));
  ok('結果画面は灰色化が終わってから出る',
    go.overAt !== null && go.grayAt !== null && go.overAt > go.grayAt, JSON.stringify(go));
  await page.screenshot({ path: path.join(SHOTS, 'db-gameover-fade.png') });

  ok('console error なし', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  server.close();
  console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
