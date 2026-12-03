// Real published snapshot read-only; counterfactual responses/pins are local browser fixtures only.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),node=require('../src/model_signal/v11.cjs');
const base=(process.env.TOURISM_TEST_URL||'http://127.0.0.1:8094/tourismnews').replace(/\/$/,''),out=process.env.MODEL_SCREENSHOTS||'/tmp/model-signal-v11-integration';
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const pin=(html,sha)=>html.replace(/(<meta name="macro-snapshot-sha256" content=")[^"]*(" data-contract="macro-bytes-sha256-v1")/,'$1'+sha+'$2');
const weather=['비','흐림','구름 조금','맑음'];
const normalize=x=>{const y=structuredClone(x);delete y.input_sha256;delete y.backtest;return y;};
function sync(i){const add=require('../site/market-signal-model.js').addMonth,o=i.observations.at(-1),base=i.observations.find(b=>b.period===add(o.period,-12)),previous=i.observations.find(b=>b.period===add(o.period,-1));
 const pct=(a,b)=>b?Number((100*(a/b-1)).toFixed(2)):null,year=o.period.slice(0,4),sum=(start,end)=>i.observations.filter(x=>x.period>=start&&x.period<=end).reduce((a,b)=>a+b.value,0),ytd=sum(year+'-01',o.period),prior=sum((Number(year)-1)+'-01',add(o.period,-12));
 i.latest_period=o.period;i.latest={...o,comparisons:{reference_period:o.period,yoy_base_period:add(o.period,-12),mom_base_period:add(o.period,-1),yoy_pct:pct(o.value,base?.value),mom_pct:pct(o.value,previous?.value),ytd_range:[year+'-01',o.period],ytd_value:ytd,ytd_yoy_pct:pct(ytd,prior)}};
}
async function observationValues(page){return page.locator('#market-demand-cards').evaluate(root=>[...root.querySelectorAll('[data-observation-id]')].map(row=>({id:row.dataset.observationId,value:row.querySelector('[data-value]').dataset.value,period:row.querySelector('.macro-period').textContent})));}
async function assertInputs(page,result){
 for(const selector of ['#home-market-observation','#model-evidence']){
  const rows=page.locator(selector+' .model-input-row');
  assert.equal(await rows.count(),result.status==='observed'?2:0,selector);
  for(const a of result.axes){
   const row=rows.filter({has:page.locator(`[data-value="${a.value}"]`)});
   assert.equal(await row.count(),1,selector+': '+a.indicator_id);
   assert.equal(await row.getAttribute('data-reference-period'),result.reference_period);
   assert.equal(await row.locator('[data-value]').getAttribute('data-value'),String(a.value));
   const expected=(Number(a.yoy_pct)>0?'+':'')+Number(a.yoy_pct).toFixed(2)+'%';
   assert.match(await row.locator('.model-input-yoy').textContent(),new RegExp(expected.replace(/[+.%]/g,'\\$&')));
   assert.equal(await row.locator('a').getAttribute('href'),a.source_url);
  }
 }
 if(result.status!=='observed'){
  assert.equal(await page.locator('#home-market-observation').innerHTML(),'');
  assert.equal(await page.locator('#model-axis-details').innerHTML(),'');
  return;
 }
 assert.equal(await page.locator('#home-weather-description').textContent(),'방한 수요·일반여행수입의 상대 성장 신호입니다. 관광산업 전체의 경기 상태나 전망을 의미하지 않습니다.');
 assert.equal(await page.locator('#weather-description').textContent(),await page.locator('#home-weather-description').textContent());
 assert.equal(await page.locator('.model-details #model-window').count(),1);
 assert.equal(await page.locator('.model-details #model-axis-details').count(),1);
 assert.equal(await page.evaluate(()=>[['home-weather-score','home-model-reference','home-market-observation','home-weather-description'],['weather-score','model-reference','model-evidence','weather-description']].every(ids=>ids.slice(1).every((id,n)=>!!(document.getElementById(ids[n]).compareDocumentPosition(document.getElementById(id))&Node.DOCUMENT_POSITION_FOLLOWING)))),true);
}
(async()=>{fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});try{
 const source=await browser.newPage();const raw=await(await source.request.get(base+'/data/macro.json')).body(),db=JSON.parse(raw),html=await(await source.request.get(base+'/')).text();await source.close();
 const nodeResult=node.evaluateSnapshot(raw,{expected_sha256:hash(raw),as_of_period:'2026-11'});assert.equal(nodeResult.score_display,'62.50');assert.equal(nodeResult.reference_period,'2026-09');
 for(const width of [320,390,768,1440]){
  const page=await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce'}),errors=[];let loads=0;page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\/data\/macro\.json\?/.test(r.url()))loads++;});
  await page.clock.install({time:new Date('2026-11-27T06:00:00Z')});await page.goto(base+'/#weather-simulator');await page.waitForFunction(()=>MarketSignalUI?.result?.status==='observed');
  const r=await page.evaluate(()=>MarketSignalUI.result);assert.deepEqual(normalize(r),normalize(nodeResult));assert.equal(loads,1);assert.equal(r.model_version,'model-signal-v1.1.0');await assertInputs(page,r);
  assert.equal(await page.locator('#weather-score').textContent(),'62.50');assert.equal(await page.locator('#home-weather-score').textContent(),'62.50');assert.equal(await page.locator('#weather-title').textContent(),'구름 조금');assert.equal(r.axes[0].value,2062042);assert.equal(r.axes[1].value,2460800000);assert.equal(await page.locator('#market-demand-cards [data-observation-id="kto_inbound"] .observed-value').getAttribute('data-value'),'2155791');assert.equal(await page.locator('#model-axis-details').isVisible(),false);
  assert.match(await page.locator('#model-alignment').textContent(),/2026년 10월.*2026년 9월.*공통 기준월/);assert.equal(await page.evaluate(()=>Object.isFrozen(MacroMonitor.database)),true);
  const computations=await page.evaluate(()=>MarketSignalUI.computations);await page.evaluate(()=>{navigate('overview');MacroMonitor.render();navigate('weather-simulator');});assert.equal(await page.evaluate(()=>MarketSignalUI.computations),computations);await assertInputs(page,r);
  await page.locator('.model-details summary').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.model-details').evaluate(e=>e.open),true);await page.keyboard.press('Space');assert.equal(await page.locator('.model-details').evaluate(e=>e.open),false);await page.keyboard.press('Enter');assert.equal(await page.locator('.model-details').evaluate(e=>e.open),true);
  if(process.env.AXE_PATH){await page.addScriptTag({path:process.env.AXE_PATH});const violations=await page.evaluate(async()=>(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));assert.deepEqual(violations,[]);}
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if([390,1440].includes(width)){if(await page.locator('#kakao-banner-close').isVisible())await page.locator('#kakao-banner-close').click();await page.locator('.model-details').evaluate(e=>e.open=false);await page.locator('.model-signal-section').screenshot({path:out+'/model-inputs-'+width+'.png'});await page.evaluate(()=>navigate('overview'));await page.locator('.market-home-card').screenshot({path:out+'/home-inputs-'+width+'.png'});await page.evaluate(()=>navigate('weather-simulator'));if(await page.locator('#kakao-banner-close').isVisible())await page.locator('#kakao-banner-close').click();await page.locator('#model-signal-heading').click();await page.screenshot({path:out+'/detail-'+width+'.png',fullPage:true});await page.evaluate(()=>navigate('overview'));await page.screenshot({path:out+'/home-'+width+'.png',fullPage:true});}
  await page.goto(base+'/#weather-simulator');await page.reload();await page.waitForFunction(()=>MarketSignalUI?.result?.status==='observed');assert.equal(await page.locator('#weather-score').textContent(),'62.50');assert.deepEqual(errors,[]);await page.close();
 }
 for(const kind of ['aligned','kto_ahead','tourgo_ahead','missing_common','missing_window','lag3','lag4','scope','untrusted_tamper','invalid_unit','missing_pin','missing_comparison_metadata']){
  console.log('scenario',kind);const page=await browser.newPage();page.on('pageerror',e=>console.error(kind+': '+e.message));await page.clock.install({time:new Date(kind==='lag4'?'2027-01-15T00:00:00Z':kind==='lag3'?'2026-12-15T00:00:00Z':'2026-11-27T06:00:00Z')});
  const d=structuredClone(db),a=d.indicators.find(i=>i.id==='kto_inbound'),b=d.indicators.find(i=>i.id==='kto_tourism_receipts');
  if(kind==='aligned'){a.observations=a.observations.filter(o=>o.period<='2026-09');sync(a);}
  if(kind==='tourgo_ahead'){a.observations=a.observations.filter(o=>o.period<='2026-08');sync(a);}
  if(kind==='missing_common')a.observations=a.observations.filter(o=>o.period!=='2026-09');
  if(kind==='missing_window')a.observations=a.observations.filter(o=>o.period!=='2025-08');
  if(kind==='scope'){b.observations.push({...b.observations.at(-1),period:'2026-10'});sync(b);}
  if(kind==='untrusted_tamper')a.observations.find(o=>o.period==='2026-09').value++;
  if(kind==='invalid_unit')a.unit='천 명';
  if(kind==='missing_comparison_metadata')delete a.latest.comparisons.ytd_range;
  const bytes=Buffer.from(JSON.stringify(d)),expected=kind==='untrusted_tamper'?hash(raw):hash(bytes);
  await page.route('**/data/macro.json*',route=>route.fulfill({body:bytes,contentType:'application/json'}));
  await page.route('**/tourismnews/',route=>route.fulfill({body:pin(html,kind==='missing_pin'?'':expected),contentType:'text/html'}));
  await page.route('**/index.html?macro_integrity=*',route=>route.fulfill({body:pin(html,expected),contentType:'text/html'}));
  await page.goto(base+'/#weather-simulator');await page.waitForFunction(()=>MarketSignalUI?.result&&MarketSignalUI.result.reason!=='verified_database_required');
  const good=['aligned','kto_ahead','tourgo_ahead','lag3'].includes(kind);const r=await page.evaluate(()=>MarketSignalUI.result);
  assert.equal(r.status,good?'observed':'withheld',kind+': '+r.reason);await assertInputs(page,r);if(['missing_common','missing_window','lag4'].includes(kind))assert.ok(await page.locator('#market-demand-chart svg').count(),'latest observations remain independent: '+kind);
  assert.equal(await page.locator('#weather-score').textContent(),good?r.score_display:'—',kind);assert.equal(await page.locator('#home-weather-score').textContent(),good?r.score_display:'—',kind);
  if(kind==='missing_common'){assert.equal(r.reference_period,'2026-09');assert.equal(r.reason,'target_common_month_unavailable');}
  if(kind==='missing_window')assert.equal(r.reason,'missing_observation');if(kind==='lag4')assert.equal(r.reason,'stale_reference_period');if(kind==='untrusted_tamper')assert.equal(r.reason,'macro_integrity_mismatch');
  await page.close();
 }
 // Automatic refresh: revised validated generation changes hash and both UIs; no second Macro fetch.
 const page=await browser.newPage();await page.clock.install({time:new Date('2026-11-27T06:00:00Z')});let changed=false,macroLoads=0,pinLoads=0,tamper=false;
 const revised=structuredClone(db);const o=revised.indicators.find(i=>i.id==='kto_inbound').observations.find(o=>o.period==='2026-09');o.value+=1000;o.revision_status='revised';const revisionRaw=Buffer.from(JSON.stringify(revised));
 await page.route('**/data/macro.json*',route=>{macroLoads++;return route.fulfill({body:changed?revisionRaw:raw,contentType:'application/json'});});
 await page.route('**/index.html?macro_integrity=*',route=>{pinLoads++;return route.fulfill({body:pin(html,changed&&!tamper?hash(revisionRaw):hash(raw)),contentType:'text/html'});});
 await page.goto(base+'/#weather-simulator');await page.waitForFunction(()=>MarketSignalUI?.result?.status==='observed');const before=await page.evaluate(()=>MarketSignalUI.result),beforeDb=await page.evaluate(()=>JSON.stringify(MacroMonitor.database));
 changed=true;await page.clock.fastForward(300010);await page.waitForFunction(sha=>MarketSignalUI.result.input_sha256===sha,hash(revisionRaw));
 const after=await page.evaluate(()=>MarketSignalUI.result),oracle=node.evaluateSnapshot(revisionRaw,{expected_sha256:hash(revisionRaw),as_of_period:'2026-11'});
 assert.deepEqual(normalize(after),normalize(oracle));assert.notEqual(after.input_sha256,before.input_sha256);assert.ok(after.axes[0].warnings.includes('revised_input_vintage'));assert.equal(macroLoads,2);assert.equal(pinLoads,1);
 assert.equal(await page.locator('#home-weather-score').textContent(),await page.locator('#weather-score').textContent());
 // Stale/mixed-generation pin refuses a new response, keeps Macro cards but clears model scores.
 const saved=await page.evaluate(()=>JSON.stringify(MacroMonitor.database));const savedObservations=await observationValues(page);await page.evaluate(()=>document.querySelector('meta[name="macro-snapshot-sha256"]').content='a'.repeat(64));tamper=true;await page.evaluate(()=>MacroMonitor.load());
 assert.equal(await page.evaluate(()=>MarketSignalUI.result.reason),'macro_integrity_mismatch');assert.equal(await page.evaluate(()=>JSON.stringify(MacroMonitor.database)),saved);assert.deepEqual(await observationValues(page),savedObservations);assert.match(await page.locator('#market-demand-cards').textContent(),/이전 검증값 유지/);assert.equal(await page.locator('#weather-score').textContent(),'—');assert.equal(await page.locator('#home-weather-score').textContent(),'—');await assertInputs(page,await page.evaluate(()=>MarketSignalUI.result));
 changed=false;tamper=false;await page.evaluate(()=>MacroMonitor.load());assert.equal(await page.locator('#weather-score').textContent(),'62.50');assert.equal(await page.evaluate(()=>JSON.stringify(MacroMonitor.database)),beforeDb);
 await page.close();
 console.log('PASS v1.1 integration: real 62.50; Node/browser parity; one result; four widths/axe; aligned/advanced/gaps/lag/scope/unit/hash; timed refresh/revision/pin rollover; failed refresh preserves Macro and withholds model; recovery');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
