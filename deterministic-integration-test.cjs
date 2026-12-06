'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=__dirname,modules=['companies','economy','corporate','commodities','market','actions','capital','calendar','ipo','safety','catalog','deterministic-market-clock','deterministic-market-prices','deterministic-market-indices','deterministic-market-history','deterministic-market-news','deterministic-market-actions','deterministic-market-products','deterministic-account-bridge'];
function engine(reverse=false){
 const c=vm.createContext({console,TextEncoder,TextDecoder});c.window=c;
 for(const name of modules)vm.runInContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),c,{filename:name+'.js'});
 const pending=new Set(c.NineActions.dailyCatalog.map(b=>b[1])),bases=c.NineCatalog.create().filter(b=>!pending.has(b[1])&&!/^[KU]X?IPO/.test(b[1]));if(reverse)bases.reverse();
 const clock=c.NineDeterministicClock,market=c.ThehanMarket,prices=c.NineDeterministicPrices(clock,market),indices=c.NineDeterministicIndices(clock,prices,market,bases),history=c.NineDeterministicHistory(clock,prices,indices),news=c.NineDeterministicNews(clock,prices,market,c.ThehanCorporate,c.ThehanEconomy,c.NineCalendar,bases),actions=c.NineDeterministicActions(clock,prices,market,c.NineIPO,c.NineActions,c.NineCapital,bases),products=c.NineDeterministicProducts(clock,prices,market,bases),bridge=c.NineDeterministicAccountBridge(clock,products,actions,c.NineSafety);
 return {c,bases,clock,prices,indices,history,news,actions,products,bridge};
}
const a=engine(),b=engine(true),at=Date.UTC(2026,10,29,14,17),eq=(x,y)=>assert.equal(JSON.stringify(x),JSON.stringify(y));
const x=a.prices.snapshot(a.bases,at),y=b.prices.snapshot(b.bases,at+17000);
assert.ok(Object.keys(x).length>100);for(const id of Object.keys(x))eq(x[id],y[id]);
eq(a.indices.snapshot(at,x),b.indices.snapshot(at+17000,y));
const stock=a.bases.find(v=>v[0]==='KR'),other=b.bases.find(v=>v[1]===stock[1]);
for(const period of a.history.periods){
 const v=a.history.stock(stock,period,at);eq(v,b.history.stock(other,period,at+17000));assert.ok(v.points.every(r=>r.t<=at&&r.h>=Math.max(r.o,r.c)&&r.l<=Math.min(r.o,r.c)));assert.equal(v.points.at(-1).c,x[stock[1]].p);
}
assert.equal(a.history.stock(stock,'1y',at).points.length,365);
const vix=a.history.index(5,'1y',at);assert.equal(vix.points.length,365);assert.ok(vix.points.every(v=>Number.isFinite(v[1])&&v[1]>=9&&v[1]<=90));
eq(a.news.feed(at),b.news.feed(at+17000));assert.ok(a.news.feed(at).every(v=>v.timestamp<=at));eq(a.news.schedule(at),b.news.schedule(at+17000));
eq(a.actions.window(at),b.actions.window(at+17000));assert.equal(a.actions.window(at,0,0).ipos.length,8);
for(const id of [stock[1],stock[1]+'-L2',stock[1]+'-S5','WORLD','TOP10','WORLD-L5'])eq(a.products.quote(id,at),b.products.quote(id,at+17000));
const state={cash:20000000,positions:[{id:stock[1],kind:'spot',qty:3,entry:10000}],orders:[],fills:[],assets:{[stock[1]]:{p:10000,prev:10000,history:[10000]}},actions:{ipos:{}}};
const original=JSON.stringify(state),p=a.bridge.preview(state,at);assert.ok(p.ok);assert.equal(JSON.stringify(state),original);eq(p.state.positions,state.positions);assert.equal(p.state.cash,state.cash);
// B03: synthetic paths isolate daily reset and permanent exhaustion without market randomness.
{
 const t=Date.UTC(2026,10,29,15),D=86400000,K=32400000,epoch=Math.floor((a.c.NineDeterministicClock.EPOCH+K)/D),d=Math.floor((t+K)/D);
 const asset=['KR','B03TEST','B03 test','AI'];
 const closes=k=>k<d?100:k===d?110:k===d+1?100:100;
 const synthetic={VERSION:'D02-v1',dayAnchor:()=>100,closingAnchor:(_b,k)=>closes(k),daily(_b,k){const o=closes(k-1),c=closes(k);return {o,c,h:Math.max(o,c),l:Math.min(o,c)}},historicalMinute(_b,at){const k=Math.floor((at+K)/D);return {p:closes(k),prev:closes(k-1),active:true,volume:1000}}};
 const model=a.c.NineDeterministicProducts(a.c.NineDeterministicClock,synthetic,a.c.ThehanMarket,[asset]);
 assert.equal(model.quote('B03TEST-L5',t).p,15000);
 assert.equal(model.quote('B03TEST-S5',t).p,5000);
 assert.ok(Math.abs(model.quote('B03TEST-L5',t+D).p-8181.82)<.02);
 assert.ok(Math.abs(model.quote('B03TEST-S5',t+D).p-7272.73)<.02);
 assert.equal(model.quote('WORLD',t).p,11000);
 assert.equal(model.quote('WORLD',t+D).p,10000);
 const crash={...synthetic,daily(_b,k){const p=k<d?100:80;return {o:k<=d?100:80,c:p,h:k<=d?100:80,l:p}},historicalMinute(_b,at){const k=Math.floor((at+K)/D);return {p:k<d?100:80,prev:k<=d?100:80,active:true,volume:1000}}};
 const wiped=a.c.NineDeterministicProducts(a.c.NineDeterministicClock,crash,a.c.ThehanMarket,[asset]);
 assert.equal(wiped.quote('B03TEST-L5',t).p,0);
 assert.equal(wiped.quote('B03TEST-L5',t+D).dead,true);
 assert.equal(wiped.quote('B03TEST-L5',t+D).p,0);
}
console.log('D10 deterministic integration checks passed; base quotes:',Object.keys(x).length);
