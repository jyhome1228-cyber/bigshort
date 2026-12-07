(function(root){
'use strict';
const LEVS=[2,3,5,-1,-2,-3,-5],clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),key=(id,l)=>id+'-'+(l>0?'L':'S')+Math.abs(l);
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
function normal(rng){return Math.sqrt(-2*Math.log(Math.max(1e-12,rng())))*Math.cos(2*Math.PI*rng())}
const vol={'AI':1.45,'반도체':1.2,'바이오':1.85,'자동차':.95,'로봇':1.4,'금융':.62,'에너지':1.2,'방산':1.05,'게임':1.4,'화장품':1.05,'식품':.55,'건설':.85,'통신':.55,'물류':.85,'배터리':1.4,'제조':.75,'소프트웨어':1.15,'유통':.8,'원자재':1.05};
const regime=[{name:'횡보장',drift:0,vol:1},{name:'강세장',drift:.000035,vol:1},{name:'약세장',drift:-.000035,vol:1.15},{name:'회복장',drift:.000065,vol:1.25},{name:'금융 불안',drift:-.00009,vol:1.9},{name:'과열장',drift:.000055,vol:1.6}];
function profile(b){let h=hash(b[1]);return {vol:(vol[b[3]]||1)*(.7+(h%601)/1000),growth:((h>>>10)%201-100)/100,beta:.6+((h>>>18)%90)/100,shares:1000000+(h%900)*100000}}
function day(now){return Math.floor((now+9*3600000)/86400000)}
const maintenance={KR:[12,13],US:[22,23]};
function session(m,now=Date.now()){let hours=maintenance[m];if(!hours)return true;let h=((now+32400000)%86400000+86400000)%86400000/3600000;return h<hours[0]||h>=hours[1]}
function sessionInfo(m,now=Date.now()){let hours=maintenance[m];if(!hours)return {active:true,next:null};let d=day(now)*86400000-32400000,start=d+hours[0]*3600000,end=d+hours[1]*3600000,active=session(m,now);return {active,next:active?(now<start?start:start+86400000):end}}
const ETF_PRODUCTS={"TECH":{"name":"프로세어즈 글로벌 테크 ETF","sectors":["AI","소프트웨어","로봇"],"market":null,"color":"#6348AD"},"SEMI":{"name":"프로세어즈 반도체 ETF","sectors":["반도체"],"market":null,"color":"#435CB0"},"BIOX":{"name":"바이탈스 바이오 ETF","sectors":["바이오"],"market":null,"color":"#168C85"},"DEFN":{"name":"아틀라스 글로벌 방산 ETF","sectors":["방산"],"market":null,"color":"#536C46"},"WORLD":{"name":"노바인덱스 세계주식 ETF","sectors":null,"market":null,"color":"#5C659B"},"PAIX":{"name":"프로세어즈 AI ETF","sectors":["AI"],"market":null,"color":"#7952B3"},"PSWX":{"name":"프로세어즈 소프트웨어 ETF","sectors":["소프트웨어"],"market":null,"color":"#6E54AE"},"PROB":{"name":"프로세어즈 로보틱스 ETF","sectors":["로봇"],"market":null,"color":"#B66B39"},"VBAT":{"name":"볼티스 배터리 ETF","sectors":["배터리"],"market":null,"color":"#367D65"},"VMOB":{"name":"볼티스 미래차 ETF","sectors":["자동차"],"market":null,"color":"#436F9A"},"AENE":{"name":"아틀라스 에너지 ETF","sectors":["에너지"],"market":null,"color":"#9C7635"},"AFIN":{"name":"아틀라스 금융 ETF","sectors":["금융"],"market":null,"color":"#385C82"},"NGAM":{"name":"넥스웨이브 게임 ETF","sectors":["게임"],"market":null,"color":"#8260A2"},"NBET":{"name":"넥스웨이브 뷰티 ETF","sectors":["화장품"],"market":null,"color":"#B06385"},"HFOO":{"name":"하버 필수소비재 ETF","sectors":["식품","유통"],"market":null,"color":"#738848"},"HLOG":{"name":"하버 글로벌 물류 ETF","sectors":["물류"],"market":null,"color":"#537E90"},"HINF":{"name":"하버 인프라 ETF","sectors":["건설","제조"],"market":null,"color":"#85704D"},"NCOM":{"name":"노바인덱스 통신 ETF","sectors":["통신"],"market":null,"color":"#487C99"},"NKRX":{"name":"노바인덱스 국내시장 ETF","sectors":null,"market":"KR","color":"#B34B62"},"NUSX":{"name":"노바인덱스 미국시장 ETF","sectors":null,"market":"US","color":"#42639B"}};
ETF_PRODUCTS.GREEN={name:'노바인덱스 친환경 ETF',sectors:['친환경'],market:null,color:'#388268'};ETF_PRODUCTS.TOP10={name:'노바인덱스 글로벌 시총 TOP10 ETF',sectors:null,market:null,top:10,color:'#4C6098'};
function etfMembers(state,bases,product){let rows=bases.filter(b=>['KR','US'].includes(b[0])&&(!product?.market||b[0]===product.market)&&(!product?.sectors||product.sectors.includes(b[3]))&&state.assets[b[1]]&&!state.assets[b[1]].dead&&!state.assets[b[1]].unlisted);if(product?.top)rows.sort((a,b)=>marketCap(state,b)-marketCap(state,a)).splice(product.top);return rows}
function marketCap(s,b){return (s.assets[b[1]]?.p||0)*(s.corporate?.profiles?.[b[1]]?.shares||profile(b).shares)}
function etfWeight(s,b){return Math.max(0,marketCap(s,b)/(s.assets[b[1]]?.p||1)*(s.assets[b[1]]?.prev||s.assets[b[1]]?.p||1))}
const NEWS_DURATION={'일반':10*60000,'주요':60*60000,'속보':3*3600000,'중대 공시':24*3600000,'글로벌':6*3600000};
function queueNews(s,id,eventId,impact,level,now){if(!Number.isFinite(impact)||!impact||!s.assets[id]||s.assets[id].dead||s.assets[id].unlisted)return;let e=s.newsImpact??={byId:{}};let rows=e.byId[id]??=[];if(rows.some(v=>v.eventId===eventId))return;let duration=NEWS_DURATION[level]||NEWS_DURATION['일반'];rows.push({eventId,remaining:Math.log1p(clamp(impact,-.20,.20)),duration,age:0,at:now});if(rows.length>80)rows.splice(0,rows.length-80)}
function consumeNews(s,id){let rows=s.newsImpact?.byId?.[id];if(!rows?.length)return {drift:0,volume:1};let proposed=rows.map(v=>{let half=v.duration/3,portion=1-Math.exp(-Math.LN2*3000/half);return v.age===0?v.remaining*.18:v.age+3000>=v.duration?v.remaining:v.remaining*portion});let absolute=proposed.reduce((n,x)=>n+Math.abs(x),0),scale=absolute>.025?.025/absolute:1,drift=0;rows.forEach((v,i)=>{let x=proposed[i]*scale;v.remaining-=x;v.age+=3000;drift+=x});s.newsImpact.byId[id]=rows.filter(v=>Math.abs(v.remaining)>1e-7);if(!s.newsImpact.byId[id].length)delete s.newsImpact.byId[id];return {drift,volume:1+Math.min(2.5,absolute*60+rows.reduce((n,v)=>n+Math.abs(v.remaining),0)*4)}}
function newsLevel(n){return n.category==='공식 공시'&&Math.abs(n.impact||0)>=.055?'중대 공시':n.importance||'일반'}
function spreadNews(s,bases,events,now){for(let n of events){if(!n.newsImpactQueued||n.id==='ALL'||!n.impact||n.report||n.category==='미확인 소문')continue;let b=bases.find(v=>v[1]===n.id),level=newsLevel(n);if(!b||!['속보','중대 공시','주요'].includes(level))continue;let peers=bases.filter(v=>v[1]!==n.id&&v[3]===b[3]&&['KR','US'].includes(v[0])&&s.assets[v[1]]&&!s.assets[v[1]].dead&&!s.assets[v[1]].unlisted);let shared=level==='주요'?.08:.16;for(let peer of peers)queueNews(s,peer[1],n.eventId+':peer',n.impact*shared,level,now);n.affected=[...new Set([...(n.affected||[n.id]),...peers.map(v=>v[1])])];n.spillover=peers.length}}

// Stable fictional VIX history, anchored once per saved market. Never regenerate live days.
function ensureVix(s,now){
 const e=s.marketEngine??={day:day(now),ticks:0,regime:0,markets:{KR:0,US:0,COM:0},sectors:{},indices:{},indexPrev:{}};
 e.indices??={};e.indexPrev??={};const d=day(now),start=d*86400000-32400000;
 let v=e.volatilityIndex??={variance:0,level:20};
 if(!Array.isArray(v.seedDaily)||!v.seedDaily.length){
  let seed=hash('NINE-VIX-v2:'+d),random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),x=19,shock=0,rows=[];
  for(let k=d-365;k<d;k++){if(random()<.035)shock+=8+random()*22;shock*=.83;x=clamp(x+(18-x)*.13+(random()-.5)*5+shock*.12,9,85);rows.push([k,Math.round(x*100)/100])}
  const anchor=Number.isFinite(e.indices[5])&&Number.isFinite(v.level)?clamp(v.level,9,90):rows.at(-1)[1];
  const delta=anchor-rows.at(-1)[1];v.seedDaily=rows.map(([k,p])=>[k,Math.round(clamp(p+delta,9,90)*100)/100]);
  v.seedDay=d;v.level=anchor;e.indices[5]=anchor;e.indexPrev[5]=v.seedDaily.at(-1)[1];
  // Backfill today's earlier points, marked as synthetic. End at the existing level.
  const elapsed=Math.max(0,now-start),count=Math.min(144,Math.floor(elapsed/600000)),ticks=[];
  for(let i=0;i<count;i++){const t=start+i*600000,f=i/Math.max(1,count);const noise=(random()-.5)*1.8;const p=clamp(e.indexPrev[5]+(anchor-e.indexPrev[5])*f+Math.sin(i*.34)*1.1*(1-f)+noise*(1-f),9,90);ticks.push([t,Math.round(p*100)/100,true])}
  v.seedTicks=ticks;
 }
 return v;
}

// B05: probabilities are per regime draw, not guaranteed realized returns.
const swingModes=[
 {name:'range',weight:.30,direction:0,strength:0,vol:.85},
 {name:'rise',weight:.25,direction:1,strength:.000012,vol:1},
 {name:'fall',weight:.25,direction:-1,strength:.000012,vol:1},
 {name:'strongRise',weight:.08,direction:1,strength:.000035,vol:1.25},
 {name:'strongFall',weight:.08,direction:-1,strength:.000035,vol:1.25},
 {name:'stress',weight:.04,direction:-1,strength:.00005,vol:1.65}
];
function drawSwing(rng,now,market){
 let u=rng(),mode=swingModes.at(-1);for(const v of swingModes){u-=v.weight;if(u<0){mode=v;break}}
 const minutes=mode.name==='stress'?8+rng()*17:12+rng()*48;
 return {version:2,name:mode.name,direction:mode.direction,strength:mode.strength*(.7+rng()*.6)*(market==='COM'?.65:1),vol:mode.vol,until:now+minutes*60000};
}
function balancePressure(stockDaily,indexDaily,market,stress=0){
 const deadband=market==='COM'?.035:.025,excess=Math.sign(indexDaily)*Math.max(0,Math.abs(indexDaily)-deadband);
 // Extreme moves are not automatic mean-reversion signals.
 const magnitude=Math.abs(stockDaily),fade=1-clamp((magnitude-.08)/.14,0,1);
 return -clamp(stockDaily*.00035,-.00006,.00006)*fade*(1-clamp(stress,0,1))-clamp(excess*.004,-.00016,.00016);
}

// S01: weaken the old valuation anchor when a company is distressed or sharply repriced.
function valuationPressure(fair,price,daily,score=65,distressed=false,stress=0){
 const gap=Math.log(Math.max(.01,fair)/Math.max(.01,price));
 const severe=clamp((Math.abs(daily)-.08)/.14,0,1);
 const health=clamp((score-25)/40,0,1);
 const weight=(1-.85*Math.max(severe,clamp(stress,0,1)))*(distressed?.15:.35+.65*health);
 return clamp(gap*.00012,-.00018,.00018)*weight;
}
// S02: fundamentals influence the valuation anchor, not a guaranteed stock return.
// Cache per share metrics for one simulated minute; financial reports invalidate immediately.
const fundamentalCache=new WeakMap();
function fundamentalSignal(f,score=65,trajectory=0){
 const finite=(x,d=0)=>Number.isFinite(x)?x:d;
 const profitability=clamp(finite(f.roe)/25,-1,1);
 const margin=clamp(finite(f.margin)/20,-1,1);
 const leverage=clamp((finite(f.debtRatio,100)-100)/180,-.5,1);
 const health=clamp((finite(score,65)-65)/35,-1,1);
 const growth=clamp(finite(trajectory)*2,-1,1);
 const quality=clamp(.25*profitability+.18*margin-.22*leverage+.20*health+.15*growth-(finite(f.net)<0?.20:0),-1,1);
 // A blended earnings/book valuation, independent of the current traded price.
 const multiple=clamp(15+quality*7,6,24);
 const bookMultiple=clamp(1+quality*.65,.30,1.8);
 const target=clamp(Math.max(0,finite(f.eps))*multiple*.65+Math.max(0,finite(f.bps))*bookMultiple*.35,1,1e12);
 return {quality,target};
}
function companyFundamentals(state,b,now){
 if(!['KR','US'].includes(b[0])||!root.ThehanFinance)return null;
 let cache=fundamentalCache.get(state);if(!cache){cache=new Map();fundamentalCache.set(state,cache)}
 const id=b[1],p=state.corporate?.profiles?.[id],report=p?.reports?.[0]?.at??null,shares=p?.shares,credit=state.credit?.profiles?.[id]?.score??65,trajectory=state.growthEngine?.profiles?.[id]?.trajectory??0,stage=state.crisis?.active?.[id]?.stage??null,slot=Math.floor(now/60000),old=cache.get(id);
 if(old&&old.slot===slot&&old.report===report&&old.shares===shares&&old.credit===credit&&old.trajectory===trajectory&&old.stage===stage)return old.signal;
 const f=root.ThehanFinance.calculate(state,b,now),signal=fundamentalSignal(f,credit,trajectory);
 const discount=({watch:.88,warning:.70,final:.45,review:.30,recovering:.75})[stage]??1;
 signal.target=Math.max(1,signal.target*discount);
 cache.set(id,{slot,report,shares,credit,trajectory,stage,signal});return signal;
}
function fundamentalAnchor(fair,signal){
 if(!signal)return fair;
 // Slow adjustment prevents a report from instantly forcing the traded price to a model target.
 const delta=clamp(Math.log(signal.target/Math.max(1,fair)),-1,1);
 return clamp(fair*Math.exp(delta*.000045),1,1e12);
}
// S03: persistent, private company-level sentiment regimes. Not published as trading signals.
const companyTrends=[
 {name:'range',weight:.34,direction:0,strength:0,vol:.82},
 {name:'accumulation',weight:.23,direction:1,strength:.000008,vol:.92},
 {name:'distribution',weight:.23,direction:-1,strength:.000008,vol:1.05},
 {name:'expansion',weight:.08,direction:1,strength:.000022,vol:1.20},
 {name:'contraction',weight:.08,direction:-1,strength:.000022,vol:1.25},
 {name:'stress',weight:.04,direction:-1,strength:.000032,vol:1.45}
];
function drawCompanyTrend(rng,now,quality=0,distressed=false,previous=null){
 quality=clamp(Number.isFinite(quality)?quality:0,-1,1);
 const weights=companyTrends.map(m=>m.weight*(1+m.direction*quality*.40)*(distressed?(m.direction<0?1.55:m.direction>0?.55:1):1)*(previous===m.name?1.3:1));
 let u=rng()*weights.reduce((a,b)=>a+b,0),i=0;
 while(i<weights.length-1&&(u-=weights[i])>=0)i++;
 const m=companyTrends[i],hours=m.name==='stress'?1+rng()*5:3+rng()*21;
 return {version:1,name:m.name,drift:m.direction*m.strength*(.7+rng()*.6),vol:m.vol,until:now+hours*3600000};
}
function companyTrend(e,id,now,rng,quality,distressed){
 const trends=e.companyTrends??={};let t=trends[id];
 if(!t||t.version!==1||!Number.isFinite(t.until)||now>=t.until)t=trends[id]=drawCompanyTrend(rng,now,quality,distressed,t?.name);
 return t;
}
function step(state,bases,now=Date.now(),rng=Math.random){
let e=state.marketEngine??={day:day(now),ticks:0,regime:0,markets:{KR:0,US:0,COM:0},sectors:{},indices:{},indexPrev:{}};
let d=day(now);if(e.day!==d){for(const a of Object.values(state.assets)){const loss=a.prev>0&&a.p>0?Math.max(0,-Math.log(a.p/a.prev)):0;a.repriceStress=Math.max(clamp((loss-.08)/.22,0,1),clamp((a.repriceStress||0)*Math.pow(.55,Math.max(1,d-e.day)),0,1));a.prev=a.p;a.volume=0;if(a.dead)a.prev=Math.max(.01,a.p)}e.indexPrev={...e.indices};e.day=d}
e.ticks++;if(!root.NineCycle&&e.ticks%400===0&&rng()<.23)e.regime=Math.floor(rng()*regime.length);
let reg=root.NineCycle?regime[0]:(regime[e.regime]||regime[0]),global=normal(rng)*.00011;
for(const m of ['KR','US','COM'])e.markets[m]=.78*(e.markets[m]||0)+normal(rng)*.00009+global*.18;
for(const b of bases)if(!(b[3] in e.sectors))e.sectors[b[3]]=0;
for(const k of Object.keys(e.sectors))e.sectors[k]=.82*e.sectors[k]+normal(rng)*.00010;
// S15: persistent alternating short-term pressure, independent by market.
const swing=e.swing??={};for(const m of ['KR','US','COM']){let v=swing[m];if(!v||v.version!==2||now>=v.until)swing[m]=drawSwing(rng,now,m)}
const indexDaily=m=>{const i=m==='KR'?0:m==='US'?3:-1;return i>=0&&e.indices[i]>0&&e.indexPrev[i]>0?Math.log(e.indices[i]/e.indexPrev[i]):0};
let returns={},active={},events=root.ThehanEconomy?root.ThehanEconomy.advance(state,bases,now,rng):[],groups={};if(root.NineCycle)events.push(...root.NineCycle.advance(state,bases,now,rng));if(root.NineCalendar)events.push(...root.NineCalendar.advance(state,bases,now,rng));if(root.NineCommodity)events.push(...root.NineCommodity.advance(state,bases,now,rng));if(root.NineThemes)events.push(...root.NineThemes.advance(state,bases,now,rng));if(root.ThehanCorporate)events.push(...root.ThehanCorporate.advance(state,bases,now,rng));if(root.NineMajor)events.push(...root.NineMajor.advance(state,bases,now,rng));if(root.NineSpeculation)events.push(...root.NineSpeculation.advance(state,bases,now,rng));if(root.NineCrisis)events.push(...root.NineCrisis.advance(state,bases,now,rng));spreadNews(state,bases,events,now);const update=(a,p,volume)=>{a.p=p;a.history.push(p);if(a.history.length>160)a.history.splice(0,a.history.length-160);a.volume+=volume};
for(const b of bases){let [market,id,name,sector]=b,a=state.assets[id];if(market==='ETF')continue;let pr=profile(b);a.fair??=a.p;a.momentum??=0;a.flow??=0;a.eventPressure??=0;a.initial??=a.p;
if((root.NineActions&&!root.NineActions.tradable(state,id,now))||!session(market,now)||root.NineCycle?.blockedMarket(state,market,now)){returns[id]=0;continue}active[id]=true;let type=root.NineVolatility?.get(state,b,now)||{vol:1,beta:1,shock:1},theme=root.NineThemes?.signal(state,b)||{drift:0,vol:1,volume:1},macro=root.NineCycle?.signal(state,b)||{drift:0,vol:1,volume:1};
let macroRelease=root.NineCalendar?root.NineCalendar.consume(state,id):0;let shock=root.ThehanEconomy?root.ThehanEconomy.consume(state,id):0;shock+=root.ThehanCorporate?root.ThehanCorporate.consume(state,id):0;shock+=root.NineCommodity?root.NineCommodity.consume(state,id):0;shock+=macroRelease;if(shock){a.eventPressure+=shock*.12*type.shock;a.fair=Math.max(1,a.fair*(1+shock*.5*type.shock))}
a.fair=Math.max(1,a.fair*Math.exp((pr.growth+(root.NineGrowth?.bias(state,b,now)||0))*.000012+(theme.drift+macro.drift)*.10+normal(rng)*.000045));
const fundamental=companyFundamentals(state,b,now);if(fundamental)a.fair=fundamentalAnchor(a.fair,fundamental);
a.flow=clamp(a.flow*.84+normal(rng)*.12,-2,2);a.eventPressure*=.91;
if(((market==='COM'&&!root.NineCommodity)||(!root.ThehanCorporate&&market!=='COM'))&&rng()<.00012){let choices=market==='COM'?[['신규 산지 발견',-.018],['공급 차질 발생',.022]]:[['신규 공급 계약 발표',.018],['대표이사 사임설',-.023],['실적 전망 상향',.015],['회계 조사 착수',-.032]];let q=choices[Math.floor(rng()*choices.length)],impact=q[1]*(.6+rng()*.8);a.eventPressure+=impact*.12;a.fair=Math.max(1,a.fair*(1+impact*.45));events.push({id,title:name+' · '+q[0],time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),body:'투자심리와 기업가치에 영향을 줄 수 있어요.'})}
const trend=['KR','US'].includes(market)?companyTrend(e,id,now,rng,fundamental?.quality??0,!!state.crisis?.active?.[id]):null;
let daily=Math.log(a.p/Math.max(.01,a.prev)),correction=balancePressure(daily,indexDaily(market),market,a.repriceStress||0),wave=swing[market];let r=correction+(trend?.drift||0)+(wave?wave.direction*wave.strength:0)+reg.drift*pr.beta+global*pr.beta*type.beta+e.markets[market]*.45*type.beta+e.sectors[sector]*.55*type.beta+normal(rng)*.00043*pr.vol*reg.vol*type.vol*theme.vol*macro.vol*(wave?.vol||1)*(trend?.vol||1)+theme.drift*.45+macro.drift*.35+a.momentum*.13+a.flow*.00013+valuationPressure(a.fair,a.p,daily,state.credit?.profiles?.[id]?.score??65,!!state.crisis?.active?.[id],a.repriceStress||0)+a.eventPressure;
if(market==='COM'&&root.NineCommodity)r+=root.NineCommodity.pressure(state,id,now);if(rng()<.000025)r+=normal(rng)*.009*pr.vol;
r=clamp(r+macroRelease*.65,-.045,.045);let crisis=root.NineCrisis?.consume(state,id,now)||0;if(crisis){r+=crisis;a.fair=clamp(a.fair*Math.exp(crisis),1,1e12)}let major=root.NineMajor?.consume(state,id)||0;if(major){r+=major;a.fair=clamp(a.fair*Math.exp(major),1,1e12)}let speculative=root.NineSpeculation?.consume(state,id,now)||0;if(speculative){r+=speculative;a.fair=clamp(a.fair*Math.exp(speculative*.25),1,1e12)}let impulse=root.NineVolatility?.impulse(type,rng);if(impulse){events.push(root.NineVolatility.log(state,b,type,impulse,now));r+=Math.log1p(impulse.amount)}let news=consumeNews(state,id);r+=news.drift;if(news.drift)a.fair=clamp(a.fair*Math.exp(news.drift*.35),1,1e12);let earnings=root.ThehanCorporate?.earningsImpact?.(state,b,now)||{drift:0,volume:1};r+=earnings.drift;if(earnings.drift)a.fair=clamp(a.fair*Math.exp(earnings.drift*.65),1,1e12);let old=a.p,div=root.NineBank&&root.ThehanFinance?root.NineBank.dividend(state,b,now,root.ThehanFinance.calculate):null;if(div){a.fair=Math.max(1,a.fair-div.per);events.push({id,category:'배당',title:name+' · 배당금 지급 및 배당락',body:'주당 '+div.per+'원의 배당금이 확정됐어요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})})}let p=clamp(old*Math.exp(r)-(div?div.per:0),1,1e12);a.momentum=p/old-1;a.short=clamp((a.short||0)+normal(rng)*.025-a.momentum*6,0,60);update(a,p,Math.round((30+rng()*180)*pr.vol*(1+Math.abs(r)*140)*(root.NineSpeculation?.volumeFactor(state,id)||1)*theme.volume*macro.volume*earnings.volume*news.volume));returns[id]=p/old-1;
}
const members=(market,sector)=>bases.filter(b=>!state.assets[b[1]].dead&&!state.assets[b[1]].unlisted&&(market?b[0]===market:b[0]==='KR'||b[0]==='US')&&(!sector||b[3]===sector));
function basket(bs){let total=0,w=0;for(const b of bs){let weight=Math.sqrt(state.corporate?.profiles?.[b[1]]?.shares||profile(b).shares);total+=(returns[b[1]]||0)*weight;w+=weight}return w?total/w:0}
const etf=ETF_PRODUCTS;
for(const b of bases.filter(b=>b[0]==='ETF')){let a=state.assets[b[1]],ss=etf[b[1]],bs=etfMembers(state,bases,ss);if(root.NineCycle?.blockedMarket(state,'ETF',now)||!bs.some(x=>active[x[1]]))continue;let old=a.p,total=0,w=0;for(let x of bs){let weight=etfWeight(state,x);total+=(returns[x[1]]||0)*weight;w+=weight}let p=clamp(old*(1+(w?total/w:0)),.01,1e12);update(a,p,Math.round(20+rng()*200));returns[b[1]]=p/old-1;active[b[1]]=true}
for(const b of bases){if(!active[b[1]])continue;let a=state.assets[b[1]];for(const l of LEVS){let z=state.assets[key(b[1],l)];if(!z||z.dead||z.unlisted)continue;let p=z.prev*(1+l*(a.p/a.prev-1));if(p<=0){let id=key(b[1],l);for(let o of [...(state.orders||[])])if(o.id===id)root.NineBook?.cancel(state,o.n);for(let pos of [...state.positions])if(pos.id===id){let basis=pos.kind==='spot'?pos.qty*pos.entry:pos.margin;root.NineStats?.record(state,now,id,'레버리지 상품 가치 소진',-basis,basis);state.positions=state.positions.filter(x=>x!==pos)}z.dead=true;z.terminalPrice=0;delete state.exitRules?.[id];delete state.alerts?.targets?.[id];root.NineAlerts?.add(state,'risk','레버리지 상품 거래 종료',b[2]+' '+l+'배 · 가치 0원 정산',now,id,null,'account');events.push({id,title:b[2]+' '+l+'배 상품 가치 소진',category:'공식 공시',timestamp:now,body:'일일 추종 수익률이 -100%에 도달해 거래가 종료됐어요.'});p=.01}update(z,clamp(p,.01,1e12),Math.floor(rng()*200))}}
const kr=members('KR'),us=members('US'),sets=[kr.filter(b=>hash(b[1])%3!==0),kr.filter(b=>hash(b[1])%3===0),us.filter(b=>['AI','반도체','소프트웨어','로봇','바이오'].includes(b[3])),us,us.filter(b=>hash(b[1])%3===0)],starts=[2500,850,15000,5000,38000];sets.forEach((bs,i)=>{e.indices[i]??=starts[i];e.indexPrev[i]??=e.indices[i];e.indices[i]*=1+basket(bs)});
// Fictional VIX-style indicator: smoothed realized index movement and market stress.
let vix=ensureVix(state,now);let moves=[basket(kr),basket(us)].map(Math.abs),sample=(moves[0]+moves[1])/2;vix.variance=.97*vix.variance+.03*sample*sample;let stress=({normal:0,boom:0,bubble:6,stress:12,crash:28,recession:9,recovery:3})[state.cycle?.phase]||0;let target=clamp(10+Math.sqrt(vix.variance)*22000+stress,9,90);vix.level=clamp(vix.level*.96+target*.04,9,90);e.indices[5]=vix.level;e.indexPrev[5]??=20;
if(root.NineCycle)events.push(...root.NineCycle.check(state,now));return events;
}
root.ThehanMarket={swingModes,drawSwing,balancePressure,valuationPressure,fundamentalSignal,fundamentalAnchor,companyTrends,drawCompanyTrend,companyTrend,ensureVix,ETF_PRODUCTS,step,profile,session,sessionInfo,day,regime,LEVS,etfMembers,etfWeight,queueNews,consumeNews,NEWS_DURATION};
})(typeof window==='undefined'?globalThis:window);
