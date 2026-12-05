/* Read-only input adapters. No fetch and no mutable observation ledger. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const B=require('./balanced-weather.js'),O=require('./observatory.js'),same=require('node:util').isDeepStrictEqual;
const ROOT=path.resolve(__dirname,'../..'),sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const need=(ok,code)=>{if(!ok)throw Object.assign(Error(code),{safe:code});};
function pinned(file){need(file&&path.isAbsolute(file.path)&&/^[a-f0-9]{64}$/.test(file.sha256||''),'input_reference_invalid');need(fs.realpathSync(file.path)===file.path,'input_symlink_forbidden');const raw=fs.readFileSync(file.path);need(raw.length<=32*1024*1024&&sha(raw)===file.sha256,'input_hash_mismatch');return {raw,sha256:file.sha256,path:file.path};}
function python(request){const r=cp.spawnSync('python',['-m','src.balanced_weather.bridge'],{cwd:ROOT,input:JSON.stringify(request),encoding:'utf8',maxBuffer:32*1024*1024,timeout:30000});let d;try{d=JSON.parse(r.stdout);}catch{}need(r.status===0&&d?.ok,'existing_adapter_validation_failed');return d.result;}
function validateSeries(s,definition,analysisMonth){
 need(s.id===definition.id&&s.unit===definition.unit&&s.definition===definition.definition&&Array.isArray(s.rows)&&s.rows.length,'indicator_identity_changed');
 const periods=new Set();for(const r of s.rows){need(/^\d{4}-(0[1-9]|1[0-2])$/.test(r.period)&&r.period<analysisMonth&&!periods.has(r.period),'period_invalid_or_duplicate');periods.add(r.period);if(['receipts','payments'].includes(s.id))need(r.period>='2021-01'&&r.period<='2026-09','tourgo_scope_exceeded');need(typeof r.value==='string'&&/^\d+(\.\d+)?$/.test(r.value)&&Number.isFinite(Number(r.value)),'value_invalid');need(/^https:\/\//.test(r.source_url||'')&&/^[a-f0-9]{64}$/.test(r.source_hash||''),'official_evidence_missing');need(typeof r.finality==='string'&&typeof r.revision==='string','vintage_metadata_missing');}
 const pp=[...periods].sort();need(O.months(pp[0],pp.at(-1)).length===pp.length,'missing_month');s.rows.sort((a,b)=>a.period.localeCompare(b.period));return s;
}
function transforms(s){const m=new Map(s.rows.map(r=>[r.period,r]));return {...s,rows:s.rows.map(r=>{let yoy=null,smooth=null;try{yoy=B.math.text(B.math.yoy(m,r.period),18);}catch{}try{smooth=B.math.text(B.math.smooth(m,r.period,3),18);}catch{}return {...r,yoy,smooth};})};}
function loadSource(spec,registry,analysisMonth,at){
 need(spec.private_analysis_allowed===true&&spec.automatic_collection!==true,'private_scope_or_collection_blocked');need(Array.isArray(spec.ids)&&spec.ids.length,'source_ids_invalid');
 if(spec.upstream_failure){need(['http_error','collection_failed','schema_changed','missing_month'].includes(spec.upstream_failure),'failure_code_invalid');need(false,spec.upstream_failure);}
 const evidence=Object.fromEntries(Object.entries(spec.files).map(([k,v])=>[k,pinned(v)]));
 let series=[],collection={status:'not_attempted',mode:spec.mode,last_successful_collection:null};
 if(spec.kind==='observatory'){
  const d=JSON.parse(evidence.snapshot.raw);need(d.private_only===true,'private_snapshot_required');series=spec.ids.map(id=>{const found=d.indicators.filter(s=>s.id===id);need(found.length===1,'indicator_missing_or_duplicate');return structuredClone(found[0]);});
 }else if(spec.kind==='macro'){
  const archive=JSON.parse(evidence.archive.raw),db=JSON.parse(evidence.snapshot.raw),config=JSON.parse(evidence.config.raw),health=JSON.parse(evidence.health.raw);
  need(db.schema_version===1&&db.mode==='verified_official_statistics','official_macro_contract_invalid');
  const projected=python({kind:'macro',archive:evidence.archive.path,config:evidence.config.path,policy:evidence.policy.path,require_tourgo:spec.ids.some(id=>['receipts','payments'].includes(id)),at});
  need(Number.isFinite(Date.parse(db.generated_at))&&Date.parse(db.generated_at)<=Date.parse(at)&&Number.isFinite(Date.parse(health.checked_at))&&Date.parse(health.checked_at)<=Date.parse(at),'upstream_clock_invalid');
  const aliases={inbound:'kto_inbound',outbound:'kto_outbound',receipts:'kto_tourism_receipts',payments:'kto_tourism_expenditure'};
  series=spec.ids.map(id=>{
   const iid=aliases[id],cfg=config.indicators.find(i=>i.id===iid),rr=db.indicators.filter(s=>s.id===iid),pp=projected.indicators.find(s=>s.id===iid);need(cfg&&rr.length===1&&pp&&cfg.enabled&&rr[0].enabled&&rr[0].connected&&pp.connected,'macro_permission_or_connection_blocked');
   const s=rr[0],def=registry.find(x=>x.id===id);need(s.unit===cfg.unit&&s.definition===cfg.definition&&s.source_id===cfg.source_id&&same(s.observations,pp.observations)&&same(s.latest,pp.latest)&&s.latest_period===pp.latest_period,'macro_ledger_projection_mismatch');
   const h=health.sources.filter(s=>s.id===cfg.source_id);need(h.length===1&&!['error','failed'].includes(h[0].status),'upstream_collection_failed');need(['ok','skipped','not_due'].includes(h[0].status)||cfg.source_id==='tourgo_tourism_balance'&&h[0].status==='manual_update_pending','upstream_health_unverified');
   collection={status:h[0].status==='manual_update_pending'?'manual_update_pending':'upstream_verified',mode:spec.mode,last_successful_collection:h[0].last_successful_check||null,health_checked_at:health.checked_at};
   const rows=s.observations.map(o=>{
    need(o.unit===cfg.unit&&o.frequency==='M'&&Number.isSafeInteger(o.value)&&o.value>=0,'macro_value_unit_invalid');
    const tourgo=['receipts','payments'].includes(id);need(o.publisher===(tourgo?'한국문화관광연구원 관광지식정보시스템(TOURGO)':'한국관광공사')&&['not_stated','provisional','final'].includes(o.finality),'macro_metadata_changed');need(o.verification_status===(tourgo?'official_tourgo_file_validated':'official_file_validated'),'official_file_not_verified');
    need(o.collection_method===(tourgo?'operator_supplied_official_excel_export':'official_public_xlsx'),'collection_method_changed');
    const u=new URL(o.source_url);need(u.protocol==='https:'&&!u.username&&!u.password&&(tourgo?o.source_url==='https://know.tour.go.kr/stat/koreaTourIncomeDis19Re.do':u.hostname==='datalab.visitkorea.or.kr'&&u.pathname==='/site/portal/ex/bbs/View.do'),'official_source_changed');
    const fileHash=o.file_sha256||archive.indicators[iid]?.observations?.[o.period]?.file_sha256;need(/^[a-f0-9]{64}$/.test(fileHash||''),'official_file_hash_missing');
    if(tourgo)need(o.period>='2021-01'&&o.period<='2026-09','tourgo_scope_exceeded');else need(o.rights==='KOGL-0','kto_rights_changed');
    return {period:o.period,value:String(o.value),finality:o.finality,revision:o.revision_status||'original',source_url:o.source_url,source_hash:fileHash,collected_at:o.last_collected_at||o.first_collected_at||null,original_publication_at:o.original_publication_at??null,release_published_at:o.release_published_at??null};
   });return {...def,source_definition:cfg.definition,rows};
  });
 }else if(spec.kind==='kcti'){
  const d=python({kind:'kcti',raw:evidence.raw.path,info:evidence.info.path,retrieved_at:spec.retrieved_at});need(d.indicator_id==='research_kcti_tourism_travel_production_2020'&&d.source_sha256===evidence.raw.sha256&&d.metadata_sha256===evidence.info.sha256,'kcti_identity_invalid');need(d.identity_sha256===spec.identity_sha256,'kcti_definition_changed');
  const def=registry.find(s=>s.id==='production');series=[{...def,rows:d.records.map(o=>({period:o.period,value:o.value,finality:o.finality,revision:'original',source_url:d.source_url,source_hash:d.source_sha256,collected_at:d.retrieved_at,original_publication_at:null}))}];
 }else need(false,'source_adapter_unsupported');
 need(series.length===spec.ids.length&&series.every(s=>spec.ids.includes(s.id)),'source_membership_changed');
 for(const s of series)validateSeries(s,registry.find(x=>x.id===s.id),analysisMonth);
 return {series:series.map(transforms),evidence,collection};
}
function diff(before,after){
 const changes=[];for(const s of after){const old=before?.find(v=>v.id===s.id);if(!old){for(const row of s.rows)changes.push({id:s.id,period:row.period,kind:'added'});continue;}
 need(s.unit===old.unit&&s.definition===old.definition,'indicator_identity_changed');const oldMap=new Map(old.rows.map(r=>[r.period,r])),next=new Map(s.rows.map(r=>[r.period,r]));
 need([...oldMap.keys()].every(p=>next.has(p))&&s.rows[0].period===old.rows[0].period,'history_range_regressed');
 for(const row of s.rows){const prior=oldMap.get(row.period);if(!prior)changes.push({id:s.id,period:row.period,kind:'added'});else if(['value','finality','revision'].some(k=>prior[k]!==row[k]))changes.push({id:s.id,period:row.period,kind:'revision',before:{value:prior.value,finality:prior.finality,revision:prior.revision},after:{value:row.value,finality:row.finality,revision:row.revision}});}
 }return changes;
}
module.exports={ROOT,sha,need,pinned,loadSource,validateSeries,transforms,diff};
