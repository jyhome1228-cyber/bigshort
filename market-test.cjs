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

seed=seed0;
const balance={daily:[],upTicks:0,downTicks:0,flatTicks:0,peak:[],trough:[],maxDrawdown:[],largeIndexDays:0};let priorDay=null,lastIndex=null,dayStart=null;const observe=(now,s)=>{const e=s.marketEngine,day=root.ThehanMarket.day(now),values=Array.from({length:5},(_,i)=>e.indices[i]);assert.ok(values.every(v=>Number.isFinite(v)&&v>0));assert.ok(e.indices[5]>=9&&e.indices[5]<=90);if(priorDay!==null&&priorDay!==day){const changes=lastIndex.map((v,i)=>(v/dayStart[i]-1)*100);balance.daily.push({day:priorDay,changes});balance.largeIndexDays+=changes.filter(v=>Math.abs(v)>5).length;dayStart=null}if(!dayStart)dayStart=Array.from({length:5},(_,i)=>e.indexPrev[i]||values[i]);if(lastIndex){for(let i=0;i<5;i++){if(values[i]>lastIndex[i])balance.upTicks++;else if(values[i]<lastIndex[i])balance.downTicks++;else balance.flatTicks++}}for(let i=0;i<5;i++){balance.peak[i]=Math.max(balance.peak[i]||0,values[i]);balance.trough[i]=Math.min(balance.trough[i]||Infinity,values[i]);balance.maxDrawdown[i]=Math.max(balance.maxDrawdown[i]||0,1-values[i]/balance.peak[i])}lastIndex=values;priorDay=day};
let s={cash:100000000,positions:[],orders:[],watch:[],news:[],assets:{}},bases=root.NineCatalog.create(),first=Date.UTC(2026,10,29,0),events=0,counts={};root.NineCatalog.init(s,bases);root.NineActions.init(s,first);root.NineArchive.backfill(s,bases,first);
for(let offset=0;offset<days*86400000;offset+=stride*1000){let now=first+offset;root.NineIPO.ensure(s,bases,now);let es=root.NineActions.advance(s,bases,now,rng);es.push(...root.ThehanMarket.step(s,bases,now,rng),...root.NineGrowth.advance(s,bases,now),...root.NineCredit.advance(s,bases,now));root.NineArchive.advance(s,bases,now,es);observe(now,s);s.news.unshift(...es);s.news=s.news.slice(0,200);events+=es.length;for(let n of es){let k=(n.eventId||n.category||'other').replace(/\d+$/,'').split(':')[0];counts[k]=(counts[k]||0)+1}if(offset%(86400000)===0)assert.deepEqual(Array.from(root.NineSafety.inspect(s)),[])}
assert.deepEqual(Array.from(root.NineSafety.inspect(s)),[]);let raw=JSON.stringify(root.NineSafety.compact(s)),packed=root.NineSafety.pack(raw);assert.equal(JSON.stringify(root.NineSafety.decode(packed)),raw);if(lastIndex&&dayStart)balance.daily.push({day:priorDay,changes:lastIndex.map((v,i)=>(v/dayStart[i]-1)*100),partial:true});console.log(JSON.stringify({days,stride,seed:seed0,modeCounts,balance,ticks:s.marketEngine.ticks,bases:bases.length,events,counts,rawChars:raw.length,packedChars:packed.length,listed:Object.values(s.actions.ipos).filter(p=>p.settled).length},null,2));
