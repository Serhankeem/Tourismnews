/* Only contract-validated, Gate-approved content reaches the public bootstrap. */
import {el} from './monthly-market-weather-view.js';
import * as Contract from './monthly-editorial-contract.js';
const C=globalThis.MonthlyEditorialContract||Contract.default;
export const VERSION=C.READER;
export function render(p){
 const d=p.editorial,article=el('article',{class:'relative-report monthly-editorial',tabindex:'-1','data-editorial-report':''},el('p',{class:'tiny'},'MONTHLY DATA REPORT · 통계 기준 '+p.period+' · '+d.reader_version),el('h2',{},d.title),el('p',{class:'editorial-subtitle'},d.subtitle),el('p',{class:'editorial-summary'},d.summary));
 if(d.revision!=='e1')article.append(el('p',{role:'note'},'정정 '+d.revision+' · '+d.correction_note));
 for(const s of d.sections){const body=el('section',{'data-editorial-section':s.id},el('h3',{},s.heading));for(const row of s.paragraphs)body.append(el('p',{'data-claim-id':row.id,'data-evidence':row.evidence.join(' ')},row.text));if(s.id==='methodology')article.append(el('details',{class:'editorial-methodology'},el('summary',{},s.label),body));else{body.prepend(el('p',{class:'editorial-section-label'},s.label));article.append(body);}}
 const sources=el('div',{class:'editorial-sources'},el('h3',{},'공식 자료와 기준월'));for(const [id,label] of [['source_kto','한국관광공사 한국관광통계'],['source_tourgo','TOURGO 일반여행수입·지급']])sources.append(el('p',{},el('a',{href:C.value(p,d.facts[id].path),target:'_blank',rel:'noopener noreferrer'},label)));article.append(sources);return article;
}
