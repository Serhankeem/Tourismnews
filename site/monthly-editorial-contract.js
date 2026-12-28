/* Public structure/evidence contract. Authorization remains at the existing Gate. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MonthlyEditorialContract=factory();})(globalThis,function(){
'use strict';const READER='monthly-editorial-reader-v1.0',RULES='monthly-editorial-rules-v1.0',HUMAN='human-editorial-v1.0';
const LABELS={overall:'01. Overall Rating — 종합 성장 활력',inbound:'02. Inbound — 방한 관광 흐름',outbound:'03. Outbound — 해외여행 흐름',signals:'04. Market Signals — 종합 관찰',methodology:'05. Methodology — 지표를 읽는 방법'},IDS=Object.keys(LABELS);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===[...keys].sort().join('|'),text=x=>typeof x==='string'&&x.length>0&&x.length<=6000,hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const stable=o=>JSON.stringify(o===null||typeof o!=='object'?o:Array.isArray(o)?o.map(v=>JSON.parse(stable(v))):Object.fromEntries(Object.keys(o).sort().map(k=>[k,JSON.parse(stable(o[k]))])));
function value(o,path){return path.split('.').reduce((v,k)=>v&&Object.hasOwn(v,k)?v[k]:undefined,o);}
function base(p){const {editorial,...b}=p;return {...b,schema_version:3,kind:'international_relative_rating_public'};}
function sourceBody(p){const {issued_at,...body}=base(p);return body;}
const pathAllowed=s=>/^(period|methodology_version|reference|latest_periods|limitations|rating|historical_rating|report\.(previous_period|previous_rating|change|inbound_strength|outbound_strength)|axes\.[0-3]\.(value|yoy|smoothed_yoy|relative_score|unit|definition|finality|revision|source\.url))$/.test(s);
function valid(e,p){
 if(!exact(e,['guideline_version','ruleset_version','reader_version','origin','source_content_sha256','manuscript_sha256','title','subtitle','summary','facts','sections','coverage','revision','supersedes','correction_note'])||e.guideline_version!=='1.0'||e.reader_version!==READER||!['human_editorial','rules_generated'].includes(e.origin)||e.ruleset_version!==(e.origin==='human_editorial'?HUMAN:RULES)||!hash(e.source_content_sha256)||!hash(e.manuscript_sha256)||!['title','subtitle','summary'].every(k=>text(e[k])))return false;
 if(!/^e[1-9][0-9]*$/.test(e.revision)||(e.revision==='e1'?(e.supersedes!==null||e.correction_note!==null):(!hash(e.supersedes)||!text(e.correction_note))))return false;
 if(!e.facts||Array.isArray(e.facts)||Object.keys(e.facts).length>80)return false;
 for(const [id,f] of Object.entries(e.facts))if(!/^[a-z][a-z0-9_]{0,63}$/.test(id)||!exact(f,['path'])||!pathAllowed(f.path)||value(p,f.path)===undefined)return false;
 for(let i=0;i<4;i++)for(const k of ['value','yoy','smoothed_yoy','relative_score','unit','definition','finality','revision'])if(!Object.values(e.facts).some(f=>f.path===`axes.${i}.${k}`))return false;
 if(!['source_kto','source_tourgo','period','reference','limitations'].every(k=>e.facts[k])||e.facts.source_kto.path!=='axes.0.source.url'||e.facts.source_tourgo.path!=='axes.1.source.url')return false;
 if(!Array.isArray(e.sections)||e.sections.map(s=>s.id).join('|')!==IDS.join('|')||!Array.isArray(e.coverage))return false;
 const covered=[];for(const s of e.sections){if(!exact(s,['id','label','heading','paragraphs'])||s.label!==LABELS[s.id]||!text(s.heading)||!Array.isArray(s.paragraphs)||s.paragraphs.length<1||s.paragraphs.length>8)return false;for(const [i,r] of s.paragraphs.entries()){if(!exact(r,['id','text','evidence','rule_id'])||r.id!==s.id+'-'+(i+1)||!text(r.text)||!Array.isArray(r.evidence)||!r.evidence.length||r.evidence.some(id=>!Object.hasOwn(e.facts,id))||r.rule_id!==(e.origin==='human_editorial'?HUMAN:('rule-'+s.id+'-'+(i+1))))return false;covered.push(r.id);}}
 return covered.join('|')===e.coverage.join('|')&&new Set(covered).size===covered.length;
}
return Object.freeze({READER,RULES,HUMAN,LABELS,IDS,exact,stable,value,base,sourceBody,valid});
});
