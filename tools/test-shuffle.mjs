import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * シャッフル機能の検証。
 *   node tools/test-shuffle.mjs
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), PORT=8815;
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.map':'application/json','.png':'image/png'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent((q.url??'/').split('?')[0]);
 const f=path.join(ROOT,u==='/'?'index.html':u.replace(/^\/+/,''));
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
 r.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]??'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(f).pipe(r);});
await new Promise(r=>srv.listen(PORT,'127.0.0.1',r));
const b=await launchBrowser(puppeteer, {headless:true,args:launchArgs});
const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push(String(e)));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0; const ok=(l,c,d='')=>{c?(pass++,console.log('PASS  '+l)):(fail++,console.log('FAIL  '+l+'  '+d));};
await p.evaluateOnNewDocument(()=>{try{
  localStorage.setItem('bugneco.playerName','テスター');
  localStorage.setItem('bugneco.tutorialDone','1');
}catch{}});

// トレイの中身を文字列化して比較する
const sig=()=>p.evaluate(()=>[...document.querySelectorAll('.tray-piece')]
  .map(e=>e.outerHTML.replace(/animation-delay:[^;"]*;?/g,'')).join(' // '));
const btn=()=>p.evaluate(()=>{
  const e=document.getElementById('btnShuffle');
  return {disabled:e.disabled, urgent:e.classList.contains('is-urgent'),
          count:document.getElementById('shuffleCount').textContent};
});
// 市松模様で埋めて「1マスすら置けない」以外の詰みを作る
const jam=()=>p.evaluate(async()=>{
  const active=[],occ=[];
  for(let r=4;r<8;r++)for(let c=3;c<7;c++){active.push([r,c]); if((r+c)%2===1)occ.push([r,c]);}
  window.game.testSetup(active,occ,['dot','v2','sq']);
  await new Promise(z=>setTimeout(z,200));
  window.game.testPlaceAt(4,4,'dot');
});

await p.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(700);

console.log('=== 1. 通常時のシャッフル ===');
let st=await btn();
ok('最初は1回ぶん持っている', st.count==='1' && st.disabled===false, JSON.stringify(st));
const before=await sig();
await p.click('#btnShuffle'); await sleep(600);
const after=await sig();
st=await btn();
ok('待機タイルが引き直される', before!==after);
ok('残数が減る', st.count==='0', st.count);
ok('使い切ると押せなくなる', st.disabled===true, JSON.stringify(st));
ok('通常時は強調されない', st.urgent===false, JSON.stringify(st));

console.log('\n=== 2. 詰んだらシャッフルを使わせてから終わる ===');
await p.click('#btnSettings'); await sleep(250);
await p.click('#btnRestart'); await sleep(800);
await jam(); await sleep(3800);
st=await btn();
const state=await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  dead:document.getElementById('tray').classList.contains('is-dead')}));
console.log(' ', JSON.stringify(st), JSON.stringify(state));
ok('置けなくなってもすぐ終わらない', state.over===false, JSON.stringify(state));
ok('その場でシャッフルが押せる', st.disabled===false, JSON.stringify(st));
ok('シャッフルが強調される', st.urgent===true, JSON.stringify(st));
ok('待機タイルはまだ灰色にならない', state.dead===false);
await p.screenshot({path:path.join(ROOT,'tools/shots/shuffle-pinch.png')});

const jammed=await sig();
await p.click('#btnShuffle'); await sleep(900);
st=await btn();
const revived=await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  canDrag:window.game.testState().canDrag,
  playable:window.game.testCanPlaceAny? window.game.testCanPlaceAny() : null}));
console.log(' ', JSON.stringify(st), JSON.stringify(revived));
ok('シャッフルでゲームが続く', revived.over===false, JSON.stringify(revived));
ok('引き直しでタイルが変わる', (await sig())!==jammed);
ok('操作を再開できる', revived.canDrag===true, JSON.stringify(revived));
ok('残数が0になる', st.count==='0', st.count);
ok('強調が消える', st.urgent===false, JSON.stringify(st));

console.log('\n=== 3. シャッフルを使い切って詰んだら終わる ===');
await jam(); await sleep(4200);
const end=await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  dead:document.getElementById('tray').classList.contains('is-dead'),
  disabled:document.getElementById('btnShuffle').disabled}));
console.log(' ', JSON.stringify(end));
ok('残数0で詰んだらゲームオーバー', end.over===true, JSON.stringify(end));
ok('待機タイルが灰色になる', end.dead===true);
ok('シャッフルは押せない', end.disabled===true);

ok('console error なし', errs.length===0, errs.slice(0,2).join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); srv.close(); process.exit(fail?1:0);
