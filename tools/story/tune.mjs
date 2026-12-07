// ステージを簡単なAIで遊ばせて目標・手数・★を調整する。結果は params.json へ
// RANK_OFFLINE=1 node tools/story/tune.mjs tools/story/params.json c2-1 c2-2:8:15 ...（id:目標:手数 で最初の値を決められる）
import { launchArgs, launchBrowser } from '../_launch-args.mjs';
import puppeteer from 'puppeteer';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT=path.resolve('.');
const T={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.woff2':'font/woff2'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=path.join(ROOT,u==='/'?'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0);
await new Promise(r=>srv.on('listening',r));
const b=await launchBrowser(puppeteer,{headless:true,args:launchArgs}); const p=await b.newPage(); await p.setViewport({width:390,height:844});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('bugneco.playerName','t');localStorage.setItem('bugneco.tutorialDone','1')});
await p.goto(`http://127.0.0.1:${srv.address().port}/`,{waitUntil:'networkidle0'});
await p.evaluate(()=>window.game.testSpeed(0.03));
const out=process.argv[2]; const ids=process.argv.slice(3);
const params = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out,'utf8')) : {};
const play = (id, target, moves) => p.evaluate(async (id, target, moves) => {
  const g = window.game; const W = 9;
  const def = g.testStageDef(id); def.goal.target = target; def.moves = moves;
  const sl = (ms) => new Promise((z) => setTimeout(z, ms));
  g.startStage(id); await sl(50);
  const goal = def.goal;
  for (let guard = 0; guard < 80; guard++) {
    for (let t = 0; t < 400 && g.locked && !g.pinch && !g.over; t++) await sl(10);
    if (g.over) break;
    if (g.pinch) { if (g.shuffleItems > 0) { g.useShuffleItem(); await sl(60); continue; } break; }
    let best = null;
    g.queue.forEach((piece, slot) => {
      if (!piece) return;
      for (let row = 0; row < 12; row++) for (let col = 0; col < 9; col++) {
        if (!g.board.canPlace(piece.shape, row, col)) continue;
        const fill = new Set(piece.shape.cells.map(([dr, dc]) => (row + dr) * W + col + dc));
        const L = g.board.completedLines(fill);
        let s = (L.rows.length + L.cols.length) * 1000;
        if (goal.type === 'color') for (const k of L.cells) { const c = g.board.occupiedCells.get(k) ?? (fill.has(k) ? piece.color : null); if (c === goal.color) s += 60; }
        for (let rr = 0; rr < 12; rr++) { let n = 0, f = 0; for (let cc = 0; cc < 9; cc++) { const k = rr * W + cc; if (g.board.activeCells.has(k)) { n++; if (g.board.occupiedCells.has(k) || fill.has(k)) f++; } } if (n >= 3) s += (f / n) ** 3 * 40; }
        for (let cc = 0; cc < 9; cc++) { let n = 0, f = 0; for (let rr = 0; rr < 12; rr++) { const k = rr * W + cc; if (g.board.activeCells.has(k)) { n++; if (g.board.occupiedCells.has(k) || fill.has(k)) f++; } } if (n >= 3) s += (f / n) ** 3 * 40; }
        s -= piece.shape.size * 2;
        if (!best || s > best.s) best = { s, slot, piece, row, col };
      }
    });
    if (!best) break;
    await g.resolveTurn(best.slot, best.piece, best.row, best.col);
  }
  for (let t = 0; t < 300 && !document.querySelector('#overlayStageClear:not(.hidden),#overlayStageFail:not(.hidden)'); t++) await sl(20);
  const cleared = !document.getElementById('overlayStageClear').classList.contains('hidden');
  const res = { cleared, left: g.stage?.movesLeft ?? 0, score: g.score, prog: g.stageProgress(), type: goal.type };
  for (const o of ['overlayStageClear', 'overlayStageFail']) document.getElementById(o).classList.add('hidden');
  return res;
}, id, target, moves);
const r50 = (n) => Math.max(50, Math.round(n / 50) * 50);
for (const spec of ids) {
  const [id, t0, m0] = spec.split(':');
  let { target, moves } = await p.evaluate((id) => { const d = window.game.testStageDef(id); return { target: d.goal.target, moves: d.moves }; }, id);
  if (t0) target = Number(t0);
  if (m0) moves = Number(m0);
  let good = null; const log = []; const wins = [];
  for (let a = 0; a < 6; a++) {
    const r = await play(id, target, moves);
    log.push(`${target}/${moves}:${r.cleared ? 'ok' + r.left : 'x' + r.prog}`);
    if (r.cleared) {
      good = { target, moves, score: r.score };
      wins.push({ ...good, left: r.left });
      if (r.left / moves > 0.3 && a < 5) {
        target = r.type === 'score' ? Math.round(target * 1.15 / 10) * 10 : target + Math.max(1, Math.round(target * 0.15));
        continue;
      }
      break;
    } else {
      if (good) break;  // 上げすぎたので、ひとつ前に戻す
      const ratio = r.prog / target;
      if (r.type === 'score') target = Math.round(Math.max(r.prog * 0.95, target * 0.75) / 10) * 10;
      else target = Math.max(2, Math.min(target - 1, Math.floor(r.prog * 1.0)));
      if (ratio < 0.6) moves += 1;
    }
  }
  // 余裕（のこり手数が手数の1割以上、最低2手）があるうちで一番むずかしいもの
  const roomy = wins.filter((w) => w.left >= Math.max(2, Math.ceil(w.moves * 0.1)));
  if (roomy.length) good = roomy.reduce((x, y) => (y.target > x.target ? y : x));
  else if (wins.length) { good = wins.reduce((x, y) => (y.target < x.target ? y : x)); good.moves += 1; }
  if (!good) good = { target, moves: moves + 2, score: 1000 };
  params[id] = { target: good.target, moves: good.moves, stars: [r50(good.score * 0.85), r50(good.score * 1.2)] };
  console.log(id, JSON.stringify(params[id]), log.join(' '));
  fs.writeFileSync(out, JSON.stringify(params, null, 1));
}
await b.close(); srv.close();
