import {el} from './monthly-market-weather-view.js';
/* Shared reader: no fetch, score calculation or approval flag.
 * The separate feed bootstrap is inactive unless verified Pages supplies a pin.
 * Server/Pages must call balanced_publication.verify_sealed before serving bytes.
 * Browser shape/time checks are NOT HMAC authentication or publication approval.
 */
import './balanced-weather-contract.js';
const {valid,exact,lag}=globalThis.BalancedPublicContract;
export {valid};
export function read(envelope,now=new Date()){
 if(!exact(envelope,['index','archive'])||!exact(envelope.index,['schema_version','kind','expires_at','seal'])||envelope.index.schema_version!==1||envelope.index.kind!=='approved_balanced_weather'||!/^[a-f0-9]{64}$/.test(envelope.index.seal)||!exact(envelope.archive,['content'])||!valid(envelope.archive.content)||!Number.isFinite(Date.parse(envelope.index.expires_at))||Date.parse(envelope.index.expires_at)<now.getTime()||Date.parse(envelope.archive.content.issued_at)>now.getTime())throw Error('balanced_reader_contract_invalid');
 const p=structuredClone(envelope.archive.content),analysis=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(now);
 if(analysis<p.analysis_month)throw Error('balanced_reader_future_input');
 for(const m of Object.values(p.markets))if(m.status==='observed'&&lag(analysis,m.period)>3){m.historical={period:m.period,weather:m.current_weather,relative_strength:m.relative_strength};m.current_weather=null;m.status='historical';}
 Object.defineProperty(p,'presentation_month',{value:analysis});
 return p;
}
export function render(root,p,{compact=false}={}){
 root.replaceChildren(el('h2',{},'시장별 관광 날씨'),el('p',{class:'tiny'},'발행 분석월 '+p.analysis_month+' · 표시 기준월 '+(p.presentation_month||p.analysis_month)+' · v2.1'),el('p',{class:'tiny'},'시장별 성장 방향과 상대 강도이며 관광산업 전체 경기나 미래 전망이 아닙니다.'));
 const panels=el('div',{class:'balanced-feed-panels'});root.append(panels);
 for(const [name,m] of Object.entries(p.markets)){
  const panel=el('section',{'data-balanced-market':name,class:'balanced-feed-market'},el('h3',{},name+' Weather'));
  if(m.current_weather)panel.append(el('span',{'aria-hidden':'true',class:'icon-big'},({sunny:'☀️',partly:'⛅',cloudy:'☁️',rain:'🌧️'})[m.current_weather.code]));
  panel.append(el('p',{},m.current_weather?.label||(['rights_pending','withheld'].includes(m.status)?'공개 보류':'현재 날씨 미제공')));
  if(m.period)panel.append(el('p',{},'통계 기준월 '+m.period));
  if(m.current_weather)panel.append(el('p',{},'상대 강도 '+Number(m.relative_strength).toFixed(2)+' / 100'+(['mixed','zero_included'].includes(m.direction)?' · 방향 판정에 사용하지 않음':'')));
  if(m.historical)panel.append(el('details',{},el('summary',{},'역사적 관측 · '+m.period),el('p',{},m.historical.weather.label+' · '+m.historical.relative_strength+' / 100 · 현재 빈티지 회고 결과')));
  panel.append(el('p',{},m.explanation));
  for(const a of m.axes)panel.append(el('section',{},el('h4',{},a.label),el('p',{},new Intl.NumberFormat('ko-KR').format(Number(a.value))+' '+a.unit+' · YoY '+(Number(a.yoy)>0?'+':'')+Number(a.yoy).toFixed(2)+'%'),el('a',{href:a.source.url,target:'_blank',rel:'noopener noreferrer'},a.source.provider),el('p',{class:compact?'hide-section':'tiny'},a.definition+' · '+(a.finality==='final'?'확정':a.finality==='provisional'?'잠정':'잠정·확정 여부 미확인')+' · '+(['revised','corrected'].includes(a.revision)?'정정 표시 있음':'공식 정정 여부 미확인'))));
  panels.append(panel);
 }
}
