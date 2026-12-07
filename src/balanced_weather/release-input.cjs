/* Offline, four-series transport snapshot. Reuses store/official Macro validation.
 * Never fetches, approves, emits a public feed or touches the source runtime. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),S=require('./store.cjs'),I=require('./input.cjs');
const IDS=['inbound','receipts','outbound','payments'],OFFICIAL=['kto_inbound','kto_tourism_receipts','kto_outbound','kto_tourism_expenditure'];
function prepare(root,output,at){
 S.privateRoot(output);I.need(!fs.existsSync(output),'new_private_output_required');
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(new Date(at));
 const original=S.load(root),input=S.materialize(root,original,{analysisMonth:month});
 I.need(!original.manifest.synthetic&&IDS.every(id=>input.sources.some(s=>s.ids.includes(id)&&s.input_state==='verified_snapshot')),'verified_macro_release_input_required');
 const template=structuredClone(original.manifest.template);template.indicators=template.indicators.filter(s=>IDS.includes(s.id));template.defaultIds=[...IDS];template.annual=[];template.overlap=[];
 const sources=original.manifest.sources.filter(s=>s.spec.kind==='macro'&&s.spec.ids.some(id=>IDS.includes(id))).map(s=>structuredClone(s.spec));
 I.need(sources.flatMap(s=>s.ids).sort().join('|')===[...IDS].sort().join('|'),'four_series_macro_input_required');
 const evidence=path.join(output,'evidence');fs.mkdirSync(evidence,{recursive:true,mode:0o700});
 for(const spec of sources){
  for(const [key,f] of Object.entries(spec.files)){
   const d=JSON.parse(S.readObject(root,f.sha256));
   if(key==='snapshot')d.indicators=d.indicators.filter(i=>OFFICIAL.includes(i.id));
   if(key==='archive')d.indicators=Object.fromEntries(Object.entries(d.indicators).filter(([id])=>OFFICIAL.includes(id)));
   if(key==='config'){d.indicators=d.indicators.filter(i=>OFFICIAL.includes(i.id));d.sources=d.sources.filter(s=>['kto_monthly_statistics','tourgo_tourism_balance'].includes(s.id));}
   if(key==='health')d.sources=d.sources.filter(s=>['kto_monthly_statistics','tourgo_tourism_balance'].includes(s.id));
   const bytes=Buffer.from(JSON.stringify(d)+'\n'),sha=I.sha(bytes),dest=path.join(evidence,sha);if(!fs.existsSync(dest))fs.writeFileSync(dest,bytes,{flag:'wx',mode:0o600});spec.files[key]={path:dest,sha256:sha};
  }
 }
 const runtime=path.join(output,'runtime'),plan={schema_version:1,private_only:true,publication_approved:false,template,sources};
 const next=S.commit(runtime,plan,{analysisMonth:month,at});
 for(const id of IDS){const before=input.data.indicators.find(s=>s.id===id).rows,after=next.data.indicators.find(s=>s.id===id).rows;I.need(JSON.stringify(before)===JSON.stringify(after),'release_input_changed');}
 const loaded=S.load(runtime),objects={};for(const h of new Set([loaded.hash,...loaded.manifest.sources.flatMap(s=>Object.values(s.spec.files).map(f=>f.sha256))]))objects[h]=S.readObject(runtime,h).toString('utf8');
 return {runtime,input_manifest_sha256:loaded.hash,bundle:{head:loaded.hash,objects}};
}
if(require.main===module){try{const [root,output,at]=process.argv.slice(2),r=prepare(root,output,at);process.stdout.write(JSON.stringify(r));}catch(e){process.stderr.write(e.safe||'balanced_release_input_failed');process.exitCode=1;}}
module.exports={prepare};
