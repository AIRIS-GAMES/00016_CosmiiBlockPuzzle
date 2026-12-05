import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * コンボ時の「はじける演出」の検証。
 * 1〜4コンボを実際に成立させ、段階ごとに演出要素が増えることを確かめる。
 *   node tools/test-combofx.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tools', 'shots');
const PORT = 8805;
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

/** 横一列(3マス)を1マスだけ空けて埋め、そこへ dot を置いて必ず揃えさせる */
const LINE_ROWS = [[4, 3], [4, 4], [4, 5]];
const BOARD = [...LINE_ROWS, [5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [6, 5]];

async function clearOneLine(page) {
  await page.evaluate((board, line) => {
    const { board: b } = window.game.debug();
    // 盤面はそのまま、ラインだけ作り直して連続成立させる
    b.activeCells.clear();
    b.occupiedCells.clear();
    for (const [r, c] of board) b.activeCells.add(r * 9 + c);
    for (const [r, c] of line.slice(0, 2)) b.occupiedCells.set(r * 9 + c, 'pink');
    window.game.testPlaceAt(line[2][0], line[2][1], 'dot');
  }, BOARD, LINE_ROWS);
}

/** 演出中のピーク値を拾う */
async function peak(page, ms = 2600) {
  const best = { pop: 0, ribbon: 0, ring: 0, paw: 0, confetti: 0, jolt: 0, flash: 0, banner: '' };
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const s = await page.evaluate(() => ({
      pop: window.game.testBubbleCount(),
      ribbon: document.querySelectorAll('.burst-ribbon').length,
      ring: document.querySelectorAll('.burst-ring').length,
      paw: document.querySelectorAll('.paw-stamp').length,
      confetti: document.querySelectorAll('.confetti').length,
      jolt: document.body.classList.contains('combo-jolt') ? 1 : 0,
      flash: document.querySelectorAll('.impact-flash').length,
      banner: [...document.querySelectorAll('.banner')].map((e) => e.textContent).join(','),
      locked: window.game.testState().locked,
    }));
    for (const k of Object.keys(best)) {
      if (k === 'banner') { if (s.banner) best.banner = s.banner; }
      else if (s[k] > best[k]) best[k] = s[k];
    }
    if (!s.locked && Date.now() > until - ms + 2200) break;
    await sleep(45);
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
  // チュートリアルが出たら飛ばす
  for (let i = 0; i < 5; i++) {
    const hasNext = await page.evaluate(() =>
      !document.getElementById('tutorial').classList.contains('hidden') &&
      !document.getElementById('tutorialNext').classList.contains('hidden'));
    if (!hasNext) break;
    await page.click('#tutorialNext');
    await sleep(140);
  }
  await page.evaluate(() => {
    const t = document.getElementById('tutorial');
    if (t) t.classList.add('hidden');
  });

  const results = [];
  for (let combo = 1; combo <= 4; combo++) {
    await clearOneLine(page);
    // 閃光(0.44s)や画面の弾み(0.38s)を取り逃さないよう、配置直後から監視を始める
    const watching = peak(page, 3200);
    await sleep(1330);                       // 粒が広がりきる少し前を狙う
    await page.screenshot({ path: path.join(SHOTS, `fx-combo${combo}.png`) });
    const r = await watching;
    r.combo = await page.evaluate(() => document.getElementById('comboBadge').textContent);
    results.push(r);
    console.log(`  ${combo}コンボ:`, JSON.stringify(r));
    await sleep(400);
  }

  console.log('\n=== コンボ時のはじける演出 ===');
  const [c1, c2, c3, c4] = results;

  ok('1コンボで粒がはじける（データバブル）', c1.pop > 0, JSON.stringify(c1));
  ok('1コンボで衝撃波リングが出る', c1.ring > 0, JSON.stringify(c1));

  ok('2コンボで肉球スタンプが増える', c2.paw > 0, JSON.stringify(c2));
  ok('2コンボは1コンボより粒が多い', c2.pop > c1.pop, `${c1.pop} -> ${c2.pop}`);

  ok('3コンボで紙吹雪が降る', c3.confetti > 0, JSON.stringify(c3));
  ok('3コンボは2コンボより粒が多い', c3.pop > c2.pop, `${c2.pop} -> ${c3.pop}`);

  ok('4コンボで画面が大きく揺れる',
    c4.jolt > 0, JSON.stringify(c4));
  ok('4コンボは3コンボと同等以上の粒（上限で頭打ち）', c4.pop >= c3.pop - 10, `${c3.pop} -> ${c4.pop}`);
  ok('4コンボ相当まで到達している（フィーバー表示を含む）',
    (c4.combo ?? '').includes('4') || (c4.combo ?? '').includes('フィーバー'), c4.combo);
  ok('はじけた瞬間の閃光が出る', c1.flash > 0 && c4.flash > 0, JSON.stringify({ c1: c1.flash, c4: c4.flash }));
  ok('3コンボ以上でリングが二重になる', c3.ring >= 2 && c4.ring >= 2, `${c3.ring}/${c4.ring}`);
  ok('2コンボから画面が弾む', c2.jolt > 0, JSON.stringify(c2));

  ok('演出後に要素が残らない', await page.evaluate(async () => {
    await new Promise((r) => setTimeout(r, 1800));
    return document.querySelectorAll('.burst-ring,.paw-stamp,.confetti,.impact-flash').length === 0
        && window.game.testBubbleCount() === 0;
  }));
  ok('console error なし', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  server.close();
  console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
