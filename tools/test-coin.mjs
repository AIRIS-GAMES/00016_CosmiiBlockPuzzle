import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * コイン制と復活の検証。
 *   node tools/test-coin.mjs
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), PORT=8813;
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

// 詰みやすい盤面（市松）でゲームオーバーへ持っていく
const dieNow = ()=>p.evaluate(async()=>{
  const active=[],occ=[];
  for(let r=4;r<8;r++)for(let c=3;c<7;c++){active.push([r,c]); if((r+c)%2===1)occ.push([r,c]);}
  window.game.testSetShuffleItems(0); // シャッフルで救われないようにしておく
  window.game.testSetup(active,occ,['dot','v2','sq']);
  await new Promise(z=>setTimeout(z,200));
  window.game.testPlaceAt(4,4,'dot');
});

console.log('=== 1. コインが貯まる ===');
await p.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'networkidle0'}); await sleep(700);
await p.evaluate(()=>localStorage.setItem('bugneco.coins','0'));
await p.reload({waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(600);
let hud = await p.evaluate(()=>document.getElementById('coinCount').textContent);
ok('HUDにコイン残高が出る', hud==='0', hud);
await dieNow(); await sleep(3800);
let st = await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  coins:localStorage.getItem('bugneco.coins'),
  gained:document.getElementById('finalCoins').textContent,
  label:document.getElementById('btnReviveLabel').textContent,
  disabled:document.getElementById('btnRevive').disabled}));
console.log(' ', JSON.stringify(st));
ok('ゲームオーバーでコインがもらえる', Number(st.coins)>=1, st.coins);
ok('もらった枚数が表示される', /^\+\d+$/.test(st.gained??''), st.gained);
ok('残高不足なら復活できない', st.disabled===true && st.label==='コインが足りない', JSON.stringify(st));
await p.screenshot({path:path.join(ROOT,'tools/shots/coin-poor.png')});

console.log('\n=== 2. コインがあれば復活できる ===');
await p.evaluate(()=>localStorage.setItem('bugneco.coins','120'));
await p.reload({waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(600);
await dieNow(); await sleep(3800);
st = await p.evaluate(()=>({
  label:document.getElementById('btnReviveLabel').textContent,
  disabled:document.getElementById('btnRevive').disabled,
  cost:document.getElementById('reviveCost').textContent}));
console.log(' ', JSON.stringify(st));
ok('復活ボタンが押せる', st.disabled===false && st.label==='コインで復活', JSON.stringify(st));
ok('必要枚数が出る', st.cost==='50', st.cost);
await p.screenshot({path:path.join(ROOT,'tools/shots/coin-revive.png')});

const before = await p.evaluate(()=>({
  coins:Number(localStorage.getItem('bugneco.coins')),
  score:Number(document.getElementById('scoreValue').textContent),
  area:window.game.debug().board.activeCount}));
await p.click('#btnRevive'); await sleep(1200);
const after = await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  coins:Number(localStorage.getItem('bugneco.coins')),
  hudCoins:document.getElementById('coinCount').textContent,
  score:Number(document.getElementById('scoreValue').textContent),
  area:window.game.debug().board.activeCount,
  tiles:window.game.debug().board.occupiedCells.size,
  canDrag:window.game.testState().canDrag,
  tray:document.querySelectorAll('.tray-piece').length,
  dead:document.getElementById('tray').classList.contains('is-dead')}));
console.log(' before', JSON.stringify(before), '\n  after', JSON.stringify(after));
ok('結果画面が閉じる', !after.over);
ok('コインが50枚減る', after.coins===before.coins-50, `${before.coins} -> ${after.coins}`);
ok('HUDの残高も更新される', after.hudCoins===String(after.coins), after.hudCoins);
ok('スコアは引き継がれる', after.score===before.score, `${before.score} -> ${after.score}`);
ok('エリアの広さは維持される', after.area===before.area, `${before.area} -> ${after.area}`);
ok('盤面の猫が消えて置ける状態になる', after.tiles===0, String(after.tiles));
ok('灰色表示が解除される', after.dead===false);
ok('手持ちが補充される', after.tray===3, String(after.tray));
ok('操作を再開できる', after.canDrag===true);

console.log('\n=== 3. 復活は1プレイに1回だけ ===');
await dieNow(); await sleep(3800);
st = await p.evaluate(()=>({
  label:document.getElementById('btnReviveLabel').textContent,
  disabled:document.getElementById('btnRevive').disabled,
  coins:Number(localStorage.getItem('bugneco.coins'))}));
console.log(' ', JSON.stringify(st));
ok('2回目は復活できない', st.disabled===true && st.label==='復活は1回まで', JSON.stringify(st));
ok('残高は足りているのに使えない', st.coins>=50, String(st.coins));

console.log('\n=== 4. もういちど で復活権が戻る ===');
await p.click('#btnRetry'); await sleep(800);
await dieNow(); await sleep(3800);
st = await p.evaluate(()=>({
  label:document.getElementById('btnReviveLabel').textContent,
  disabled:document.getElementById('btnRevive').disabled}));
ok('新しいプレイでは再び復活できる', st.disabled===false, JSON.stringify(st));

console.log('\nconsole error:', errs.length?errs.slice(0,3):'なし');
console.log('=== 5. 中断して再開したプレイでもコインはもらえる ===');
await p.evaluate(()=>localStorage.clear());
await p.evaluate(()=>{
  localStorage.setItem('bugneco.playerName','テスター');
  localStorage.setItem('bugneco.tutorialDone','1');
  localStorage.setItem('bugneco.coins','0');
});
await p.reload({waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(600);
// 何手か置いて進行状態を作る
await p.evaluate(async()=>{
  const {board}=window.game.debug();
  let n=0;
  for(const k of board.activeCells){ if(n>=4)break; board.occupiedCells.set(k,'pink'); n++; }
  for(const k of board.activeCells){ if(!board.occupiedCells.has(k)){ window.game.testPlaceAt(Math.floor(k/9),k%9,'dot'); break; } }
});
for(let i=0;i<80;i++){ if(await p.evaluate(()=>!window.game.testState().locked)) break; await sleep(80); }
await p.click('#btnSettings'); await sleep(300);
await p.click('#btnSaveHome'); await sleep(700);
ok('中断データが保存される', await p.evaluate(()=>!!localStorage.getItem('bugneco.savedRun')));
await p.reload({waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(800);
const scoreAfter = await p.evaluate(()=>Number(document.getElementById('scoreValue').textContent));
await dieNow(); await sleep(3800);
const paid = await p.evaluate(()=>({
  coins:Number(localStorage.getItem('bugneco.coins')),
  gained:document.getElementById('finalCoins').textContent}));
console.log(' 再開時スコア', scoreAfter, JSON.stringify(paid));
ok('再開したプレイでもコインがもらえる（0枚にならない）',
   paid.coins >= 1 && paid.coins >= Math.floor(scoreAfter/100),
   'score=' + scoreAfter + ' coins=' + paid.coins);

ok('console error なし', errs.length===0, errs.slice(0,2).join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); srv.close(); process.exit(fail?1:0);
