import puppeteer from 'puppeteer';
const b=await puppeteer.launch({headless:true,args:['--no-sandbox']});
const p=await b.newPage(); await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); p.on('pageerror',e=>errs.push(String(e)));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0; const ok=(l,c,d='')=>{c?(pass++,console.log('PASS  '+l)):(fail++,console.log('FAIL  '+l+'  '+d));};

await p.goto('http://127.0.0.1:8765/',{waitUntil:'networkidle0'}); await sleep(700);
await p.evaluate(()=>{localStorage.setItem('bugneco.playerName','t');localStorage.setItem('bugneco.tutorialDone','1');});
await p.reload({waitUntil:'networkidle0'}); await sleep(700);
await p.click('#btnPlay'); await sleep(700);

console.log('=== 1. タイルの大きさ ===');
const size = await p.evaluate(()=>{
  const imgs=[...document.querySelectorAll('.tray-piece img')];
  const w=imgs.map(i=>Math.round(i.getBoundingClientRect().width));
  const slots=[...document.querySelectorAll('.tray-slot')].map(s=>{
    const r=s.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height)};
  });
  return {tileWidths:w, slots};
});
console.log(' ', JSON.stringify(size));
ok('タイルが1辺40px以上ある', Math.min(...size.tileWidths)>=40, String(size.tileWidths));
ok('スロットの当たり判定が44px以上', size.slots.every(s=>s.w>=44&&s.h>=44), JSON.stringify(size.slots));

console.log('\n=== 2. スロットのどこを触っても掴める ===');
const grab = await p.evaluate(async()=>{
  const res=[];
  const slot=document.querySelector('.tray-slot[data-slot="0"]');
  const r=slot.getBoundingClientRect();
  // スロットの四隅と中央を試す（ピースの外形からは外れる位置を含む）
  const pts=[['中央',r.left+r.width/2,r.top+r.height/2],
             ['左上',r.left+6,r.top+6],
             ['右下',r.right-6,r.bottom-6],
             ['左下',r.left+6,r.bottom-6]];
  for(const [name,x,y] of pts){
    const base={bubbles:true,cancelable:true,pointerId:1,pointerType:'touch',isPrimary:true};
    const el=document.elementFromPoint(x,y);
    el.dispatchEvent(new PointerEvent('pointerdown',{...base,clientX:x,clientY:y}));
    await new Promise(z=>setTimeout(z,40));
    const got=document.querySelectorAll('.drag-piece').length>0;
    window.dispatchEvent(new PointerEvent('pointerup',base));
    await new Promise(z=>setTimeout(z,120));
    res.push({name,got});
  }
  return res;
});
console.log(' ', JSON.stringify(grab));
ok('スロット内のどこを触っても掴める', grab.every(g=>g.got), JSON.stringify(grab));

console.log('\n=== 3. ゴーストと実際の配置が一致する ===');
const place = await p.evaluate(async()=>{
  const {board}=window.game.debug();
  const active=[];
  for(let r=3;r<8;r++)for(let c=2;c<7;c++)active.push([r,c]);
  window.game.testSetup(active,[],['dot','v2','sq']);
  await new Promise(z=>setTimeout(z,300));

  const inner=document.getElementById('boardInner');
  const rect=inner.getBoundingClientRect();
  const unit=rect.width/9;
  const targetRow=5, targetCol=4;

  const slot=document.querySelector('.tray-slot[data-slot="0"]');
  const sr=slot.getBoundingClientRect();
  const base={bubbles:true,cancelable:true,pointerId:1,pointerType:'touch',isPrimary:true};
  slot.dispatchEvent(new PointerEvent('pointerdown',{...base,clientX:sr.left+sr.width/2,clientY:sr.top+sr.height/2}));
  await new Promise(z=>setTimeout(z,50));
  const dp=document.querySelector('.drag-piece');
  const ox=dp.offsetWidth/2, oy=dp.offsetHeight+unit*0.55;
  const x=rect.left+targetCol*unit+ox, y=rect.top+targetRow*unit+oy;
  window.dispatchEvent(new PointerEvent('pointermove',{...base,clientX:x,clientY:y}));
  await new Promise(z=>setTimeout(z,80));
  const ghost=document.querySelector('.ghost');
  const gr=ghost?ghost.getBoundingClientRect():null;
  const ghostCol=gr?Math.round((gr.left+gr.width/2-rect.left)/unit-0.5):null;
  const ghostRow=gr?Math.round((gr.top+gr.height/2-rect.top)/unit-0.5):null;
  window.dispatchEvent(new PointerEvent('pointerup',base));
  await new Promise(z=>setTimeout(z,700));
  const placed=[...board.occupiedCells.keys()].map(k=>[Math.floor(k/9),k%9]);
  return {targetRow,targetCol,ghostRow,ghostCol,placed};
});
console.log(' ', JSON.stringify(place));
ok('ゴーストが狙ったマスに出る',
   place.ghostRow===place.targetRow && place.ghostCol===place.targetCol, JSON.stringify(place));
ok('実際に置かれたマスがゴーストと一致する',
   place.placed.length===1 && place.placed[0][0]===place.targetRow && place.placed[0][1]===place.targetCol,
   JSON.stringify(place.placed));

await p.screenshot({path:path.join(ROOT,'tools/shots/tap-tray.png')});
console.log('\nconsole error:', errs.length?errs.slice(0,3):'なし');
ok('console error なし', errs.length===0, errs.slice(0,2).join(' | '));
console.log(`\n===== ${pass} PASS / ${fail} FAIL =====`);
await b.close(); process.exit(fail?1:0);
