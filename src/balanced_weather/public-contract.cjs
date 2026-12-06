/* Projection only. NEVER authorizes or writes a release. No new Rating/Weather calculation. */
'use strict';
const R=require('./runtime.cjs'),B=require('./balanced-weather.js');
const VERSION='balanced-market-weather-v2.1-calibration.1';
const PUBLIC_AXES=new Set(['inbound','receipts','outbound','payments']);
const HOSTS=new Set(['datalab.visitkorea.or.kr','know.tour.go.kr']);
function sourceURL(raw){try{const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password&&HOSTS.has(u.hostname)&&![...u.searchParams.keys()].some(k=>!['cbIdx','bcIdx','pageIndex','cateCont'].includes(k))&&!u.hash)return u.href;}catch{}throw Error('balanced_source_url_invalid');}
function blank(reason){return {status:reason,period:null,current_weather:null,historical:null,direction:null,relative_strength:null,axes:[],explanation:reason==='rights_pending'?'공개 활용 범위 확인 중':'검증 자료 부족 또는 입력 갱신 실패',freshness:null};}
function weather(w){return w?{code:w.code,label:w.name}:null;}
function project(input,context){
 if(!context||context.mode!=='latest'||context.analysis_month!==input.data.analysisMonth)throw Error('balanced_context_invalid');
 // Ignore caller-supplied cached results: reuse the actual unchanged engine.
 const results=R.results(input.data,input.sources),markets={};
 for(const [name,ids] of Object.entries(B.MARKETS)){
  if(!ids.every(id=>PUBLIC_AXES.has(id))){markets[name]=blank('rights_pending');continue;}
  const r=results.latest[name];
  if(r.status!=='observed_research'){markets[name]=blank('withheld');continue;}
  const axes=r.axes.map(a=>{const s=input.data.indicators.find(s=>s.id===a.id);return {id:a.id,label:a.name,period:r.period,definition:s.definition,value:a.value,unit:a.unit,yoy:a.yoy,smoothed_yoy:a.smoothed_yoy,relative_strength:a.percentile,source:{provider:s.provider,url:sourceURL(a.source_url)},finality:a.finality,revision:a.revision};});
  markets[name]={status:r.current_weather?'observed':'historical',period:r.period,current_weather:weather(r.current_weather),historical:r.historical_weather?{period:r.period,weather:weather(r.historical_weather),relative_strength:r.strength}:null,direction:r.direction,relative_strength:r.strength,axes,explanation:r.weather_explanation.summary,freshness:r.freshness};
 }
 return {schema_version:1,kind:'balanced_market_weather_public',methodology_version:VERSION,analysis_month:context.analysis_month,published_at:context.published_at,scope:'three_separate_market_observations_not_overall_cycle_or_forecast',markets,cross_observations:[],limitations:['방한·해외여행·국내여행은 별도 시장이며 종합 관광경기나 미래 예측이 아닙니다.','상대 강도와 실제 성장 방향은 다릅니다. 명목 US$ 일반여행수입·지급은 실질 관광소비가 아닙니다.','현재 빈티지 회고 결과이며 원공표 시점·잠정 여부·기저효과·소급 정정에 한계가 있습니다.','공개 범위가 확인되지 않은 시장 및 산업 교차자료의 수치와 파생 결과는 제외합니다.']};
}
module.exports={project,VERSION};
