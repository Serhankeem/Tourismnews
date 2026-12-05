/* One private rating engine; Weather is its presentation. No DOM/network/writes.
   Exact fraction primitives follow tourismnews/site/market-signal-model.js. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BalancedWeather=factory();})(globalThis,function(){
'use strict';
const VERSION='balanced-market-weather-v2.0-research.1';
const MARKETS=Object.freeze({Inbound:Object.freeze(['inbound','receipts']),Outbound:Object.freeze(['outbound','payments']),Domestic:Object.freeze(['trips','spend'])});
const UNITS={inbound:'명',receipts:'US$',outbound:'명',payments:'US$',trips:'천 회',spend:'십억원'};
const DEFAULT=Object.freeze({smoothing:3,reference:24,weights:Object.freeze([50,50]),mapping:'axis_median_momentum'});
const month=p=>typeof p==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(p);
const need=(yes,code)=>{if(!yes)throw Error(code);};
const gcd=(a,b)=>{a=a<0n?-a:a;while(b)[a,b]=[b,a%b];return a||1n;};
const frac=(n,d=1n)=>{need(d>0n,'invalid_denominator');const g=gcd(n,d);return {n:n/g,d:d/g};};
const sum=(a,b)=>frac(a.n*b.d+b.n*a.d,a.d*b.d),scale=(a,n,d=1n)=>frac(a.n*n,a.d*d);
const cmp=(a,b)=>a.n*b.d<b.n*a.d?-1:a.n*b.d>b.n*a.d?1:0;
const sub=(a,b)=>sum(a,scale(b,-1n)),ZERO=frac(0n);
function parse(v){need(typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v),'value_contract_invalid');const negative=v[0]==='-',s=negative?v.slice(1):v,[a,b='']=s.split('.');return frac((negative?-1n:1n)*BigInt(a+b),10n**BigInt(b.length));}
function text(a,places=12){const m=10n**BigInt(places),neg=a.n<0n,n=neg?-a.n:a.n,q=(n*m*2n+a.d)/(2n*a.d),s=q.toString().padStart(places+1,'0');return (neg&&q?'-':'')+(places?s.slice(0,-places)+'.'+s.slice(-places):s);}
const exact=a=>`${a.n}/${a.d}`;
const unexact=s=>{const [n,d]=s.split('/');return frac(BigInt(n),BigInt(d));};
function shift(p,n){const[y,m]=p.split('-').map(Number),v=y*12+m-1+n;return `${Math.floor(v/12)}-${String((v%12+12)%12+1).padStart(2,'0')}`;}
const lag=(a,b)=>(Number(a.slice(0,4))-Number(b.slice(0,4)))*12+Number(a.slice(5))-Number(b.slice(5));
function yoy(map,p){const a=map.get(p),b=map.get(shift(p,-12));need(a&&b,'missing_yoy_input');const x=parse(a.value),y=parse(b.value);need(y.n>0n,'zero_yoy_denominator');return scale(frac(x.n*y.d-y.n*x.d,x.d*y.n),100n);}
function smooth(map,p,k){let out=ZERO;for(let n=0;n<k;n++)out=sum(out,yoy(map,shift(p,-n)));return scale(out,1n,BigInt(k));}
function rank(value,reference){let lower=0,equal=0;for(const r of reference){const c=cmp(r,value);lower+=c<0;equal+=c===0;}return {value:frac(BigInt(100*(2*lower+equal)),BigInt(2*reference.length)),lower,equal};}
function validateConfig(options){const c={...DEFAULT,...options,weights:[...(options.weights||DEFAULT.weights)]};need([1,3,6].includes(c.smoothing)&&[18,24,36].includes(c.reference),'configuration_invalid');need(c.weights.length===2&&c.weights.every(x=>Number.isSafeInteger(x)&&x>0)&&c.weights[0]+c.weights[1]===100,'weights_invalid');need(['axis_median_momentum','weighted_median_momentum','direction_momentum_only'].includes(c.mapping),'mapping_invalid');return c;}
function direction(axes){if(axes.length!==2||axes.some(a=>a.yoy_exact===null))return 'unavailable';const s=axes.map(a=>cmp(unexact(a.yoy_exact),ZERO));if(s.every(x=>x>0))return 'both_increase';if(s.every(x=>x<0))return 'both_decrease';if(s.some(x=>x>0)&&s.some(x=>x<0))return 'mixed';return 'zero_included';}
function momentum(axes,dir){if(axes.some(a=>!a.momentum_exact))return 'unavailable';const d=axes.map(a=>cmp(unexact(a.momentum_exact),ZERO)),cur=axes.map(a=>cmp(unexact(a.smoothed_exact),ZERO)),prev=axes.map(a=>cmp(unexact(a.previous_smoothed_exact),ZERO));
 if(dir==='both_decrease'&&cur.every(x=>x<0)&&prev.every(x=>x<0)){if(d.every(x=>x>0))return 'decline_narrowing';if(d.every(x=>x<0))return 'decline_widening';}
 if(dir==='both_increase'&&cur.every(x=>x>0)&&prev.every(x=>x>0)){if(d.every(x=>x>0))return 'growth_accelerating';if(d.every(x=>x<0))return 'growth_decelerating';}
 if(d.every(x=>x>0))return 'smoothed_yoy_rising';if(d.every(x=>x<0))return 'smoothed_yoy_falling';if(d.every(x=>x===0))return 'unchanged';return 'mixed_momentum';
}
function axis(s,map,p,c){const r=map.get(p);need(r,'target_observation_missing');const a={id:s.id,name:s.name,unit:s.unit,value:r.value,yoy:null,yoy_exact:null,smoothed_yoy:null,smoothed_exact:null,previous_smoothed_yoy:null,previous_smoothed_exact:null,momentum_pp:null,momentum_exact:null,percentile:null,percentile_exact:null,reference_from:shift(p,-c.reference),reference_through:shift(p,-1),reference_count:c.reference,source_url:r.source_url,source_hash:r.source_hash,finality:r.finality,revision:r.revision,reason:null};
 try{const y=yoy(map,p);a.yoy=text(y);a.yoy_exact=exact(y);const current=smooth(map,p,c.smoothing),previous=smooth(map,shift(p,-c.smoothing),c.smoothing);Object.assign(a,{smoothed_yoy:text(current),smoothed_exact:exact(current),previous_smoothed_yoy:text(previous),previous_smoothed_exact:exact(previous),momentum_pp:text(sub(current,previous)),momentum_exact:exact(sub(current,previous))});
  const earliest=shift(p,-(c.reference+c.smoothing+11));for(let q=earliest;q<=p;q=shift(q,1))need(map.has(q),'missing_reference_history');
  const reference=[];for(let n=c.reference;n>=1;n--)reference.push({period:shift(p,-n),value:smooth(map,shift(p,-n),c.smoothing)});
  need(reference.some(r=>cmp(r.value,reference[0].value)!==0),'degenerate_reference_distribution');const pos=rank(current,reference.map(r=>r.value));
  Object.assign(a,{percentile:text(pos.value),percentile_exact:exact(pos.value),lower_count:pos.lower,tie_count:pos.equal,input_from:earliest,reference_values:reference.map(r=>({period:r.period,exact:exact(r.value)}))});
 }catch(e){a.reason=e.message;}return a;}
function weather(dir,axes,score,c,mom){if(dir==='mixed')return {code:'cloudy',name:'흐림',fact:'증감 방향 엇갈림',modifier:mom};if(dir==='zero_included')return {code:'cloudy',name:'흐림',fact:'보합 포함',modifier:mom};if(dir==='both_decrease')return {code:'rain',name:'비',fact:'두 지표 감소',modifier:mom};
 need(dir==='both_increase','direction_unavailable');const recentPositive=axes.every(a=>cmp(unexact(a.smoothed_exact),ZERO)>0),notSlowing=axes.every(a=>cmp(unexact(a.momentum_exact),ZERO)>=0);
 const strength=c.mapping==='direction_momentum_only'||(c.mapping==='weighted_median_momentum'?cmp(score,frac(50n))>=0:axes.every(a=>cmp(unexact(a.percentile_exact),frac(50n))>=0));
 return recentPositive&&notSlowing&&strength?{code:'sunny',name:'맑음',fact:'동반 증가·성장 신호 뒷받침',modifier:mom}:{code:'partly',name:'구름 조금',fact:'동반 증가·강도 또는 변화 확인',modifier:mom};}
function rate(data,market,options={}){
 const result={model_version:VERSION,market,period:null,status:'withheld',reason:null,direction:'unavailable',momentum:'unavailable',rating:null,strength:null,strength_exact:null,strength_used_for_weather:false,weather:null,axes:[],cross:[],warnings:['experimental_market_growth_not_industry_cycle','retrospective_current_vintage'],historical_as_of_verified:false,publication_approved:false,operation_enabled:false};
 try{need(data?.private_only===true&&Array.isArray(data.indicators)&&month(data.analysisMonth),'private_input_contract_required');need(MARKETS[market],'market_unknown');const c=validateConfig(options),ids=MARKETS[market];result.methodology={...c};
  const ss=ids.map(id=>{const matches=data.indicators.filter(s=>s.id===id);need(matches.length===1&&matches[0].unit===UNITS[id]&&Array.isArray(matches[0].rows),'indicator_contract_invalid');return matches[0];});
  const cutoff=options.period||shift(data.analysisMonth,-1);need(month(cutoff)&&cutoff<data.analysisMonth,'future_or_incomplete_month');
  const maps=ss.map(s=>{const out=new Map();for(const r of s.rows){need(month(r.period),'observation_period_invalid');if(r.period>cutoff)continue;need(!out.has(r.period),'duplicate_period');need(parse(r.value).n>=0n,'negative_observation');if(['receipts','payments'].includes(s.id))need(r.period>='2021-01'&&r.period<='2026-09','tourgo_scope_exceeded');out.set(r.period,r);}need(out.size,'series_empty');return out;});
  const target=options.period||maps.map(m=>[...m.keys()].sort().at(-1)).sort()[0];result.period=target;need(maps.every(m=>m.has(target)),'target_observation_missing');
  result.axes=ss.map((s,i)=>axis(s,maps[i],target,c));result.direction=direction(result.axes);result.momentum=momentum(result.axes,result.direction);
  result.lag_months=lag(data.analysisMonth,target);if(result.lag_months>3)result.warnings.push('older_than_three_months_retrospective_only');
  if(market==='Domestic')result.warnings.push('survey_redesign_2023','same_survey_count_and_spending_overlap');
  if(result.axes.some(a=>String(a.finality).includes('provisional'))||market==='Domestic'&&target>='2026-01')result.warnings.push('provisional_observation');
  if(result.axes.some(a=>a.input_from&&a.input_from<='2022-12'))result.warnings.push('reference_includes_2021_2022_bases');
  const failed=result.axes.find(a=>a.reason);need(!failed,failed?.reason||'axis_unavailable');
  const weighted=result.axes.reduce((n,a,i)=>sum(n,scale(unexact(a.percentile_exact),BigInt(c.weights[i]),100n)),ZERO);
  result.strength=text(weighted);result.strength_exact=exact(weighted);result.strength_used_for_weather=result.direction!=='mixed'&&result.direction!=='zero_included';
  result.weather=weather(result.direction,result.axes,weighted,c,result.momentum);result.rating={direction:result.direction,momentum:result.momentum,relative_strength:result.strength,combined_strength_purpose:result.direction==='mixed'?'diagnostic_only_not_used_to_average_away_mixed_direction':'research_assumption_not_operating_weight'};
  for(const id of ['production','lodging_jobs','domestic_flights']){const s=data.indicators.find(s=>s.id===id),r=s?.rows.find(r=>r.period===target);let y=null;try{if(s&&r)y=yoy(new Map(s.rows.filter(x=>x.period<=target).map(x=>[x.period,x])),target);}catch{}const sign=y?cmp(y,ZERO):null;result.cross.push({id,period:target,value:r?.value??null,unit:s?.unit??null,yoy:y?text(y):null,alignment:sign===null?'unavailable':result.direction==='mixed'||result.direction==='zero_included'?'market_not_unidirectional':sign===0?'zero':sign===(result.direction==='both_increase'?1:-1)?'same_sign':'opposite_sign',causal_inference:false,added_to_rating:false});}
  result.status='observed_research';return result;
 }catch(e){result.reason=e.message;result.weather=null;result.strength=null;result.strength_exact=null;return result;}
}
return Object.freeze({VERSION,MARKETS,DEFAULT,rate,shift,math:Object.freeze({parse,frac,sum,scale,cmp,sub,text,exact,unexact,rank,yoy,smooth})});
});
