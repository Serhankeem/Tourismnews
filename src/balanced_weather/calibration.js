/* Private v2.1 Weather calibration. v2.0 Rating and exact fractions are unchanged. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./balanced-weather.js'));else root.BalancedCalibration=factory(root.BalancedWeather);})(globalThis,function(B){
'use strict';
const VERSION='balanced-market-weather-v2.1-calibration.1',CANDIDATES=Object.freeze(['baseline','direction_3m','percentile_buffer_5','confirm_2','confirm_2_direction_guard']);
const names={sunny:'맑음',partly:'구름 조금',cloudy:'흐림',rain:'비'};
const family=code=>code==='sunny'||code==='partly'?'up':code==='rain'?'down':code==='cloudy'?'mixed_or_zero':null;
const desired=direction=>direction==='both_increase'?'up':direction==='both_decrease'?'down':['mixed','zero_included'].includes(direction)?'mixed_or_zero':null;
const sign=s=>B.math.cmp(B.math.unexact(s),B.math.frac(0n));
function classification(axes,field){const ss=axes.map(a=>sign(a[field]));return ss.every(s=>s>0)?'both_increase':ss.every(s=>s<0)?'both_decrease':ss.some(s=>s>0)&&ss.some(s=>s<0)?'mixed':'zero_included';}
function qualifies(r,threshold){return r.axes.every(a=>sign(a.smoothed_exact)>0&&sign(a.momentum_exact)>=0&&B.math.cmp(B.math.unexact(a.percentile_exact),B.math.frac(BigInt(threshold)))>=0);}
function codeFor(r,dir,threshold=50){return dir==='both_increase'?(qualifies(r,threshold)?'sunny':'partly'):dir==='both_decrease'?'rain':'cloudy';}
function calibrate(rows,candidate='baseline'){
 if(!CANDIDATES.includes(candidate))throw Error('calibration_candidate_invalid');
 let previousPeriod=null,accepted=null,pending=null,pendingCount=0;
 return rows.map(r=>{
  const contiguous=previousPeriod&&B.shift(previousPeriod,1)===r.period;
  if(!contiguous){accepted=null;pending=null;pendingCount=0;}
  previousPeriod=r.period;
  if(r.status!=='observed_research'||!r.weather){accepted=null;pending=null;pendingCount=0;return {...r,calibration_version:VERSION,calibration_candidate:candidate,calibrated_weather:null,weather_direction:null,raw_direction:r.direction};}
  let dir=r.direction,proposal=r.weather.code,output=proposal;
  if(candidate==='direction_3m'){dir=classification(r.axes,'smoothed_exact');proposal=codeFor(r,dir);output=proposal;}
  if(candidate==='percentile_buffer_5'){
   // Buffer ONLY the relative-rank boundary. Actual direction, positive smooth and momentum gates remain immediate.
   const threshold=accepted==='sunny'?45:55;proposal=codeFor(r,dir,threshold);output=proposal;
  }
  if(candidate==='confirm_2'||candidate==='confirm_2_direction_guard'){
   const immediate=accepted===null||candidate==='confirm_2_direction_guard'&&family(proposal)!==family(accepted);
   if(immediate||proposal===accepted){output=proposal;pending=null;pendingCount=0;}
   else{if(pending===proposal)pendingCount++;else{pending=proposal;pendingCount=1;}output=pendingCount>=2?proposal:accepted;if(pendingCount>=2){pending=null;pendingCount=0;}}
  }
  accepted=output;
  return {...r,calibration_version:VERSION,calibration_candidate:candidate,raw_direction:r.direction,weather_direction:dir,proposed_weather:proposal,calibrated_weather:{...r.weather,code:output,name:names[output],fact:candidate==='baseline'?r.weather.fact:'비교 후보 판정 · 실제 방향은 raw_direction 참조'},raw_family_expected:desired(r.direction),weather_family:family(output),direction_mismatch:family(output)!==desired(r.direction),pending_weather:pending,pending_count:pendingCount};
 });
}
function months(a,b){let out=[];for(let p=a;p<=b;p=B.shift(p,1))out.push(p);return out;}
function replay(data,market,options={}){
 const ids=B.MARKETS[market];if(!ids)throw Error('market_unknown');
 const target=options.through||ids.map(id=>data.indicators.find(s=>s.id===id)?.rows.map(r=>r.period).filter(p=>p<data.analysisMonth).sort().at(-1)).sort()[0];
 if(!target)return [];
 return calibrate(months('2024-01',target).map(period=>B.rate(data,market,{period})),options.candidate||'baseline');
}
function freshness(r,analysisMonth,maxLag=3){
 const valid=p=>typeof p==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(p);
 if(!valid(analysisMonth)||!valid(r.period)||maxLag!==3)throw Error('freshness_policy_invalid');
 const lag=(Number(analysisMonth.slice(0,4))-Number(r.period.slice(0,4)))*12+Number(analysisMonth.slice(5))-Number(r.period.slice(5));
 const w=r.calibrated_weather||r.weather;
 if(lag<1||r.status!=='observed_research'||!w)return {...r,model_version:VERSION,weather:null,current_weather:null,historical_weather:null,presentation_scope:'withheld',freshness:{analysis_month:analysisMonth,observation_month:r.period,lag_months:lag,max_lag_months:3,reason:lag<1?'future_or_incomplete_month':'rating_unavailable'}};
 const historical=lag>3;
 return {...r,model_version:VERSION,weather:historical?null:w,current_weather:historical?null:w,historical_weather:historical?w:null,presentation_scope:historical?'historical_observation':'within_lag_limit_research',freshness:{analysis_month:analysisMonth,observation_month:r.period,lag_months:lag,max_lag_months:3,reason:historical?'older_than_three_months':'within_three_month_limit_not_realtime'},rating_model_version:B.VERSION,weather_policy_version:VERSION};
}
// Rating remains v2.0. Recommended v2.1 Weather preserves immediate actual direction; no stateful filter.
function explanation(r){
 if(r.status!=='observed_research')return {summary:'자료 적격성 또는 비교 이력 부족으로 판정을 유보합니다.',failed_conditions:[]};
 const failures=[];
 for(const a of r.axes){
  if(sign(a.smoothed_exact)<=0)failures.push({id:a.id,condition:'positive_smoothed_growth',text:a.name+'의 3개월 평균 YoY가 양수가 아님'});
  if(sign(a.momentum_exact)<0)failures.push({id:a.id,condition:'nonnegative_momentum',text:a.name+'의 평균 YoY 변화가 하락('+B.math.text(B.math.unexact(a.momentum_exact),2)+'%p)'});
  if(B.math.cmp(B.math.unexact(a.percentile_exact),B.math.frac(50n))<0)failures.push({id:a.id,condition:'individual_rank_at_least_50',text:a.name+'의 상대 위치가 50 미만('+B.math.text(B.math.unexact(a.percentile_exact),2)+')'});
 }
 const summary=r.direction==='both_increase'?(failures.length?'두 지표는 증가했습니다. '+failures.map(x=>x.text).join(' · ')+'으로 맑음 추가 조건을 충족하지 않습니다.':'두 지표 증가와 개별 강도·성장세 조건을 함께 충족합니다.'):r.direction==='both_decrease'?'두 지표가 모두 감소했습니다. 높은 상대 강도가 실제 감소를 상쇄하지 않습니다.':'두 지표의 증감 방향이 엇갈리거나 보합을 포함합니다. 평균 강도로 방향 차이를 덮지 않습니다.';
 return {summary,failed_conditions:failures};
}
function evaluate(data,market,options={}){
 const {analysis_month,...ratingOptions}=options,analysisMonth=analysis_month??data.analysisMonth;
 const base=B.rate({...data,analysisMonth},market,ratingOptions),r={...base,weather_explanation:explanation(base)};
 return r.period?freshness(calibrate([r],'baseline')[0],analysisMonth):{...r,model_version:VERSION,weather:null,current_weather:null,historical_weather:null,presentation_scope:'withheld'};
}
return Object.freeze({VERSION,CANDIDATES,calibrate,replay,freshness,evaluate,explanation,family,desired,classification});
});
