import {el} from './monthly-market-weather-view.js';
import './relative-rating-contract.js';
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
function chart(p){
 const wrap=el('div',{class:'relative-series'}),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 600 170');svg.setAttribute('role','img');svg.setAttribute('aria-label','최근 승인된 최대 12개월 Rating, 월별 수치표 참조');const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',p.series.map((v,i)=>`${20+i*560/Math.max(1,p.series.length-1)},${145-Number(v.rating)*1.2}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#173e79');line.setAttribute('stroke-width','3');svg.append(line);wrap.append(svg);
 const table=el('table',{},el('caption',{},p.series[0].period+'~'+p.period+' 승인된 월별 Rating'));for(const v of p.series)table.append(el('tr',{},el('th',{scope:'row'},v.period),el('td',{},v.rating)));wrap.append(el('details',{},el('summary',{},'월별 수치 보기'),el('div',{class:'relative-table-wrap',tabindex:'0','aria-label':'월별 Rating 수치표'},table)));return wrap;
}
function report(p){
 const a=el('article',{class:'relative-report',tabindex:'-1','data-relative-report':''},el('h3',{},p.report.title),el('p',{},p.report.summary),el('p',{},'표시 점수 기준 전월 변화 '+(p.report.change===null?'비교 자료 부족':p.report.change+'점')),el('p',{},'Inbound 상대 강도 '+p.report.inbound_strength+' · Outbound '+p.report.outbound_strength));
 for(const x of p.report.evidence)a.append(el('p',{},x));
 for(const x of p.axes)a.append(el('section',{'data-relative-axis':x.id},el('h4',{},x.label),el('p',{},new Intl.NumberFormat('ko-KR').format(Number(x.value))+' '+x.unit+' · YoY '+(Number(x.yoy)>0?'+':'')+Number(x.yoy).toFixed(2)+'% · 기준 '+x.period),el('p',{},'상대점수 '+x.relative_score+' · 합성 기여 '+Number(x.contribution).toFixed(2)+'점 (25%)'),el('details',{},el('summary',{},'정의·평활값·통계 상태'),el('p',{},x.definition+' · 3개월 평균 YoY '+Number(x.smoothed_yoy).toFixed(2)+'% · '+(x.finality==='not_stated'?'잠정·확정 미확인':x.finality)+' · '+x.revision)),el('a',{href:x.source.url,target:'_blank',rel:'noopener noreferrer'},x.source.provider+' 공식 출처')));
 a.append(el('p',{class:'tiny'},'승인된 분석 입력의 최신월: '+p.axes.map(x=>x.label+' '+p.latest_periods[x.id]).join(' / ')));
 a.append(el('details',{},el('summary',{},'방법론·해석상 한계'),el('p',{},'직전 24개월의 평활 YoY와 현재 값을 연속적으로 비교하고 지표별 과거 성장률 간 평균 절대 차이로 정규화합니다. 네 지표를 25%씩 합성합니다. 참조창이 고정됐을 때 그 표본의 평균 비교점수는 50이며 성장률 0%가 아닙니다.'),...p.limitations.map(t=>el('p',{},t))));return a;
}
export function render(root,p,{compact=false}={}){
 root.replaceChildren();root.classList.add('relative-feed');root.append(el('h2',{},'국제 관광 흐름의 상대적 성장 활력'),el('p',{class:'tiny'},'통계 기준 '+p.period+' · '+p.methodology_version));
 const content=el('div',{class:'relative-rating-content'});if(p.status==='historical'){root.append(el('p',{role:'status'},'현재 Rating 미제공 · 마지막 역사적 관측 '+p.period));const d=el('details',{},el('summary',{},'역사적 관측과 분석 리포트 보기'),content);root.append(d);}else root.append(content);
 const score=p.rating??p.historical_rating;content.append(el('p',{class:'relative-rating-score'},score+' / 100'));const meter=el('meter',{min:'0',max:'100',value:score,'aria-label':'상대적 성장 활력 Rating'});content.append(meter,el('p',{},'50은 고정한 과거 참조 표본의 평균 비교점수입니다. 성장률 0%나 경기 중립·전망을 뜻하지 않습니다.'),el('h3',{},'최근 승인된 Rating 추이'),chart(p),el('p',{class:'tiny'},'자료: 한국관광공사 · TOURGO / 승인 발행 분석월 '+p.analysis_month));
 if(compact)content.append(el('a',{href:'#weather-simulator',class:'relative-report-link'},'월간 데이터 분석 리포트 보기'));else content.append(report(p));
}
