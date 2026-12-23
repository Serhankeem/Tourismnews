/* One preregistered private challenger. Baseline B and v2.1 stay untouched. */
'use strict';
const B=require('./balanced-weather.js'),V=require('./rating-b.cjs'),M=B.math;
const VERSION='balanced-rating-b-continuous-v3.0-research.1',F=n=>M.frac(BigInt(n));
const abs=x=>M.cmp(x,F(0))<0?M.scale(x,-1n):x;
function median(values){
 if(!values.length)throw Error('direction_reference_missing');
 const a=[...values].sort(M.cmp),m=Math.floor(a.length/2);
 return a.length%2?a[m]:M.scale(M.sum(a[m-1],a[m]),1n,2n);
}
function direction(y,s){
 if(M.cmp(s,F(0))<=0)throw Error('direction_scale_not_positive');
 const denominator=M.sum(s,abs(y));
 return M.frac(y.n*denominator.d,y.d*denominator.n);
}
function scaleFor(data,id,period,reference){
 const series=data.indicators.find(s=>s.id===id),map=new Map(series.rows.map(r=>[r.period,r]));
 return median(Array.from({length:reference},(_,i)=>abs(M.yoy(map,B.shift(period,-i-1)))));
}
function evaluate(data,sources,options={}){
 const baseline=V.evaluate(data,sources,options);
 const out={...baseline,model_version:VERSION,baseline_model_version:V.VERSION,rating:null,rating_exact:null,contributions:[],direction_terms:[],adoption_status:'research_candidate',overall_weather:null};
 if(baseline.status!=='observed_research')return out;
 try{
  let total=F(0);
  const contributions=baseline.axes.map((axis,i)=>{
   const y=M.unexact(axis.yoy_exact),s=scaleFor(data,axis.id,baseline.period,baseline.reference_months),g=direction(y,s),directionPart=M.scale(g,5n),strengthPart=M.scale(M.sub(M.unexact(axis.percentile_exact),F(50)),BigInt(2*baseline.weights[i]),500n),c=M.sum(strengthPart,directionPart);
   total=M.sum(total,directionPart);
   out.direction_terms.push({id:axis.id,scale_exact:M.exact(s),scale_pp:M.text(s),normalized_exact:M.exact(g),normalized:M.text(g),direction_contribution_exact:M.exact(directionPart),direction_contribution:M.text(directionPart,2)});
   return {id:axis.id,direction:M.cmp(y,F(0)),contribution_exact:M.exact(c),contribution:M.text(c,2),strength_contribution_exact:M.exact(strengthPart),direction_contribution_exact:M.exact(directionPart)};
  });
  const raw=M.sum(M.sum(F(50),M.scale(M.sub(M.unexact(baseline.mean_strength_exact),F(50)),2n,5n)),total),clipped=M.cmp(raw,F(0))<0?F(0):M.cmp(raw,F(100))>0?F(100):raw;
  return {...out,rating:M.text(clipped,2),rating_exact:M.exact(clipped),contributions,direction_component_exact:M.exact(total),direction_component:M.text(total),methodology:{direction:'y/(s+abs(y))',scale:'median_absolute_prior_raw_yoy',reference:baseline.reference_months,coefficient:'5/1',P_coefficient:'2/5',zero_scale:'withhold'},warnings:[...out.warnings,'P_is_still_discrete','historical_scale_can_change','not_an_absolute_growth_classification']};
 }catch(e){return {...out,status:'withheld',reason:e.message,axes:[],markets:[],direction_terms:[],rating:null,rating_exact:null};}
}
module.exports=Object.freeze({VERSION,median,direction,scaleFor,evaluate});
