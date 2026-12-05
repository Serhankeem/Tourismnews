/* Acquisition eligibility is outside the unchanged v2.1 Rating -> Weather rules. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./calibration.js'),require('./observatory.js'),require('./balanced-weather.js'));else root.BalancedInputRuntime=factory(root.BalancedCalibration,root.Observatory,root.BalancedWeather);})(globalThis,function(C,O,B){
'use strict';
function evaluate(data,sources,market,options={}){
 const base=C.evaluate(data,market,options),core=B.MARKETS[market],bad=core.filter(id=>!sources.some(s=>s.ids.includes(id)&&s.input_state==='verified_snapshot'));
 if(bad.length)return {...base,status:'withheld',reason:'upstream_input_not_ready',weather:null,current_weather:null,historical_weather:null,calibrated_weather:null,proposed_weather:null,weather_family:null,strength_used_for_weather:false,strength:null,strength_exact:null,rating:null,retained_diagnostic:{period:base.period,strength:base.strength,weather:base.weather||base.historical_weather,meaning:'previous_validated_values_not_current_collection'},failed_indicator_ids:bad,presentation_scope:'withheld',input_sources:sources.filter(s=>s.ids.some(id=>core.includes(id)))};
 return {...base,cross:base.cross.map(c=>sources.some(s=>s.ids.includes(c.id)&&s.input_state==='verified_snapshot')?c:{...c,yoy:null,alignment:'unavailable',input_state:'failed_retained',added_to_rating:false}),input_sources:sources.filter(s=>s.ids.some(id=>core.includes(id)))};
}
function results(data,sources){const latest=Object.fromEntries(Object.keys(B.MARKETS).map(m=>[m,evaluate(data,sources,m)])),ctx=O.context(data,data.defaultIds,'common');const common=ctx.ready?Object.fromEntries(Object.keys(B.MARKETS).map(m=>[m,evaluate(data,sources,m,{period:ctx.target})])):{};return {latest,common_period:ctx.target,common_ready:ctx.ready,common};}
return Object.freeze({evaluate,results});
});
