const CAL=require('../src/balanced_weather/calibration.js'),RUNTIME=require('../src/balanced_weather/runtime.cjs');
const BW=require('../src/balanced_weather/balanced-weather.js');const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{pathToFileURL}=require('url');
(async()=>{const root=process.argv[2],baseUrl=process.argv[3]||'http://127.0.0.1:8765/',browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true});const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});let external=[],errors=[];await context.route(/^https?:/,r=>{if(r.request().url().startsWith(baseUrl))return r.continue();external.push(r.request().url());return r.abort();});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.name+':'+e.message));const checks=[];const ok=(name,fn)=>{assert.ok(fn,name);checks.push(name);};
try{
 await page.goto(baseUrl);await page.locator('.indicator .value').first().waitFor();
 ok('v2.1 calibration is loaded without changing v2.0 Rating version',await page.evaluate(()=>BalancedCalibration.VERSION==='balanced-market-weather-v2.1-calibration.1'&&BalancedWeather.VERSION==='balanced-market-weather-v2.0-research.1'));
 ok('Domestic current Weather is null and historical value is explicit',await page.evaluate(()=>{const r=PrivateObservatory.getRatings().Domestic;return r.current_weather===null&&r.weather===null&&r.historical_weather.code==='partly';}));
 ok('Domestic heading clearly says historical observation and current Weather unavailable',(await page.locator('[data-rating-market=Domestic] .eyebrow').innerText()).includes('역사적 관측 · 현재 Weather 미제공'));
 ok('latest Inbound is within fixed three-month limit',await page.locator('[data-rating-market=Inbound]').getAttribute('data-weather-scope')==='within_lag_limit_research');
 ok('latest Domestic is not marked current',await page.locator('[data-rating-market=Domestic]').getAttribute('data-weather-scope')==='historical_observation');
 ok('Inbound explains receipts growth slowdown',(await page.locator('[data-rating-market=Inbound] .rating-explanation').innerText()).includes('일반여행수입의 평균 YoY 변화가 하락'));
 ok('Outbound explains weak individual rank rather than average score',(await page.locator('[data-rating-market=Outbound] .rating-explanation').innerText()).includes('국민 해외관광객의 상대 위치가 50 미만'));
 ok('Domestic explains trips growth slowdown despite high rank',(await page.locator('[data-rating-market=Domestic] .rating-explanation').innerText()).includes('국내여행 횟수의 평균 YoY 변화가 하락'));
 const bareHtml=await (await page.request.get(baseUrl)).text();
 ok('HTML contains no embedded observation dataset',!bareHtml.includes('id="data"')&&!bareHtml.includes('2062042')&&!bareHtml.includes('2460800000'));
 ok('private input provenance is available separately',await page.evaluate(()=>PrivateObservatory.inputManifest.length===64&&PrivateObservatory.inputSources.length===7));
 ok('source modes distinguish manual waiting and disabled recurring collection',await page.evaluate(()=>PrivateObservatory.inputSources.find(s=>s.id==='tourgo').collection.status==='manual_update_pending'&&PrivateObservatory.inputSources.every(s=>s.automatic_collection===false)));
 ok('12 latest observations',await page.locator('.indicator .value').count()===12);
 const envelope=await page.evaluate(()=>window.PrivateInput),localData=envelope.data;
 ok('one integrated engine renders three market Ratings',await page.locator('[data-rating-market]').count()===3);
 for(const m of Object.keys(BW.MARKETS)){
  const actual=await page.evaluate(m=>PrivateObservatory.getRatings()[m],m),expected=RUNTIME.evaluate(localData,envelope.sources,m);
  ok(`${m} browser and Node engine full output parity`,JSON.stringify(actual)===JSON.stringify(expected));
  ok(`${m} reference month shown`,(await page.locator(`[data-rating-market=${m}] .rating-period`).innerText()).includes(expected.period));
 }
 ok('Domestic lag explicitly says retrospective, not current month',(await page.locator('[data-rating-market=Domestic]').innerText()).includes('6개월 전'));
 ok('actual Inbound strength is computed 62.50',(await page.locator('[data-rating-market=Inbound] [data-rating-strength]').innerText()).includes('62.50 / 100'));
 ok('Outbound economic meaning retained',(await page.locator('[data-rating-market=Outbound]').innerText()).includes('국내 관광산업의 호전'));
 ok('industrial axes not summed into Rating',(await page.locator('#cross-diagnosis').innerText()).includes('Rating에 합산하지'));

 ok('latest inbound is October 2026',(await page.locator('#indicator-inbound .period-line').innerText()).includes('2026-10'));
 ok('latest receipts is September 2026',(await page.locator('#indicator-receipts .period-line').innerText()).includes('2026-09'));
 ok('latest domestic is June 2026',(await page.locator('#indicator-trips .period-line').innerText()).includes('2026-06'));
 ok('three data-based divergence examples',await page.locator('.case').count()===3);
 ok('all latest raw values and two rates match embedded approved records',await page.evaluate(()=>{
  const P=PrivateObservatory,O=Observatory;
  return P.data.indicators.every(s=>{const r=O.row(s,O.latest(s)),el=document.querySelector(`[data-indicator="${s.id}"]`);
   return Number(el.querySelector('[data-field=value]').firstChild.textContent.trim().replaceAll(',',''))===Number(r.value)
    &&el.querySelector('[data-field=yoy]').textContent===O.formatPct(r.yoy)
    &&el.querySelector('[data-field=smooth]').textContent===O.formatPct(r.smooth);});
 }));
 ok('three divergence case raw values, rates, and source URLs match frozen June records',await page.evaluate(()=>{
  const ids=[['inbound','receipts','outbound','payments'],['trips','spend','domestic_flights','domestic_passengers'],['production','lodging_jobs','air_jobs']];
  return Array.from(document.querySelectorAll('.case')).every((c,i)=>Array.from(c.querySelectorAll('tbody tr')).every((tr,j)=>{
   const s=Observatory.series(PrivateObservatory.data,ids[i][j]),r=Observatory.row(s,'2026-06'),cells=tr.querySelectorAll('td');
   return cells[1].textContent===Observatory.formatPct(r.yoy)&&cells[2].textContent===Observatory.formatPct(r.smooth)
    &&cells[0].textContent.startsWith(new Intl.NumberFormat('ko-KR',{maximumFractionDigits:6}).format(Number(r.value)))
    &&cells[3].querySelector('a').getAttribute('href')===r.source_url;
  }));
 }));
 ok('smoothing label is explicitly YoY',(await page.locator('.changes').first().innerText()).includes('3개월 평균 YoY'));
 ok('smoothing is not presented as prior-three-month change',(await page.locator('#method').textContent()).includes('직전 3개월 대비 증가율이나 3개월 누적 증가율이 아닙니다'));
 ok('latest market Rating distinguishes its common month',(await page.locator('.market .direction').first().innerText()).includes('평가에는 두 지표의 공통월'));

 ok('12 annual context observations, six years',await page.locator('#annual-table tbody tr').count()===6);
 ok('all original source links use https',await page.locator('.source a').evaluateAll(aa=>aa.length>0&&aa.every(a=>a.href.startsWith('https://'))));
 await page.addScriptTag({path:'/workspace/work/weather49-step14/a11y/node_modules/axe-core/axe.min.js'});
 const latestAxe=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}));
 fs.writeFileSync(path.join(root,'a11y-latest.json'),JSON.stringify({violations:latestAxe.violations,passes:latestAxe.passes.length},null,2));ok('latest accessibility zero violations',latestAxe.violations.length===0);
 await page.locator('input[name=mode][value=common]').check();
 ok('all June market Weather is historical at the December analysis month',await page.evaluate(()=>Object.values(PrivateObservatory.getRatings()).every(r=>r.current_weather===null&&r.weather===null&&r.presentation_scope==='historical_observation')));
 ok('default common month June 2026',(await page.locator('#status').innerText()).includes('2026년 6월'));
 ok('June limiting source explained by domestic survey',/국내여행 횟수.*국내여행 지출액/.test(await page.locator('#status').innerText()));
 ok('only nine selected values in common mode',await page.locator('.indicator .value').count()===9);
 for(const m of Object.keys(BW.MARKETS)){
  const actual=await page.evaluate(m=>PrivateObservatory.getRatings()[m],m),expected=RUNTIME.evaluate(localData,envelope.sources,m,{period:'2026-06'});
  ok(`${m} common June browser/Node parity`,JSON.stringify(actual)===JSON.stringify(expected));
 }
 ok('June Outbound decrease is rain even when other markets grow',(await page.locator('[data-rating-market=Outbound] .weather-name').innerText()).includes('비 · 두 지표 감소'));
 ok('all industrial comparisons use their market same month',await page.locator('#cross-diagnosis tbody th').evaluateAll(es=>es.every(e=>e.textContent.includes('2026-06'))));
 await page.locator('#period').selectOption('2025-10');
 ok('mixed Inbound is cloudy rather than average-only classification',(await page.locator('[data-rating-market=Inbound] .weather-name').innerText()).includes('흐림 · 증감 방향 엇갈림'));
 ok('mixed market combined strength not used for grading',(await page.locator('[data-rating-market=Inbound] [data-rating-strength]').innerText()).includes('판정 미사용'));
 await page.locator('#period').selectOption('2024-01');
 ok('insufficient history holds all weather without old score',await page.locator('.rating.held').count()===3&&await page.locator('.rating [data-rating-strength]').count()===0);
 await page.locator('#period').selectOption('');

 ok('common observations are actually the same month',await page.locator('.indicator .period-line').evaluateAll(els=>els.every(e=>e.textContent.includes('기준 2026-06'))));
 await page.locator('#selection-details summary').click();await page.locator('#choose-all').click();
 ok('auxiliary changes expected common month to December 2025',(await page.locator('#status').innerText()).includes('2025년 12월'));
 ok('December limiting source explicitly named',(await page.locator('#status').innerText()).includes('전국 관광지점당 평균 입장객'));
 ok('common-month cause is stated, not merely date changed',(await page.locator('#status').innerText()).includes('이유는'));
 ok('12 selected observations at December 2025',await page.locator('.indicator .value').count()===12);
 const siteBox=page.locator('#selection input[value=sites]');await siteBox.focus();await page.keyboard.press('Space');
 ok('keyboard Space toggles selection',!(await siteBox.isChecked()));ok('removing old auxiliary restores June common month',(await page.locator('#status').innerText()).includes('2026년 6월'));
 await page.locator('#choose-main').click();
 await page.locator('#selection input[value=receipts]').uncheck();
 ok('one selected market axis does not auto reweight',(await page.locator('[data-rating-market=Inbound]').innerText()).includes('두 지표를 모두 선택'));
 await page.locator('#choose-main').click();await page.locator('#metric').selectOption('yoy');
 ok('industry overlay uses common percentage unit',await page.locator('#cross-comparison svg').count()===1&&await page.locator('#cross-comparison').isVisible());
 await page.locator('#period').selectOption('2021-01');
 ok('missing year-ago comparison is an em dash',(await page.locator('#indicator-inbound [data-field=yoy]').innerText())==='—');
 await page.locator('#period').selectOption('');
 await page.locator('#indicator-production .source summary').click();ok('production vintage limitations visible',(await page.locator('#indicator-production .source').innerText()).includes('과거 차이 6쌍'));
 const commonAxe=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}));
 fs.writeFileSync(path.join(root,'a11y-common.json'),JSON.stringify({violations:commonAxe.violations,passes:commonAxe.passes.length},null,2));ok('common accessibility zero violations',commonAxe.violations.length===0);
 await page.evaluate(()=>{const s=PrivateObservatory.data.indicators.find(s=>s.id==='inbound');window.savedRows=s.rows;s.rows=s.rows.filter(r=>r.period!=='2026-06');PrivateObservatory.render();});
 ok('internal target month missing holds comparison',(await page.locator('#status').innerText()).includes('임의 후퇴하지 않습니다'));
 ok('held common mode exposes no selected metric values',await page.locator('.indicator .value').count()===0);
 ok('held common mode exposes no prior weather',await page.locator('.rating.held').count()===3&&await page.locator('.weather-name').count()===0);
 await page.evaluate(()=>{PrivateObservatory.data.indicators.find(s=>s.id==='inbound').rows=window.savedRows;PrivateObservatory.render();});
 await page.evaluate(()=>{PrivateObservatory.state.ids=[];PrivateObservatory.render();});
 ok('empty selection gives a specific reason',(await page.locator('#status').innerText()).includes('하나 이상'));
 await page.locator('#choose-main').click();
 await page.evaluate(()=>{PrivateObservatory.data.indicators[0].rows.push({...PrivateObservatory.data.indicators[0].rows[0]});PrivateObservatory.render();});
 ok('invalid duplicate input blocks the entire display',await page.locator('#fatal').isVisible()&&!(await page.locator('#app').isVisible()));
 await page.evaluate(()=>{PrivateObservatory.data.indicators[0].rows.pop();PrivateObservatory.render();});
 await page.locator('input[name=mode][value=latest]').check();await page.locator('#metric').selectOption('value');await page.locator('#selection-details summary').click();
 // Collapse any expanded provenance before captures.
 await page.locator('details').evaluateAll(dd=>dd.forEach(d=>d.open=false));
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:width>1000?1000:844});await page.waitForTimeout(80);
  ok(`no horizontal page overflow at ${width}px`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  ok(`12 original values preserved at ${width}px`,await page.locator('.indicator .value').count()===12);
  await page.screenshot({path:path.join(root,`preview-latest-${width}.png`),fullPage:width===390||width===1440});
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('input[name=mode][value=common]').check();
 ok('mobile switches to major common month',(await page.locator('#status').innerText()).includes('2026년 6월'));
 await page.locator('#selection-details summary').click();await page.locator('#choose-all').click();
 ok('mobile all-series selection explains December 2025',(await page.locator('#status').innerText()).includes('전국 관광지점당 평균 입장객'));
 await page.locator('#period').selectOption('2025-06');
 ok('mobile chosen month is applied to every displayed observation',await page.locator('.indicator .period-line').evaluateAll(ee=>ee.every(e=>e.textContent.includes('기준 2025-06'))));
 await page.locator('#metric').selectOption('smooth');await page.locator('#window').selectOption('24');
 ok('mobile smoothing and industry graph work',await page.locator('#cross-comparison').isVisible()&&(await page.locator('.chart-table summary').first().innerText()).includes('24개월'));
 await page.locator('#indicator-inbound .source summary').click();
 ok('mobile source opens with definition and original reference link',(await page.locator('#indicator-inbound .source').innerText()).includes('최초 공표일')&&await page.locator('#indicator-inbound .source a').isVisible());
 await page.locator('#indicator-inbound .source a').focus();
 ok('source link is keyboard focusable without requesting it',await page.locator('#indicator-inbound .source a').evaluate(e=>e===document.activeElement));
 await page.locator('#choose-main').click();
 await page.locator('[data-rating-market=Domestic] .rating-detail summary').click();
 ok('mobile Rating evidence table opens',await page.locator('[data-rating-market=Domestic] .rating-detail table').isVisible());
 await page.screenshot({path:path.join(root,'preview-common-390.png'),fullPage:true});
 await page.locator('input[name=mode][value=latest]').check();await page.locator('#metric').selectOption('value');await page.locator('#window').selectOption('36');
 await page.locator('details').evaluateAll(dd=>dd.forEach(d=>d.open=false));
 await page.locator('.annual summary').click();
 const annualScroll=page.locator('.annual .table-scroll');await annualScroll.focus();await page.keyboard.press('ArrowRight');await page.waitForTimeout(100);
 ok('mobile annual table can be scrolled with keyboard',await annualScroll.evaluate(e=>e.scrollLeft>0));
 await page.locator('.case details summary').first().click();
 const mobileAxe=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}));
 fs.writeFileSync(path.join(root,'a11y-mobile.json'),JSON.stringify({violations:mobileAxe.violations,passes:mobileAxe.passes.length},null,2));ok('mobile expanded content accessibility zero violations',mobileAxe.violations.length===0);
 await page.locator('details').evaluateAll(dd=>dd.forEach(d=>d.open=false));
 await page.setViewportSize({width:1440,height:1000});await page.locator('input[name=mode][value=common]').check();await page.locator('#metric').selectOption('yoy');await page.screenshot({path:path.join(root,'preview-common-1440.png'),fullPage:true});
 await page.locator('.rating-detail').evaluateAll(dd=>dd.forEach(d=>d.open=true));
 const expandedAxe=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','best-practice']}}));
 fs.writeFileSync(path.join(root,'a11y-expanded-ratings.json'),JSON.stringify({violations:expandedAxe.violations,passes:expandedAxe.passes.length},null,2));
 ok('all three expanded Rating tables have unique accessible names and zero violations',expandedAxe.violations.length===0);
 await page.screenshot({path:path.join(root,'review-ratings-1440.png'),fullPage:true});
 await page.locator('.rating-detail').evaluateAll(dd=>dd.forEach(d=>d.open=false));
 // Confirm keyboard navigation remains in a visible, actionable control.
 await page.locator('#metric').focus();await page.keyboard.press('Tab');ok('keyboard Tab reaches range control',await page.locator('#window').evaluate(e=>e===document.activeElement));
 const failedEnvelope=structuredClone(envelope);failedEnvelope.simulation=true;failedEnvelope.sources.find(s=>s.id==='kto').input_state='failed_retained';
 await page.route('**/private/input',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(failedEnvelope)}));await page.reload();await page.locator('.rating.held').first().waitFor();
 ok('synthetic KTO failure withholds both affected market panels',await page.locator('.rating.held').count()===2);
 ok('synthetic failed update cannot expose a current Weather or old strength',await page.evaluate(()=>{const r=PrivateObservatory.getRatings().Inbound;return r.current_weather===null&&r.strength===null;})&&await page.locator('[data-rating-market=Inbound] [data-rating-strength]').count()===0);
 ok('retained source raw values are visibly labelled as failed updates',(await page.locator('#indicator-inbound').innerText()).includes('갱신 실패'));
 await page.unroute('**/private/input');await page.route('**/private/input',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error_code":"private_input_unavailable"}'}));await page.reload();await page.locator('#fatal').waitFor({state:'visible'});
 ok('unavailable private endpoint hides all previous analysis',await page.locator('#app').isHidden());
 ok('no external network request',external.length===0);ok('no browser runtime error',errors.length===0);
 fs.writeFileSync(path.join(root,'browser-result.json'),JSON.stringify({passed:checks.length,checks,externalRequests:external,runtimeErrors:errors,viewportWidths:[320,390,768,1440],a11yViolations:{latest:latestAxe.violations.length,common:commonAxe.violations.length,mobile:mobileAxe.violations.length}},null,2));console.log(JSON.stringify({passed:checks.length,externalRequests:external.length,runtimeErrors:errors.length,a11yViolations:0}));
}catch(e){fs.writeFileSync(path.join(root,'browser-failure.json'),JSON.stringify({error:e.message,checks,external,errors},null,2));await page.screenshot({path:path.join(root,'browser-failure.png'),fullPage:true});console.error(e.message);process.exitCode=1;}finally{await browser.close();}})();
