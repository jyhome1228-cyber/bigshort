(function(root){
'use strict';
const LEVS=[2,3,-1,-2,-3],clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),key=(id,l)=>id+'-'+(l>0?'L':'S')+Math.abs(l);
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
function normal(rng){return Math.sqrt(-2*Math.log(Math.max(1e-12,rng())))*Math.cos(2*Math.PI*rng())}
const vol={'AI':1.45,'반도체':1.2,'바이오':1.85,'자동차':.95,'로봇':1.4,'금융':.62,'에너지':1.2,'방산':1.05,'게임':1.4,'화장품':1.05,'식품':.55,'건설':.85,'통신':.55,'물류':.85,'배터리':1.4,'제조':.75,'소프트웨어':1.15,'유통':.8,'원자재':1.05};
const regime=[{name:'횡보장',drift:0,vol:1},{name:'강세장',drift:.000035,vol:1},{name:'약세장',drift:-.000035,vol:1.15},{name:'회복장',drift:.000065,vol:1.25},{name:'금융 불안',drift:-.00009,vol:1.9},{name:'과열장',drift:.000055,vol:1.6}];
function profile(b){let h=hash(b[1]);return {vol:(vol[b[3]]||1)*(.7+(h%601)/1000),growth:((h>>>10)%201-100)/100,beta:.6+((h>>>18)%90)/100,shares:1000000+(h%900)*100000}}
function day(now){return Math.floor((now+9*3600000)/86400000)}
function session(m,now){let min=Math.floor(((now+9*3600000)%86400000)/60000);return m==='KR'?min>=480&&min<1200:m==='US'?min>=1080||min<600:true}
function step(state,bases,now=Date.now(),rng=Math.random){
let e=state.marketEngine??={day:day(now),ticks:0,regime:0,markets:{KR:0,US:0,COM:0},sectors:{},indices:{},indexPrev:{}};
let d=day(now);if(e.day!==d){for(const a of Object.values(state.assets)){a.prev=a.p;a.volume=0;if(a.dead)a.prev=Math.max(.01,a.p)}e.indexPrev={...e.indices};e.day=d}
e.ticks++;if(!root.NineCycle&&e.ticks%400===0&&rng()<.23)e.regime=Math.floor(rng()*regime.length);
let reg=root.NineCycle?regime[0]:(regime[e.regime]||regime[0]),global=normal(rng)*.00018;
for(const m of ['KR','US','COM'])e.markets[m]=.78*(e.markets[m]||0)+normal(rng)*.00013+global*.25;
for(const b of bases)if(!(b[3] in e.sectors))e.sectors[b[3]]=0;
for(const k of Object.keys(e.sectors))e.sectors[k]=.82*e.sectors[k]+normal(rng)*.00014;
let returns={},active={},events=root.ThehanEconomy?root.ThehanEconomy.advance(state,bases,now,rng):[],groups={};if(root.NineCycle)events.push(...root.NineCycle.advance(state,bases,now,rng));if(root.NineCalendar)events.push(...root.NineCalendar.advance(state,bases,now,rng));if(root.NineCommodity)events.push(...root.NineCommodity.advance(state,bases,now,rng));if(root.NineThemes)events.push(...root.NineThemes.advance(state,bases,now,rng));if(root.ThehanCorporate)events.push(...root.ThehanCorporate.advance(state,bases,now,rng));if(root.NineMajor)events.push(...root.NineMajor.advance(state,bases,now,rng));if(root.NineSpeculation)events.push(...root.NineSpeculation.advance(state,bases,now,rng));if(root.NineCrisis)events.push(...root.NineCrisis.advance(state,bases,now,rng));const update=(a,p,volume)=>{a.p=p;a.history.push(p);if(a.history.length>160)a.history.splice(0,a.history.length-160);a.volume+=volume};
for(const b of bases){let [market,id,name,sector]=b,a=state.assets[id];if(market==='ETF')continue;let pr=profile(b);a.fair??=a.p;a.momentum??=0;a.flow??=0;a.eventPressure??=0;a.initial??=a.p;
if((root.NineActions&&!root.NineActions.tradable(state,id,now))||!session(market,now)){returns[id]=0;continue}active[id]=true;let type=root.NineVolatility?.get(state,b,now)||{vol:1,beta:1,shock:1},theme=root.NineThemes?.signal(state,b)||{drift:0,vol:1,volume:1},macro=root.NineCycle?.signal(state,b)||{drift:0,vol:1,volume:1};
let shock=root.ThehanEconomy?root.ThehanEconomy.consume(state,id):0;shock+=root.ThehanCorporate?root.ThehanCorporate.consume(state,id):0;shock+=root.NineCommodity?root.NineCommodity.consume(state,id):0;shock+=root.NineCalendar?root.NineCalendar.consume(state,id):0;if(shock){a.eventPressure+=shock*.12*type.shock;a.fair=Math.max(1,a.fair*(1+shock*.5*type.shock))}
a.fair=Math.max(1,a.fair*Math.exp((pr.growth+(root.NineGrowth?.bias(state,b,now)||0))*.000012+(theme.drift+macro.drift)*.55+normal(rng)*.000045));
a.flow=clamp(a.flow*.84+normal(rng)*.12,-2,2);a.eventPressure*=.91;
if(((market==='COM'&&!root.NineCommodity)||(!root.ThehanCorporate&&market!=='COM'))&&rng()<.00012){let choices=market==='COM'?[['신규 산지 발견',-.018],['공급 차질 발생',.022]]:[['신규 공급 계약 발표',.018],['대표이사 사임설',-.023],['실적 전망 상향',.015],['회계 조사 착수',-.032]];let q=choices[Math.floor(rng()*choices.length)],impact=q[1]*(.6+rng()*.8);a.eventPressure+=impact*.12;a.fair=Math.max(1,a.fair*(1+impact*.45));events.push({id,title:name+' · '+q[0],time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),body:'투자심리와 기업가치에 영향을 줄 수 있어요.'})}
let r=reg.drift*pr.beta+global*pr.beta*type.beta+e.markets[market]*.45*type.beta+e.sectors[sector]*.55*type.beta+normal(rng)*.00065*pr.vol*reg.vol*type.vol*theme.vol*macro.vol+theme.drift+macro.drift+a.momentum*.13+a.flow*.00013+clamp(Math.log(a.fair/a.p)*.0003,-.0007,.0007)+a.eventPressure;
if(market==='COM'&&root.NineCommodity)r+=root.NineCommodity.pressure(state,id,now);if(rng()<.000025)r+=normal(rng)*.009*pr.vol;
r=clamp(r,-.045,.045);let crisis=root.NineCrisis?.consume(state,id,now)||0;if(crisis){r+=crisis;a.fair=clamp(a.fair*Math.exp(crisis),1,1e12)}let major=root.NineMajor?.consume(state,id)||0;if(major){r+=major;a.fair=clamp(a.fair*Math.exp(major),1,1e12)}let speculative=root.NineSpeculation?.consume(state,id,now)||0;if(speculative){r+=speculative;a.fair=clamp(a.fair*Math.exp(speculative*.25),1,1e12)}let impulse=root.NineVolatility?.impulse(type,rng);if(impulse){events.push(root.NineVolatility.log(state,b,type,impulse,now));r+=Math.log1p(impulse.amount)}let old=a.p,div=root.NineBank&&root.ThehanFinance?root.NineBank.dividend(state,b,now,root.ThehanFinance.calculate):null;if(div){a.fair=Math.max(1,a.fair-div.per);events.push({id,category:'배당',title:name+' · 배당금 지급 및 배당락',body:'주당 '+div.per+'원의 배당금이 확정됐어요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})})}let p=clamp(old*Math.exp(r)-(div?div.per:0),1,1e12);a.momentum=p/old-1;a.short=clamp((a.short||0)+normal(rng)*.025-a.momentum*6,0,60);update(a,p,Math.round((30+rng()*180)*pr.vol*(1+Math.abs(r)*140)*(root.NineSpeculation?.volumeFactor(state,id)||1)*theme.volume*macro.volume));returns[id]=p/old-1;
}
const members=(market,sector)=>bases.filter(b=>!state.assets[b[1]].dead&&!state.assets[b[1]].unlisted&&(market?b[0]===market:b[0]==='KR'||b[0]==='US')&&(!sector||b[3]===sector));
function basket(bs){let total=0,w=0;for(const b of bs){let weight=Math.sqrt(state.corporate?.profiles?.[b[1]]?.shares||profile(b).shares);total+=(returns[b[1]]||0)*weight;w+=weight}return w?total/w:0}
const etf={TECH:['AI','소프트웨어','로봇'],SEMI:['반도체'],BIOX:['바이오'],DEFN:['방산'],WORLD:null};
for(const b of bases.filter(b=>b[0]==='ETF')){let a=state.assets[b[1]],ss=etf[b[1]],bs=members().filter(x=>!ss||ss.includes(x[3]));if(root.NineCycle?.blockedMarket(state,'ETF',now)||!bs.some(x=>active[x[1]]))continue;let old=a.p,p=clamp(old*(1+basket(bs)),.01,1e12);update(a,p,Math.round(20+rng()*200));returns[b[1]]=p/old-1;active[b[1]]=true}
for(const b of bases){if(!active[b[1]])continue;let a=state.assets[b[1]];for(const l of LEVS){let z=state.assets[key(b[1],l)];if(z.dead)continue;let p=z.prev*(1+l*(a.p/a.prev-1));if(p<=0){p=.01;z.dead=true}update(z,clamp(p,.01,1e12),Math.floor(rng()*200))}}
const kr=members('KR'),us=members('US'),sets=[kr.filter(b=>hash(b[1])%3!==0),kr.filter(b=>hash(b[1])%3===0),us.filter(b=>['AI','반도체','소프트웨어','로봇','바이오'].includes(b[3])),us,us.filter(b=>hash(b[1])%3===0)],starts=[2500,850,15000,5000,38000];sets.forEach((bs,i)=>{e.indices[i]??=starts[i];e.indexPrev[i]??=e.indices[i];e.indices[i]*=1+basket(bs)});
if(root.NineCycle)events.push(...root.NineCycle.check(state,now));return events;
}
root.ThehanMarket={step,profile,session,day,regime,LEVS};
})(typeof window==='undefined'?globalThis:window);
