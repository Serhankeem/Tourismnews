(function(){'use strict';
const envelope=window.PrivateInput,data=envelope.data,O=Observatory;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const state={mode:'latest',metric:'value',window:'36',ids:[...data.defaultIds],requested:null};
const groups=[['Inbound','방한 시장',['inbound','receipts']],['Outbound','해외여행 시장',['outbound','payments']],['Domestic','국내여행 시장',['trips','spend']]];
const cross=['production','lodging_jobs','domestic_flights'],aux=['air_jobs','domestic_passengers','sites'];
const period=p=>p?`${p.slice(0,4)}년 ${Number(p.slice(5))}월`:'확인 불가';
const num=v=>v===null||v===undefined?'—':new Intl.NumberFormat('ko-KR',{maximumFractionDigits:6}).format(Number(v));
const pct=O.formatPct;
const metricLabel=()=>({value:'원값',yoy:'YoY',smooth:'3개월 평활 YoY'}[state.metric]);
function safeLink(url,label){try{if(new URL(url).protocol==='https:')return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗<span class="sr-only"> (새 창)</span></a>`;}catch{}return esc(label+' · URL 미확인');}
function finality(s,r){if(!r)return '';if((['trips','spend'].includes(s.id)&&r.period>='2026-01')||String(r.finality).includes('provisional'))return '<span class="badge">잠정</span>';return '<span class="badge">확정성 미확인</span>';}
function source(s,r){const status=(!r?'관측 선택 안 됨':((['trips','spend'].includes(s.id)&&r.period>='2026-01')||String(r.finality).includes('provisional'))?'잠정치':'잠정·확정 여부 미확인');const revision=r?.revision==='original'?'보존 원장에 정정 표시 없음 · 과거에 정정되지 않았다는 뜻은 아님':r?.revision==='corrected'||r?.revision==='revised'?'보존 원장에 정정 표시 있음':'관측별 정정 이력 미확인';return `<details class="source"><summary>정의·출처·자료 주의사항</summary><p>${esc(s.definition)}</p><p>제공: ${safeLink(r?.source_url,s.provider)}</p><ul>${s.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul><p>관측 기준월 ${esc(r?.period||'미선택')} · 최초 공표일 ${esc(r?.original_publication_at||'미확인')}<br>수집기록 ${esc(r?.collected_at||'개별 관측에 미포함')}<br>통계 상태: ${status}<br>정정 안내: ${revision}<br>상태 원기록: <code>${esc(r?.finality||'미확인')} / ${esc(r?.revision||'미확인')}</code></p><p>기존 기록의 원본 참조 해시<br><code>${esc(r?.source_hash||'개별 관측에 미포함 · 기존 검증 기록 참조')}</code></p></details>`;}
function chart(series,end,title){
 const width=440,height=180,left=49,right=12,top=14,bottom=30;
 const all=series.flatMap(s=>s.points.filter(p=>p.value!==null).map(p=>p.value));
 if(!all.length)return '<p class="empty">비교값이 없어 그래프를 표시하지 않습니다. 전년 분모나 연속 세 달을 확인하세요.</p>';
 const periods=[...new Set(series.flatMap(s=>s.points.map(p=>p.period)))].sort(),first=periods[0];
 let low=Math.min(0,...all),high=Math.max(0,...all);if(high===low){high+=1;low-=1;}const pad=(high-low)*.07;high+=pad;if(low<0)low-=pad;
 const x=p=>left+periods.indexOf(p)/(Math.max(1,periods.length-1))*(width-left-right),y=v=>top+(high-v)/(high-low)*(height-top-bottom);
 const ticks=[low,low+(high-low)/2,high];
 let out=`<div class="chart"><p class="chart-label">${esc(title)}</p><svg role="img" aria-label="${esc(title+' · '+first+'~'+end+' · 월별 수치는 아래 표에서 확인')}" viewBox="0 0 ${width} ${height}"><title>${esc(title)}</title><desc>자료가 없는 달은 선을 연결하지 않습니다. 아래 월별 수치 표가 대체 정보를 제공합니다.</desc>`;
 for(const t of ticks)out+=`<line x1="${left}" y1="${y(t)}" x2="${width-right}" y2="${y(t)}" stroke="#dce4ef"/><text x="${left-6}" y="${y(t)+4}" text-anchor="end" fill="#52657d" font-size="10">${esc(new Intl.NumberFormat('ko-KR',{notation:'compact',maximumFractionDigits:1}).format(t))}</text>`;
 for(const s of series){for(const seg of O.segments(s.points)){const d=seg.map((p,i)=>`${i?'L':'M'}${x(p.period).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ');out+=`<path d="${d}" stroke="${s.color}" stroke-width="2.1" fill="none"${s.dash?' stroke-dasharray="6 4"':''}/>`;if(seg.length===1)out+=`<circle cx="${x(seg[0].period)}" cy="${y(seg[0].value)}" r="2.7" fill="${s.color}"/>`;}}
 const indexes=[0,Math.floor((periods.length-1)/2),periods.length-1];for(const i of [...new Set(indexes)])out+=`<text x="${x(periods[i])}" y="${height-7}" text-anchor="${i===0?'start':i===periods.length-1?'end':'middle'}" fill="#52657d" font-size="10">${periods[i]}</text>`;
 out+='</svg>';
 if(series.length>1)out+=`<div class="legend">${series.map(s=>`<span style="--color:${s.color}">${esc(s.name)}</span>`).join('')}</div>`;
 out+=`<details class="chart-table"><summary>월별 수치 표 보기 · ${periods.length}개월</summary><div class="table-scroll" tabindex="0" role="region" aria-label="자료 수치 표"><table><caption>${esc(title)} · —는 자료 없음 또는 비교 불가이며, 0과 다릅니다</caption><thead><tr><th scope="col">기준월</th>${series.map(s=>`<th scope="col">${esc(s.name)}</th>`).join('')}</tr></thead><tbody>`;
 for(const p of periods)out+=`<tr><th scope="row">${p}</th>${series.map(s=>{const point=s.points.find(x=>x.period===p),v=point?.value;return `<td>${v===null||v===undefined?'—':state.metric==='value'?num(v):pct(point.raw).replace('%','')}</td>`;}).join('')}</tr>`;
 return out+'</tbody></table></div></details></div>';
}
function indicator(id,ctx){
 const s=O.series(data,id),result=O.observation(data,id,ctx,state.mode),r=result.row;
 const heading=s.role==='market'?'h4':'h3';
 let out=`<article class="indicator" id="indicator-${esc(id)}" data-indicator="${esc(id)}"><${heading}>${esc(s.name)}</${heading}>`;
 if(!r){const why=result.state==='excluded'?'공통월 비교에서 제외됨 · 최신 관측에서 확인하세요.':'선택 기준월의 관측을 확인할 수 없어 표시를 보류합니다.';return out+`<p class="empty">${why}</p>${source(s,null)}</article>`;}
 const inputSource=envelope.sources.find(v=>v.ids.includes(id));
 if(inputSource?.input_state==='failed_retained')out+='<p class="rating-warning">갱신 실패 · 이전 검증값 보존 · 정상 수집으로 표시하지 않습니다.</p>';
 else if(inputSource?.collection.status==='manual_update_pending')out+='<p class="muted">수동 갱신 대기 · 기존 공식 스냅샷 재사용</p>';
 else if(inputSource?.collection.status==='not_attempted')out+='<p class="muted">보관 스냅샷 재사용 · 이번 실행에서 수집하지 않음</p>';
 const last=O.latest(s),dateNote=state.mode==='common'&&last!==r.period?` · 실제 최신 ${last}`:'';
 const qualityBadge=['production','lodging_jobs','air_jobs'].includes(id)?'<span class="badge">과거 판본 주의</span>':(['trips','spend'].includes(id)&&r.period>='2023-01'?'<span class="badge">조사 개편</span>':'');
 out+=`<p class="period-line">기준 ${r.period}${dateNote}${finality(s,r)}${qualityBadge}</p><div class="value" data-field="value">${num(r.value)}<span>${esc(s.unit)}</span></div><div class="changes"><span><span class="change-label">전년비(YoY) </span><b data-field="yoy" class="${Number(r.yoy)<0?'negative':''}">${pct(r.yoy)}</b></span><span><span class="change-label">3개월 평균 YoY </span><b data-field="smooth" class="${Number(r.smooth)<0?'negative':''}">${pct(r.smooth)}</b></span></div>`;
 const label=`${s.name} · ${metricLabel()} (${state.metric==='value'?s.unit:'%'})`;
 out+=chart([{name:s.name,color:'#173b73',points:O.points(s,state.metric,r.period,state.window)}],r.period,label)+source(s,r)+'</article>';
 return out;
}
function renderStatus(ctx){
 const major=O.context(data,data.defaultIds,'common');
 const limiting=c=>c.expected?c.ids.filter(id=>O.latest(O.series(data,id))===c.expected).map(id=>O.series(data,id).name).join('·'):'';
 const majorReason=`${esc(limiting(major))}의 최신 자료가 ${major.expected}까지이기 때문입니다.`;
 let s='';
 if(state.mode==='latest')s=`<strong>최신 관측 · 지표마다 기준월이 다릅니다.</strong>각 지표의 실제 최신월은 ${[...new Set(data.indicators.map(s=>O.latest(s)))].sort().join(' / ')}로 나뉩니다. 한 시점의 현황이 아니므로 원값 옆의 기준월을 확인하세요. 주요 지표 공통월은 ${esc(major.expected)}입니다. ${majorReason}`;
 else if(!ctx.ready)s=`<strong>공통월 비교 보류</strong>${ctx.reasons.includes('no_selection')?'비교에 포함할 지표를 하나 이상 선택하세요.':ctx.reasons.includes('missing_observation')?`${esc(ctx.target)}의 관측이 없는 지표가 있습니다. 이전 공통월로 임의 후퇴하지 않습니다.`:'선택월을 실제 관측 범위에서 확인할 수 없습니다.'}`;
 else s=`<strong>공통월 비교 · ${period(ctx.target)}</strong>선택한 ${ctx.ids.length}개 지표의 같은 달을 비교합니다. 마지막 비교 가능월이 ${ctx.expected}인 이유는 ${esc(limiting(ctx))}의 최신 자료가 그 달까지이기 때문입니다. 기준월을 과거로 바꾸면 그 달의 관측만 표시합니다.`;
 $('status').innerHTML=s;
 $('selection-count').textContent=`· ${state.ids.length}개 선택`;
 $('period-wrap').hidden=state.mode!=='common';
 const opts=ctx.expected&&state.ids.length?O.months(state.ids.map(id=>O.series(data,id).rows.map(r=>r.period).sort()[0]).sort().at(-1),ctx.expected):[];
 $('period').innerHTML='<option value="">자동 · 마지막 비교 가능월</option>'+opts.reverse().map(p=>`<option value="${p}">${p}</option>`).join('');$('period').value=state.requested||'';
}
const BW=BalancedWeather,CAL=BalancedCalibration;let ratings={};
const directionNames={both_increase:'두 지표 증가',both_decrease:'두 지표 감소',mixed:'증감 방향 엇갈림',zero_included:'보합 포함',unavailable:'성장 방향 확인 불가'};
const momentumNames={growth_accelerating:'평균 YoY 상승 · 증가폭 확대 신호',growth_decelerating:'평균 YoY 하락 · 증가폭 축소 신호',decline_narrowing:'음의 평균 YoY 상승 · 감소폭 축소 신호',decline_widening:'음의 평균 YoY 하락 · 감소폭 확대 신호',smoothed_yoy_rising:'두 지표의 평균 YoY 상승',smoothed_yoy_falling:'두 지표의 평균 YoY 하락',mixed_momentum:'두 지표의 평균 YoY 변화가 엇갈림',unchanged:'평균 YoY 변화 없음',unavailable:'평균 변화 확인 불가'};
const reasonNames={upstream_input_not_ready:'필수 소스 갱신이 실패하거나 입력 적격성이 확인되지 않아 현재 판정을 유보합니다. 이전 검증 자료는 원장과 비공개 이력에 보존됩니다.',selection_incomplete:'같은 시장의 두 지표를 모두 선택해야 합니다.',common_context_unavailable:'공통 비교월의 실제 관측을 확인할 수 없습니다.',missing_reference_history:'참조 이력이 부족하거나 중간 관측이 없습니다. 기본 방식은 연속 39개월이 필요합니다.',missing_yoy_input:'전년 동월 또는 평활에 필요한 관측이 없습니다.',zero_yoy_denominator:'전년 동월 분모가 0이어서 비교할 수 없습니다.',degenerate_reference_distribution:'참조 성장률이 모두 같아 상대 강도를 구분할 수 없습니다.',target_observation_missing:'선택월의 실제 관측이 없습니다. 이전 달로 후퇴하지 않습니다.'};
function exactPct(v,suffix='%'){if(!v)return '—';const a=BW.math.unexact(v),s=BW.math.text(a,2);return `${a.n>0n&&s!=='0.00'?'+':''}${s}${suffix}`;}
function strength(v){return v?BW.math.text(BW.math.unexact(v),2):'—';}
function icon(code){const cloud='<path d="M13 36a9 9 0 1 1 2-18 13 13 0 0 1 25 2 8 8 0 0 1 0 16Z"/>';const inner=code==='sunny'?'<circle cx="27" cy="27" r="10"/><path d="M27 4v7M27 43v7M4 27h7M43 27h7M10 10l5 5M39 39l5 5M10 44l5-5M39 15l5-5"/>':code==='partly'?'<circle cx="34" cy="16" r="9"/>'+cloud:cloud+(code==='rain'?'<path d="m17 42-3 7m14-7-3 7m14-7-3 7"/>':'');return `<svg aria-hidden="true" viewBox="0 0 56 56" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;}
function getRating(market,ids,ctx){if(state.mode==='common'&&(!ctx.ready||!ids.every(id=>ctx.ids.includes(id))))return {market,period:ctx.target,status:'withheld',reason:ctx.ready?'selection_incomplete':'common_context_unavailable',axes:[],weather:null};return BalancedInputRuntime.evaluate(data,envelope.sources,market,state.mode==='common'?{period:ctx.target}:{});}
function ratingPanel(market,ids,r){
 if(r.status!=='observed_research')return `<div class="direction rating held" data-rating-market="${market}"><strong>연구 판정 유보</strong><p>${esc(reasonNames[r.reason]||'입력과 관측 기간 확인이 필요합니다.')}</p><p class="muted">${esc(r.period||'기준월 미선택')} · ${esc(directionNames[r.direction]||'자료 부족')} · 이전 판정을 이월하지 않습니다.</p></div>`;

 const w=r.weather||r.historical_weather,historical=r.presentation_scope==='historical_observation';
 const mixed=r.direction==='mixed'||r.direction==='zero_included',latestNote=state.mode==='latest'?'평가에는 두 지표의 공통월을 사용합니다. 아래 최신 원값의 월과 다를 수 있습니다.':'선택한 공통월의 두 지표로 평가합니다.';
 let out=`<div class="direction rating weather-${w.code}${historical?' historical-rating':''}" data-rating-market="${market}" data-weather-scope="${esc(r.presentation_scope)}"><div class="weather-heading">${icon(w.code)}<div><span class="eyebrow">${historical?'역사적 관측 · 현재 Weather 미제공':'시장별 연구 Weather · 시차 제한 내'}</span><strong class="weather-name">${esc(w.name)} · ${esc(directionNames[r.direction])}</strong></div></div><p class="rating-period">평가 기준 ${r.period} · 분석월 ${esc(data.analysisMonth)} · 현재 빈티지 회고 판정</p><p>${latestNote}</p><dl class="rating-summary"><div><dt>성장 방향</dt><dd>${esc(directionNames[r.direction])}</dd></div><div><dt>합성 상대 강도</dt><dd data-rating-strength>${mixed?'방향 엇갈림·보합으로 합성값 판정 미사용':`${strength(r.strength_exact)} / 100`}</dd></div></dl><p>${esc(momentumNames[r.momentum])}</p><p class="rating-explanation">${esc(r.weather_explanation.summary)}</p><p class="rating-note">강도는 과거 성장률 분포의 상대 위치이며 경기 수준·성장 확률이 아닙니다.</p>`;
 if(historical)out+=`<p class="rating-warning">자료 기준월은 분석월보다 ${r.lag_months}개월 전입니다. 역사적 관측 결과만 표시하며 현재 시장 Weather는 제공하지 않습니다.</p>`;
 if(market==='Domestic')out+='<p class="rating-warning">2026년 잠정치·조사개편을 포함합니다. 과거 판정 전환이 잦아 국내 Weather는 검증 중인 회고 결과입니다.</p>';
 if(market==='Outbound')out+='<p class="rating-note">해외여행 활동의 증가·감소이며 국내 관광산업의 호전·악화를 뜻하지 않습니다.</p>';
 out+=`<details class="rating-detail"><summary>평가 원값·강도·판정 근거</summary><p>연구 가정 50:50 · 최근 3개월 평균 YoY · 직전 24개월과 비교. ${r.axes[0].reference_from}~${r.axes[0].reference_through}의 평활값을 사용하며 평가월은 참조에서 제외합니다.</p><div class="table-scroll" tabindex="0" role="region" aria-label="${esc(r.market)} 동일 기준월 평가 근거"><table><caption>${r.period}의 평가 입력 · 단위를 유지한 원값</caption><thead><tr><th scope="col">지표</th><th scope="col">원값</th><th scope="col">YoY</th><th scope="col">3개월 평균 YoY</th><th scope="col">분포상 위치 /100</th><th scope="col">평균 YoY 변화</th></tr></thead><tbody>${r.axes.map(a=>`<tr><th scope="row">${esc(a.name)}</th><td>${num(a.value)} ${esc(a.unit)}</td><td>${exactPct(a.yoy_exact)}</td><td>${exactPct(a.smoothed_exact)}</td><td>${strength(a.percentile_exact)}</td><td>${exactPct(a.momentum_exact,'%p')}</td></tr>`).join('')}</tbody></table></div><p>평균 YoY 변화는 최근 3개월(${BW.shift(r.period,-2)}~${r.period}) 평균에서 직전 3개월(${BW.shift(r.period,-5)}~${BW.shift(r.period,-3)}) 평균을 뺀 값입니다. 원값 전월비가 아닙니다.</p><p>각 지표의 분포상 위치가 모두 50 이상이고 두 평균 성장률이 양수이며 하락하지 않을 때만 ‘맑음’ 후보로 표현합니다. ‘구름 조금’도 두 지표가 증가하는 상태입니다. 방향이 엇갈리면 합성 강도로 덮지 않고 ‘흐림’, 두 지표가 감소하면 높은 백분위여도 ‘비’로 표현합니다.</p><p>${r.axes.map(a=>safeLink(a.source_url,a.name+' 공식 출처')).join(' · ')}</p><p>Rating은 내부 평가이며 Weather는 같은 평가의 표현입니다. 운영 확정 가중치·공식 경기지수·미래 예측이 아닙니다.</p></details></div>`;
 return out;
}
function crossDiagnosis(){
 const observed=Object.values(ratings).filter(r=>r.status==='observed_research');
 if(!observed.length)return '<h3>동일월 산업활동 교차 진단</h3><p>시장 평가가 보류되어 교차 진단을 표시하지 않습니다.</p>';
 const alignment={same_sign:'방향 같음',opposite_sign:'방향 다름',zero:'변동 0',unavailable:'자료 없음',market_not_unidirectional:'시장 지표 엇갈림·보합'};
 return `<h3>시장 평가와 같은 달의 산업활동</h3><p class="muted">기준월과 성장률 부호만 대조합니다. 산업지표를 Rating에 합산하지 않으며 인과관계를 뜻하지 않습니다. 생산·고용의 과거 판본 차이도 해결된 것으로 보지 않습니다.</p><div class="table-scroll" tabindex="0" role="region" aria-label="산업활동 교차 진단 표"><table><caption>각 시장 평가 기준월의 YoY 대조</caption><thead><tr><th scope="col">시장·기준월</th><th scope="col">관광/여행 생산</th><th scope="col">숙박업 종사자</th><th scope="col">국내선 출발 운항</th></tr></thead><tbody>${observed.map(r=>`<tr><th scope="row">${r.market}<br>${r.period}</th>${r.cross.map(c=>`<td>${c.yoy===null?'—':O.formatPct(c.yoy)}<br><span>${alignment[c.alignment]}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function render(){
 if(!O.valid(data)){$('app').hidden=true;$('fatal').hidden=false;return;} $('app').hidden=false;$('fatal').hidden=true;
 const ctx=O.context(data,state.ids,state.mode,state.requested);
 renderStatus(ctx);
 ratings=Object.fromEntries(groups.map(([en,ko,ids])=>[en,getRating(en,ids,ctx)]));
 $('market-grid').innerHTML=groups.map(([en,ko,ids])=>`<article class="market" aria-labelledby="title-${en}"><div class="market-head"><h3 id="title-${en}">${en}</h3><small>${ko}</small></div>${ratingPanel(en,ids,ratings[en])}${ids.map(id=>indicator(id,ctx)).join('')}</article>`).join('');
 $('cross-diagnosis').innerHTML=crossDiagnosis();
 $('cross-grid').innerHTML=cross.map(id=>indicator(id,ctx)).join('');$('aux-grid').innerHTML=aux.map(id=>indicator(id,ctx)).join('');
 const active=cross.filter(id=>state.mode==='latest'||(ctx.ready&&ctx.ids.includes(id)));
 $('cross-comparison').hidden=state.metric==='value'||active.length<2;
 if(!$('cross-comparison').hidden){const end=state.mode==='common'?ctx.target:active.map(id=>O.latest(O.series(data,id))).sort().at(-1);const count=state.window==='all'?'all':state.window;const colors=['#173b73','#946018','#7e3755'];let pts=active.map((id,i)=>{const s=O.series(data,id);return {name:s.name,color:colors[i],dash:i===1,points:O.points(s,state.metric,end,count)};});$('cross-comparison').innerHTML='<h3>산업 교차지표 변화율 비교</h3><p class="muted">같은 % 단위만 겹쳐 표시합니다. 선의 마지막 관측월이 다를 수 있으며, 서로의 원인이라는 의미는 아닙니다.</p>'+chart(pts,end,metricLabel()+' · 산업 교차 관측 (%)');}
}
function renderContext(){
 const annualYears=[...new Set(data.annual.map(r=>r.year))].sort();$('annual-table').querySelector('tbody').innerHTML=annualYears.map(y=>{const rr=data.annual.filter(r=>r.year===y),emp=rr.find(r=>r.unit==='명'),rev=rr.find(r=>r.unit==='억원');return `<tr><th scope="row">${y}</th><td>${num(emp?.value)}</td><td>${num(rev?.value)}</td><td>${y<2020?'조사 확대 전 · 분리 해석':'잠정·확정 및 수정 이력 미확인'}</td></tr>`;}).join('');
 $('annual-table').insertAdjacentHTML('afterend','<p class="muted">'+safeLink('https://www.index.go.kr/unity/potal/eNara/sub/showStblGams3.do?freq=Y&idx_cd=1651&period=N&stts_cd=165101','출처: 지표누리 관광산업조사 재공표 표')+'</p>');
 const cases=[{title:'방한과 해외여행은 다른 시장입니다.',ids:['inbound','receipts','outbound','payments'],note:'방한 규모·수입과 국민 출국·해외지급은 다른 경제적 흐름입니다. 한 방향으로 더하거나 순액 경기점수로 바꾸지 않습니다.'},
 {title:'국내여행과 항공 이용의 범위가 다릅니다.',ids:['trips','spend','domestic_flights','domestic_passengers'],note:'국내여행조사는 항공 이외 이동과 여러 여행 목적을 포함합니다. 항공 운항·여객만으로 국내여행 전체를 대체하지 않습니다.'},
 {title:'생산과 고용은 같은 측정값이 아닙니다.',ids:['production','lodging_jobs','air_jobs'],note:'집계 생산지수와 업종별 노동투입의 범위·변동 속도는 다릅니다. 이 사례만으로 생산성이나 고용 변화의 원인을 판단하지 않습니다.'}];
 $('case-list').innerHTML=cases.map((c,i)=>{const rows=c.ids.map(id=>{const s=O.series(data,id);return {s,r:O.row(s,'2026-06')};});return `<article class="case"><div><p class="eyebrow">CASE 0${i+1} / 2026-06</p><h3>${c.title}</h3></div><div><p class="numbers">${rows.map(({s,r})=>`${esc(s.name)} ${pct(r?.yoy)}`).join(' · ')}</p><p>${c.note}</p><details><summary>2026-06 원값·비교값·출처 확인</summary><div class="table-scroll" tabindex="0" role="region" aria-label="자료 수치 표"><table><caption>공통 회고월 2026-06 · 비교 분모 2025-06</caption><thead><tr><th scope="col">지표</th><th scope="col">원값</th><th scope="col">YoY</th><th scope="col">평활 YoY</th><th scope="col">출처</th></tr></thead><tbody>${rows.map(({s,r})=>`<tr><th scope="row">${esc(s.name)}</th><td>${num(r?.value)} ${esc(s.unit)}</td><td>${pct(r?.yoy)}</td><td>${pct(r?.smooth)}</td><td>${safeLink(r?.source_url,s.provider)}</td></tr>`).join('')}</tbody></table></div></details></div></article>`;}).join('');
 $('overlap').innerHTML=data.overlap.map(o=>`<p>중복 가능성: <strong>${esc(o.label)}</strong>의 YoY Pearson ${o.pearson.toFixed(3)} · 2022-01~2026-06, 54개월. 상관만으로 자동 제거하거나 독립성을 판단하지 않습니다.</p>`).join('');$('input-hash').textContent=envelope.input_manifest_sha256;
}
function updateChecks(){document.querySelectorAll('#selection input').forEach(x=>x.checked=state.ids.includes(x.value));}
$('selection').innerHTML=data.indicators.map(s=>`<label><input type="checkbox" value="${s.id}" ${state.ids.includes(s.id)?'checked':''}>${esc(s.name)}${s.role==='aux'?' (보조)':''}</label>`).join('');
document.querySelectorAll('input[name=mode]').forEach(r=>r.addEventListener('change',()=>{state.mode=r.value;state.requested=null;render();}));
$('metric').addEventListener('change',e=>{state.metric=e.target.value;render();});$('window').addEventListener('change',e=>{state.window=e.target.value;render();});
$('period').addEventListener('change',e=>{state.requested=e.target.value||null;render();});
$('selection').addEventListener('change',()=>{state.ids=Array.from(document.querySelectorAll('#selection input:checked')).map(x=>x.value);state.requested=null;render();});
$('choose-main').addEventListener('click',()=>{state.ids=[...data.defaultIds];state.requested=null;updateChecks();render();});
$('choose-all').addEventListener('click',()=>{state.ids=data.indicators.map(s=>s.id);state.requested=null;updateChecks();render();});
Object.defineProperty(window,'PrivateObservatory',{value:Object.freeze({data,state,render,getRatings:()=>ratings,inputSources:envelope.sources,inputManifest:envelope.input_manifest_sha256,getContext:()=>O.context(data,state.ids,state.mode,state.requested)})});
renderContext();render();
})();
