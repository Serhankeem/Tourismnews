/* Editorial text lives outside Git. This module is served only by private tools. */
import {el} from '/monthly-market-weather-view.js';
export function renderEditorial(draft){
 const article=el('article',{class:'relative-report monthly-editorial',tabindex:'-1','data-editorial-report':''},el('p',{class:'tiny'},'MONTHLY DATA REPORT · 편집 검토용 Golden Sample · 미발행'),el('h2',{},draft.title),el('p',{class:'editorial-subtitle'},draft.subtitle),el('p',{class:'editorial-summary'},draft.summary));
 for(const s of draft.sections){const body=el('section',{'data-editorial-section':s.id},el('h3',{},s.heading));for(const row of s.paragraphs)body.append(el('p',{'data-evidence':row.evidence.join(' ')},row.text));if(s.id==='methodology'){article.append(el('details',{class:'editorial-methodology'},el('summary',{},s.label),body));}else{body.prepend(el('p',{class:'editorial-section-label'},s.label));article.append(body);}}
 article.append(el('div',{class:'editorial-sources'},el('h3',{},'공식 자료와 기준월')));const sources=article.lastElementChild;for(const id of ['source_kto','source_tourgo']){const f=draft.facts[id];sources.append(el('p',{},el('a',{href:f.value,target:'_blank',rel:'noopener noreferrer'},id==='source_kto'?'한국관광공사 한국관광통계':'TOURGO 일반여행수입·지급')));}return article;
}
