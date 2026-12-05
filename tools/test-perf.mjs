import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * データバブル演出のフレームレート計測。
 * CPUを4倍遅くして低性能端末を模擬し、消去演出中のフレーム間隔を測る。
 *   node tools/test-perf.mjs
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), PORT=8811;
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.map':'application/json','.png':'image/png'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent((q.url??'/').split('?')[0]);
 const f=path.join(ROOT,u==='/'?'index.html':u.replace(/^\/+/,''));
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
 r.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]??'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(f).pipe(r);});
await new Promise(r=>srv.listen(PORT,'127.0.0.1',r));
const b=await launchBrowser(puppeteer, {headless:true,args:launchArgs});
const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// 初回の名前入力はこのスイートの検証対象ではないので、
// 読み込み前に名前を入れておいて出さないようにする。
await p.evaluateOnNewDocument(() => {
  try { localStorage.setItem('bugneco.playerName', 'テスター'); } catch { /* 無視 */ }
});
await p.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'networkidle0'}); await sleep(500);
await p.click('#btnPlay'); await sleep(400);
for(let i=0;i<5;i++){const h=await p.evaluate(()=>!document.getElementById('tutorial').classList.contains('hidden')&&!document.getElementById('tutorialNext').classList.contains('hidden'));if(!h)break;await p.click('#tutorialNext');await sleep(140);}
await p.evaluate(()=>document.getElementById('tutorial')?.classList.add('hidden'));
// CPUを4倍遅くして低性能端末を模擬
const client = await p.target().createCDPSession();
await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const LINE=[[4,3],[4,4],[4,5]];
const BOARD=[...LINE,[5,3],[5,4],[5,5],[6,3],[6,4],[6,5]];
const clear=async()=>p.evaluate((board,line)=>{const{board:bd}=window.game.debug();
 bd.activeCells.clear();bd.occupiedCells.clear();
 for(const[r,c]of board)bd.activeCells.add(r*9+c);
 bd.occupiedCells.set(line[0][0]*9+line[0][1],'pink');
 bd.occupiedCells.set(line[1][0]*9+line[1][1],'blue');
 window.game.testPlaceAt(line[2][0],line[2][1],'dot');},BOARD,LINE);
// コンボ4まで上げてから計測
for(let i=0;i<3;i++){await clear(); await sleep(2400);}
const measure = async (label, action)=>{
  await p.evaluate(()=>{window.__f=[];const loop=t=>{window.__f.push(t);if(window.__f.length<160)requestAnimationFrame(loop);};requestAnimationFrame(loop);});
  await action();
  await sleep(2600);
  const r = await p.evaluate(()=>{
    const f=window.__f; const d=[];
    for(let i=1;i<f.length;i++) d.push(f[i]-f[i-1]);
    d.sort((a,b)=>a-b);
    const pct=q=>d[Math.floor(d.length*q)]??0;
    return {frames:d.length, median:+pct(.5).toFixed(1), p95:+pct(.95).toFixed(1), max:+d[d.length-1].toFixed(1),
            over33:d.filter(x=>x>33).length};
  });
  console.log(('  '+label).padEnd(34), JSON.stringify(r));
  results.push(r);
  return r;
};
const results = [];
console.log('CPU 4倍スロットリング下のフレーム間隔(ms)');
await measure('基準: 何もしていないとき', async()=>{});
for (let i=1;i<=4;i++) await measure(`ライン消去 ${i}回目`, async()=>{ await clear(); });
const r = await p.evaluate(()=>{
  const f=window.__f; const d=[];
  for(let i=1;i<f.length;i++) d.push(f[i]-f[i-1]);
  d.sort((a,b)=>a-b);
  const pct=q=>d[Math.floor(d.length*q)]??0;
  return {frames:d.length, median:+pct(.5).toFixed(1), p95:+pct(.95).toFixed(1), max:+d[d.length-1].toFixed(1),
          over16:d.filter(x=>x>16.7).length, over33:d.filter(x=>x>33).length,
          peak:window.game.testBubbleCount()};
});

console.log('');
const base = results[0];
const bursts = results.slice(1);
const worstMedian = Math.max(...bursts.map(r=>r.median));
const avgOver33 = bursts.reduce((a,r)=>a+r.over33,0)/bursts.length;
let pass=0, fail=0;
const ok=(l,c,d='')=>{ c?(pass++,console.log('PASS  '+l)):(fail++,console.log('FAIL  '+l+'  '+d)); };
ok('基準(無演出)で60fpsが出ている', base.median <= 17.5, `median=${base.median}`);
ok('演出中も中央値60fpsを維持する', worstMedian <= 18, `worst median=${worstMedian}`);
ok('大きなコマ落ちが1割未満', avgOver33 / 155 < 0.1, `33ms超 平均${avgOver33.toFixed(1)}/155フレーム`);
ok('粒子は演出後に残らない', await p.evaluate(()=>window.game.testBubbleCount()) === 0);
console.log(`
===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); srv.close(); process.exit(fail?1:0);

await b.close(); srv.close();
