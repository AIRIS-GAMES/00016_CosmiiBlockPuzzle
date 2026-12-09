// 使い方: RANK_OFFLINE=1 node tools/story/compare-skills.mjs c1-6 c2-10 ...（ステージ）／ endless 5（エンドレス5回）
// 能力ありのAIで遊ばせ、能力なしと比べる
import { launchArgs, launchBrowser } from '../_launch-args.mjs';
import puppeteer from 'puppeteer';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT=path.resolve('.');
const T={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml'};
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);const f=path.join(ROOT,u==='/'?'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0);
await new Promise(r=>srv.on('listening',r));
const b=await launchBrowser(puppeteer,{headless:true,args:launchArgs}); const p=await b.newPage(); await p.setViewport({width:390,height:844});
p.on('pageerror',e=>console.log('PAGE ERROR',e.message)); p.on('console',m=>{if(m.type()==='error'&&!/supabase|Failed to load/.test(m.text()))console.log('CONSOLE',m.text())});
await p.evaluateOnNewDocument(()=>{localStorage.setItem('bugneco.playerName','t');localStorage.setItem('bugneco.tutorialDone','1')});
await p.goto(`http://127.0.0.1:${srv.address().port}/`,{waitUntil:'networkidle0'});
await p.evaluate(()=>window.game.testSpeed(0.02));
const play=(id,useSkills)=>p.evaluate(async(id,useSkills)=>{
  const g=window.game, W=9; const sl=(ms)=>new Promise(z=>setTimeout(z,ms));
  const idle=async()=>{for(let t=0;t<400&&g.locked&&!g.pinch&&!g.over;t++) await sl(10);};
  g.startStage(id); await sl(50);
  const goal=g.testStageDef(id).goal; let uses=0;
  const trySkills=async(stuck)=>{
    if(!useSkills) return false;
    for(const c of ['green','pink','red','blue','purpule']){
      if(!g.skillUnlocked(c)||g.gauges[c]<10||g.over) continue;
      if(c==='pink'&&(g.heartPending||stuck)) continue;
      if(c==='purpule'&&!stuck) continue;
      let at=null;
      if(c==='red'||c==='blue'){
        let best=-1;
        for(const k of g.board.activeCells){const r=Math.floor(k/W),cc=k%W;let n=0;
          for(const [kk,col] of g.board.occupiedCells){const rr=Math.floor(kk/W),c2=kk%W;
            const hit=c==='red'?Math.abs(rr-r)<=1&&Math.abs(c2-cc)<=1:(rr===r||c2===cc);
            if(hit) n+= (goal.type==='color'&&col===goal.color)?3:1;}
          if(n>best){best=n;at={row:r,col:cc};}}
        if(best<4&&!stuck) continue;
      }
      await g.runSkill(c,at); uses++; await idle(); return true;
    }
    return false;
  };
  for(let guard=0;guard<90;guard++){
    await idle(); if(g.over) break;
    if(g.pinch){ if(await trySkills(true)) continue; if(g.shuffleItems>0){g.useShuffleItem();await sl(40);continue;} break; }
    await trySkills(false); if(g.over) break; await idle(); if(g.pinch) continue;
    let best=null;
    g.queue.forEach((piece,slot)=>{ if(!piece) return;
      for(let row=0;row<12;row++) for(let col=0;col<9;col++){
        if(!g.board.canPlace(piece.shape,row,col)) continue;
        const fill=new Set(piece.shape.cells.map(([dr,dc])=>(row+dr)*W+col+dc));
        const L=g.board.completedLines(fill); let s=(L.rows.length+L.cols.length)*1000;
        if(goal.type==='color') for(const k of L.cells){const c=g.board.occupiedCells.get(k)??(fill.has(k)?piece.color:null); if(c===goal.color) s+=60;}
        for(let rr=0;rr<12;rr++){let n=0,f=0;for(let cc=0;cc<9;cc++){const k=rr*W+cc;if(g.board.activeCells.has(k)){n++;if(g.board.occupiedCells.has(k)||fill.has(k))f++;}} if(n>=3) s+=(f/n)**3*40;}
        for(let cc=0;cc<9;cc++){let n=0,f=0;for(let rr=0;rr<12;rr++){const k=rr*W+cc;if(g.board.activeCells.has(k)){n++;if(g.board.occupiedCells.has(k)||fill.has(k))f++;}} if(n>=3) s+=(f/n)**3*40;}
        s-=piece.shape.size*2; if(!best||s>best.s) best={s,slot,piece,row,col};
      }});
    if(!best) break;
    await g.resolveTurn(best.slot,best.piece,best.row,best.col);
  }
  for(let t=0;t<300&&!document.querySelector('#overlayStageClear:not(.hidden),#overlayStageFail:not(.hidden)');t++) await sl(20);
  const cleared=!document.getElementById('overlayStageClear').classList.contains('hidden');
  const res={cleared,prog:(goal.type==='area'?g.board.activeCells.size:g.stage?.progress??0),left:g.stage?.movesLeft??0,moves:g.testStageDef(id).moves,score:g.score,uses};
  for(const o of ['overlayStageClear','overlayStageFail','overlayTalk']) document.getElementById(o).classList.add('hidden');
  return res;
},id,useSkills);
if(process.argv[2]==='endless'){
  const run=(useSkills)=>p.evaluate(async(useSkills)=>{
    const g=window.game, W=9; const sl=(ms)=>new Promise(z=>setTimeout(z,ms));
    const idle=async()=>{for(let t=0;t<400&&g.locked&&!g.pinch&&!g.over;t++) await sl(10);};
    document.getElementById('overlayGameOver').classList.add('hidden');
    g.onNewGame(); await sl(80); g.revivedThisRun=true; let uses=0, turns=0;
    for(let guard=0;guard<(window.__maxT||400);guard++){
      await idle(); if(g.over) break;
      if(useSkills){ for(const c of ['green','pink','red','blue','purpule']){ if(g.gauges[c]<g.gaugeNeed[c]) continue;
        if(c==='purpule'&&!g.pinch) continue; if(c==='pink'&&(g.heartPending||g.pinch)) continue;
        let at=null; if(c==='red'||c==='blue'){let best=-1;for(const k of g.board.activeCells){const r=Math.floor(k/W),cc=k%W;let n=0;for(const kk of g.board.occupiedCells.keys()){const rr=Math.floor(kk/W),c2=kk%W;if(c==='red'?Math.abs(rr-r)<=1&&Math.abs(c2-cc)<=1:(rr===r||c2===cc))n++;}if(n>best){best=n;at={row:r,col:cc};}} if(best<5&&!g.pinch) continue;}
        await g.runSkill(c,at); uses++; await idle(); break; } }
      if(g.over) break;
      if(g.pinch){ if(g.shuffleItems>0){g.useShuffleItem();await sl(40);continue;} break; }
      let best=null;
      g.queue.forEach((piece,slot)=>{ if(!piece) return;
        for(let row=0;row<12;row++) for(let col=0;col<9;col++){
          if(!g.board.canPlace(piece.shape,row,col)) continue;
          const fill=new Set(piece.shape.cells.map(([dr,dc])=>(row+dr)*W+col+dc));
          const L=g.board.completedLines(fill); let s=(L.rows.length+L.cols.length)*1000;
          for(let rr=0;rr<12;rr++){let n=0,f=0;for(let cc=0;cc<9;cc++){const k=rr*W+cc;if(g.board.activeCells.has(k)){n++;if(g.board.occupiedCells.has(k)||fill.has(k))f++;}} if(n>=3) s+=(f/n)**3*40;}
          for(let cc=0;cc<9;cc++){let n=0,f=0;for(let rr=0;rr<12;rr++){const k=rr*W+cc;if(g.board.activeCells.has(k)){n++;if(g.board.occupiedCells.has(k)||fill.has(k))f++;}} if(n>=3) s+=(f/n)**3*40;}
          s-=piece.shape.size*2; if(!best||s>best.s) best={s,slot,piece,row,col};
        }});
      if(!best) break;
      await g.resolveTurn(best.slot,best.piece,best.row,best.col); turns++;
    }
    await sl(200); return {score:g.score,turns,uses,area:g.board.activeCells.size,nodes:document.getElementsByTagName('*').length,heap:Math.round((performance.memory?.usedJSHeapSize||0)/1e6)};
  },useSkills);
  const N=Number(process.argv[3]||4);
  await p.evaluate((m)=>{window.__maxT=m;}, Number(process.env.MAXT||400));
  for(const u of (process.env.ONLY_NONE?[false]:[false,true])){ const rs=[]; for(let i=0;i<N;i++) rs.push(await run(u));
    const avg=(k)=>Math.round(rs.reduce((a,r)=>a+r[k],0)/rs.length);
    console.log(u?'能力あり':'能力なし', '平均', avg('score'),'点', avg('turns'),'手', '能力', avg('uses'),'回', JSON.stringify(rs.map(r=>[r.score,r.turns,r.area])));}
  await b.close(); srv.close(); process.exit(0);
}
for(const id of process.argv.slice(2)){
  const a=await play(id,false);
  if(process.env.ONLY_NONE){ console.log(id.padEnd(6), `なし: ${a.cleared?'○':'×'} 残${a.left}/${a.moves} ${a.score}点 進み${a.prog}`); continue; }
  const s=await play(id,true);
  console.log(id.padEnd(6), `なし: ${a.cleared?'○':'×'} 残${a.left}/${a.moves} ${a.score}点`, ` あり: ${s.cleared?'○':'×'} 残${s.left}/${s.moves} ${s.score}点 能力${s.uses}回`);
}
await b.close(); srv.close();
