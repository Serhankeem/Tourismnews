/* Private research composition only. Existing v2.1 engine remains unchanged. */
'use strict';
const B=require('./balanced-weather.js'),R=require('./runtime.cjs'),M=B.math;
const VERSION='balanced-rating-b-v3.0-research.1',IDS=Object.freeze(['inbound','receipts','outbound','payments']);
const F=n=>M.frac(BigInt(n)),sign=x=>M.cmp(M.unexact(x),F(0));
function compose(axes,weights=[25,25,25,25]){
 if(axes.length!==4||axes.some((a,i)=>a.id!==IDS[i])||weights.length!==4||weights.some(w=>!Number.isSafeInteger(w)||w<=0)||weights.reduce((a,b)=>a+b,0)!==100)throw Error('composition_contract_invalid');
 let p=F(0),d=0;
 const contributions=axes.map((a,i)=>{const pct=M.unexact(a.percentile_exact),s=sign(a.yoy_exact);if(M.cmp(pct,F(0))<0||M.cmp(pct,F(100))>0)throw Error('percentile_out_of_range');p=M.sum(p,M.scale(pct,BigInt(weights[i]),100n));d+=s;const c=M.sum(M.scale(M.sub(pct,F(50)),BigInt(2*weights[i]),500n),F(5*s));return {id:a.id,direction:s,contribution_exact:M.exact(c),contribution:M.text(c,2)};});
 const unbounded=M.sum(M.sum(F(50),M.scale(M.sub(p,F(50)),2n,5n)),F(5*d)),rating=M.cmp(unbounded,F(0))<0?F(0):M.cmp(unbounded,F(100))>0?F(100):unbounded;
 return {rating:M.text(rating,2),rating_exact:M.exact(rating),mean_strength:M.text(p),mean_strength_exact:M.exact(p),direction_balance:d,contributions};
}
function evaluate(data,sources,options={}){
 const out={model_version:VERSION,adoption_status:'research_candidate',private_only:true,publication_approved:false,overall_weather:null,status:'withheld',period:null,rating:null,axes:[],warnings:['retrospective_current_vintage','international_flows_not_whole_tourism_industry','nominal_USD_not_real_consumption','strength_and_direction_share_yoy_information']};
 try{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(data?.analysisMonth||''))throw Error('analysis_month_invalid');
  const series=IDS.map(id=>{const ss=data.indicators.filter(s=>s.id===id);if(ss.length!==1)throw Error('indicator_missing_or_duplicate');return ss[0];});
  const latest=series.map(s=>s.rows.filter(r=>r.period<data.analysisMonth).map(r=>r.period).sort().at(-1));if(latest.some(x=>!x))throw Error('series_empty');
  const period=options.period||latest.sort()[0];out.period=period;
  if(!series.every(s=>s.rows.some(r=>r.period===period)))throw Error('target_observation_missing');
  const markets=['Inbound','Outbound'].map(m=>R.evaluate(data,sources,m,{period,reference:options.reference||24}));
  const bad=markets.find(m=>m.status!=='observed_research');if(bad)throw Error(bad.reason||'market_unavailable');
  const axes=markets.flatMap(m=>m.axes);Object.assign(out,compose(axes,options.weights),{status:'observed_research',axes,markets,reference_months:options.reference||24,weights:options.weights||[25,25,25,25],smoothing_months:3});
  const lag=(Number(data.analysisMonth.slice(0,4))-Number(period.slice(0,4)))*12+Number(data.analysisMonth.slice(5))-Number(period.slice(5));out.lag_months=lag;out.presentation_scope=lag>3?'historical_observation':'research_observation';
  return out;
 }catch(e){out.reason=e.message;return out;}
}
function history(data,sources){const rows=[];const first=IDS.map(id=>data.indicators.find(s=>s.id===id)?.rows.map(r=>r.period).sort()[0]).filter(Boolean).sort().at(-1);if(!first)return rows;for(let p=B.shift(first,38);p<data.analysisMonth;p=B.shift(p,1)){const r=evaluate(data,sources,{period:p});if(r.status==='observed_research')rows.push(r);}return rows;}
module.exports=Object.freeze({VERSION,IDS,compose,evaluate,history});
