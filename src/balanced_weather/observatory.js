/* Pure observatory selectors. No scores, forecasts, normalization or networking. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Observatory=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const PERIOD=/^\d{4}-(0[1-9]|1[0-2])$/;
function shift(p,n){let [y,m]=p.split('-').map(Number);const q=y*12+m-1+n;return `${Math.floor(q/12)}-${String((q%12+12)%12+1).padStart(2,'0')}`;}
function months(start,end){const out=[];for(let p=start;p<=end;p=shift(p,1)){out.push(p);if(out.length>2000)throw Error('period_range_invalid');}return out;}
function valid(data){
 if(!data||data.private_only!==true||!PERIOD.test(data.analysisMonth)||!Array.isArray(data.indicators)||!data.indicators.length)return false;
 const ids=new Set();
 return data.indicators.every(s=>{if(!s.id||ids.has(s.id)||!s.unit||!Array.isArray(s.rows)||!s.rows.length)return false;ids.add(s.id);const seen=new Set();return s.rows.every(r=>{
  if(!PERIOD.test(r.period)||r.period>data.analysisMonth||seen.has(r.period))return false;seen.add(r.period);
  if(typeof r.value!=='string'||!/^\d+(\.\d+)?$/.test(r.value)||!Number.isFinite(Number(r.value)))return false;
  return ['yoy','smooth'].every(k=>r[k]===null||(typeof r[k]==='string'&&r[k].trim()!==''&&/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(r[k])&&Number.isFinite(Number(r[k]))));
 });});
}
function series(data,id){return data.indicators.find(s=>s.id===id);}
function latest(s){return s&&s.rows.reduce((a,r)=>!a||r.period>a?r.period:a,null);}
function row(s,p){return s?.rows.find(r=>r.period===p)||null;}
function context(data,ids,mode='latest',requested=null){
 if(!valid(data))return {ready:false,reasons:['input_contract_invalid'],expected:null,target:null,ids:[]};
 const unique=[...new Set(ids)],selected=unique.map(id=>series(data,id));
 if(selected.some(s=>!s))return {ready:false,reasons:['indicator_unknown'],expected:null,target:null,ids:unique};
 const latestById=Object.fromEntries(selected.map(s=>[s.id,latest(s)]));
 const expected=selected.length?Object.values(latestById).sort()[0]:null;
 const target=mode==='common'?(requested||expected):null;
 const result={ready:true,reasons:[],ids:unique,expected,target,latestById};
 if(mode==='latest')return result;
 if(!selected.length){result.ready=false;result.reasons=['no_selection'];return result;}
 if(!PERIOD.test(target||'')||target>expected){result.ready=false;result.reasons=['requested_period_unavailable'];return result;}
 const missing=selected.filter(s=>!row(s,target)).map(s=>s.id);
 if(missing.length){result.ready=false;result.reasons=['missing_observation'];result.missing=missing;}
 return result;
}
function observation(data,id,ctx,mode){
 const s=series(data,id);if(!s)return {state:'missing',row:null};
 if(mode==='common'&&!ctx.ids.includes(id))return {state:'excluded',row:null};
 if(mode==='common'&&!ctx.ready)return {state:'held',row:null};
 const r=row(s,mode==='common'?ctx.target:latest(s));
 return {state:r?'observed':'missing',row:r};
}
function compare(data,ids,ctx,mode){
 const selected=mode==='common'?ids.filter(id=>ctx.ids.includes(id)):ids;
 if(selected.length!==ids.length)return {state:'incomplete_selection',period:null};
 const c=mode==='common'?ctx:context(data,ids,'common');
 if(!c.ready)return {state:'missing',period:c.target};
 const rr=ids.map(id=>row(series(data,id),c.target));
 if(rr.some(r=>!r||r.yoy===null))return {state:'comparison_unavailable',period:c.target};
 const signs=rr.map(r=>Math.sign(Number(r.yoy)));
 return {state:signs.some(v=>v>0)&&signs.some(v=>v<0)?'different_directions':'same_or_zero_direction',period:c.target,signs};
}
function points(s,field,end,count=36){
 const start=count==='all'?s.rows.map(r=>r.period).sort()[0]:shift(end,-Number(count)+1);
 return months(start,end).map(period=>{const r=row(s,period),v=r?.[field];return {period,value:v===null||v===undefined?null:Number(v),raw:v??null};});
}
function segments(points){const parts=[];let current=[];for(const p of points){if(p.value===null){if(current.length)parts.push(current);current=[];}else current.push(p);}if(current.length)parts.push(current);return parts;}
function formatPct(v){
 if(v===null||v===undefined)return '—';
 const m=/^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(String(v));
 if(!m)return '—';
 const frac=m[3]||'',exponent=Number(m[4]||0);if(Math.abs(exponent)>500)return '—';
 const coefficient=BigInt(m[2]+frac),delta=frac.length-exponent-2;
 let scaled;if(delta>0){const divisor=10n**BigInt(delta);scaled=(coefficient+divisor/2n)/divisor;}else scaled=coefficient*(10n**BigInt(-delta));
 const sign=scaled===0n?'':m[1]==='-'?'-':'+';
 return `${sign}${scaled/100n}.${String(scaled%100n).padStart(2,'0')}%`;
}
return {shift,months,valid,series,latest,row,context,observation,compare,points,segments,formatPct};
});
