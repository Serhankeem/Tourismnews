'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const m=require('../src/model_signal/v12.cjs'),core=require('../site/market-signal-model.js'),v11=require('../src/model_signal/v11.cjs');
const clone=structuredClone,options={as_of_period:'2026-11'};
function latest(i){
 const o=i.observations.at(-1),b=i.observations.find(b=>b.period===core.addMonth(o.period,-12));
 const n=10000n*(BigInt(o.value)-BigInt(b.value)),d=BigInt(b.value),s=n<0n?-1n:1n;
 i.latest={...o,comparisons:{reference_period:o.period,yoy_base_period:b.period,yoy_pct:Number(s*((2n*(n<0n?-n:n)+d)/(2n*d)))/100}};
}
function fixture(){
 return {schema_version:1,mode:'verified_official_statistics',generated_at:'2026-11-01T00:00:00Z',indicators:m.CONFIG.indicators.map((e,j)=>{
  const c=e.contract,v=e.validation,u=v.url.exact||`https://${v.url.hostname}${v.url.pathname}`;
  const observations=Array.from({length:69},(_,n)=>({period:core.addMonth('2021-01',n),value:(1+Math.floor(n/12))*1000,
   unit:c.unit,frequency:'M',publisher:c.publisher,source_url:u,verification_status:c.verification,collection_method:c.method,
   finality:'not_stated',file_sha256:'a'.repeat(64),...(v.rights?{rights:v.rights}:{})}));
  observations.at(-1).value=[6001,7000,12000][j];
  const i={id:e.id,source_id:c.source,unit:c.unit,publisher:c.publisher,definition:c.definition,source_url:u,frequency:'M',enabled:true,connected:true,observations};latest(i);return i;
 })};
}
function next(i){i.observations.push({...i.observations.at(-1),period:'2026-10',value:7100});latest(i);}
test('private v1.2 reuses exact ranks and immutable equal-thirds weights without changing v1.1',()=>{
 const db=fixture(),saved=JSON.stringify(db),config=JSON.stringify(core.CONFIG),before=v11.evaluate(db,options),r=m.evaluate(db,options);
 assert.equal(r.status,'observed');assert.equal(r.score_display,'66.67');assert.equal(before.score_display,'50.00');
 assert.deepEqual(r.axes.map(a=>a.percentile),['25.000000','75.000000','100.000000']);
 assert.deepEqual(m.CONFIG.indicators.map(e=>e.weight),Array(3).fill({numerator:1,denominator:3}));
 assert.equal(JSON.stringify(core.CONFIG),config);assert.equal(JSON.stringify(db),saved);assert.deepEqual(v11.evaluate(db,options),before);
 assert.equal(r.publication_approved,false);assert.equal(r.operation_enabled,false);assert.equal(r.fallback.used,false);
 assert.throws(()=>m.CONFIG.indicators[2].weight.numerator=2,TypeError);
});
test('KTO latest ahead: all axes share September, not a mixture of months',()=>{
 const d=fixture();next(d.indicators[0]);next(d.indicators[2]);const r=m.evaluate(d,options);
 assert.equal(r.reference_period,'2026-09');assert.equal(r.score_display,'66.67');assert.equal(r.alignment_reason,'last_common_official_month');
});
test('latest expected common month gap never falls back to August',()=>{
 const d=fixture();next(d.indicators[0]);next(d.indicators[2]);d.indicators[0].observations=d.indicators[0].observations.filter(o=>o.period!=='2026-09');
 const r=m.evaluate(d,options);assert.equal(r.reason,'target_common_month_unavailable');assert.equal(r.reference_period,'2026-09');assert.equal(r.score,null);
});
test('third axis earlier latest selects that actual month and does not fill values',()=>{
 const d=fixture();d.indicators[2].observations.pop();latest(d.indicators[2]);const r=m.evaluate(d,options);
 assert.equal(r.status,'observed');assert.equal(r.reference_period,'2026-08');assert.equal(r.axes[2].input_through,'2026-08');
});
test('missing observations or zero denominators withhold, never reweight to two axes',()=>{
 for(const change of [d=>d.indicators[2].observations.splice(45,1),d=>d.indicators[2].observations[44].value=0]){
  const d=fixture();change(d);const r=m.evaluate(d,options);assert.equal(r.status,'withheld');assert.equal(r.score,null);assert.equal(r.axes.length,0);
 }
});
test('identity, connection, units, definitions, rights and source evidence are checked for third axis',()=>{
 for(const change of [d=>d.indicators.pop(),d=>d.indicators.push(clone(d.indicators[2])),d=>d.indicators[2].connected=false,
  d=>d.indicators[2].unit='wrong',d=>d.indicators[2].definition+=' changed',
  d=>{d.indicators[2].observations.at(-1).rights='unreviewed';latest(d.indicators[2]);},
  d=>{d.indicators[2].observations.at(-1).source_url='https://example.invalid/fake';latest(d.indicators[2]);},
  d=>{d.indicators[2].observations.at(-1).file_sha256='wrong';latest(d.indicators[2]);}]){
  const d=fixture();change(d);assert.equal(m.evaluate(d,options).status,'withheld');
 }
});
test('three-month lag is allowed and four-month lag withheld',()=>{
 assert.equal(m.evaluate(fixture(),{as_of_period:'2026-12'}).status,'observed');
 assert.equal(m.evaluate(fixture(),{as_of_period:'2027-01'}).reason,'stale_reference_period');
});
test('TOURGO approval range cannot be extended by a KTO refresh',()=>{
 const d=fixture();d.indicators.forEach(next);assert.equal(m.evaluate(d,options).reason,'tourgo_scope_exceeded');
});
test('refresh failure keeps baseline separate; no hidden substitute or stale third score',()=>{
 const d=fixture(),r=m.evaluate(d,{...options,source_check:{status:'failed',safe_code:'http_429'}});
 assert.equal(r.reason,'new_source_collection_failed');assert.equal(r.score,null);assert.equal(r.baseline_current.score_display,'50.00');assert.equal(r.fallback.used,false);
});
test('hash mismatch and malformed JSON suppress every score',()=>{
 for(const raw of [Buffer.from(JSON.stringify(fixture())),Buffer.from('{bad')]){
  const r=m.evaluateSnapshot(raw,{...options,expected_sha256:'0'.repeat(64)});assert.equal(r.reason,'snapshot_hash_mismatch');assert.equal(r.score,null);assert.equal(r.baseline_current,undefined);
 }
 const raw=Buffer.from('{bad'),r=m.evaluateSnapshot(raw,{...options,expected_sha256:crypto.createHash('sha256').update(raw).digest('hex')});
 assert.equal(r.reason,'snapshot_or_contract_invalid');
});
test('proper revision deterministically recalculates while old input and result remain unchanged',()=>{
 const d=fixture(),before=m.evaluate(d,options),copy=clone(d);copy.indicators[2].observations.at(-1).value=6001;
 copy.indicators[2].observations.at(-1).revision_status='revised';latest(copy.indicators[2]);
 const r=m.evaluate(copy,options);assert.equal(r.status,'observed');assert.notEqual(r.score,before.score);
 assert.ok(r.axes[2].warnings.includes('revised_input_vintage'));assert.deepEqual(m.evaluate(d,options),before);assert.deepEqual(m.evaluate(copy,options),r);
});
test('unmatched latest metadata, duplicate months and invalid correction dates fail closed',()=>{
 for(const change of [d=>d.indicators[2].latest.value++,d=>d.indicators[2].observations.push(clone(d.indicators[2].observations.at(-1))),
  d=>d.indicators[2].observations[40].revision_status='invented',d=>d.indicators[2].observations[40].last_collected_at='not_a_date']){
  const d=fixture();change(d);assert.equal(m.evaluate(d,options).status,'withheld');
 }
});
test('walk-forward excludes future observations and proves current-vintage prefix parity',()=>{
 const d=fixture(),r=m.walkForward(d,'2026-09');assert.equal(r.invariant_failures,0);assert.equal(r.scored_months,31);
 const o={reference_period:'2025-09',as_of_period:'2025-10'},a=m.evaluate(d,o);
 for(const i of d.indicators)for(const row of i.observations)if(row.period>'2025-09')row.value=Number.MAX_SAFE_INTEGER;
 assert.deepEqual(m.evaluate(d,o),a);assert.equal(r.historical_as_of_verified,false);
});

test('unrelated disabled indicators cannot enter private replay or crash the trial audit',()=>{
 const d=fixture(),before=m.walkForward(d,'2026-09');d.indicators.push({id:'unapproved_other',observations:null,connected:false});
 assert.deepEqual(m.walkForward(d,'2026-09'),before);
 assert.equal(m.evaluate({indicators:{}},options).status,'withheld');
 assert.equal(m.walkForward({indicators:{}},'2026-09').scored_months,0);
});
