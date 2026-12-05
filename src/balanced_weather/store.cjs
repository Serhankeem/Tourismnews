/* Private evidence snapshots + immutable run manifests. Never a second statistics ledger. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),I=require('./input.cjs'),O=require('./observatory.js'),R=require('./runtime.cjs'),same=require('node:util').isDeepStrictEqual;
const {need,sha}=I;
const encode=x=>Buffer.from(JSON.stringify(x,null,2)+'\n');
function privateRoot(root){need(path.isAbsolute(root)&&path.resolve(root)===root,'private_root_required');let p=root;for(;;){need(!['site','data'].includes(path.basename(p)),'public_output_forbidden');if(fs.existsSync(p))need(fs.realpathSync(p)===p,'output_symlink_forbidden');const git=path.join(p,'.git');need(!fs.existsSync(git)||!fs.statSync(git).isFile()&&!fs.existsSync(path.join(git,'HEAD')),'output_inside_repository');if(path.dirname(p)===p)break;p=path.dirname(p);}return root;}
function immutable(p,raw){fs.mkdirSync(path.dirname(p),{recursive:true,mode:0o700});need(fs.realpathSync(path.dirname(p))===path.dirname(p),'stored_directory_symlink');if(fs.existsSync(p)){need(!fs.lstatSync(p).isSymbolicLink()&&fs.readFileSync(p).equals(raw),'stored_object_corrupt');return;}const fd=fs.openSync(p,'wx',0o600);try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function atomic(p,raw){need(!fs.existsSync(p)||!fs.lstatSync(p).isSymbolicLink(),'pointer_symlink_forbidden');const tmp=p+'.pending-'+process.pid;const fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}try{fs.renameSync(tmp,p);const d=fs.openSync(path.dirname(p),'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
function object(root,raw){const h=sha(raw);immutable(path.join(root,'objects',h),raw);return h;}
function readObject(root,h){need(/^[a-f0-9]{64}$/.test(h||''),'manifest_reference_invalid');const p=path.join(root,'objects',h);need(fs.realpathSync(p)===p&&!fs.lstatSync(p).isSymbolicLink(),'stored_object_corrupt');const raw=fs.readFileSync(p);need(sha(raw)===h,'stored_object_corrupt');return raw;}
function pinSpec(root,spec){const files={};for(const [k,f] of Object.entries(spec.files)){const x=I.pinned(f),h=object(root,x.raw);files[k]={path:'objects/'+h,sha256:h};}return {...spec,files};}
function load(root){privateRoot(root);const p=path.join(root,'CURRENT.json');if(!fs.existsSync(p)){need(!fs.existsSync(path.join(root,'objects')),'head_missing_with_history');return null;}need(!fs.lstatSync(p).isSymbolicLink(),'pointer_symlink_forbidden');const pointer=JSON.parse(fs.readFileSync(p)),m=JSON.parse(readObject(root,pointer.sha256));need(m.schema_version===1&&m.private_only===true&&m.publication_approved===false,'manifest_invalid');return {hash:pointer.sha256,manifest:m};}
function decorate(template,indicators,sources,analysisMonth){return {...template,analysisMonth,indicators:template.indicators.map(def=>{const s=indicators.find(s=>s.id===def.id),source=sources.find(x=>x.status.ids.includes(def.id)),latest=s.rows.at(-1).period;return {...s,source_id:source.status.id,latest_period:latest,input_state:source.status.input_state,latest_input_is_retained:source.status.input_state!=='verified_snapshot',freshness:{analysis_month:analysisMonth,observation_month:latest,age_months:(+analysisMonth.slice(0,4)-+latest.slice(0,4))*12+(+analysisMonth.slice(5)-+latest.slice(5))},usage:{private_analysis_allowed:source.status.private_analysis_allowed,publication_approved:false,publication_permission:source.status.publication_permission}};})};}
function materialize(root,loaded=load(root),options={}){
 need(loaded,'no_validated_input');const m=loaded.manifest,indicators=[];
 for(const source of m.sources){const files={};for(const [key,f] of Object.entries(source.spec.files)){readObject(root,f.sha256);files[key]={path:path.join(root,'objects',f.sha256),sha256:f.sha256};}const d=I.loadSource({...source.spec,files},m.template.indicators,m.analysis_month,source.validated_at);indicators.push(...d.series);}
 const analysisMonth=options.analysisMonth||m.analysis_month;const data=decorate(m.template,indicators,m.sources,analysisMonth);need(O.valid(data),'input_contract_invalid');let sources=m.sources.map(s=>s.status);const attemptPath=path.join(root,'LAST_ATTEMPT.json');if(!options.ignoreAttempt&&fs.existsSync(attemptPath)){need(!fs.lstatSync(attemptPath).isSymbolicLink(),'attempt_symlink_forbidden');const attempt=JSON.parse(fs.readFileSync(attemptPath));if(attempt.status!=='completed'||attempt.manifest!==loaded.hash)sources=sources.map(s=>({...s,input_state:'failed_retained',error_code:'private_update_incomplete_or_failed',collection:{...s.collection,status:'failed_update_previous_values_retained'}}));}for(const s of data.indicators){const state=sources.find(v=>v.ids.includes(s.id));s.input_state=state.input_state;s.latest_input_is_retained=state.input_state!=='verified_snapshot';}return {data,sources,input_manifest_sha256:loaded.hash,results:R.results(data,sources)};
}
function commit(root,plan,{analysisMonth,at,synthetic=false,beforeCommit}={}){
 privateRoot(root);need(plan.schema_version===1&&plan.private_only===true&&plan.publication_approved===false,'private_plan_required');need(/^\d{4}-(0[1-9]|1[0-2])$/.test(analysisMonth||'')&&typeof at==='string'&&/(Z|[+-]\d{2}:\d{2})$/.test(at)&&Number.isFinite(Date.parse(at)),'analysis_clock_required');
 need(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(new Date(at))===analysisMonth,'analysis_clock_mismatch');
 fs.mkdirSync(root,{recursive:true,mode:0o700});const lock=path.join(root,'.update-lock');try{fs.mkdirSync(lock,{mode:0o700});}catch{need(false,'update_in_progress');}
 try{
  atomic(path.join(root,'LAST_ATTEMPT.json'),encode({at,status:'updating',manifest:null}));
  const before=load(root),old=before?materialize(root,before,{ignoreAttempt:true}):null;
  if(before){need(Date.parse(at)>=Date.parse(before.manifest.at),'run_time_reversed');need(same(plan.template,before.manifest.template),'input_definition_changed');need(same(plan.sources.map(s=>[s.id,s.ids]),before.manifest.sources.map(s=>[s.spec.id,s.spec.ids])),'source_membership_changed');}
  const ids=plan.sources.flatMap(s=>s.ids);need(new Set(ids).size===ids.length&&same([...ids].sort(),plan.template.indicators.map(s=>s.id).sort()),'source_coverage_invalid');
  const sources=[],indicators=[],changes=[];
  for(const spec of plan.sources){const previous=before?.manifest.sources.find(s=>s.spec.id===spec.id);let accepted,status,series;
   try{
    const incoming=I.loadSource(spec,plan.template.indicators,analysisMonth,at);const delta=I.diff(old?.data.indicators.filter(s=>spec.ids.includes(s.id)),incoming.series);accepted=pinSpec(root,spec);series=incoming.series;changes.push(...delta.map(d=>({...d,source_id:spec.id})));
    status={id:spec.id,ids:spec.ids,input_state:'verified_snapshot',read_state:delta.length?'changed':'unchanged',new_observations:delta.filter(d=>d.kind==='added').length,revisions:delta.filter(d=>d.kind==='revision').length,collection:incoming.collection,automatic_collection:false,private_analysis_allowed:true,publication_permission:spec.publication_permission||'not_approved',publication_approved:false,error_code:null};
   }catch(e){
    if(!previous)throw Object.assign(Error('initial_source_not_ready'),{safe:'initial_source_not_ready'});
    accepted=previous.spec;series=old.data.indicators.filter(s=>spec.ids.includes(s.id));status={...previous.status,input_state:'failed_retained',read_state:'rejected',collection:{...previous.status.collection,status:'failed_update_previous_values_retained'},error_code:e.safe||'source_read_or_validation_failed',private_analysis_allowed:spec.private_analysis_allowed===true,new_observations:0,revisions:0};
   }
   status.latest_observation_by_id=Object.fromEntries(series.map(s=>[s.id,s.rows.at(-1).period]));sources.push({spec:accepted,status,validated_at:status.input_state==='verified_snapshot'?at:previous.validated_at});indicators.push(...series);
  }
  const data=decorate(plan.template,indicators,sources,analysisMonth);need(O.valid(data),'input_contract_invalid');
  const evaluated=R.results(data,sources.map(s=>s.status));
  const payload={schema_version:1,private_only:true,publication_approved:false,operational_activation:false,analysis_month:analysisMonth,at,synthetic,previous_manifest:before?.hash||null,template:plan.template,sources,changes,results:evaluated};
  // Reread every original file: TOCTOU changes abort before pointer publication.
  for(const s of plan.sources)if(sources.find(v=>v.spec.id===s.id).status.input_state==='verified_snapshot')for(const f of Object.values(s.files))I.pinned(f);
  if(beforeCommit)beforeCommit();const raw=encode(payload),h=object(root,raw);
  atomic(path.join(root,'CURRENT.json'),encode({sha256:h}));atomic(path.join(root,'LAST_ATTEMPT.json'),encode({at,status:'completed',manifest:h}));return {manifest_sha256:h,...materialize(root,{hash:h,manifest:payload})};
 }catch(e){try{atomic(path.join(root,'LAST_ATTEMPT.json'),encode({at,status:'failed',manifest:null,error_code:e.safe||'private_update_failed'}));}catch{}throw e;}finally{fs.rmdirSync(lock);}
}
module.exports={privateRoot,load,materialize,commit,readObject,encode};
