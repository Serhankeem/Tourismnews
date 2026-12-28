import * as Relative from './relative-rating-reader.js';
import {read,render} from './balanced-market-weather-reader.js';
/* The existing authenticated producer + HMAC Pages gate authorizes publication.
 * This HTML pin checks bytes from that already verified assembly, NOT self-authentication.
 * No pin/no approved feed: preserve the independently operating v1.1 UI exactly. */
const FILE='./data/balanced_weather_feed.json';
let envelope=null,result=null,state='not_published',lastMonth=null,roots=null;
function areas(){if(roots)return roots;const oldHome=document.querySelector('.market-home-card .weather-panel'),oldDetail=document.querySelector('#weather-legacy .model-signal-section');if(!oldHome||!oldDetail)throw Error('balanced_mount_missing');const home=document.createElement('section'),detail=document.createElement('section');home.id='balanced-feed-home';detail.id='balanced-feed-detail';home.className=detail.className='balanced-feed';oldHome.before(home);oldDetail.before(detail);return roots={home,detail,oldHome,oldDetail};}
function clear(reason='not_published'){
 result=null;envelope=null;state=reason;
 if(!roots)return;
 roots.oldHome.hidden=reason!=='not_published';roots.oldDetail.hidden=reason!=='not_published';
 for(const root of [roots.home,roots.detail]){root.replaceChildren();root.hidden=reason==='not_published';if(!root.hidden){const p=document.createElement('p');p.setAttribute('role','status');p.textContent='Balanced Weather 발행 자료 확인 실패 · 판정 유보. 기존 v1.1은 별도 모델입니다.';root.append(p);}}
}
function refresh(now=new Date()){
 if(!envelope)return;
 try{const relative=[3,4].includes(envelope.archive?.content?.schema_version),p=relative?Relative.read(envelope,now):read(envelope,now),a=areas();if(relative&&!Relative.sourceReady(window.MacroMonitor?.database,window.MacroMonitor?.verification,p,window.MacroMonitor?.health)){result=null;state='withheld';a.oldHome.hidden=true;a.oldDetail.hidden=true;for(const root of [a.home,a.detail]){root.hidden=false;root.replaceChildren();const message=document.createElement('p');message.setAttribute('role','status');message.textContent='공식 입력 확인 실패 · Rating 및 관련 수치 표시 유보';root.append(message);}return;}result=p;state='approved_feed';lastMonth=p.presentation_month;a.oldHome.hidden=true;a.oldDetail.hidden=true;a.home.hidden=false;a.detail.hidden=false;const draw=relative?Relative.render:render;draw(a.home,p,{compact:true});draw(a.detail,p);}catch{clear('withheld');}
}
async function load(now=new Date()){
 const pin=document.querySelector('meta[name="balanced-feed-sha256"]')?.content||'';
 if(!pin){clear();return;}
 try{
  if(!/^[a-f0-9]{64}$/.test(pin))throw Error('balanced_pin_invalid');
  const response=await fetch(FILE,{cache:'no-store'});if(!response.ok)throw Error('balanced_feed_unavailable');
  const bytes=await response.arrayBuffer(),sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(sha!==pin)throw Error('balanced_bytes_changed');
  const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(![2,3,4].includes(parsed?.archive?.content?.schema_version))throw Error('balanced_feed_version_invalid');
  envelope=parsed;refresh(now);
 }catch{clear('withheld');}
}
window.addEventListener('macro-state',()=>refresh());
window.BalancedWeatherFeed={load,refresh,clear,get result(){return result;},get state(){return state;}};
// Clock-only aging; does NOT collect, refetch, recalculate Rating, or issue new content.
setInterval(()=>{const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(new Date());if(month!==lastMonth)refresh();},60000);
window.addEventListener('pageshow',()=>refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
load();
