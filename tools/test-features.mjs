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
fs.mkdirSync(path.join(ROOT, 'tools/shots'), { recursive: true });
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

console.log('=== 5. キャラの能力（ゲージ式） ===');
// ゲージ：消した Cosmii の色ぶんたまる
await setRow(4, ['red', 'red', 'blue', 'pink']);
await p.evaluate(() => { for (const c of ['red','blue','green','purpule','pink']) window.game.testSetGauge(c, 0); });
r = await clearWith(4, 'red');
let sk = await p.evaluate(() => window.game.testSkills());
ok('消した色ぶんゲージがたまる（赤3・青1・ピンク1）', sk.gauges.red === 3 && sk.gauges.blue === 1 && sk.gauges.pink === 1, JSON.stringify(sk.gauges));
ok('ボタンが5つ並ぶ', await p.evaluate(() => document.querySelectorAll('#skillBar .skill-btn').length) === 5);

// 満タンにすると光り、ゲージ9→1こ消して満タンでお知らせ
await setRow(4, ['red', 'blue', 'blue', 'pink']);
await p.evaluate(() => window.game.testSetGauge('red', 9));
r = await clearWith(4, 'green');
const readyCls = await p.evaluate(() => document.querySelector('#skillBar .skill-red').classList.contains('is-ready'));
ok('満タンになるとボタンが光る', readyCls);
ok('満タンのお知らせが出る', /ばくはつ」が使える/.test(r.toasts), r.toasts);

// 使えないボタンを押すと説明が出る
await p.evaluate(() => window.game.testSetGauge('blue', 4));
await p.click('#skillBar .skill-blue');
await sleep(100);
let tt = await p.evaluate(() => ({ text: document.getElementById('skillCard').textContent, hidden: document.getElementById('skillCard').classList.contains('hidden'), use: !document.getElementById('skillCardUse').classList.contains('hidden') }));
ok('たまっていない能力を押すと、カードに説明とあと何こかが出る（つかうボタンはない）', !tt.hidden && /ひろがれ/.test(tt.text) && /あと6こ/.test(tt.text) && !tt.use, JSON.stringify(tt));
await p.click('#skillCardClose');

/** ボタンを押し、aim なら (row,col) のマスをタップして、結果を返す */
const useSkill = (color, row, col) => p.evaluate(async (color, row, col) => {
  const before = window.game.testRules();
  document.querySelector(`#skillBar .skill-${color}`).click();
  await new Promise((z) => setTimeout(z, 30));
  // カードの「つかう！」で発動
  document.getElementById('skillCardUse').click();
  await new Promise((z) => setTimeout(z, 60));
  const aiming = window.game.testSkills().aiming;
  if (row !== null) {
    const stage = document.getElementById('boardStage');
    // 画面座標は renderer の gridToClient で求める
    const pt = window.game.testGridToClient(row, col);
    const ev = (type) => new PointerEvent(type, { bubbles: true, clientX: pt.x, clientY: pt.y, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1 });
    stage.dispatchEvent(ev('pointerdown'));
    stage.dispatchEvent(ev('pointerup'));
  }
  await new Promise((z) => setTimeout(z, 1800));
  return { before, after: window.game.testRules(), skills: window.game.testSkills(), aiming };
}, color, row, col);

// ばくはつ：(4,3) を左上にした 2×2。(4,3)(4,4)(5,3) の3こが消え、ほかは残る
await setRow(4, ['pink', 'blue', 'green', 'pink'], [[5, 3, 'blue'], [6, 5, 'red'], [7, 2, 'blue']]);
await p.evaluate(() => window.game.testSetGauge('red', 10));
let u = await useSkill('red', 4, 3);
ok('ばくはつ：押すと場所選びになる', u.aiming === 'red', String(u.aiming));
ok('ばくはつ：2×2だけ消える（7こ→4こ）', u.before.occupied === 7 && u.after.occupied === 4, `${u.before.occupied} -> ${u.after.occupied}`);
ok('ばくはつ：1マス20点', u.after.score - u.before.score === 3 * 20, String(u.after.score - u.before.score));
ok('使うとゲージが0に戻る', u.skills.gauges.red === 0 && !u.skills.locked, JSON.stringify(u.skills));

// ももいろ（モモ）：盤面の Cosmii がぜんぶピンクになる
await setRow(4, ['pink', 'blue', 'green', 'red'], [[6, 5, 'purpule']]);
await p.evaluate(() => window.game.testSetGauge('pink', 10));
u = await useSkill('pink', null, null);
const tint = await p.evaluate(() => [...window.game.board.occupiedCells.values()]);
ok('ももいろ：盤面がぜんぶピンクになる（数は変わらない）', tint.length === 5 && tint.every((c) => c === 'pink'), JSON.stringify(tint));

// ひろがれ（ジトメ）：雲がランダムに2マス広がる
await setRow(4, ['pink']);
await p.evaluate(() => window.game.testSetGauge('blue', 99));
u = await useSkill('blue', null, null);
ok('ひろがれ：雲が1〜2マス広がる', [1, 2].includes(u.after.area - u.before.area), `${u.before.area} -> ${u.after.area}`);

// いれかえ（フタバ）：手持ち3つが新しいピースになる
await setRow(4, ['pink']);
await p.evaluate(() => { window.game.testSetRules({ queue: ['sq', 'v3', 'h2'] }); window.game.testSetGauge('green', 10); });
const uidsBefore = await p.evaluate(() => window.game.queue.map((q) => q && q.uid));
u = await useSkill('green', null, null);
const uidsAfter = await p.evaluate(() => window.game.queue.map((q) => q && q.uid));
ok('いれかえ：手持ち3つがぜんぶ新しいピースになる', uidsAfter.length === 3 && uidsAfter.every((x, i) => x && x !== uidsBefore[i]), JSON.stringify([uidsBefore, uidsAfter]));

// へんしん：手持ちがぜんぶ小さくなる
await setRow(4, ['pink']);
await p.evaluate(() => { window.game.testSetRules({ queue: ['sq', 'v3', 'dot'] }); window.game.testSetGauge('purpule', 10); });
u = await useSkill('purpule', null, null);
const sizes = await p.evaluate(() => window.game.testQueueSizes());
ok('へんしん：手持ちがぜんぶ2マス以下になる', sizes.every((n) => n === null || n <= 2), JSON.stringify(sizes));

// おじゃまの「ねぼすけ」：列がそろうと起きて消え、+50点。キャラそろいにはならない
await setRow(4, ['pink', 'pink', 'pink']);
await p.evaluate(() => { const g = window.game; const k = 4 * 9 + 5; g.board.occupiedCells.set(k, 'purpule'); g.board.blockers.add(k); g.renderer.syncTiles(); });
r = await clearWith(4, 'pink');
const jamaLeft = await p.evaluate(() => window.game.board.blockers.size);
ok('ねぼすけ：列がそろうと起きて消える', jamaLeft === 0 && r.after.occupied === 0, `${jamaLeft} / ${r.after.occupied}`);
ok('ねぼすけ：起こすとお知らせが出る（キャラそろいにはならない）', /ねぼすけが起きた/.test(r.toasts) && !/そろい/.test(r.toasts), r.toasts);

// イベント：ピースどろぼう（2コンボで取りかえす）・くろい雲（1列そろえると晴れて広がる）
await setRow(4, ['pink', 'blue', 'green']);
const ev1 = await p.evaluate(async () => {
  const g = window.game; g.testSetRules({ queue: ['dot', 'h2', 'v2'] });
  const ok = g.startThief(); g.renderTray(true); g.updateHud();
  const empty = g.queue.filter((q) => q === null).length;
  const chip = document.getElementById('eventChip').textContent;
  const stolenShown = !!document.querySelector('.tray-slot.is-stolen .stolen-piece');
  return { ok, empty, chip, stolenShown };
});
ok('どろぼう：手持ちが1つ持っていかれ、かげと残り手数が出る', ev1.ok && ev1.empty === 1 && ev1.stolenShown && /ピースどろぼう/.test(ev1.chip), JSON.stringify(ev1));
const ev2 = await p.evaluate(async () => {
  const g = window.game; g.event = null; g.updateHud();
  const before = g.board.activeCells.size;
  const ok = g.startCloud();
  const dark = g.board.darkCells.size;
  // 1列そろえた扱いで進める
  await g.progressEvent(1, g.runId);
  await new Promise((z) => setTimeout(z, 1200));
  return { ok, dark, after: g.board.darkCells.size, grew: g.board.activeCells.size - before, ev: g.event };
});
ok('くろい雲：2マスふさがれ、列をそろえると晴れて雲が広がる', ev2.ok && ev2.dark === 2 && ev2.after === 0 && ev2.grew >= 1 && ev2.ev === null, JSON.stringify(ev2));

// ピンチ：置けなくても、助けられる能力が満タンならゲームオーバーにしない
const pinch = await p.evaluate(async () => {
  const active = [];
  for (let r = 4; r < 8; r++) for (let c = 2; c < 7; c++) active.push([r, c]);
  window.game.testSetup(active, [], ['sq', 'sq', 'sq']);
  const cells = [];
  for (let r = 4; r < 8; r++) for (let c = 2; c < 7; c++) if ((r + c) % 2 === 0) cells.push([r, c, 'blue']);
  window.game.testPaint(cells);
  window.game.testSetShuffleItems(0);
  for (const c of ['red','blue','green','purpule','pink']) window.game.testSetGauge(c, 0);
  window.game.testSetGauge('purpule', 99); // 使うたびに満タンが遠くなるので、上限まで入れる
  window.game.testCheckStuck();
  return window.game.testSkills();
});
// エンドレスは使うたびに次の満タンが5こずつ遠くなる（へんしんは上で1回使った）
const need = await p.evaluate(() => window.game.gaugeNeed.purpule);
ok('エンドレス：使ったあとは次の満タンが15こになる', need === 15, String(need));
ok('置けない＋へんしん満タン：ゲームオーバーにせず待つ', pinch.pinch && !pinch.over, JSON.stringify(pinch));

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
ok('きょうのチャレンジ中は上に「きょう」', daily.label === 'きょう', daily.label);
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
// 「きょうのチャレンジ」のボタンは「ストーリー」に置きかえた（チャレンジの中身は残してある）
const titleBtns = await p.evaluate(() => ({
  story: !!document.getElementById('btnStory') && !document.getElementById('btnStory').classList.contains('hidden'),
  daily: document.getElementById('btnDaily').classList.contains('hidden'),
}));
ok('タイトルに「ストーリー」があり、「きょうのチャレンジ」はかくしてある', titleBtns.story && titleBtns.daily, JSON.stringify(titleBtns));
await p.screenshot({ path: path.join(ROOT, 'tools/shots/features-title.png') });

ok('console error なし', errs.length === 0, errs.join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close();
srv.close();
process.exit(fail ? 1 : 0);
