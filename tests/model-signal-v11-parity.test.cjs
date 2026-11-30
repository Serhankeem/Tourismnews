'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),v1=require('../site/market-signal-model.js'),node=require('../src/model_signal/v11.cjs');
const context=vm.createContext({URL});
for(const file of ['market-signal-registry.js','market-signal-model.js','market-signal-v11.js'])vm.runInContext(fs.readFileSync(require.resolve('../site/'+file),'utf8'),context);
const browser=context.MarketSignalV11;
const plain=x=>JSON.parse(JSON.stringify(x));
function fixture(){const db={schema_version:1,mode:'verified_official_statistics',generated_at:'2026-11-27T00:00:00Z',indicators:v1.IDS.map((id,j)=>{
 const c=v1.CONTRACT[j],source_url=j?'https://know.tour.go.kr/stat/koreaTourIncomeDis19Re.do':'https://datalab.visitkorea.or.kr/site/portal/ex/bbs/View.do?cbIdx=1';
 return {id,source_id:c.source,unit:c.unit,publisher:c.publisher,definition:c.definition,source_url,frequency:'M',enabled:true,connected:true,
 observations:Array.from({length:69},(_,n)=>({period:v1.addMonth('2021-01',n),value:(1+Math.floor(n/12))*1000*(j?1000000:1),unit:c.unit,frequency:'M',publisher:c.publisher,source_url,verification_status:c.verification,collection_method:c.method,finality:'not_stated',revision_status:'original',...(j?{}:{rights:'KOGL-0',file_sha256:'a'.repeat(64)})}))};})};sync(db);return db;}
function sync(db){for(const i of db.indicators){const o=i.observations.at(-1),base=i.observations.find(b=>b.period===v1.addMonth(o.period,-12));i.latest={...o,comparisons:{reference_period:o.period,yoy_base_period:base?.period,yoy_pct:base?.value?Number((100*(o.value/base.value-1)).toFixed(2)):null}};}}
const cases={aligned:d=>{},kto_ahead:d=>d.indicators[0].observations.push({...d.indicators[0].observations.at(-1),period:'2026-10'}),tourgo_ahead:d=>d.indicators[0].observations.pop(),missing_common:d=>{d.indicators[0].observations.push({...d.indicators[0].observations.at(-1),period:'2026-10'});d.indicators[0].observations=d.indicators[0].observations.filter(o=>o.period!=='2026-09');},gap:d=>d.indicators[0].observations.splice(40,1),scope:d=>d.indicators[1].observations.push({...d.indicators[1].observations.at(-1),period:'2026-10'}),revision:d=>{d.indicators[0].observations.at(-1).value++;d.indicators[0].observations.at(-1).revision_status='revised';},wrong_unit:d=>d.indicators[0].unit='천 명',disconnected:d=>d.indicators[1].connected=false};
for(const [name,change] of Object.entries(cases))test('Node/browser exact policy parity: '+name,()=>{
 const db=fixture();change(db);sync(db);const options={as_of_period:'2026-11'},raw=Buffer.from(JSON.stringify(db));
 const a=node.evaluateSnapshot(raw,{...options,expected_sha256:node.hash(raw)});delete a.input_sha256;
 assert.deepEqual(plain(browser.evaluate(db,options)),a);
 assert.deepEqual(plain(browser.run(db,options)),plain(node.run(db,options)));
});
test('browser works without Buffer/require/crypto and preserves v1.0 plus strict three-month boundary',()=>{assert.equal(vm.runInContext('typeof Buffer+":"+typeof require+":"+typeof crypto',context),'undefined:undefined:undefined');const db=fixture();assert.equal(browser.VERSION,'model-signal-v1.1.0');assert.equal(v1.VERSION,'model-signal-v1.0.0');assert.equal(browser.evaluate(db,{as_of_period:'2026-12'}).status,'observed');assert.equal(browser.evaluate(db,{as_of_period:'2027-01'}).reason,'stale_reference_period');});
test('audit failure withholds without retaining any computed numeric score',()=>{
 const bad=vm.createContext({URL,MarketSignalModel:{...v1,walkForward:()=>({invariant_failures:1})}});
 vm.runInContext(fs.readFileSync(require.resolve('../site/market-signal-v11.js'),'utf8'),bad);
 const result=bad.MarketSignalV11.run(fixture(),{as_of_period:'2026-11'});
 assert.equal(result.reason,'backtest_failed');assert.equal(result.score,null);assert.equal(result.score_display,null);assert.equal(result.weather,null);assert.equal(result.score_exact,undefined);assert.deepEqual(plain(result.axes),[]);
});
