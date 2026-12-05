/* Private international-travel trial. Never loaded by site/, pipeline or the live registry. */
'use strict';
const core=require('../../site/market-signal-model.js');
const baseline=require('./v11.cjs');
const registry=require('../../site/market-signal-registry.js');
const crypto=require('node:crypto');
const VERSION='model-signal-v1.2.0-private-trial';
const outbound={id:'kto_outbound',revision:'1',domain:'demand',label:'국민 해외관광객 수',weight_label:'해외여행 활동',
 contract:{...core.CONFIG.indicators[0].contract,
  definition:'전체 국민 출국자 중 재외국민 출국자를 제외한 한국관광통계 공표치. 승무원 포함. Departures Korean 행만의 값으로 대체하지 않으며 2006년 7월 이후 행선지별 통계가 아님.'},
 validation:structuredClone(core.CONFIG.indicators[0].validation)};
const config=structuredClone(core.CONFIG);
config.model_version=VERSION;config.indicators.push(outbound);
config.indicators.forEach(e=>e.weight={numerator:1,denominator:3});
config.methodology.weights=[1/3,1/3,1/3];
config.methodology.scope='inbound_and_outbound_international_travel_partial_trial';
config.methodology.weight_rationale='equal_series_research_assumption_not_economic_optimum_or_production_approval';
const model=core.createModel(config),CONFIG=model.CONFIG,IDS=model.IDS;
const month=p=>typeof p==='string'&&/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(p);
const need=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{safe:code});};
function empty(reason,target,options,latest={}){
 return {model_version:VERSION,status:'withheld',reason,reference_period:target,analysis_period:options.as_of_period||null,
  score:null,score_display:null,weather:null,axes:[],source_indicator_ids:[...IDS],latest_observation_periods:latest,
  methodology:CONFIG.methodology,publication_approved:false,operation_enabled:false,mode:'retrospective_current_vintage',
  historical_as_of_verified:false};
}
function evaluate(db,options={}){
 let target=null,latest={};
 const base=baseline.evaluate(db,options);
 const attach=result=>({...result,baseline_current:base,
  fallback:{used:false,model_version:baseline.VERSION,available:base.status==='observed'},
  source_check:options.source_check||{status:'not_attempted',meaning:'stored_verified_snapshot_only_not_a_new_download'}});
 try{
  need(month(options.as_of_period),'analysis_month_required');
  need(!options.source_check||['not_attempted','validated','failed'].includes(options.source_check.status),'source_check_invalid');
  need(options.source_check?.status!=='failed','new_source_collection_failed');
  need(db?.schema_version===1&&db.mode==='verified_official_statistics'&&Array.isArray(db.indicators),'verified_database_required');
  if(options.reference_period)need(month(options.reference_period)&&options.reference_period<options.as_of_period,'future_or_incomplete_month');
  const cutoff=options.reference_period||core.addMonth(options.as_of_period,-1),maps=[];
  for(const entry of CONFIG.indicators){
   const found=db.indicators.filter(i=>i.id===entry.id);need(found.length===1,'indicator_identity_invalid');
   const i=found[0];need(i.enabled===true&&i.connected===true,'series_not_connected');
   need(Array.isArray(i.observations),'observations_invalid');
   const seen=new Map();
   for(const o of i.observations){
    need(o&&month(o.period),'observation_period_invalid');if(o.period>cutoff)continue;
    need(!seen.has(o.period),'duplicate_period');
    const v=entry.validation;
    if(v.period_from)need(o.period>=v.period_from&&o.period<=v.period_through,v.scope_error||'approved_scope_exceeded');
    seen.set(o.period,o);
   }
   need(seen.size>0,'latest_period_unavailable');
   const p=[...seen.keys()].sort().at(-1);latest[entry.id]=p;maps.push(seen);
   const o=seen.get(p),c=entry.contract,v=entry.validation;
   need(Number.isSafeInteger(o.value)&&o.value>=0&&o.unit===c.unit&&o.frequency==='M'&&
    o.publisher===c.publisher&&o.verification_status===c.verification&&o.collection_method===c.method&&
    (!('definition' in o)||o.definition===c.definition)&&['not_stated','provisional','final'].includes(o.finality),'observation_contract_mismatch');
   let url;try{url=new URL(o.source_url);}catch{need(false,'official_file_evidence_missing');}
   need(url.protocol==='https:'&&!url.username&&!url.password&&
    (v.url.exact?o.source_url===v.url.exact:url.hostname===v.url.hostname&&url.pathname===v.url.pathname),'official_file_evidence_missing');
   if(v.rights)need(o.rights===v.rights,'official_file_evidence_missing');
   if(v.file_sha256)need(/^[a-f0-9]{64}$/.test(o.file_sha256||''),'official_file_evidence_missing');
   if(!options.reference_period){
    need(i.latest&&i.latest.period===p&&Object.keys(o).every(k=>JSON.stringify(i.latest[k])===JSON.stringify(o[k])),'latest_observation_mismatch');
    const b=seen.get(core.addMonth(p,-12));need(b&&Number.isSafeInteger(b.value)&&b.value>0,'zero_yoy_denominator');
    const num=10000n*(BigInt(o.value)-BigInt(b.value)),den=BigInt(b.value),sign=num<0n?-1n:1n;
    const rounded=Number(sign*((2n*(num<0n?-num:num)+den)/(2n*den)))/100;
    need(i.latest.comparisons?.reference_period===p&&i.latest.comparisons?.yoy_base_period===b.period&&
     i.latest.comparisons?.yoy_pct===rounded,'supplied_yoy_mismatch');
   }
  }
  target=options.reference_period||Object.values(latest).sort()[0];
  need(maps.every(m=>m.has(target)),'target_common_month_unavailable');
  for(const map of maps)for(const o of map.values())if(o.period>=core.addMonth(target,-38)&&o.period<=target){
   if(o.revision_status!==undefined)need(['original','revised'].includes(o.revision_status),'revision_metadata_invalid');
   for(const k of ['release_published_at','original_publication_at','first_collected_at','last_collected_at'])
    if(o[k]!=null)need(typeof o[k]==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(o[k])&&Number.isFinite(Date.parse(o[k])),'publication_metadata_invalid');
   if(o.first_collected_at&&o.last_collected_at)need(Date.parse(o.first_collected_at)<=Date.parse(o.last_collected_at),'publication_metadata_invalid');
  }
  const result=model.evaluate(db,{reference_period:target,as_of_period:options.as_of_period});
  if(result.status!=='observed')return attach(empty(result.reason,target,options,latest));
  const same=baseline.evaluate(db,{reference_period:target,as_of_period:options.as_of_period});
  return attach({...result,analysis_period:options.as_of_period,latest_observation_periods:latest,
   alignment_reason:Object.values(latest).every(p=>p===target)?'latest_months_aligned':'last_common_official_month',
   baseline_same_period:same,score_difference:same.status==='observed'?result.score-same.score:null,
   publication_approved:false,operation_enabled:false,mode:'retrospective_current_vintage',historical_as_of_verified:false,
   source_roles:{kto_inbound:'existing_automated_official_xlsx',kto_outbound:'existing_automated_official_xlsx',
    kto_tourism_receipts:'manual_TOURGO_original_not_automated'},
   limitations:['experimental_equal_thirds_not_approved_weights','outbound_changes_scope_not_an_inbound_improvement',
    'shared_pandemic_recovery_not_three_independent_axes','not_whole_tourism_economy_or_forecast']});
 }catch(e){return attach(empty(e.safe||'input_contract_invalid',target,options,latest));}
}
function evaluateSnapshot(raw,options={}){
 if(!Buffer.isBuffer(raw)||raw.length>32*1024*1024)return empty('snapshot_bytes_required',null,options);
 const sha=crypto.createHash('sha256').update(raw).digest('hex');
 if(!/^[a-f0-9]{64}$/.test(options.expected_sha256||'')||sha!==options.expected_sha256)
  return {...empty('snapshot_hash_mismatch',null,options),input_sha256:sha};
 let db;try{db=JSON.parse(raw.toString('utf8'));}catch{return empty('snapshot_or_contract_invalid',null,options);}
 return {...evaluate(db,options),input_sha256:sha};
}
function walkForward(db,end){
 const indicators=Array.isArray(db?.indicators)?db.indicators:[];
 const original=indicators.find(i=>i?.id===IDS[0])?.observations;
 const periods=(Array.isArray(original)?original:[]).map(o=>o?.period).filter(p=>month(p)&&(!end||p<=end));
 const points=[];let failures=0;
 for(const p of [...new Set(periods)].sort()){
  const options={reference_period:p,as_of_period:core.addMonth(p,1)},r=evaluate(db,options);
  const prefix={...db,indicators:indicators.filter(i=>IDS.includes(i?.id)).map(i=>({...i,
   observations:Array.isArray(i.observations)?i.observations.filter(o=>o?.period<=p):i.observations}))};
  const other=evaluate(prefix,options),same=JSON.stringify(r)===JSON.stringify(other);
  if(!same)failures++;
  points.push({period:p,status:r.status,reason:r.reason,score:r.score,weather:r.weather,
   baseline_score:r.baseline_same_period?.score??null,future_prefix_match:same});
 }
 return {mode:'retrospective_current_vintage',historical_as_of_verified:false,prediction_accuracy_measured:false,
  scored_months:points.filter(p=>p.status==='observed').length,invariant_failures:failures,points};
}
module.exports=registry.freeze({VERSION,CONFIG,IDS,evaluate,evaluateSnapshot,walkForward});
