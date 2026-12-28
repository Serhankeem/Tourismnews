/* Private editorial QA, never publication authorization. No model calculation. */
'use strict';const crypto=require('crypto');
const IDS=['overall','inbound','outbound','signals','methodology'];
const digest=p=>crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');
function value(p,path){return path.split('.').reduce((o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined,p);}
function validate(d,p){
 const need=(v,c)=>{if(!v)throw Error(c);};
 need(d?.kind==='private_monthly_editorial_draft'&&d.private_only===true&&d.publication_approved===false&&d.editorial_status==='pending'&&d.publication_status==='not_requested','editorial_private_pending_required');
 need(d.guideline_version==='1.0'&&d.period===p.period&&d.source_content_sha256===digest(p),'editorial_source_binding_changed');
 need(['title','subtitle','summary'].every(k=>typeof d[k]==='string'&&d[k].length>0&&d[k].length<2000),'editorial_header_invalid');
 need(d.facts&&Object.keys(d.facts).length>0,'editorial_evidence_required');
 for(const f of Object.values(d.facts))need(typeof f.path==='string'&&JSON.stringify(value(p,f.path))===JSON.stringify(f.value)&&f.value!==undefined,'editorial_fact_changed');
 need(Array.isArray(d.sections)&&d.sections.map(s=>s.id).join('|')===IDS.join('|'),'editorial_five_sections_required');
 for(const s of d.sections){need(typeof s.label==='string'&&typeof s.heading==='string'&&s.paragraphs?.length>0,'editorial_section_invalid');for(const row of s.paragraphs)need(typeof row.text==='string'&&row.text.length>0&&row.text.length<=6000&&Array.isArray(row.evidence)&&row.evidence.length>0&&row.evidence.every(id=>Object.hasOwn(d.facts,id)),'editorial_claim_unmapped');}
 return d;
}
module.exports={digest,validate,value,IDS};
