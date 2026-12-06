'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c=vm.createContext({console});c.window=c;
for(const file of ['bank.js','stats.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c,{filename:file});
const bank=c.NineBank,investor=c.NineInvestor,missions=c.NineMissions,D=86400000,K=32400000,start=Date.UTC(2026,11,8)-K;
const current={deposit:bank.RATE,low:bank.products.happy.rate,high:bank.products.credit.rate};
const proposed={deposit:.0002,low:.001,high:.003};
function projection(rates,days){return Object.fromEntries(Object.entries(rates).map(([k,r])=>[k,Math.round(20000000*Math.pow(1+r,days))]))}
const projections=[30,90,365].map(days=>({days,current:projection(current,days),proposed:projection(proposed,days)}));
const account={cash:20000000,positions:[],watch:[],assets:{},stats:{realized:0},initialCapital:20000000};
let claims=0,xp=0;
for(let i=0;i<365;i++){
 const now=start+i*D;
 for(let j=0;j<25;j++){const id='QA'+j;missions.visit(account,id,now);if(!account.watch.includes(id))account.watch.push(id)}
 for(const row of missions.rows(account,now,account.cash).filter(r=>r.done&&!r.claimed)){
  const earned=missions.claim(account,row.id,now,account.cash);
  assert(earned>0);assert.equal(missions.claim(account,row.id,now,account.cash),0);
  xp+=earned;claims++;
 }
}
const growth=investor.progress(account,start+364*D);
assert(growth.xp<=investor.threshold(100));
assert.equal(account.cash,20000000);
const flags=[];
if(current.deposit>.001)flags.push('EXCESSIVE_DAILY_DEPOSIT_RATE');
if(current.high>.01)flags.push('EXCESSIVE_DAILY_CREDIT_RATE');
if(projections.some(r=>Object.values(r.current).some(v=>!Number.isSafeInteger(v))))flags.push('UNSAFE_INTEGER_COMPOUND_BALANCE');
console.log(JSON.stringify({current,proposed,projections,growth:{days:365,claims,nominalXp:xp,level:growth.level,xp:growth.xp,threshold20:investor.threshold(20),threshold100:investor.threshold(100)},flags,limitations:'Proposed rates are scenarios only. Growth assumes daily research and cash tasks, not profit or diversified holdings. No existing account migration.'},null,2));
