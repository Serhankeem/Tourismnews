import {el} from './monthly-market-weather-view.js';
import './monthly-editorial-contract.js';
import './relative-rating-contract.js';
import * as Editorial from './monthly-editorial-reader.js';
/* Shape/time/source display checks, never Dispatch or HMAC authentication. */
const K=globalThis.RelativeRatingContract;export const valid=K.valid;
export function view(payload,now=new Date()){
 if(!valid(payload)||Date.parse(payload.issued_at)>now.getTime())throw Error('relative_reader_contract_invalid');
 const p=structuredClone(payload),month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(now);if(month<p.analysis_month)throw Error('relative_reader_future_input');
 if(K.lag(month,p.period)>3){p.status='historical';p.historical_rating=p.rating??p.historical_rating;p.rating=null;}
 Object.defineProperty(p,'presentation_month',{value:month});return p;
}
export function read(envelope,now=new Date()){
 if(!K.exact(envelope,['index','archive'])||!K.exact(envelope.index,['schema_version','kind','expires_at','seal'])||envelope.index.schema_version!==1||envelope.index.kind!=='approved_international_relative_rating'||!/^[a-f0-9]{64}$/.test(envelope.index.seal)||!Number.isFinite(Date.parse(envelope.index.expires_at))||Date.parse(envelope.index.expires_at)<now.getTime()||!K.exact(envelope.archive,['content']))throw Error('relative_reader_envelope_invalid');
 return view(envelope.archive.content,now);
}
export function sourceReady(db,state,p,health){
 if(!db||db.mode!=='verified_official_statistics'||state?.failed!==false||state?.healthUnknown!==false||state?.verified!==true)return false;
 if(!health||health.status==='failed'||!['kto_monthly_statistics','tourgo_tourism_balance'].every(id=>{const s=health.sources?.find(s=>s.id===id);return s&&['ok','skipped','not_due',...(id==='tourgo_tourism_balance'?['manual_update_pending']:[])].includes(s.status);}))return false;
 const aliases=['kto_inbound','kto_tourism_receipts','kto_outbound','kto_tourism_expenditure'],first=K.shift(p.series[0].period,-38);
 return aliases.every((id,i)=>{const s=db.indicators.find(s=>s.id===id);if(!s?.connected||!s.enabled||s.unit!==(['receipts','payments'].includes(K.IDS[i])?'US$':'명'))return false;const rows=new Map(s.observations.map(o=>[o.period,o]));for(let month=first;month<=p.period;month=K.shift(month,1)){const r=rows.get(month);if(!r||r.verification_status!==(i%2?'official_tourgo_file_validated':'official_file_validated'))return false;}const approved=p.axes[i],current=rows.get(p.period);if(String(current.value)!==approved.value||current.finality!==approved.finality||(current.revision_status||'original')!==approved.revision)return false;return i%2===0||!s.observations.some(o=>o.period<'2021-01'||o.period>'2026-09');});
}
/* Display geometry only: model values are never recalculated here. */
export function chartGeometry(series){
 if(!Array.isArray(series)||!series.length||series.length>12||series.some(r=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.period)||!/^\d+\.\d{2}$/.test(r.rating)||Number(r.rating)>100))throw Error('relative_chart_values_invalid');
 const x=i=>48+i*532/Math.max(1,series.length-1),y=v=>184-Number(v)*1.6;
 return {points:series.map((r,i)=>({...r,x:x(i),y:y(r.rating),label:r.period.slice(2).replace('-','.')})),ticks:[0,25,50,75,100].map(value=>({value,y:y(value)})),baseline:y(50)};
}
function chart(p){
 const g=chartGeometry(p.series),wrap=el('figure',{class:'relative-series'}),scroll=el('div',{class:'relative-chart-scroll',role:'region',tabindex:'0','aria-label':'월별 Rating 그래프. 좁은 화면에서는 좌우 화살표로 이동할 수 있습니다.'});
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 600 242');svg.setAttribute('role','img');svg.setAttribute('aria-label',p.series[0].period+'부터 '+p.period+'까지 Rating. 0~100 척도, 점선 50은 과거 참조 표본의 평균 비교점수. 정확한 값은 아래 월별 수치표에 있습니다.');
 function mark(tag,attrs,text){const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;svg.append(n);return n;}
 for(const t of g.ticks){mark('line',{x1:48,x2:580,y1:t.y,y2:t.y,stroke:t.value===50?'#6b7b91':'#dbe2eb','stroke-dasharray':t.value===50?'5 4':'none'});mark('text',{x:38,y:t.y+5,'text-anchor':'end',fill:'#47576c','font-size':15},t.value);}
 mark('polyline',{points:g.points.map(r=>r.x+','+r.y).join(' '),fill:'none',stroke:'#234a74','stroke-width':3});
 for(const r of g.points){const dot=mark('circle',{cx:r.x,cy:r.y,r:3,fill:'#234a74'}),title=document.createElementNS(svg.namespaceURI,'title');title.textContent=r.period+' · '+r.rating;dot.append(title);mark('text',{x:r.x,y:210,'text-anchor':'middle',fill:'#47576c','font-size':14},r.label);}
 scroll.append(svg);wrap.append(scroll,el('figcaption',{},'Rating 0–100 · 점선 50: 고정 참조 표본의 평균 비교점수. 좁은 그래프는 좌우로 이동하거나 아래 수치표에서 전체 월을 확인하세요.'));
 const table=el('table',{},el('caption',{},p.series[0].period+'~'+p.period+' 월별 Rating'));for(const v of p.series)table.append(el('tr',{},el('th',{scope:'row'},v.period),el('td',{},v.rating)));wrap.append(el('details',{},el('summary',{},'월별 수치 보기'),el('div',{class:'relative-table-wrap',tabindex:'0','aria-label':'월별 Rating 수치표'},table)));return wrap;
}
function report(p){
 if(p.schema_version===4)return Editorial.render(p);
 const a=el('article',{class:'relative-report',tabindex:'-1','data-relative-report':''},el('h3',{},p.report.title),el('p',{},p.report.summary),el('p',{},'표시 점수 기준 전월 변화 '+(p.report.change===null?'비교 자료 부족':p.report.change+'점')),el('p',{},'Inbound 상대 강도 '+p.report.inbound_strength+' · Outbound '+p.report.outbound_strength));
 for(const x of p.report.evidence)a.append(el('p',{},x));
 for(const x of p.axes)a.append(el('section',{'data-relative-axis':x.id},el('h4',{},x.label),el('p',{},new Intl.NumberFormat('ko-KR').format(Number(x.value))+' '+x.unit+' · YoY '+(Number(x.yoy)>0?'+':'')+Number(x.yoy).toFixed(2)+'% · 기준 '+x.period),el('p',{},'상대점수 '+x.relative_score+' · 합성 기여 '+Number(x.contribution).toFixed(2)+'점 (25%)'),el('details',{},el('summary',{},'정의·평활값·통계 상태'),el('p',{},x.definition+' · 3개월 평균 YoY '+Number(x.smoothed_yoy).toFixed(2)+'% · '+(x.finality==='not_stated'?'잠정·확정 미확인':x.finality)+' · '+x.revision)),el('a',{href:x.source.url,target:'_blank',rel:'noopener noreferrer'},x.source.provider+' 공식 출처')));
 a.append(el('p',{class:'tiny'},'승인된 분석 입력의 최신월: '+p.axes.map(x=>x.label+' '+p.latest_periods[x.id]).join(' / ')));
 a.append(el('details',{},el('summary',{},'방법론·해석상 한계'),el('p',{},'직전 24개월의 평활 YoY와 현재 값을 연속적으로 비교하고 지표별 과거 성장률 간 평균 절대 차이로 정규화합니다. 네 지표를 25%씩 합성합니다. 참조창이 고정됐을 때 그 표본의 평균 비교점수는 50이며 성장률 0%가 아닙니다.'),...p.limitations.map(t=>el('p',{},t))));return a;
}
export function render(root,p,{compact=false}={}){
 root.replaceChildren();root.classList.add('relative-feed');root.append(el('h2',{},'국제 관광 흐름의 상대적 성장 활력'),el('p',{class:'tiny'},'통계 기준 '+p.period+' · '+p.methodology_version));
 const content=el('div',{class:'relative-rating-content'});if(p.status==='historical'){root.append(el('p',{role:'status'},'현재 Rating 미제공 · 마지막 역사적 관측 '+p.period));const d=el('details',{},el('summary',{},'역사적 관측과 분석 리포트 보기'),content);root.append(d);}else root.append(content);
 const score=p.rating??p.historical_rating;content.append(el('p',{class:'relative-rating-score'},score+' / 100'));const meter=el('meter',{min:'0',max:'100',value:score,'aria-label':'상대적 성장 활력 Rating'});content.append(meter,el('p',{},'50은 고정한 과거 참조 표본의 평균 비교점수입니다. 성장률 0%나 경기 중립·전망을 뜻하지 않습니다.'),el('h3',{},'최근 Rating 추이'),chart(p),el('p',{class:'tiny'},'자료: 한국관광공사 · TOURGO / 승인 발행 분석월 '+p.analysis_month));
 if(compact)content.append(el('a',{href:'#weather-simulator',class:'relative-report-link'},'월간 데이터 분석 리포트 보기'));else content.append(report(p));
}
