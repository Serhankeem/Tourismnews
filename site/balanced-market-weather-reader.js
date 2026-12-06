import {el} from './monthly-market-weather-view.js';
/* Inactive reader: no fetch, page bootstrap, score calculation or approval flag.
 * Server/Pages must call balanced_publication.verify_sealed before serving bytes.
 * Browser shape/time checks are NOT HMAC authentication or publication approval.
 */
import './balanced-weather-contract.js';
const {valid,exact,lag}=globalThis.BalancedPublicContract;
export {valid};
export function read(envelope,now=new Date()){
 if(!exact(envelope,['index','archive'])||!exact(envelope.index,['schema_version','kind','expires_at','seal'])||envelope.index.schema_version!==1||envelope.index.kind!=='approved_balanced_weather'||!/^[a-f0-9]{64}$/.test(envelope.index.seal)||!exact(envelope.archive,['content'])||!valid(envelope.archive.content)||!Number.isFinite(Date.parse(envelope.index.expires_at))||Date.parse(envelope.index.expires_at)<now.getTime()||Date.parse(envelope.archive.content.published_at)>now.getTime())throw Error('balanced_reader_contract_invalid');
 const p=structuredClone(envelope.archive.content),analysis=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(now);
 if(analysis<p.analysis_month)throw Error('balanced_reader_future_input');
 for(const m of Object.values(p.markets))if(m.status==='observed'&&lag(analysis,m.period)>3){m.historical={period:m.period,weather:m.current_weather,relative_strength:m.relative_strength};m.current_weather=null;m.status='historical';}
 return p;
}
export function render(root,p){
 root.replaceChildren();
 for(const [name,m] of Object.entries(p.markets)){
  const panel=el('section',{'data-balanced-market':name},el('h3',{},name+' Weather'));
  panel.append(el('p',{},m.current_weather?.label||(['rights_pending','withheld'].includes(m.status)?'공개 보류':'현재 날씨 미제공')));
  if(m.period)panel.append(el('p',{},'통계 기준월 '+m.period));
  if(m.current_weather)panel.append(el('p',{},'상대 강도 '+Number(m.relative_strength).toFixed(2)+' / 100'));
  if(m.historical)panel.append(el('details',{},el('summary',{},'역사적 관측 · '+m.period),el('p',{},m.historical.weather.label+' · '+m.historical.relative_strength+' / 100 · 현재 빈티지 회고 결과')));
  panel.append(el('p',{},m.explanation));
  for(const a of m.axes)panel.append(el('section',{},el('h4',{},a.label),el('p',{},new Intl.NumberFormat('ko-KR').format(Number(a.value))+' '+a.unit+' · YoY '+Number(a.yoy).toFixed(2)+'%'),el('a',{href:a.source.url,target:'_blank',rel:'noopener noreferrer'},a.source.provider),el('p',{},a.definition+' · '+a.finality+' · '+a.revision)));
  root.append(panel);
 }
}
