/* Private-only presentation. No publication feed or independent model calculation. */
(async()=>{
'use strict';
const q=await fetch('/private/rating-b',{cache:'no-store'});if(!q.ok)return;const p=await q.json(),r=p.latest;
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function report(){const a=el('article');a.className='rating-b-report';a.id='rating-b-analysis';a.tabIndex=-1;a.append(el('h2','데이터 분석 리포트 · 비공개 검토본'));
a.append(el('p',`${r.period} · 연구 후보 · 실제 발행 아님`));
const prev=p.history.at(-2);a.append(el('p',`종합 Rating ${r.rating} / 100${prev?` · 이전 월 ${prev.rating}`:''}. 네 지표의 평균 상대 강도 ${r.mean_strength}와 증가·감소 지표 수 차이 ${r.direction_balance}를 결합했습니다.`));
a.append(el('h3','Inbound·Outbound 성장세와 기초 지표'));
for(const m of r.markets){const d=el('details');d.append(el('summary',`${m.market}: 상대 강도 ${Number(m.strength).toFixed(2)} · 기존 시장별 Weather ${m.historical_weather?.name||m.current_weather?.name||m.weather?.name||'판정 유보'}`));for(const x of m.axes){const row=el('p',`${x.name}: ${Number(x.value).toLocaleString('ko-KR')} ${x.unit} · YoY ${Number(x.yoy).toFixed(2)}% · 3개월 평균 YoY ${Number(x.smoothed_yoy).toFixed(2)}% · 백분위 ${Number(x.percentile).toFixed(2)} · 기준월 ${r.period} · 참조 ${x.reference_from}~${x.reference_through} · 잠정/확정 ${x.finality==='not_stated'?'미확인':x.finality} · 정정 상태 ${x.revision}`);const link=el('a','공식 출처');if(/^https:\/\//.test(x.source_url))link.href=x.source_url;row.append(' ',link);d.append(row);}a.append(d);}
a.append(el('h3','네 지표의 영향 및 해석 한계'));for(const c of r.contributions)a.append(el('p',`${c.id}: 중심값 50 대비 점수 기여 ${c.contribution}점 · YoY 부호 ${c.direction}`));
a.append(el('p','R = clip(50 + 0.4(P − 50) + 5D, 0, 100). P는 네 백분위의 평균, D는 원계열 YoY 증가 개수 − 감소 개수입니다. 3개월 평균 YoY를 직전 24개월과 비교합니다.'));
a.append(el('p','범위는 산식상 10~90입니다. 방향 항과 상대 강도는 같은 YoY 정보를 함께 반영하며, 부호 경계에서 불연속 변화가 생깁니다. 연구 후보이며 산업 전체의 경기 수준·전망이 아닙니다. 명목 US$ 수입·지급은 실질소비가 아니며 Outbound 증가는 국내 산업의 성과와 같지 않습니다. 종합 Weather는 제공하지 않습니다.'));
a.append(el('p','현재 빈티지 회고 분석입니다. 공식 XLSX 독립 재파싱 및 역사적 as-of 검증을 이번에 수행하지 않았습니다. 잠정·확정 미확인과 향후 정정 가능성을 유지합니다. Domestic·산업 지표는 제외했습니다.'));
return a;}
function panel(detail){const n=el('section');n.className='rating-b-private';n.append(el('p','Market Weather · 비공개 미리보기'),el('h2','국제 관광시장 종합 Rating · 연구 후보'));
if(r.status!=='observed_research'){n.append(el('p','판정 유보'));return n;}
n.append(el('strong',`${r.rating} / 100`),el('p',`${r.period} 기준 · ${r.model_version} · ${r.presentation_scope==='historical_observation'?'역사적 관측':'연구 관측'}`));const meter=el('meter');meter.min=0;meter.max=100;meter.value=Number(r.rating);meter.setAttribute('aria-label','연구 종합 Rating, 경기 수준이 아님');n.append(meter);
n.append(el('p','방한·해외여행 국제 흐름의 연구 평가입니다. 국내관광과 관광산업 전체를 대표하지 않습니다. 종합 날씨는 판정하지 않습니다.'));
const rows=p.history.slice(-12);n.append(el('h3','최근 12개월 Rating 추이'));const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 600 150');svg.setAttribute('role','img');svg.setAttribute('aria-label','최근 12개월 연구 Rating 추이, 월별 값은 아래 표 참조');const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',rows.map((x,i)=>`${15+i*570/Math.max(1,rows.length-1)},${140-Number(x.rating)*1.2}`).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#173e79');line.setAttribute('stroke-width','3');svg.append(line);n.append(svg);
const d=el('details');d.append(el('summary','월별 Rating 값 보기'));const table=el('table');table.append(el('caption','연구 Rating · 현재 빈티지'));for(const row of rows){const tr=el('tr');const th=el('th',row.period);th.scope='row';tr.append(th,el('td',row.rating));table.append(tr);}d.append(table);n.append(d);
const change=p.changes.at(-1);if(change)n.append(el('p',`최근 변화 ${change.delta}점: 상대 강도 항 ${change.strength_effect}점, 방향 항 ${change.direction_effect}점. 인과관계 설명은 아닙니다.`));
const link=el('a','데이터 분석 리포트 보기');link.href='#weather-simulator';if(detail)link.addEventListener('click',()=>setTimeout(()=>document.querySelector('#rating-b-analysis')?.focus(),0));n.append(link);if(detail)n.append(report());return n;}
const home=document.querySelector('.market-home-card .weather-panel')||document.querySelector('.weather-panel'),detail=document.querySelector('#weather-legacy .model-signal-section');if(home){home.hidden=true;home.style.display='none';const wrapper=el('div');wrapper.className='weather-panel';wrapper.append(panel(false));home.after(wrapper);}if(detail){detail.hidden=true;detail.style.display='none';detail.after(panel(true));}
})();
