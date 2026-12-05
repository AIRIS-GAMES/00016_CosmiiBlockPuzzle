import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), PORT=8831;
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.map':'application/json','.png':'image/png'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent((q.url??'/').split('?')[0]);
 const f=path.join(ROOT,u==='/'?'index.html':u.replace(/^\/+/,''));
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
 r.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]??'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(f).pipe(r);});
await new Promise(r=>srv.listen(PORT,'127.0.0.1',r));
const b=await puppeteer.launch({headless:true,args:['--no-sandbox']});
const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push(String(e)));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0; const ok=(l,c,d='')=>{c?(pass++,console.log('PASS  '+l)):(fail++,console.log('FAIL  '+l+'  '+d));};

await p.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'networkidle0'}); await sleep(1500);
ok('起動時に匿名サインインする', await p.evaluate(()=>!!localStorage.getItem('bugneco.session')));

console.log('\n--- タイトルの順位表示 ---');
const t = await p.evaluate(()=>document.getElementById('titleRank').textContent);
console.log('  表示:', JSON.stringify(t));
ok('今週の順位が表示される', (t??'').length>0, JSON.stringify(t));

console.log('\n--- ランキング画面 ---');
await p.click('#btnRanking'); await sleep(1800);
const rk = await p.evaluate(()=>({
  open:!document.getElementById('overlayRanking').classList.contains('hidden'),
  me:document.getElementById('rankMe').textContent,
  rows:document.querySelectorAll('.rank-row').length,
  empty:document.querySelectorAll('.rank-empty').length}));
console.log(' ', JSON.stringify(rk));
ok('ランキング画面が開く', rk.open);
ok('接続できている（読み込み中のままでない）', !(rk.me??'').includes('読み込み中'), rk.me);
await p.screenshot({path:path.join(ROOT,'tools/shots/rank-list.png')});
await p.click('#btnCloseRanking'); await sleep(300);

console.log('\n--- 名前を設定してスコア送信 ---');
await p.click('#btnPlay'); await sleep(500);
for(let i=0;i<6;i++){const h=await p.evaluate(()=>{const t=document.getElementById('tutorial');const n=document.getElementById('tutorialNext');return t&&!t.classList.contains('hidden')&&n&&!n.classList.contains('hidden');});if(!h)break;await p.click('#tutorialNext');await sleep(140);}
await p.evaluate(()=>document.getElementById('tutorial')?.classList.add('hidden'));
await p.evaluate(()=>{
  const i=document.getElementById('optPlayerName');
  i.value='テスト猫';
  i.dispatchEvent(new Event('change',{bubbles:true}));
});
ok('名前が保存される', await p.evaluate(()=>localStorage.getItem('bugneco.playerName'))==='テスト猫');

// 何手か遊んでからゲームオーバーへ
await p.evaluate(async()=>{
  const LINE=[[4,3],[4,4],[4,5]];
  const BOARD=[...LINE,[5,3],[5,4],[5,5],[6,3],[6,4],[6,5]];
  const {board}=window.game.debug();
  for(let n=0;n<3;n++){
    board.activeCells.clear(); board.occupiedCells.clear();
    for(const[r,c]of BOARD) board.activeCells.add(r*9+c);
    board.occupiedCells.set(LINE[0][0]*9+LINE[0][1],'pink');
    board.occupiedCells.set(LINE[1][0]*9+LINE[1][1],'blue');
    window.game.testPlaceAt(LINE[2][0],LINE[2][1],'dot');
    await new Promise(r=>setTimeout(r,2600));
  }
  window.game.testSetup([[4,3],[4,4],[5,3]],[[4,4],[5,3]],['dot','v2','sq']);
  await new Promise(r=>setTimeout(r,200));
  window.game.testPlaceAt(4,3,'dot');
});
await sleep(4000);
const go = await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  score:document.getElementById('finalScore').textContent,
  rank:document.getElementById('finalRank').textContent}));
console.log(' ', JSON.stringify(go));
ok('ゲームオーバー画面が出る', go.over);
ok('順位が返ってくる（送信中/—のままでない）',
   !/送信中|^—$/.test(go.rank??''), go.rank);
ok('オフライン扱いになっていない', !(go.rank??'').includes('オフライン'), go.rank);
await p.screenshot({path:path.join(ROOT,'tools/shots/rank-gameover.png')});

console.log('\n--- 送信後にランキングへ反映 ---');
await p.click('#btnToTitle'); await sleep(1500);
const after = await p.evaluate(()=>document.getElementById('titleRank').textContent);
console.log('  タイトル:', JSON.stringify(after));
ok('タイトルの順位が更新される', /位/.test(after??''), after);

console.log('\nconsole error:', errs.length?errs.slice(0,3):'なし');
ok('console error なし', errs.length===0, errs.slice(0,2).join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); srv.close(); process.exit(fail?1:0);
