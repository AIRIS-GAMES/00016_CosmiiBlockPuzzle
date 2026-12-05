import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * 追加ルールの検証（キャラ揃え・キャラスキル・フィーバー・コンボガード・雲のごほうび・きせかえ・きょうのチャレンジ）
 *   RANK_OFFLINE=1 node tools/test-features.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PORT = 8822;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
};
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent((q.url ?? '/').split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u.replace(/^\/+/, ''));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(r);
});
await new Promise((r) => srv.listen(PORT, '127.0.0.1', r));
const b = await launchBrowser(puppeteer, { headless: true, args: launchArgs });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push(String(e)));
p.on('dialog', (d) => d.accept());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (l, c, d = '') => { c ? (pass++, console.log('PASS  ' + l)) : (fail++, console.log('FAIL  ' + l + '  ' + d)); };

await p.evaluateOnNewDocument(() => {
  try {
    localStorage.setItem('bugneco.playerName', 'テスター');
    localStorage.setItem('bugneco.tutorialDone', '1');
  } catch {}
});
await p.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
await sleep(600);
await p.evaluate(() => { localStorage.removeItem('bugneco.savedRun'); localStorage.setItem('bugneco.coins', '0'); });
await p.reload({ waitUntil: 'networkidle0' });
await sleep(600);
await p.click('#btnPlay');
await sleep(600);

/** 4〜7行 × 2〜6列 の盤面にし、row 行の 2〜5 列を colors で埋める（6列目が空き） */
const setRow = (row, colors, extra = []) => p.evaluate(async (row, colors, extra) => {
  const active = [];
  for (let r = 4; r < 8; r++) for (let c = 2; c < 7; c++) active.push([r, c]);
  window.game.testSetup(active, [], ['dot', 'sq', 'v3']);
  window.game.testSetRules({ fever: 0, guards: 1 });
  window.game.testPaint([...colors.map((col, i) => [row, 2 + i, col]), ...extra]);
  await new Promise((z) => setTimeout(z, 80));
}, row, colors, extra);

/** (row,6) に color の1マスを置いて消し、前後の状態を返す */
const clearWith = (row, color) => p.evaluate(async (row, color) => {
  const before = window.game.testRules();
  window.game.testPlaceColored(row, 6, 'dot', color);
  await new Promise((z) => setTimeout(z, 1300));
  const after = window.game.testRules();
  const toasts = [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' / ');
  return { before, after, toasts };
}, row, color);

console.log('=== 1. キャラそろい（同じキャラだけの列は2倍） ===');
await setRow(4, ['pink', 'pink', 'pink', 'pink']);
let r = await clearWith(4, 'pink');
ok('同じキャラの列：置いた10点＋列100点×2 = 210点', r.after.score - r.before.score === 210, String(r.after.score - r.before.score));
ok('「モモそろい！」が出る', r.toasts.includes('モモそろい'), r.toasts);

console.log('=== 2. ばらばらの列はふつう ===');
await setRow(4, ['pink', 'blue', 'pink', 'blue']);
r = await clearWith(4, 'green');
ok('ばらばらの列：10点＋100点 = 110点', r.after.score - r.before.score === 110, String(r.after.score - r.before.score));
ok('半分以上のキャラがいなければスキルは出ない', !/のいたずら|のマイペース|のそなえ|のすりかえ|のおこづかい/.test(r.toasts), r.toasts);

console.log('=== 3. フィーバー中は得点2倍 ===');
await setRow(4, ['pink', 'blue', 'pink', 'blue']);
await p.evaluate(() => window.game.testSetRules({ fever: 3 }));
r = await clearWith(4, 'green');
ok('フィーバー中：(10+100)×2 = 220点', r.after.score - r.before.score === 220, String(r.after.score - r.before.score));

console.log('=== 4. コンボのガード ===');
const guard = await p.evaluate(async () => {
  window.game.testSetRules({ fever: 0, combo: 1, guards: 1 });
  const { board } = window.game.debug();
  const miss = async () => {
    const k = [...board.activeCells].find((x) => !board.occupiedCells.has(x));
    window.game.testPlaceColored(Math.floor(k / 9), k % 9, 'dot', 'blue');
    await new Promise((z) => setTimeout(z, 500));
    return window.game.testRules();
  };
  const a = await miss();
  const bb = await miss();
  window.game.testSetRules({ fever: 2, combo: 3, guards: 0 });
  const c = await miss();
  return { a, b: bb, c };
});
ok('1回目のミス：コンボが続きガードが減る', guard.a.combo === 1 && guard.a.comboGuards === 0, JSON.stringify(guard.a));
ok('2回目のミス：コンボが切れる', guard.b.combo === 0, JSON.stringify(guard.b));
ok('フィーバー中はガードなしでもコンボが切れない', guard.c.combo === 3, JSON.stringify(guard.c));

console.log('=== 5. キャラスキル ===');
await setRow(4, ['pink', 'pink', 'blue', 'pink']);
r = await clearWith(4, 'pink');
ok('モモ：このプレイのコイン+2', r.after.bonusCoins - r.before.bonusCoins === 2, JSON.stringify(r.after));

await setRow(4, ['green', 'green', 'blue', 'pink']);
r = await clearWith(4, 'green');
ok('フタバ：コンボのガードが2つになる', r.after.comboGuards === 2, JSON.stringify(r.after));

await setRow(4, ['blue', 'blue', 'pink', 'pink']);
await p.evaluate(() => window.game.testSetShuffleItems(1));
r = await clearWith(4, 'blue');
ok('ジトメ：シャッフルが1回ふえる', r.after.shuffleItems === 2, JSON.stringify(r.after));

await setRow(4, ['purpule', 'purpule', 'pink', 'pink']);
r = await clearWith(4, 'purpule');
ok('ビデル：手持ちのいちばん大きいピース（2×2）が1マスになる', r.after.queue[1] === 'dot' && r.after.queue[2] === 'v3', JSON.stringify(r.after.queue));

// アカマル：消える列の下に置いてある1マスもいっしょに消える
await setRow(4, ['red', 'red', 'pink', 'pink'], [[5, 3, 'blue'], [7, 4, 'blue']]);
r = await clearWith(4, 'red');
ok('アカマル：となりのCosmiiも消える（下の1マスが消え、離れた1マスは残る）',
  r.before.occupied === 6 && r.after.occupied === 1, `${r.before.occupied} -> ${r.after.occupied}`);
ok('アカマル：追加で消したぶん +30点', r.after.score - r.before.score === 10 + 100 + 30, String(r.after.score - r.before.score));

console.log('=== 6. 雲のごほうび ===');
const ms = await p.evaluate(async () => {
  const before = window.game.testRules();
  window.game.testFillArea();
  window.game.testCheckMilestones();
  await new Promise((z) => setTimeout(z, 100));
  return { before, after: window.game.testRules(), toasts: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' / ') };
});
ok('広がると雲レベルのごほうびが入る', ms.after.milestones >= 1 && ms.after.bonusCoins > ms.before.bonusCoins, JSON.stringify(ms.after));
ok('「雲レベル」のお知らせが出る', ms.toasts.includes('雲レベル'), ms.toasts);

console.log('=== 7. きせかえ ===');
await p.evaluate(() => { localStorage.setItem('bugneco.coins', '300'); localStorage.removeItem('bugneco.savedRun'); });
await p.reload({ waitUntil: 'networkidle0' });
await sleep(600);
await p.click('#btnShop');
await sleep(300);
const shop1 = await p.evaluate(() => {
  const card = [...document.querySelectorAll('.shop-card')].find((c) => c.textContent.includes('ゆうやけ'));
  card.click();
  return {
    sky: document.body.className,
    coins: localStorage.getItem('bugneco.coins'),
    shown: document.getElementById('shopCoins').textContent,
  };
});
ok('ゆうやけを買うと空が変わる', shop1.sky.includes('sky-sunset'), shop1.sky);
ok('80コイン減る', shop1.coins === '220' && shop1.shown === '220', JSON.stringify(shop1));
const shop2 = await p.evaluate(() => {
  const card = [...document.querySelectorAll('.shop-card')].find((c) => c.textContent.includes('ほしぞら'));
  card.click();
  return document.body.className;
});
ok('ほしぞら（250）はコインが足りず買えない', !shop2.includes('sky-night'), shop2);
await p.reload({ waitUntil: 'networkidle0' });
await sleep(500);
ok('きせかえは次に開いたときも残る', (await p.evaluate(() => document.body.className)).includes('sky-sunset'));
await p.click('#btnCloseShop').catch(() => {});

console.log('=== 8. きょうのチャレンジ ===');
const daily = await p.evaluate(async () => {
  const snap = () => {
    const { board } = window.game.debug();
    return JSON.stringify({ active: [...board.activeCells].sort((a, b) => a - b), q: window.game.testRules().queue,
      colors: [...document.querySelectorAll('#tray img.piece-tile')].map((i) => i.getAttribute('src')).join(',') });
  };
  window.game.onDaily();
  await new Promise((z) => setTimeout(z, 300));
  const a = snap();
  const rules = window.game.testRules();
  const label = document.querySelector('.hud-best .hud-label').textContent;
  window.game.onDaily();
  await new Promise((z) => setTimeout(z, 300));
  const bb = snap();
  return { a, b: bb, daily: rules.daily, label };
});
ok('きょうのチャレンジは毎回同じ盤面と同じ手持ちで始まる', daily.a === daily.b, `${daily.a} / ${daily.b}`);
ok('きょうのチャレンジ中は上に「きょうのベスト」', daily.label === 'きょうのベスト', daily.label);
ok('日付が入っている', /^\d{4}-\d{2}-\d{2}$/.test(daily.daily ?? ''), String(daily.daily));

// ゲームオーバー：週間ランキングには送らず、きょうのベストに記録する
const over = await p.evaluate(async () => {
  const active = [], occ = [];
  for (let r = 4; r < 8; r++) for (let c = 3; c < 7; c++) { active.push([r, c]); if ((r + c) % 2 === 1) occ.push([r, c]); }
  window.game.testSetShuffleItems(0);
  window.game.testSetup(active, occ, ['dot', 'v2', 'sq']);
  await new Promise((z) => setTimeout(z, 150));
  window.game.testPlaceColored(4, 4, 'dot', 'pink');
  await new Promise((z) => setTimeout(z, 3500));
  return {
    rank: document.getElementById('finalRank').textContent,
    best: JSON.parse(localStorage.getItem('bugneco.daily') ?? '{}'),
    weekly: localStorage.getItem('bugneco.weeklyBest'),
  };
});
ok('きょうのチャレンジはランキングへ送らない', /きょうの/.test(over.rank), over.rank);
ok('きょうのベストが記録される', over.best.best > 0, JSON.stringify(over.best));

await p.click('#btnToTitle').catch(() => {});
await sleep(500);
const titleDaily = await p.evaluate(() => document.getElementById('dailyBest').textContent);
ok('タイトルの「きょうのチャレンジ」にベストが出る', /★\d+/.test(titleDaily), titleDaily);
await p.screenshot({ path: path.join(ROOT, 'tools/shots/features-title.png') });

ok('console error なし', errs.length === 0, errs.join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close();
srv.close();
process.exit(fail ? 1 : 0);
