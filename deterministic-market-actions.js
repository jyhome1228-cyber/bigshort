/* D06 candidate: shared IPO calendar, dividend schedule and announced capital actions. Settlement previews only; no live account or quote changes. */
(function(root){'use strict';
function createActions(clock,prices,market,ipo,actions,capital,bases){
 if(clock?.VERSION!=='ninestock-market-v1'||prices?.VERSION!=='D02-v1'||typeof ipo?.row!=='function'||typeof ipo?.opening!=='function'||!Array.isArray(actions?.dailyCatalog)||!capital?.options||typeof market?.profile!=='function')throw Error('D06 dependencies required');
 const VERSION='D06-v1',D=86400000,M=60000,K=32400000,epoch=Math.floor((clock.EPOCH+K)/D),day=t=>Math.floor((t+K)/D),stamp=(d,m=0)=>d*D-K+m*M;
 const legacyIds=new Set(actions.dailyCatalog.map(b=>b[1])),companies=bases.filter(b=>['KR','US'].includes(b[0])&&!legacyIds.has(b[1])&&!/^[KU]X?IPO/.test(b[1])).map(b=>b.slice(0,4)).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0);
 if(!companies.length||new Set(companies.map(b=>b[1])).size!==companies.length)throw Error('invalid catalog');
 function rng(stream,d){return clock.random(VERSION+':'+stream,d-epoch+370)}
 function ipoDay(d,at){if(d<epoch)return [];const offset=d-epoch,out=[];for(let slot=0;slot<4;slot++)for(const m of ['KR','US']){
 let b;if(slot===0){b=actions.dailyCatalog[offset*2+(m==='US'?1:0)]||ipo.row(offset-actions.dailyCatalog.length/2,m)}else{b=ipo.row((d-18000)*3+slot,m).slice();b[1]=(m==='KR'?'KXIPO':'UXIPO')+d+'-'+slot;b[2]=b[2].replace(/\s\d+$/,'')+' '+String(d%10000).padStart(4,'0')+'-'+slot}
 if(b[0]!==m||!Number.isSafeInteger(b[4])||b[4]<1)throw Error('invalid IPO row');
 const open=stamp(d,slot*360),close=open+330*M,list=open+360*M,status=at<open?'scheduled':at<close?'open':at<list?'closed':'listed';
 const row={id:b[1],name:b[2],market:m,sector:b[3],price:b[4],open,close,list,status,eventId:'D06:IPO:'+b[1],allocationRate:.6};
 if(status==='listed')row.listPrice=ipo.opening(b[1],b[4]).price;out.push(row)
 }return out}
 function dividendDay(d){return companies.filter(b=>d%7===[...b[1]].reduce((v,c)=>(v*31+c.charCodeAt(0))>>>0,0)%7).map(b=>{const ref=prices.dayAnchor(b,d-1),r=rng('dividend:'+b[1],d),per=Math.max(0,Math.min(Math.floor(ref*.15),Math.floor(ref*(.001+r()*.009)))),recordAt=stamp(d),payAt=recordAt;return {id:b[1],name:b[2],market:b[0],kind:'dividend',eventId:'D06:DIV:'+b[1]+':'+d,recordAt,payAt,per}})}
 function corporateDay(d){let rows=[],used=new Set();const kinds=['split','bonus','issue','reverse','reduction'];for(let i=0;i<4;i++){let r=rng('capital:'+i,d),b=companies[Math.floor(r()*companies.length)];if(used.has(b[1]))continue;used.add(b[1]);let kind=kinds[Math.floor(r()*kinds.length)],options=capital.options[kind],factor=options[Math.floor(r()*options.length)],announceAt=stamp(d,120+i*300+Math.floor(r()*60)),effectiveAt=announceAt+(60+Math.floor(r()*120))*M;while(!market.session(b[0],effectiveAt))effectiveAt+=M;rows.push({id:b[1],name:b[2],market:b[0],kind,factor,announceAt,effectiveAt,eventId:'D06:CAP:'+d+':'+i})}return rows}
 function window(now,past=7,future=7){const at=clock.at(clock.slot(now));if(!Number.isInteger(past)||past<0||past>30||!Number.isInteger(future)||future<0||future>30)throw Error('invalid window');let ipos=[],dividends=[],corporate=[];for(let d=day(at)-past;d<=day(at)+future;d++){ipos.push(...ipoDay(d,at));dividends.push(...dividendDay(d).map(v=>({...v,status:v.payAt<=at?'due':'scheduled'})));corporate.push(...corporateDay(d).filter(v=>v.announceAt<=at).map(v=>({...v,status:v.effectiveAt<=at?'due':'announced'})))}return {at,ipos,dividends,corporate}}
 // Pure settlement previews: no writes, no balance mutations. Caller must enforce record-time ownership and idempotency.
 function allocation(row,qty,now){if(row?.status!=='listed'||now<row.list||!Number.isSafeInteger(qty)||qty<0||qty>1000||!Number.isSafeInteger(row.price)||row.price<1)throw Error('invalid IPO settlement');const allocated=Math.floor(qty*.6);return {eventId:row.eventId,allocated,refund:(qty-allocated)*row.price,cost:allocated*row.price}}
 function dividendPreview(row,shares,shortShares,now){if(row?.kind!=='dividend'||now<row.payAt||![shares,shortShares,row.per].every(v=>Number.isSafeInteger(v)&&v>=0)||!Number.isSafeInteger(shares*row.per)||!Number.isSafeInteger(shortShares*row.per))throw Error('invalid dividend settlement');return {eventId:row.eventId,paid:shares*row.per,shortFee:shortShares*row.per}}
 return Object.freeze({VERSION,window,allocation,dividendPreview});
}
if(typeof module==='object'&&module.exports)module.exports=createActions;else root.NineDeterministicActions=createActions;
})(typeof window==='undefined'?globalThis:window);
