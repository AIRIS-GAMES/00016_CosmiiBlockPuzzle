import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * 実ブラウザ(Chromium)でゲームを起動し、描画・ドラッグ操作・console error を検証する。
 *   node tools/test-browser.mjs
 * 静的サーバーも自前で立てるので外部依存は puppeteer だけ。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tools', 'shots');
const PORT = 8791;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.map': 'application/json',
  '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  const rel = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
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

/** #boardInner の左上とセルサイズ(px)を取得 */
const boardMetrics = (page) => page.evaluate(() => {
  const inner = document.getElementById('boardInner');
  const r = inner.getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(inner).transform);
  return { left: r.left, top: r.top, unit: 100 * m.a };
});

/**
 * トレイの slot にあるピースを、盤面の (row,col) にピース左上が来るようドラッグする。
 * マウスの位置 = ピースの真ん中（マウスはピースを持ち上げない。実装と同じ）
 */
async function dragPieceTo(page, slot, row, col, { release = true } = {}) {
  const from = await page.evaluate((slot) => {
    const p = document.querySelector(`.tray-piece[data-slot="${slot}"]`);
    if (!p) return null;
    const r = p.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, slot);
  if (!from) return null;

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 30, { steps: 3 });

  const drag = await page.evaluate(() => {
    const el = document.querySelector('.drag-piece');
    return el ? { w: el.offsetWidth, h: el.offsetHeight } : null;
  });
  if (!drag) { await page.mouse.up(); return null; }

  const m = await boardMetrics(page);
  const x = m.left + col * m.unit + drag.w / 2;
  const y = m.top + row * m.unit + drag.h / 2;
  await page.mouse.move(x, y, { steps: 12 });
  await sleep(70);

  const ghost = await page.evaluate(() => ({
    okCount: document.querySelectorAll('.ghost-ok').length,
    ngCount: document.querySelectorAll('.ghost-ng').length,
  }));
  if (release) await page.mouse.up();
  return ghost;
}

const snap = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

  const browser = await launchBrowser(puppeteer, { headless: true, args: launchArgs });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

  const errors = [];
  const pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => errors.push(`REQUEST FAILED ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'networkidle0' });
  await sleep(400);

  console.log('=== 1. 起動 ===');
  ok('console error なし', errors.length === 0, errors.slice(0, 3).join(' | '));
  ok('未捕捉の例外なし', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

  console.log('\n=== 2. 初回の名前入力 ===');
  const namePrompt = await page.evaluate(() => ({
    open: !document.getElementById('overlayName').classList.contains('hidden'),
    stored: localStorage.getItem('bugneco.playerName'),
    canDrag: window.game.testState().canDrag,
  }));
  ok('初回は名前入力が出る', namePrompt.open, JSON.stringify(namePrompt));
  ok('まだ名前は保存されていない', namePrompt.stored === null, String(namePrompt.stored));
  ok('入力中は操作できない', namePrompt.canDrag === false, JSON.stringify(namePrompt));
  await snap(page, '00a-name');

  await page.type('#firstNameInput', 'テスター');
  await page.click('#btnNameOk');
  await sleep(350);
  const nameDone = await page.evaluate(() => ({
    open: !document.getElementById('overlayName').classList.contains('hidden'),
    stored: localStorage.getItem('bugneco.playerName'),
    settings: document.getElementById('optPlayerName').value,
  }));
  ok('決定すると閉じて保存される',
    !nameDone.open && nameDone.stored === 'テスター', JSON.stringify(nameDone));
  ok('設定画面の入力欄にも反映される', nameDone.settings === 'テスター', nameDone.settings);

  console.log('\n=== 3. タイトル画面 ===');
  const title = await page.evaluate(() => ({
    visible: !document.getElementById('titleScreen').classList.contains('hidden'),
    logo: (document.querySelector('.toy-fill')?.textContent ?? '') + (document.querySelector('.toy-sub-fill')?.textContent ?? ''),
    layers: document.querySelectorAll('.toy-layer').length,
    weekly: document.getElementById('titleWeekly').textContent,
    hasPlay: !!document.getElementById('btnPlay'),
    hasRecords: !!document.getElementById('btnRecords'),
    hasGear: !!document.getElementById('btnTitleSettings'),
    boardHidden: getComputedStyle(document.getElementById('boardStage')).visibility === 'hidden',
    cats: document.querySelectorAll('.drift-cat').length,
  }));
  ok('起動時はタイトル画面が出る', title.visible);
  ok('ロゴが Cosmiiブロックパズル', title.logo === 'Cosmiiブロックパズル', title.logo);
  ok('ロゴは3枚重ね（影/フチ/塗り）', title.layers === 3, String(title.layers));
  ok('今週ベストを表示する', title.weekly !== '', title.weekly);
  ok('記録 / 設定 / ▶ ボタンがある', title.hasPlay && title.hasRecords && title.hasGear);
  ok('タイトル中は盤面を隠す', title.boardHidden);
  ok('背景にバグ猫が漂う', title.cats > 0, String(title.cats));
  await snap(page, '00-title');

  await page.click('#btnRecords');
  await sleep(320);
  const rec = await page.evaluate(() => ({
    open: !document.getElementById('overlayRecords').classList.contains('hidden'),
    rows: ['recAllTime','recWeekly','recCombo','recArea','recLines','recPlays','recStars'].filter((id) => document.getElementById(id)).length,
    friends: document.querySelectorAll('#recFriends .rec-friend').length,
    coins: document.getElementById('recCoins')?.textContent ?? null,
  }));
  ok('記録パネルが開く（7項目＋なかま6人）', rec.open && rec.rows === 7 && rec.friends === 6, JSON.stringify(rec));
  ok('記録にコイン残高が出る', rec.coins !== null && /^\d+$/.test(rec.coins), String(rec.coins));
  await snap(page, '00b-records');
  await page.click('#btnCloseRecords');
  await sleep(260);

  console.log('\n=== 4. 初回チュートリアル ===');
  await page.click('#btnPlay');
  await sleep(480);
  ok('▶ でタイトルが閉じてゲームが始まる', await page.evaluate(() =>
    document.getElementById('titleScreen').classList.contains('hidden')));
  ok('初回はチュートリアルが表示される', await page.evaluate(() =>
    !document.getElementById('tutorial').classList.contains('hidden')));
  await snap(page, '01-tutorial');

  const steps = [];
  for (let i = 0; i < 4; i++) {
    steps.push(await page.evaluate(() => ({
      step: document.getElementById('tutorialStep').textContent,
      title: document.getElementById('tutorialTitle').textContent,
    })));
    await page.click('#tutorialNext');
    await sleep(140);
  }
  ok('4ステップ構成', steps.length === 4 && steps[0].step === '1 / 4');
  ok('文言1「ピースを白いマスへ」', steps[0].title.includes('白いマスへ'));
  ok('文言2「縦か横をそろえて消そう」', steps[1].title.includes('そろえて消そう'));
  ok('文言3「続けて消すと雲が広がる」', steps[2].title.includes('雲が広がる'));
  ok('文言4「なかまの能力」', steps[3].title.includes('なかまの能力'));
  ok('操作チュートリアルでお手本位置が光る',
    await page.evaluate(() => document.querySelectorAll('.target-hint').length) > 0);
  await snap(page, '02-tutorial-place');

  console.log('\n=== 5. 初期盤面の描画 ===');
  const init = await page.evaluate(() => ({
    blob: document.querySelectorAll('.blob-cell').length,
    shadow: document.querySelectorAll('.blob-shadow').length,
    tray: document.querySelectorAll('.tray-piece').length,
    grid: document.querySelectorAll('.cell').length,
  }));
  ok(`初期モコモコは15〜20マス (${init.blob})`, init.blob >= 15 && init.blob <= 20);
  ok('モコモコに右下の影がある', init.shadow === init.blob);
  ok('固定8x8グリッドは存在しない', init.grid === 0);
  ok('手持ちピースは3つ', init.tray === 3, String(init.tray));

  const fitsUi = await page.evaluate(() => {
    const stage = document.getElementById('boardStage').getBoundingClientRect();
    let out = 0;
    for (const el of document.querySelectorAll('.blob-cell')) {
      const r = el.getBoundingClientRect();
      if (r.top < stage.top - 1 || r.bottom > stage.bottom + 1 ||
          r.left < stage.left - 1 || r.right > stage.right + 1) out++;
    }
    return out;
  });
  ok('モコモコが画面外やUIへ重ならない', fitsUi === 0, `はみ出し ${fitsUi}セル`);

  console.log('\n=== 6. ドラッグ操作（PC マウス） ===');
  const spot = await page.evaluate(() => window.game.testFindSpot(0));
  ok('スロット0のピースに置ける場所がある', spot !== null);

  const okGhost = await dragPieceTo(page, 0, spot.row, spot.col);
  await sleep(500);
  const placed = await page.evaluate(() => ({
    tiles: document.querySelectorAll('#layerTiles .tile').length,
    score: Number(document.getElementById('scoreValue').textContent),
    tutorialHidden: document.getElementById('tutorial').classList.contains('hidden'),
  }));
  ok('配置可能な位置では元の色で半透明プレビュー', okGhost.okCount > 0 && okGhost.ngCount === 0,
    JSON.stringify(okGhost));
  ok('白いモコモコのセルに猫タイルが置かれる', placed.tiles > 0);
  ok('1マス10点でスコアが入る', placed.score > 0 && placed.score % 10 === 0, `score=${placed.score}`);
  // 消去演出を挟むと1手の解決に時間がかかるので、固定待ちではなくポーリングする
  const tutorialClosed = await page.evaluate(async () => {
    for (let i = 0; i < 150; i++) {
      if (document.getElementById('tutorial').classList.contains('hidden')) return true;
      await new Promise((r) => setTimeout(r, 40));
    }
    return false;
  });
  ok('操作チュートリアルが完了して閉じる', tutorialClosed);
  await snap(page, '03-placed');

  // 置けない座標へ落とす → 配置不可
  // （ピースの形によっては外接矩形の左上が空いていることがあるため、
  //   「同じ座標なら必ず埋まっている」とは仮定せず、実際に置けない座標を探す）
  const ngSpot = await page.evaluate(() => {
    const { board } = window.game.debug();
    const el = document.querySelector('.tray-piece[data-slot="1"]');
    if (!el) return null;
    const b = board.bounds();
    // 盤面の外接矩形の内側で、実際に配置できない左上座標を探す
    for (let r = b.minR; r <= b.maxR; r++) {
      for (let c = b.minC; c <= b.maxC; c++) {
        if (!window.game.testCanPlaceQueued(1, r, c)) return { row: r, col: c };
      }
    }
    return null;
  });
  ok('置けない座標が見つかる', ngSpot !== null);
  const ngGhost = await dragPieceTo(page, 1, ngSpot.row, ngSpot.col);
  await sleep(350);
  const afterNg = await page.evaluate(() => document.querySelectorAll('.tray-piece[data-slot="1"]').length);
  ok('配置不可能な位置では灰色バージョンの半透明プレビュー',
    ngGhost.ngCount > 0 && ngGhost.okCount === 0, JSON.stringify(ngGhost));
  ok('置けなかったピースは元の位置へ戻る', afterNg === 1);
  await snap(page, '04-invalid');

  console.log('\n=== 7. 離す前のレインボー予告 ===');
  // 3x3 の盤面を作り、row4 を1マスだけ空けて埋めておく
  await page.evaluate(() => {
    window.game.testSetup(
      [[4, 3], [4, 4], [4, 5], [5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [6, 5]],
      [[4, 3], [4, 4], [5, 3]],
      ['dot', 'v2'],
    );
  });
  await sleep(350);

  // まず揃わない位置にかざす（指は離さない）
  const hoverPlain = await dragPieceTo(page, 0, 6, 5, { release: false });
  const plain = await page.evaluate(() => ({
    tileRainbow: document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length,
    ghostRainbow: document.querySelectorAll('.ghost[src*="rainbow"]').length,
  }));
  ok('揃わない位置ではプレビューは元の色のまま',
    plain.tileRainbow === 0 && plain.ghostRainbow === 0 && hoverPlain.okCount > 0,
    JSON.stringify({ ...plain, ...hoverPlain }));

  // 指を離さずに、揃う位置(4,5)へ動かす
  const m0 = await boardMetrics(page);
  const dragBox = await page.evaluate(() => {
    const el = document.querySelector('.drag-piece');
    return { w: el.offsetWidth, h: el.offsetHeight };
  });
  const hoverAt = async (row, col) => {
    await page.mouse.move(
      m0.left + col * m0.unit + dragBox.w / 2,
      m0.top + row * m0.unit + dragBox.h / 2,
      { steps: 8 },
    );
    await sleep(130);
  };

  await hoverAt(4, 5);
  const hover = await page.evaluate(() => ({
    tileRainbow: document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length,
    ghostRainbow: document.querySelectorAll('.ghost[src*="rainbow"]').length,
    marked: document.querySelectorAll('.tile-match-preview').length,
    gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
    dragRainbow: document.querySelectorAll('.drag-piece img[src*="rainbow"]').length,
    dragMatch: document.querySelectorAll('.drag-piece.drag-match').length,
  }));
  ok('揃う位置にかざすと対象の既存タイルが虹色になる', hover.tileRainbow === 2, JSON.stringify(hover));
  ok('かざしているピース自身のプレビューも虹色になる', hover.ghostRainbow === 1, JSON.stringify(hover));
  ok('虹色予告のタイルが強調表示される', hover.marked === 2, JSON.stringify(hover));
  ok('持っているピース自体もレインボーになる',
    hover.dragRainbow === 1 && hover.dragMatch === 1, JSON.stringify(hover));
  ok('予告中も他のタイルは灰色にならない', hover.gray === 0, JSON.stringify(hover));
  await snap(page, '05a-hover-rainbow');

  // 揃わない位置へ戻すと元の色に戻る
  await hoverAt(6, 5);
  const reverted = await page.evaluate(() => ({
    rainbow: document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length,
    marked: document.querySelectorAll('.tile-match-preview').length,
    dragMatch: document.querySelectorAll('.drag-piece.drag-match').length,
  }));
  ok('揃わない位置へ戻すと虹色予告が解除される',
    reverted.rainbow === 0 && reverted.marked === 0 && reverted.dragMatch === 0,
    JSON.stringify(reverted));

  // もう一度揃う位置へ戻して離す
  await hoverAt(4, 5);
  await page.mouse.up();

  console.log('\n=== 8. ライン完成演出 ===');
  // 演出は置いた直後から一気に進むので、固定待ちではなく最初から連続観測する
  const decomp = await page.evaluate(async () => {
    const seen = { rainbow: 0, gray: 0, rgb: 0, squash: 0, bubbles: 0, comboText: '' };
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 15));
      seen.rainbow = Math.max(seen.rainbow,
        document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length);
      seen.gray = Math.max(seen.gray,
        document.querySelectorAll('#layerTiles .tile[src*="gray"]').length);
      seen.rgb = Math.max(seen.rgb, document.querySelectorAll('.tile-rgb').length);
      seen.squash = Math.max(seen.squash, document.querySelectorAll('.tile-squash').length);
      seen.bubbles = Math.max(seen.bubbles, window.game.testBubbleCount());
      const t = document.querySelector('.combo-pop-text');
      if (t?.textContent) seen.comboText = t.textContent;
    }
    return seen;
  });
  ok('完成ラインがレインボー画像へ変わる', decomp.rainbow >= 3, JSON.stringify(decomp));
  ok('対象外タイルは灰色にならず元の色を保つ', decomp.gray === 0, JSON.stringify(decomp));
  ok('猫の画像がRGB方向へずれる', decomp.rgb > 0, JSON.stringify(decomp));
  ok('猫が中央から潰れる', decomp.squash > 0, JSON.stringify(decomp));
  ok('猫がデータバブルへ分解される', decomp.bubbles >= 12, JSON.stringify(decomp));
  ok('「1 COMBO」を表示する', decomp.comboText === '1 COMBO', decomp.comboText);
  await snap(page, '06-dissolve');

  const palette = await page.evaluate(() => window.game.testLastBurstPalette());
  // バブルは「消したタイルの色」だけで作る（ピンク猫と水色猫を消した直後）
  const PINK = ['#ff6fae', '#ff94c3', '#ffbad8'];
  const BLUE = ['#3aa6f2', '#6cbff6', '#a0d7fa'];
  ok('バブル色に消えた猫タイルの色が使われる',
    palette.some((c) => PINK.includes(c)) && palette.some((c) => BLUE.includes(c)),
    JSON.stringify(palette));
  ok('関係のない色が混ざらない',
    palette.every((c) => PINK.includes(c) || BLUE.includes(c)), JSON.stringify(palette));

  await sleep(1800);
  const after = await page.evaluate(() => ({
    rainbow: document.querySelectorAll('#layerTiles .tile[src*="rainbow"]').length,
    gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
    combo: document.getElementById('comboBadge').textContent,
    comboClass: document.getElementById('comboBadge').className,
  }));
  ok('消去後にレインボーが残らない', after.rainbow === 0);
  ok('消去演出を通して灰色タイルは出ない', after.gray === 0);
  ok('1コンボが表示される', after.combo.includes('1 コンボ'), after.combo);
  ok('1コンボは通常表示', after.comboClass.includes('combo-lv1'), after.comboClass);

  console.log('\n=== 9. コンボと拡張 ===');
  const exp = await page.evaluate(async () => {
    const { board } = window.game.debug();
    const areaBefore = board.activeCount;
    let row = -1, len = 0;
    for (let r = 0; r < 12; r++) {
      const cells = board.rowCells(r);
      if (cells.length > len && cells.some((k) => !board.occupiedCells.has(k))) { len = cells.length; row = r; }
    }
    const cells = board.rowCells(row);
    const target = cells.find((k) => !board.occupiedCells.has(k));
    for (const k of cells) if (k !== target) board.occupiedCells.set(k, 'red');
    window.game.testPlaceAt(Math.floor(target / 9), target % 9, 'dot');
    // 泡は消去演出のあと一瞬だけ出るのでポーリングで最大値を拾う
    let bubbles = 0;
    let banner = '';
    let comboText = '';
    for (let i = 0; i < 70; i++) {
      await new Promise((r) => setTimeout(r, 50));
      const ct = document.querySelector('.combo-pop-text');
      if (ct?.textContent) comboText = ct.textContent;
      bubbles = Math.max(bubbles, document.querySelectorAll('.blob-pending').length);
      const b = [...document.querySelectorAll('.banner')].map((e) => e.textContent).join(',');
      if (b) banner += (banner ? ',' : '') + b;
    }
    return {
      areaBefore, areaAfter: board.activeCount, bubbles, banner,
      combo: document.getElementById('comboBadge').textContent,
      comboClass: document.getElementById('comboBadge').className,
      connected: window.game.testIsConnected(),
      comboText,
    };
  });
  ok('2コンボでモコモコが1マス拡張される', exp.areaAfter === exp.areaBefore + 1,
    `${exp.areaBefore} -> ${exp.areaAfter}`);
  ok('追加予定位置に白い泡の予告が出る', exp.bubbles > 0, `bubbles=${exp.bubbles}`);
  ok('「2 COMBO」を表示する', (exp.comboText ?? '') === '2 COMBO', String(exp.comboText));
  ok('2コンボはミント表示', exp.comboClass.includes('combo-lv2'), exp.comboClass);
  ok('拡張後もモコモコは連結している', exp.connected);
  ok('拡張セルが孤立していない', exp.connected);
  await snap(page, '07-expanded');

  console.log('\n=== 10. コンボのガードとコンボ切れ ===');
  const lost = await page.evaluate(async () => {
    const { board } = window.game.debug();
    const miss = async () => {
      let spot = null;
      for (const k of board.activeCells) {
        if (!board.occupiedCells.has(k)) { spot = { row: Math.floor(k / 9), col: k % 9 }; break; }
      }
      window.game.testPlaceAt(spot.row, spot.col, 'dot');
      await new Promise((r) => setTimeout(r, 420));
    };
    await miss();
    const kept = {
      combo: document.getElementById('comboBadge').textContent,
      toast: [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(','),
    };
    await miss();
    return {
      kept,
      combo: document.getElementById('comboBadge').textContent,
      banner: [...document.querySelectorAll('.banner')].map((e) => e.textContent).join(','),
    };
  });
  ok('1回目のミスはガードでコンボが続く', lost.kept.combo.startsWith('2 コンボ'), `combo="${lost.kept.combo}"`);
  ok('「あぶない！ コンボキープ」を出す', lost.kept.toast.includes('あぶない'), lost.kept.toast);
  ok('2回続けて揃わなければコンボが 0 にリセットされる', lost.combo === '', `combo="${lost.combo}"`);
  ok('「コンボ終了」を小さく表示する', lost.banner.includes('コンボ終了'), lost.banner);

  console.log('\n=== 11. 上限到達 ===');
  const maxed = await page.evaluate(async () => {
    const { board } = window.game.debug();
    // 人為的な上限を撤廃したので、内部グリッドの許す限り広がることを確かめる
    window.game.testFillArea();
    await new Promise((r) => setTimeout(r, 150));
    const grown = board.activeCount;

    let row = -1, len = 0;
    for (let r = 0; r < 12; r++) {
      const cells = board.rowCells(r);
      if (cells.length > len && cells.some((k) => !board.occupiedCells.has(k))) { len = cells.length; row = r; }
    }
    const cells = board.rowCells(row);
    const target = cells.find((k) => !board.occupiedCells.has(k));
    for (const k of cells) if (k !== target) board.occupiedCells.set(k, 'pink');
    const areaBefore = board.activeCount;
    const scoreBefore = Number(document.getElementById('scoreValue').textContent);
    window.game.testPlaceAt(Math.floor(target / 9), target % 9, 'dot');
    await new Promise((r) => setTimeout(r, 2600));
    return {
      grown, areaBefore, areaAfter: board.activeCount,
      scoreBefore, scoreAfter: Number(document.getElementById('scoreValue').textContent),
      hasAreaHud: !!document.getElementById('areaValue'),
      banner: [...document.querySelectorAll('.banner')].map((e) => e.textContent).join(','),
    };
  });
  ok('エリアは旧上限(60)を超えて広がれる', maxed.grown > 60, `area=${maxed.grown}`);
  ok('「くも」のバロメーター表示が無い', maxed.hasAreaHud === false);
  ok('広い盤面でもコンボでスコアが入る', maxed.scoreAfter > maxed.scoreBefore,
    `${maxed.scoreBefore} -> ${maxed.scoreAfter}`);
  await snap(page, '08-max-area');

  console.log('\n=== 12. レスポンシブ ===');
  const beforeResize = await page.evaluate(() => {
    const t = document.querySelector('#layerTiles .tile');
    const b = document.querySelector('.blob-cell');
    return { tile: t?.style.left, blob: b?.style.left };
  });
  await page.setViewport({ width: 320, height: 568, deviceScaleFactor: 2 });
  await sleep(500);
  const afterResize = await page.evaluate(() => {
    const t = document.querySelector('#layerTiles .tile');
    const b = document.querySelector('.blob-cell');
    const stage = document.getElementById('boardStage').getBoundingClientRect();
    let out = 0;
    for (const el of document.querySelectorAll('.blob-cell')) {
      const r = el.getBoundingClientRect();
      if (r.top < stage.top - 1 || r.bottom > stage.bottom + 1) out++;
    }
    return { tile: t?.style.left, blob: b?.style.left, out,
             ratio: (() => { const a = document.getElementById('app').getBoundingClientRect();
                             return +(a.width / a.height).toFixed(3); })() };
  });
  ok('リサイズしてもモコモコとタイルがずれない',
    beforeResize.tile === afterResize.tile && beforeResize.blob === afterResize.blob,
    `${beforeResize.tile} -> ${afterResize.tile}`);
  ok('小さい画面(320x568)でも盤面がUIからはみ出さない', afterResize.out === 0, `out=${afterResize.out}`);
  ok(`画面比率が 9:16 (${afterResize.ratio})`, Math.abs(afterResize.ratio - 9 / 16) < 0.02);
  await snap(page, '09-small');

  // デスクトップの縦長ウィンドウでも 9:16 を保つ
  await page.setViewport({ width: 1200, height: 1000, deviceScaleFactor: 1 });
  await sleep(400);
  const desktop = await page.evaluate(() => {
    const a = document.getElementById('app').getBoundingClientRect();
    return +(a.width / a.height).toFixed(3);
  });
  ok(`デスクトップでも 9:16 を維持 (${desktop})`, Math.abs(desktop - 9 / 16) < 0.02);
  await snap(page, '10-desktop');

  console.log('\n=== 13. タッチ操作 ===');
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(400);
  // モバイルエミュレーションへの切り替えでページが再読み込みされ、
  // タイトル画面へ戻ることがあるので、開いていたら ▶ で閉じる
  const reopened = await page.evaluate(() =>
    !document.getElementById('titleScreen').classList.contains('hidden'));
  if (reopened) {
    await page.click('#btnPlay');
    await sleep(450);
  }
  ok('モバイル切替後もタイトルの ▶ からゲームを開始できる',
    await page.evaluate(() => window.game.testState().canDrag),
    JSON.stringify(await page.evaluate(() => window.game.testState())));

  // 直前の検証で盤面が終局している場合があるので、既知の状態へ戻してから確かめる
  await page.evaluate(() => {
    window.game.testSetup(
      [[4, 3], [4, 4], [4, 5], [5, 3], [5, 4], [5, 5], [6, 3], [6, 4], [6, 5]],
      [],
      ['dot', 'h2'],
    );
  });
  await sleep(350);
  const touch = await page.evaluate(async () => {
    const piece = document.querySelector('.tray-piece');
    if (!piece) return { started: false, ghost: 0, reason: 'ピースが無い' };
    const r = piece.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true };
    piece.dispatchEvent(new PointerEvent('pointerdown',
      { ...base, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    await new Promise((res) => setTimeout(res, 40));
    const started = document.querySelectorAll('.drag-piece').length > 0;
    const state = window.game.testState();
    const inner = document.getElementById('boardInner').getBoundingClientRect();
    window.dispatchEvent(new PointerEvent('pointermove',
      { ...base, clientX: inner.left + 150, clientY: inner.top + 300 }));
    await new Promise((res) => setTimeout(res, 80));
    const ghost = document.querySelectorAll('.ghost').length;
    window.dispatchEvent(new PointerEvent('pointerup', base));
    return { started, ghost, state, pieces: document.querySelectorAll('.tray-piece').length };
  });
  ok('タッチ(PointerEvent/touch)でドラッグが始まる', touch.started, JSON.stringify(touch));
  ok('タッチ中もプレビューが出る', touch.ghost > 0, JSON.stringify(touch));

  console.log('\n=== 14. ゲームオーバー ===');
  const over = await page.evaluate(async () => {
    // 3マスのL字盤面。どのライン(行/列)も2マス以下なので消去は起こらない。
    // 空き1マスへ1マスピースを置くと盤面が埋まり、残る縦2マスピースは置けない。
    window.game.testSetup(
      [[4, 3], [4, 4], [5, 3]],
      [[4, 4], [5, 3]],
      ['dot', 'v2'],
    );
    await new Promise((r) => setTimeout(r, 200));
    const before = !document.getElementById('overlayGameOver').classList.contains('hidden');
    window.game.testPlaceAt(4, 3, 'dot');
    await new Promise((r) => setTimeout(r, 1200));
    return {
      before,
      shown: !document.getElementById('overlayGameOver').classList.contains('hidden'),
      score: document.getElementById('finalScore').textContent,
      noClear: document.querySelectorAll('#layerTiles .tile').length === 3,
      tiles: document.querySelectorAll('#layerTiles .tile').length,
      grayTiles: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
      grayTray: document.querySelectorAll('#tray img[src*="gray"]').length,
      trayImgs: document.querySelectorAll('#tray img').length,
    };
  });
  ok('置けるピースが無くなるとゲームオーバーになる', over.shown);
  ok('2マス以下の短いラインは埋まっても消えない', over.noClear);
  ok('結果画面にスコアが出る', Number(over.score) > 0, over.score);
  ok('待機ピースが置けなくなったら盤面のタイルが灰色になる',
    over.tiles > 0 && over.grayTiles === over.tiles, JSON.stringify(over));
  ok('待機ピースも灰色バージョンになる',
    over.trayImgs > 0 && over.grayTray === over.trayImgs, JSON.stringify(over));
  await page.click('#btnToTitle');
  await sleep(480);
  const back = await page.evaluate(() => ({
    title: !document.getElementById('titleScreen').classList.contains('hidden'),
    over: !document.getElementById('overlayGameOver').classList.contains('hidden'),
    plays: document.getElementById('recPlays').textContent,
    gray: document.querySelectorAll('#layerTiles .tile[src*="gray"]').length,
  }));
  ok('「タイトルへ」でタイトル画面に戻る', back.title && !back.over, JSON.stringify(back));
  ok('タイトルに戻ると灰色状態が解除される', back.gray === 0, JSON.stringify(back));
  ok('プレイ回数が記録される', Number(back.plays) >= 1, back.plays);

  await snap(page, '11-gameover');

  console.log('\n=== 15. エラー集計 ===');
  ok('全操作を通して console error なし', errors.length === 0, errors.slice(0, 5).join(' | '));
  ok('全操作を通して未捕捉例外なし', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));

  await browser.close();
  server.close();
  console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
  console.log(`スクリーンショット: tools/shots/`);
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error(e);
  server.close();
  process.exit(1);
});
