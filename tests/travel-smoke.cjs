const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root='http://127.0.0.1:8765/';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch();
 const report=[];
 fs.mkdirSync('test-results',{recursive:true});
 try {
  for (const width of [360,390,768,1440]) {
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
   await ctx.route('**/*',r=>{
    const url=r.request().url();
    if(url.startsWith(root)||url.startsWith('data:')||r.request().resourceType()==='image')return r.continue();
    if(['fetch','xhr'].includes(r.request().resourceType()))return r.fulfill({status:503,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});
    return r.abort();
   });
   const page=await ctx.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(root,{waitUntil:'domcontentloaded',timeout:45000});
   await page.waitForTimeout(1000);
   // Test only the checked-out local fixture; no production authentication or secrets are used.
   await page.evaluate(()=>{if(location.hostname!=='127.0.0.1')throw Error('Local fixture only');document.documentElement.classList.remove('bali-locked');});
   const views=[];
   for (const view of ['home','route','budget','prep','practical']) {
    await page.locator('#ux27Nav [data-to="'+view+'"]').evaluate(el=>el.click());
    await page.waitForTimeout(150);
    const state=await page.evaluate(()=>{
     const app=document.getElementById('bali-vip-app');
     return {view:app.dataset.vipView,title:document.getElementById('bp-page-title').textContent,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
      chapterCount:document.querySelectorAll('.lux-fold[id]').length,oldReadingUI:document.querySelectorAll('#pbar,#luxReadCount,.lux-locked,.lux-read').length};
    });
    views.push(state);
    const banner=await page.evaluate(view=>{
     const ids={route:'osa',prep:'cast-priprava',budget:'cast-plan',practical:'cast-misto'};
     const head=ids[view]&&document.querySelector('#'+ids[view]+' > .lux-part-head');
     if(!head)return null;
     const title=head.querySelector('.lux-part-title'),sub=head.querySelector('.lux-part-sub');
     return {background:getComputedStyle(head).backgroundImage,titleColor:getComputedStyle(title).color,stroke:getComputedStyle(title).webkitTextStrokeWidth,subStroke:getComputedStyle(sub).webkitTextStrokeWidth};
    },view);
    if(banner){state.banner=banner;assert(banner.background.includes('/assets/images/external/'),'Original photographic chapter header missing: '+view);assert.equal(banner.stroke,'0px','Title text stroke must be removed');assert.equal(banner.subStroke,'0px','Subtitle text stroke must be removed');}
    if(width===390||width===1440)await page.screenshot({path:'test-results/travel-smoke-'+view+'-'+width+'.png'});
    assert.equal(state.view,view,'Nav must display '+view);
    assert.equal(state.oldReadingUI,0,'Old chapter tracking still present');
    assert(state.chapterCount>=20,'Missing chapters');
   }
   await page.locator('#ux27Nav [data-to="route"]').evaluate(el=>el.click());
   await page.locator('#f-leg-ubud .lux-fold-btn').first().evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click()});
   await page.waitForTimeout(1200);
   const detail=await page.evaluate(()=>{
    const section=document.getElementById('f-leg-ubud'),main=document.getElementById('bpAppMain');
    return {open:section.classList.contains('is-open'),cardWidth:section.getBoundingClientRect().width,mainWidth:main.getBoundingClientRect().width,
     photos:[...document.querySelectorAll('img[src]')].filter(i=>i.getBoundingClientRect().width>0&&i.getBoundingClientRect().height>0).map(i=>({src:i.dataset.originalPhoto||i.currentSrc||i.src,loaded:i.complete&&i.naturalWidth>0&&!i.dataset.fb,fallback:!!i.dataset.fb}))};
   });
   await page.screenshot({path:'test-results/travel-smoke-'+width+'.png'});
   report.push({width,views,detail,errors});
   fs.writeFileSync('test-results/travel-smoke.json',JSON.stringify(report,null,2));
   assert(detail.open,'Ubud must be accessible without reading earlier chapters');
   console.log(JSON.stringify({width,views,detail:{...detail,photos:detail.photos.length},errors}));
   await ctx.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
