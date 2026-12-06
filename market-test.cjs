'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=vm.createContext({console,TextEncoder,TextDecoder});root.window=root;
const names=['companies','economy','corporate','commodities','market','finance','orderbook','risk','bank','calendar','stats','safety','trading','actions','catalog','credit','volatility','major','speculation','crisis','survival','capital','merger','growth','themes','cycle','explore','archive','ipo','alerts'];
for(const name of names)vm.runInContext(fs.readFileSync(path.join(__dirname,name+'.js'),'utf8'),root,{filename:name+'.js'});
const days=Number(process.env.DAYS||1),stride=Number(process.env.STEP_SECONDS||3),seed0=Number(process.env.SEED||42);assert(days>0&&stride>=3);
let seed=seed0,rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const modes=root.ThehanMarket.swingModes;assert.ok(Math.abs(modes.reduce((n,v)=>n+v.weight,0)-1)<1e-10);let modeCounts={};for(let i=0;i<10000;i++){const v=root.ThehanMarket.drawSwing(rng,0,'KR');modeCounts[v.name]=(modeCounts[v.name]||0)+1;assert.ok(v.until>=8*60000&&v.until<=60*60000)}for(const m of modes)assert.ok(Math.abs((modeCounts[m.name]||0)/10000-m.weight)<.025,'Unexpected regime frequency '+m.name);
assert.ok(root.ThehanMarket.balancePressure(.08,.08,'KR')<0);assert.ok(root.ThehanMarket.balancePressure(-.08,-.08,'KR')>0);assert.equal(root.ThehanMarket.balancePressure(0,0,'KR'),0);
// S01: test stock-specific corrections independently from index balancing.
for(const market of ['KR','US','COM']){
 for(const daily of [-.8,-.3,.3,.8])assert.equal(Math.abs(root.ThehanMarket.balancePressure(daily,0,market)),0,'Extreme stock move must not trigger mechanical reversal');
 assert.ok(root.ThehanMarket.balancePressure(-.08,0,market)>0);
 assert.ok(root.ThehanMarket.balancePressure(.08,0,market)<0);
}
const vp=root.ThehanMarket.valuationPressure;
assert.ok(vp(100,70,-.3,30,true)<vp(100,70,-.03,90,false)*.1);
assert.ok(vp(100,70,-.3,30,true)>=0);
assert.equal(vp(100,100,0,65,false),0);
// S02: fundamental quality and valuation react to financial strength rather than spot price.
const fsig=root.ThehanMarket.fundamentalSignal,anchor=root.ThehanMarket.fundamentalAnchor;
const strong=fsig({roe:20,margin:18,debtRatio:50,net:100000,eps:10,bps:100},85,.2);
const weak=fsig({roe:-20,margin:-10,debtRatio:250,net:-100000,eps:-10,bps:100},30,-.2);
assert.ok(strong.quality>weak.quality);
assert.ok(strong.target>weak.target);
assert.ok(anchor(100,{target:200})>100&&anchor(100,{target:200})<101);
assert.ok(anchor(100,{target:50})<100&&anchor(100,{target:50})>99);
assert.equal(anchor(100,null),100);
assert.ok(Number.isFinite(fsig({},NaN,NaN).target));
// S03: company regimes persist across ticks and can point in either direction.
const trendModes=root.ThehanMarket.companyTrends,drawTrend=root.ThehanMarket.drawCompanyTrend,trendFor=root.ThehanMarket.companyTrend;
assert.ok(Math.abs(trendModes.reduce((n,m)=>n+m.weight,0)-1)<1e-10);
const neutralCounts={},qualityCounts={},distressCounts={};
for(let i=0;i<6000;i++){
 for(const [q,d,counts] of [[0,false,neutralCounts],[1,false,qualityCounts],[-1,true,distressCounts]]){
  const t=drawTrend(rng,0,q,d);counts[t.name]=(counts[t.name]||0)+1;
  assert.ok(t.until>=3600000&&t.until<=24*3600000&&Math.abs(t.drift)<=.000042&&Number.isFinite(t.vol));
 }
}
const rising=c=>(c.accumulation||0)+(c.expansion||0);
const falling=c=>(c.distribution||0)+(c.contraction||0)+(c.stress||0);
assert.ok(rising(qualityCounts)>rising(neutralCounts));
assert.ok(falling(distressCounts)>falling(neutralCounts));
assert.ok(rising(distressCounts)>0&&falling(qualityCounts)>0);
let trendState={},firstTrend=trendFor(trendState,'TEST',0,rng,0,false);
assert.equal(trendFor(trendState,'TEST',3000,()=>{throw Error('regime changed too early')},0,false),firstTrend);
assert.notEqual(trendFor(trendState,'TEST',firstTrend.until,rng,0,false),firstTrend);


// S04: finite market reserve, price impact and consumed liquidity within one quote.
{
 const asset={p:1000,prev:1000,volume:50000,history:[1000],bookSeed:123,bookAt:60000};
 const q=root.NineBook.quotes(asset),visible=q.asks.reduce((n,v)=>n+v.q,0);
 const total=visible+q.reserve.buy.qty;
 const huge=root.NineBook.plan(asset,'buy',total+100);
 assert.equal(huge.filled,total);assert.equal(huge.left,100);
 assert.ok(huge.legs.filter(v=>v.reserve).every(v=>v.p>=q.asks.at(-1).p));
 const account={assets:{TEST:asset},cash:1e12,positions:[],orders:[],fills:[]};
 assert.ok(root.NineBook.market(account,'TEST','buy',total,60000).ok);
 assert.equal(root.NineBook.plan(asset,'buy',1).filled,0);
 assert.equal(root.NineBook.maxMarketBuy(asset,1e12),0);
 asset.bookAt+=3000;assert.ok(root.NineBook.plan(asset,'buy',1).filled>0);
}

// G02: achievement catalog uniqueness, persistence and no duplicate rewards.
{
 const s={initialCapital:2e7,stats:{realized:1e6,wins:3},positions:[],watch:[],assets:{}};
 const p=root.NineAchievements.progress(s,1000,25e6);
 assert.equal(p.total,100);assert.equal(new Set(p.rows.map(r=>r.id)).size,100);
 assert.ok(p.rows.find(r=>r.id==='net:2').done);
 const old=JSON.stringify(s.achievements.unlocked);
 s.stats.realized=0;s.stats.wins=0;
 const q=root.NineAchievements.progress(s,2000,1e6);
 assert.ok(q.rows.find(r=>r.id==='net:2').done);
 assert.equal(JSON.stringify(s.achievements.unlocked),old);
}

// G03: unique research visits, claim idempotency, daily and Monday rollover.
{
 const s={initialCapital:2e7,cash:2e7,positions:[],watch:[],assets:{},stats:{realized:0}};
 const t=Date.UTC(2026,11,6,14,59);
 for(const id of ['A','A','B','C'])root.NineMissions.visit(s,id,t);
 assert.equal(root.NineMissions.rows(s,t,2e7).find(r=>r.id==='daily:research').value,3);
 assert.equal(root.NineMissions.claim(s,'daily:research',t,2e7),20);
 assert.equal(root.NineMissions.claim(s,'daily:research',t,2e7),0);
 assert.equal(s.investorProgress.xp,20);
 const next=root.NineMissions.rows(s,t+60000,2e7);
 assert.equal(next.find(r=>r.id==='daily:research').value,0);
 assert.equal(next.find(r=>r.id==='weekly:research').value,0);
 assert.equal(next.find(r=>r.id==='daily:research').claimed,false);
}

// G04: independent league funds, rollover, no duplicate join and no future repricing.
{
 const t=Date.UTC(2026,11,6,14,30),s={cash:123456,positions:[],assets:{A:{p:1000}}};
 assert.equal(root.NineLeague.join(s,t),true);assert.equal(root.NineLeague.join(s,t),false);
 assert.equal(root.NineLeague.trade(s,'A','buy',1000,t),true);
 assert.equal(s.cash,123456);assert.equal(s.positions.length,0);
 assert.equal(root.NineLeague.trade(s,'A','sell',1001,t),false);
 s.assets.A.p=3000;root.NineLeague.mark(s,t+1000);
 const last=s.league.active.lastEquity;
 s.assets.A.p=9000;root.NineLeague.mark(s,t+3600000);
 assert.equal(s.league.active.lastEquity,last);
 assert.equal(root.NineLeague.join(s,t+3600000),true);
 assert.equal(s.league.history.length,1);assert.equal(s.league.tier,1);
 assert.equal(s.league.active.cash,20000000);
}

// G05: cosmetic unlocks, three-badge limit and valid investment styles.
{
 const s={achievements:{unlocked:{'profit:5':1,'net:6':1,'wins:5':1,'diverse:5':1}}};
 assert.equal(root.NineHonor.view(s).title.id,'starter');
 assert.equal(root.NineHonor.set(s,'title','profit'),true);
 assert.equal(root.NineHonor.set(s,'title','risk'),false);
 for(const id of ['profit:5','net:6','wins:5'])assert.equal(root.NineHonor.set(s,'badge',id),true);
 assert.equal(root.NineHonor.set(s,'badge','diverse:5'),false);
 assert.equal(root.NineHonor.set(s,'badge','profit:5'),true);
 assert.equal(root.NineHonor.set(s,'badge','diverse:5'),true);
 assert.equal(root.NineHonor.set(s,'style','3'),true);
 assert.equal(root.NineHonor.set(s,'style','99'),false);
 assert.equal(root.NineHonor.view(s).selected.length,3);
}

// G06: property fees, ownership, rent settlement and level restrictions.
{
 const t=Date.UTC(2026,11,6,0),s={cash:100000000,positions:[],assets:{},stats:{realized:0},initialCapital:2e7};
 const price=root.NineEstate.quote('studio',root.NineEstate.day(t)),before=s.cash;
 assert.equal(root.NineEstate.buy(s,'office',t),false);
 assert.equal(root.NineEstate.buy(s,'studio',t),true);
 assert.equal(s.cash,before-price-Math.ceil(price*.02));
 assert.equal(root.NineEstate.value(s,t),price);
 const next=t+86400000;root.NineEstate.settle(s,next);
 const settled=s.cash;assert.equal(root.NineEstate.settle(s,next),0);assert.equal(s.cash,settled);
 const p=root.NineEstate.quote('studio',root.NineEstate.day(next));
 assert.equal(root.NineEstate.sell(s,1,next),true);
 assert.equal(s.cash,settled+p-Math.ceil(p*.02));assert.equal(root.NineEstate.value(s,next),0);
 assert.equal(root.NineEstate.sell(s,1,next),false);
}

// G07: collectibles are unique, discounted on resale and display is ownership-bound.
{
 const t=Date.UTC(2026,11,6,0),s={cash:1e9,positions:[],assets:{},stats:{realized:0},initialCapital:2e7};
 const c=root.NineCollection;
 assert.equal(c.catalog.length,16);
 assert.equal(new Set(c.catalog.map(x=>x.id)).size,16);
 assert.equal(c.buy(s,'car04',t),false);
 assert.equal(c.buy(s,'watch01',t),true);
 assert.equal(s.cash,995000000);
 assert.equal(c.buy(s,'watch01',t),false);
 assert.equal(c.value(s),3500000);
 assert.equal(c.toggle(s,'car01'),false);
 assert.equal(c.toggle(s,'watch01'),true);
 assert.equal(c.view(s).display.length,1);
 assert.equal(c.sell(s,'watch01',t),true);
 assert.equal(s.cash,998500000);
 assert.equal(c.view(s).display.length,0);
 assert.equal(c.sell(s,'watch01',t),false);
 for(const id of ['car01','watch01','art01','rare01'])assert.equal(c.buy(s,id,t),true);
 for(const id of ['car01','watch01','art01'])assert.equal(c.toggle(s,id),true);
 assert.equal(c.toggle(s,'rare01'),false);
}

// G08: capital transfers conserve wealth, operating costs settle once, minimum reserve enforced.
{
 const t=Date.UTC(2026,11,6,0),s={cash:2e9,positions:[],assets:{},stats:{realized:0},initialCapital:2e7,investorProgress:{version:1,xp:root.NineInvestor.threshold(20),lastDay:null,profitMilestones:0,activityDays:0}};
 const f=root.NineFirm;
 assert.equal(f.found(s,'테스트 투자회사',t),true);
 assert.equal(f.found(s,'중복 회사',t),false);
 assert.equal(s.cash+f.value(s),2e9-f.fee);
 const wealth=s.cash+f.value(s);
 assert.equal(f.action(s,'deposit',1e8,t),true);assert.equal(s.cash+f.value(s),wealth);
 assert.equal(f.action(s,'withdraw',1e8,t),true);assert.equal(s.cash+f.value(s),wealth);
 assert.equal(f.action(s,'withdraw',1e9,t),false);
 assert.equal(f.action(s,'hire',null,t),true);assert.equal(s.investmentFirm.staff,1);
 assert.equal(s.cash+f.value(s),wealth-1e6);
 assert.equal(f.settle(s,t+86400000,-.02),true);
 const v=f.value(s);assert.equal(f.settle(s,t+86400000,-.02),false);assert.equal(f.value(s),v);
}

seed=seed0;
const balance={daily:[],upTicks:0,downTicks:0,flatTicks:0,peak:[],trough:[],maxDrawdown:[],largeIndexDays:0};let priorDay=null,lastIndex=null,dayStart=null;const observe=(now,s)=>{const e=s.marketEngine,day=root.ThehanMarket.day(now),values=Array.from({length:5},(_,i)=>e.indices[i]);assert.ok(values.every(v=>Number.isFinite(v)&&v>0));assert.ok(e.indices[5]>=9&&e.indices[5]<=90);if(priorDay!==null&&priorDay!==day){const changes=lastIndex.map((v,i)=>(v/dayStart[i]-1)*100);balance.daily.push({day:priorDay,changes});balance.largeIndexDays+=changes.filter(v=>Math.abs(v)>5).length;dayStart=null}if(!dayStart)dayStart=Array.from({length:5},(_,i)=>e.indexPrev[i]||values[i]);if(lastIndex){for(let i=0;i<5;i++){if(values[i]>lastIndex[i])balance.upTicks++;else if(values[i]<lastIndex[i])balance.downTicks++;else balance.flatTicks++}}for(let i=0;i<5;i++){balance.peak[i]=Math.max(balance.peak[i]||0,values[i]);balance.trough[i]=Math.min(balance.trough[i]||Infinity,values[i]);balance.maxDrawdown[i]=Math.max(balance.maxDrawdown[i]||0,1-values[i]/balance.peak[i])}lastIndex=values;priorDay=day};
// S05: observational strategy audit, using only prices available at entry.
// Equal-weight paper baskets; no future data in selection, no assumed execution at the mid.
const strategyAudit={dip:[],quality:[],diverse:[],leveraged:[]},pending=[];
const auditEvery=3600000, auditHold=3600000;
let lastAudit=-Infinity;
function auditStrategies(now,s,bases){
 for(let i=pending.length-1;i>=0;i--){
  const p=pending[i];if(now<p.exitAt)continue;
  const a=s.assets[p.id],exit=a?.dead?Math.max(0,a.terminalPrice??0):a?.p;
  if(Number.isFinite(exit)){const net=exit===0?0:exit*(1-.0015)*(1-.00015);strategyAudit[p.kind].push(net/p.entry-1)}
  pending.splice(i,1);
 }
 if(now-lastAudit<auditEvery)return;lastAudit=now;
 const rows=bases.filter(b=>['KR','US'].includes(b[0])&&root.NineActions.tradable(s,b[1],now)&&root.ThehanMarket.session(b[0],now)).map(b=>({id:b[1],sector:b[3],p:s.assets[b[1]].p,change:s.assets[b[1]].p/s.assets[b[1]].prev-1,score:s.credit?.profiles?.[b[1]]?.score??65}));
 const byId=(a,b)=>a.id.localeCompare(b.id),dip=rows.filter(x=>x.change<=-.10).sort((a,b)=>a.change-b.change||byId(a,b)).slice(0,5);
 const quality=[...rows].sort((a,b)=>b.score-a.score||byId(a,b)).slice(0,5);
 const diverse=[],sectors=new Set();for(const x of [...rows].sort(byId)){if(sectors.has(x.sector))continue;sectors.add(x.sector);diverse.push(x);if(diverse.length===5)break}
 for(const [kind,list] of [['dip',dip],['quality',quality],['diverse',diverse],['leveraged',dip.map(x=>({...x,id:x.id+'-L5'}))]]){
  for(const x of list){const a=s.assets[x.id];if(!a||a.dead||a.unlisted||!Number.isFinite(a.p)||a.p<=0)continue;pending.push({kind,id:x.id,entry:a.p*1.0015*1.00015,exitAt:now+auditHold})}
 }
}
function summarizeAudit(values){const n=values.length;if(!n)return {samples:0};const sorted=[...values].sort((a,b)=>a-b),mean=values.reduce((a,b)=>a+b,0)/n;return {samples:n,meanPct:mean*100,winRatePct:values.filter(v=>v>0).length/n*100,lossRatePct:values.filter(v=>v<0).length/n*100,medianPct:sorted[Math.floor(n/2)]*100,worstPct:sorted[0]*100,bestPct:sorted[n-1]*100}}
let s={cash:100000000,positions:[],orders:[],watch:[],news:[],assets:{}},bases=root.NineCatalog.create(),first=Date.UTC(2026,10,29,0),events=0,counts={};root.NineCatalog.init(s,bases);root.NineActions.init(s,first);root.NineArchive.backfill(s,bases,first);
for(let offset=0;offset<days*86400000;offset+=stride*1000){let now=first+offset;root.NineIPO.ensure(s,bases,now);let es=root.NineActions.advance(s,bases,now,rng);es.push(...root.ThehanMarket.step(s,bases,now,rng),...root.NineGrowth.advance(s,bases,now),...root.NineCredit.advance(s,bases,now));root.NineArchive.advance(s,bases,now,es);observe(now,s);auditStrategies(now,s,bases);s.news.unshift(...es);s.news=s.news.slice(0,200);events+=es.length;for(let n of es){let k=(n.eventId||n.category||'other').replace(/\d+$/,'').split(':')[0];counts[k]=(counts[k]||0)+1}if(offset%(86400000)===0)assert.deepEqual(Array.from(root.NineSafety.inspect(s)),[])}
assert.deepEqual(Array.from(root.NineSafety.inspect(s)),[]);let raw=JSON.stringify(root.NineSafety.compact(s)),packed=root.NineSafety.pack(raw);assert.equal(JSON.stringify(root.NineSafety.decode(packed)),raw);if(lastIndex&&dayStart)balance.daily.push({day:priorDay,changes:lastIndex.map((v,i)=>(v/dayStart[i]-1)*100),partial:true});console.log(JSON.stringify({days,stride,seed:seed0,modeCounts,balance,strategyAudit:Object.fromEntries(Object.entries(strategyAudit).map(([k,v])=>[k,summarizeAudit(v)])),ticks:s.marketEngine.ticks,bases:bases.length,events,counts,rawChars:raw.length,packedChars:packed.length,listed:Object.values(s.actions.ipos).filter(p=>p.settled).length},null,2));
