'use strict';
const DAY=86400000,KST=32400000;
function describe(m,now,halts={}){
 const h=m==='KR'?[12,13]:m==='US'?[22,23]:null,d=Math.floor((now+KST)/DAY)*DAY-KST;
 const start=h?d+h[0]*3600000:null,end=h?d+h[1]*3600000:null,scheduled=h&&now>=start&&now<end;
 const halt=Math.max(0,Number(halts[m])||0,m==='ETF'?Math.max(Number(halts.KR)||0,Number(halts.US)||0):0);
 let reopen=halt>now?halt:now;if(h){let base=Math.floor((reopen+KST)/DAY)*DAY-KST;if(reopen>=base+h[0]*3600000&&reopen<base+h[1]*3600000)reopen=base+h[1]*3600000}
 const active=!scheduled&&halt<=now,next=active?(h?(now<start?start:start+DAY):null):reopen;
 return {active,next,reason:halt>now?'circuit-breaker':scheduled?'scheduled-close':'open',scheduledClose:start,scheduledOpen:end,releaseAt:h?start+1800000:null};
}
function all(state,now){return Object.fromEntries(['KR','US','COM','ETF'].map(m=>[m,describe(m,now,state.cycle?.halts||{})]))}
function transitions(state,now){const next=all(state,now),old=state.sharedSessions||{},out=[];for(const m of ['KR','US']){let a=next[m],b=old[m];if(b&&b.active!==a.active){const title=(m==='KR'?'국내장':'미국장')+(a.active?' 재개장':' 거래 종료');out.push({id:'ALL',eventId:'SESSION:'+m+':'+now+':'+(a.active?'OPEN':'CLOSED'),market:m,category:'시장 운영',title,body:a.active?'거래가 재개됐어요. 휴장 중 발표된 정보가 시세에 반영됩니다.':'시장가 거래가 중단됐어요. 지정가 예약은 서버 주문 기능 도입 후 이용할 수 있어요.',timestamp:now,fictional:true})}}state.sharedSessions=next;return out}
module.exports={describe,all,transitions};
