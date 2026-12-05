import { launchArgs, launchBrowser } from './_launch-args.mjs';
/**
 * 「保存してホームへ」と「つづきから」の検証。
 * あわせて、盤面レイヤーが HUD / 設定パネルのクリックを奪っていないかも確認する。
 *   node tools/test-save.mjs
 */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from 'puppeteer';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), PORT=8798;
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

// 初回の名前入力はこのスイートの検証対象ではないので、
// 読み込み前に名前を入れておいて出さないようにする。
await p.evaluateOnNewDocument(() => {
  try { localStorage.setItem('bugneco.playerName', 'テスター'); } catch { /* 無視 */ }
});
await p.goto(`http://127.0.0.1:${PORT}/`,{waitUntil:'networkidle0'}); await sleep(500);
ok('起動直後は「つづきから」が出ない', await p.evaluate(()=>document.getElementById('playLabel').classList.contains('hidden')));
ok('起動直後は「はじめから」が出ない', await p.evaluate(()=>document.getElementById('btnNewGame').classList.contains('hidden')));

await p.click('#btnPlay'); await sleep(400);
for(let i=0;i<4;i++){await p.click('#tutorialNext'); await sleep(140);}
// 適当に何手か置いて進行状態を作る
await p.evaluate(async ()=>{
  const {board}=window.game.debug();
  let n=0;
  for(const k of board.activeCells){ if(n>=4)break; board.occupiedCells.set(k,'pink'); n++; }
  window.game.testPlaceAt(...(()=>{ for(const k of board.activeCells){ if(!board.occupiedCells.has(k)) return [Math.floor(k/9),k%9,'dot']; } return [0,0,'dot'];})());
});
// 演出が完全に終わってから期待値を取る
const waitIdle=async()=>{for(let i=0;i<80;i++){ if(await p.evaluate(()=>!window.game.testState().locked)) return; await sleep(80);} };
await waitIdle();
const before = await p.evaluate(()=>{
  const {board}=window.game.debug();
  return { score:Number(document.getElementById('scoreValue').textContent),
           area:board.activeCount, occupied:board.occupiedCells.size,
           tray:document.querySelectorAll('.tray-piece').length,
           active:[...board.activeCells].sort((a,b)=>a-b),
           occ:[...board.occupiedCells.entries()].sort((a,b)=>a[0]-b[0]) };
});

// プレイ中の歯車が実際にクリックできるか（盤面レイヤーがクリックを奪わないこと）
const gearHit = await p.evaluate(()=>{
  const g=document.getElementById('btnSettings'); const r=g.getBoundingClientRect();
  const top=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
  return { self: g===top || g.contains(top), top: top? top.tagName+'#'+top.id : 'none' };
});
ok('プレイ中の歯車ボタンが他のレイヤーに覆われていない', gearHit.self, JSON.stringify(gearHit));

// 設定 → 保存してホームへ
await p.click('#btnSettings'); await sleep(300);
const opened = await p.evaluate(()=>({
  open:!document.getElementById('overlaySettings').classList.contains('hidden'),
  blocked: window.game.testState().blocked,
  canDrag: window.game.testState().canDrag,
}));
ok('歯車から設定が開く', opened.open, JSON.stringify(opened));
ok('設定を開いている間はドラッグできない', opened.blocked && !opened.canDrag, JSON.stringify(opened));
const saveHit = await p.evaluate(()=>{
  const b=document.getElementById('btnSaveHome'); const r=b.getBoundingClientRect();
  const top=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
  return { self: b===top || b.contains(top), top: top? top.tagName+'#'+top.id : 'none' };
});
ok('設定パネルのボタンが他のレイヤーに覆われていない', saveHit.self, JSON.stringify(saveHit));
const hasBtn = await p.evaluate(()=>{
  const b=document.getElementById('btnSaveHome');
  return { exists:!!b, text:b?.textContent?.trim(), icon:!!b?.querySelector('svg.btn-icon') };
});
ok('設定に「保存してホームへ」がある', hasBtn.exists && hasBtn.text==='保存してホームへ', JSON.stringify(hasBtn));
ok('家アイコンが付いている', hasBtn.icon, JSON.stringify(hasBtn));
await p.screenshot({path:path.join(ROOT,'tools/shots/save-01-settings.png')});

await p.click('#btnSaveHome'); await sleep(500);
const home = await p.evaluate(()=>({
  title:!document.getElementById('titleScreen').classList.contains('hidden'),
  settings:document.getElementById('overlaySettings').classList.contains('hidden'),
  label:!document.getElementById('playLabel').classList.contains('hidden'),
  newGame:!document.getElementById('btnNewGame').classList.contains('hidden'),
  saved:window.game.testHasSavedRun(),
}));
ok('保存してホームへ でタイトルに戻る', home.title && home.settings, JSON.stringify(home));
ok('中断データが保存される', home.saved);
ok('▶ が「つづきから」表示になる', home.label);
ok('「はじめから」が出る', home.newGame);
await p.screenshot({path:path.join(ROOT,'tools/shots/save-02-title-resume.png')});

// つづきから
await p.click('#btnPlay'); await sleep(600);
const after = await p.evaluate(()=>{
  const {board}=window.game.debug();
  return { score:Number(document.getElementById('scoreValue').textContent),
           area:board.activeCount, occupied:board.occupiedCells.size,
           tray:document.querySelectorAll('.tray-piece').length,
           active:[...board.activeCells].sort((a,b)=>a-b),
           occ:[...board.occupiedCells.entries()].sort((a,b)=>a[0]-b[0]),
           tutorial:!document.getElementById('tutorial').classList.contains('hidden'),
           canDrag:window.game.testState().canDrag,
           saved:window.game.testHasSavedRun() };
});
ok('スコアが復元される', after.score===before.score, `${before.score} -> ${after.score}`);
ok('モコモコの形が完全に復元される', JSON.stringify(after.active)===JSON.stringify(before.active));
ok('置かれた猫と色が完全に復元される', JSON.stringify(after.occ)===JSON.stringify(before.occ));
ok('手持ちピースが復元される', after.tray===before.tray, `${before.tray} -> ${after.tray}`);
ok('再開時はチュートリアルが出ない', !after.tutorial);
ok('再開後すぐ操作できる', after.canDrag);
ok('再開したら中断データは消える', !after.saved);
await p.screenshot({path:path.join(ROOT,'tools/shots/save-03-resumed.png')});

// もう一度保存して、今度は「はじめから」
await p.click('#btnSettings'); await sleep(250);
await p.click('#btnSaveHome'); await sleep(500);
ok('再度保存できる', await p.evaluate(()=>window.game.testHasSavedRun()));
await p.click('#btnNewGame'); await sleep(500);
const fresh = await p.evaluate(()=>{
  const {board}=window.game.debug();
  return { saved:window.game.testHasSavedRun(), occupied:board.occupiedCells.size,
           score:Number(document.getElementById('scoreValue').textContent) };
});
ok('「はじめから」で中断データが破棄される', !fresh.saved, JSON.stringify(fresh));
ok('「はじめから」は盤面が初期化される', fresh.occupied===0 && fresh.score===0, JSON.stringify(fresh));

// ゲームオーバーで中断データが消える
await p.evaluate(async ()=>{
  window.game.testSetup([[4,3],[4,4],[5,3]],[[4,4],[5,3]],['dot','v2']);
  await new Promise(r=>setTimeout(r,150));
});
await p.click('#btnSettings'); await sleep(250); await p.click('#btnSaveHome'); await sleep(450);
await p.click('#btnPlay'); await sleep(500);
await p.evaluate(()=>window.game.testPlaceAt(4,3,'dot'));
await sleep(1400);
const goState = await p.evaluate(()=>({
  over:!document.getElementById('overlayGameOver').classList.contains('hidden'),
  saved:window.game.testHasSavedRun(),
}));
ok('ゲームオーバーになる', goState.over, JSON.stringify(goState));
ok('ゲームオーバーで中断データが破棄される', !goState.saved, JSON.stringify(goState));

// 壊れた保存データは無視して新規開始する
await p.evaluate(()=>localStorage.setItem('bugneco.savedRun','{"v":1,"active":[],"occupied":[],"queue":[]}'));
await p.reload({waitUntil:'networkidle0'}); await sleep(500);
const broken = await p.evaluate(()=>({
  label:!document.getElementById('playLabel').classList.contains('hidden'),
}));
ok('空の保存データは「つづきから」に出さない', !broken.label, JSON.stringify(broken));

ok('console error なし', errs.length===0, errs.slice(0,3).join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); srv.close(); process.exit(fail?1:0);
