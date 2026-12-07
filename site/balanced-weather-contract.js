/* Shared strict public contract validator. No authorization or calculation. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BalancedPublicContract=factory();})(globalThis,function(){
'use strict';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join('|')===[...keys].sort().join('|');
const text=v=>typeof v==='string'&&v.length>0&&v.length<=6000;
const month=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const num=v=>typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v)&&Number.isFinite(Number(v));
const lag=(a,b)=>(Number(a.slice(0,4))-Number(b.slice(0,4)))*12+Number(a.slice(5))-Number(b.slice(5));
const names={sunny:'맑음',partly:'구름 조금',cloudy:'흐림',rain:'비'};
const weather=w=>w===null||exact(w,['code','label'])&&names[w.code]===w.label;
const ids={Inbound:['inbound','receipts'],Outbound:['outbound','payments'],Domestic:[]};
const source=s=>{if(!exact(s,['provider','url'])||!text(s.provider))return false;try{const u=new URL(s.url);return u.protocol==='https:'&&!u.username&&!u.password&&['datalab.visitkorea.or.kr','know.tour.go.kr'].includes(u.hostname)&&![...u.searchParams.keys()].some(k=>!['cbIdx','bcIdx','pageIndex','cateCont'].includes(k))&&!u.hash;}catch{return false;}};
function validV1(p){
 if(!exact(p,['schema_version','kind','methodology_version','analysis_month','issued_at','scope','markets','cross_observations','limitations'])||p.schema_version!==1||p.kind!=='balanced_market_weather_public'||p.methodology_version!=='balanced-market-weather-v2.1-calibration.1'||!month(p.analysis_month)||!Number.isFinite(Date.parse(p.issued_at))||p.scope!=='three_separate_market_observations_not_overall_cycle_or_forecast'||!exact(p.markets,Object.keys(ids))||!Array.isArray(p.cross_observations)||p.cross_observations.length||!Array.isArray(p.limitations)||!p.limitations.length||!p.limitations.every(text))return false;
 for(const [name,m] of Object.entries(p.markets)){
  if(!exact(m,['status','period','current_weather','historical','direction','relative_strength','axes','explanation','freshness'])||!text(m.explanation)||!Array.isArray(m.axes)||!weather(m.current_weather))return false;
  if(['rights_pending','withheld'].includes(m.status)){if([m.period,m.current_weather,m.historical,m.direction,m.relative_strength,m.freshness].some(v=>v!==null)||m.axes.length)return false;continue;}
  if(name==='Domestic'||!['observed','historical'].includes(m.status)||!month(m.period)||!num(m.relative_strength)||Number(m.relative_strength)<0||Number(m.relative_strength)>100||!['both_increase','both_decrease','mixed','zero_included'].includes(m.direction)||m.axes.length!==2)return false;
  const f=m.freshness;if(!exact(f,['analysis_month','observation_month','lag_months','max_lag_months','reason'])||f.analysis_month!==p.analysis_month||f.observation_month!==m.period||f.max_lag_months!==3||f.lag_months!==lag(p.analysis_month,m.period)||f.lag_months<1)return false;
  if(m.status==='observed'&&(!m.current_weather||m.historical!==null||f.lag_months>3||f.reason!=='within_three_month_limit_not_realtime'))return false;
  if(m.status==='historical'&&(m.current_weather!==null||f.lag_months<=3||f.reason!=='older_than_three_months'||!exact(m.historical,['period','weather','relative_strength'])||m.historical.period!==m.period||m.historical.relative_strength!==m.relative_strength||!m.historical.weather||!weather(m.historical.weather)))return false;
  for(const [i,a] of m.axes.entries())if(!exact(a,['id','label','period','definition','value','unit','yoy','smoothed_yoy','relative_strength','source','finality','revision'])||a.id!==ids[name][i]||a.period!==m.period||!text(a.label)||!text(a.definition)||!num(a.value)||Number(a.value)<0||a.unit!==(i===0?'명':'US$')||!num(a.yoy)||!num(a.smoothed_yoy)||!num(a.relative_strength)||Number(a.relative_strength)<0||Number(a.relative_strength)>100||!source(a.source)||!text(a.finality)||!text(a.revision))return false;
 }
 return true;
}
function valid(p){
 if(p?.schema_version===1)return validV1(p);
 if(!exact(p,['schema_version','kind','methodology_version','analysis_month','issued_at','scope','markets','limitations'])||p.schema_version!==2||!p.markets||Array.isArray(p.markets))return false;
 if(p.scope!=='approved_separate_market_observations_not_overall_cycle_or_forecast')return false;
 const selected=Object.keys(p.markets);if(!selected.length||selected.some(k=>!['Inbound','Outbound'].includes(k)||!['observed','historical'].includes(p.markets[k]?.status)))return false;
 const blank={status:'rights_pending',period:null,current_weather:null,historical:null,direction:null,relative_strength:null,axes:[],explanation:'공개 제외',freshness:null};
 return validV1({...p,schema_version:1,scope:'three_separate_market_observations_not_overall_cycle_or_forecast',markets:{Inbound:blank,Outbound:blank,...p.markets,Domestic:blank},cross_observations:[]});
}
return Object.freeze({valid,exact,lag});
});
