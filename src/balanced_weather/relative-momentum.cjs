/* One purpose-based private candidate. No empirical rank or sign-count input. */
'use strict';
const B=require('./balanced-weather.js'),V=require('./rating-b.cjs'),C=require('./rating-b-continuous.cjs'),M=B.math;
const VERSION='international-relative-growth-momentum-v1.0-research.1',F=n=>M.frac(BigInt(n));
const abs=x=>M.cmp(x,F(0))<0?M.scale(x,-1n):x;
function dispersion(reference){
 if(reference.length<2)throw Error('relative_reference_missing');
 const a=[...reference].sort(M.cmp),n=a.length;
 // Equivalent to mean |r_j-r_k| over j<k, without quadratic summation.
 const total=a.reduce((s,r,j)=>M.sum(s,M.scale(r,BigInt(2*j-n+1))),F(0));
 const g=M.scale(total,2n,BigInt(n*(n-1)));
 if(M.cmp(g,F(0))<=0)throw Error('relative_reference_degenerate');
 return g;
}
function exactSum(terms){if(!terms.length)return F(0);let a=terms;while(a.length>1){const next=[];for(let j=0;j<a.length;j+=2)next.push(j+1<a.length?M.sum(a[j],a[j+1]):a[j]);a=next;}return a[0];}
function score(x,reference,scale=dispersion(reference)){
 if(M.cmp(scale,F(0))<=0)throw Error('relative_reference_degenerate');
 const balance=exactSum(reference.map(r=>C.direction(M.sub(x,r),scale)));
 return M.sum(F(50),M.scale(balance,50n,BigInt(reference.length)));
}
function weighted(axes,weights){
 if(axes.length!==4||weights.length!==4||weights.some(w=>!Number.isSafeInteger(w)||w<=0)||weights.reduce((a,b)=>a+b,0)!==100)throw Error('relative_weights_invalid');
 return exactSum(axes.map((a,i)=>M.scale(M.unexact(a.axis_score_exact),BigInt(weights[i]),100n)));
}
function evaluate(data,sources,options={}){
 const base=V.evaluate(data,sources,options),result={model_version:VERSION,purpose:'relative_growth_momentum_of_international_tourism_flows',private_only:true,publication_approved:false,adoption_status:'research_candidate',overall_weather:null,status:'withheld',period:base.period,rating:null,axes:[],reason:base.reason,warnings:['retrospective_current_vintage','not_industry_cycle_or_forecast','nominal_USD_not_real_consumption','high_score_does_not_imply_positive_yoy']};
 if(base.status!=='observed_research')return result;
 try{
  const axes=base.axes.map(a=>{
   const refs=a.reference_values.map(r=>M.unexact(r.exact)),scale=dispersion(refs),value=score(M.unexact(a.smoothed_exact),refs,scale);
   const {percentile,percentile_exact,lower_count,tie_count,...facts}=a;
   return {...facts,scale_exact:M.exact(scale),scale_pp:M.text(scale),axis_score_exact:M.exact(value),axis_score:M.text(value,2)};
  });
  const rating=weighted(axes,base.weights);
  return {...result,status:'observed_research',reason:null,rating:M.text(rating,2),rating_exact:M.exact(rating),axes,weights:base.weights,reference_months:base.reference_months,smoothing_months:3,lag_months:base.lag_months,presentation_scope:base.presentation_scope,raw_signs:axes.map(a=>({id:a.id,sign:M.cmp(M.unexact(a.yoy_exact),F(0))})),methodology:{center:50,amplitude:50,scale:'reference_Gini_mean_difference',kernel:'relative_gap/(scale+absolute_relative_gap)',neutrality:'same_reference_sample_mean_50_not_zero_growth',percentile_or_direction_bonus_used:false}};
 }catch(e){return {...result,reason:e.message};}
}
module.exports=Object.freeze({VERSION,dispersion,score,weighted,evaluate});
