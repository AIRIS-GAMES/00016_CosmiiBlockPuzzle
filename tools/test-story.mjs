import { launchArgs, launchBrowser } from './_launch-args.mjs';
import puppeteer from 'puppeteer';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT=path.resolve('.');
// 使い方: RANK_OFFLINE=1 node tools/test-story.mjs （/tmp/s*.png に画面も残す）
const T={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.woff2':'font/woff2','.mp3':'audio/mpeg'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=path.join(ROOT,u==='/'?'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0);
await new Promise(r=>srv.on('listening',r));
const b=await launchBrowser(puppeteer,{headless:true,args:launchArgs}); const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('bugneco.playerName','t');localStorage.setItem('bugneco.tutorialDone','1')});
await p.goto(`http://127.0.0.1:${srv.address().port}/`,{waitUntil:'networkidle0'}); await new Promise(r=>setTimeout(r,1000));
const sl=(ms)=>new Promise(r=>setTimeout(r,ms));
await p.click('#btnStory'); await sl(600);
await p.click('#overlayTalk .talk-box'); await sl(300);
await p.screenshot({path:'/tmp/s1-talk.png'});
for(let i=0;i<2;i++){ await p.click('#overlayTalk .talk-box'); await sl(150);} 
await p.click('#btnTalkSkip'); await sl(500);
await p.screenshot({path:'/tmp/s2-map.png'});
await p.click('.stage-node[data-stage="c1-1"]'); await sl(400);
await p.screenshot({path:'/tmp/s3-panel.png'});
await p.click('#btnStageStart'); await sl(1200);
await p.screenshot({path:'/tmp/s4-game.png'});
// win
await p.evaluate(()=>{const g=window.game; g.score=2000; g.checkStageEnd();}); await sl(2400);
await p.screenshot({path:'/tmp/s5-clear.png'});
const st=await p.evaluate(()=>localStorage.getItem('bugneco.story'));
await p.click('#btnClearNext'); await sl(800);
await p.click('#btnStageStart'); await sl(1200);
await p.evaluate(()=>localStorage.setItem('bugneco.coins','100'));
await p.evaluate(()=>{const g=window.game; g.stage.movesLeft=0; g.checkStageEnd();}); await sl(1300);
await p.screenshot({path:'/tmp/s6-fail.png'});
const res=[];
const ok=(n,c,d='')=>{res.push(c);console.log((c?'PASS ':'FAIL ')+n+(c?'':' '+d));};
ok('クリアで★と最高点が保存される', /"c1-1":3/.test(st), st);
const fail=await p.evaluate(()=>({vis:!document.getElementById('overlayStageFail').classList.contains('hidden'), cont:!document.getElementById('btnFailContinue').classList.contains('hidden')}));
ok('手数ぎれでしっぱい画面', fail.vis && fail.cont, JSON.stringify(fail));
await p.click('#btnFailContinue'); await sl(300);
const cont=await p.evaluate(()=>({moves:window.game.stage.movesLeft, over:window.game.over, coins:localStorage.getItem('bugneco.coins')}));
ok('コインで5手つづけられる', cont.moves===5 && !cont.over && cont.coins==='70', JSON.stringify(cont));
const cells=await p.evaluate(()=>{const d=window.game.testStageDef('c1-2');const sh=d.shape.join('');return {a:window.game.board.activeCells.size,o:window.game.board.occupiedCells.size,wantA:sh.replace(/\./g,'').length,wantO:sh.replace(/[.o]/g,'').length};});
ok('ステージ2は小さい盤面から始まる（決まりどおりのマスと、置いてある Cosmii）', cells.a<=21 && cells.a>=cells.wantA && cells.o<=cells.wantO, JSON.stringify(cells));
// 色の目標：消したキャラを数える
await p.evaluate(()=>{window.game.startStage('c1-3');});
await sl(500);
await p.evaluate(()=>{window.game.stageOnCleared(['green','green','pink'],1);});
const prog=await p.evaluate(()=>window.game.stageProgress());
ok('色の目標は、その色だけ数える', prog===2, String(prog));
// 全50ステージ：あるか・盤面がはみ出さないか・はじめから列がそろっていないか
const all=await p.evaluate(async()=>{
  const g=window.game; const bad=[]; let n=0;
  for(const c of ['c1','c2','c3','c4','c5']) for(let i=1;i<=10;i++){
    const id=`${c}-${i}`; const d=g.testStageDef(id);
    if(!d){bad.push(id+':なし');continue;} n++;
    g.startStage(id); await new Promise(z=>setTimeout(z,30));
    const L=g.board.completedLines(new Set());
    if(L.rows.length+L.cols.length>0) bad.push(id+':そろってる');
    if(g.board.activeCells.size!==d.shape.join('').replace(/\./g,'').length) bad.push(id+':はみ出し');
    if(!g.hasPlayableMove()) bad.push(id+':置けない');
  }
  return {n,bad};
});
ok('全50ステージが遊べる形', all.n===50 && all.bad.length===0, JSON.stringify(all));
// 能力は少しずつ使えるようになる
const lock=await p.evaluate(async()=>{
  const g=window.game; const out={};
  for(const id of ['c1-1','c2-1','c5-1']){ g.startStage(id); await new Promise(z=>setTimeout(z,30));
    out[id]=[...document.querySelectorAll('#skillBar .skill-btn')].filter(b=>!b.classList.contains('is-locked')).map(b=>b.dataset.color).sort().join(','); }
  g.startStage('c1-1'); await new Promise(z=>setTimeout(z,30));
  g.feedSkillGauges(['blue','blue','green']);
  out.gauge=g.testSkills().gauges;
  return out;
});
ok('1編はフタバだけ／2編でジトメ／5編でぜんぶ', lock['c1-1']==='green' && lock['c2-1']==='blue,green' && lock['c5-1']==='blue,green,pink,purpule,red', JSON.stringify(lock));
ok('まだの能力はゲージがたまらない', lock.gauge.blue===0 && lock.gauge.green===1, JSON.stringify(lock.gauge));
ok('ページのエラーなし', errs.length===0, errs.join(' / '));
console.log(`===== ${res.filter(Boolean).length} PASS / ${res.filter(x=>!x).length} FAIL =====`);
await b.close(); srv.close();
