'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=vm.createContext({console,TextEncoder,TextDecoder});root.window=root;
for(const name of ['trading','orderbook','actions','safety'])vm.runInContext(fs.readFileSync(path.join(__dirname,name+'.js'),'utf8'),root,{filename:name+'.js'});
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!/\bsrc=/.test(m[1]))new vm.Script(m[2]);}
const hist=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].find(m=>m[2].includes('root.NineHistory='));
assert.ok(hist);vm.runInContext(hist[2],root);
let checks=0;function test(name,fn){fn();checks++;console.log('PASS '+name)}
const fresh=()=>({cash:100000000,positions:[],orders:[],fills:[],assets:{A:{p:10000,prev:10000,history:[10000],volume:0}},actions:{ipos:{}}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b);
test('10 levels and positive distinct quotes',()=>{let a=fresh().assets.A,q=root.NineBook.quotes(a);assert.equal(q.asks.length,10);assert.equal(q.bids.length,10);assert.ok(q.ask>q.bid);assert.equal(new Set(q.asks.map(v=>v.p)).size,10)});
test('market order depth and cash conservation',()=>{let s=fresh(),a=s.assets.A,p=root.NineBook.plan(a,'buy',20000),cash=s.cash;let r=root.NineBook.market(s,'A','buy',20000,0);assert.ok(r.ok);assert.ok(r.left>0);assert.equal(r.filled,p.filled);close(s.cash,cash-r.gross-r.fee);close(s.positions[0].qty*s.positions[0].entry,r.gross+r.fee);assert.equal(root.NineBook.plan(a,'buy',1).filled,0)});
test('limit partial fill then cancel returns remaining reserve',()=>{let s=fresh(),a=s.assets.A,limit=root.NineBook.quotes(a).ask,cash=s.cash;assert.ok(root.NineBook.submit(s,'A','buy',1000,limit,0));root.NineBook.process(s,()=>({market:'KR'}),()=>true,1);let cost=s.positions.reduce((n,p)=>n+p.qty*p.entry,0);if(s.orders.length)assert.ok(root.NineBook.cancel(s,s.orders[0].n));close(s.cash+cost,cash);assert.equal(s.orders.length,0)});
test('invalid and unlisted orders rejected',()=>{let s=fresh();assert.equal(root.NineBook.submit(s,'missing','buy',1,100,0),false);assert.equal(root.NineBook.market(s,'A','buy',1.5,0).ok,false);s.assets.A.unlisted=true;assert.equal(root.NineBook.market(s,'A','buy',1,0).ok,false);assert.equal(root.NineBook.submit(s,'A','buy',1,100,0),false)});
test('IPO limit, cancellation and time boundary',()=>{let s=fresh();s.actions.ipos.A={open:100,close:200,list:300,qty:0,price:1000,settled:false};let cash=s.cash;assert.equal(root.NineActions.subscribe(s,'A',1,99),false);assert.ok(root.NineActions.subscribe(s,'A',1000,100));assert.equal(root.NineActions.subscribe(s,'A',1,101),false);assert.equal(root.NineActions.cancelIPO(s,'A',200),false);assert.ok(root.NineActions.cancelIPO(s,'A',199));close(s.cash,cash);assert.equal(root.NineActions.reserved(s),0)});
test('historical OHLC deterministic and positive',()=>{let h=root.NineHistory.synthetic('A',[20800,10000,1]);assert.ok(h.length>=250&&h.length<=262);assert.equal(h.at(-1).c,10000);for(const b of h){assert.ok(b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c)&&b.l>0&&b.v>=0)}assert.equal(JSON.stringify(h),JSON.stringify(root.NineHistory.synthetic('A',[20800,10000,1])))});
test('saved account round trip',()=>{let s=fresh();s.assets.A.histSeed=[20800,10000,1];s.assets.A.histDaily=[[20801,10000,10100,9900,10050,100]];let raw=JSON.stringify(root.NineSafety.compact(s));assert.equal(JSON.stringify(root.NineSafety.decode(root.NineSafety.pack(raw))),raw)});
console.log(checks+' R14 checks passed; inline scripts parsed.');
