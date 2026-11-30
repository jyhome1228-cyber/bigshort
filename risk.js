(function(root){
'use strict';
const MAINT=.005,SHORTMAINT=.25,DAY=86400000,KST=32400000;
const day=t=>Math.floor((t+KST)/DAY);
function borrowed(s,id){return s.positions.filter(p=>p.kind==='borrow'&&p.id===id).reduce((n,p)=>n+p.qty,0)}
function lending(s,id,shares){let a=s.assets[id],capacity=Math.max(1,Math.floor(shares*.015)),used=borrowed(s,id),rate=.01+Math.min(.09,(a.short||0)/1000);return {capacity,used,available:Math.max(0,capacity-used),rate}}
function open(s,id,qty,shares,price,now){let l=lending(s,id,shares),margin=qty*price;if(!Number.isSafeInteger(qty)||qty<=0||qty>l.available||!Number.isFinite(margin)||!Number.isFinite(s.cash)||margin>s.cash||price<=0||!Number.isFinite(now))return false;s.cash-=margin;s.positions.push({id,kind:'borrow',qty,entry:price,margin,rate:l.rate,fees:0,feeDay:day(now)});return true}
function accrue(p,price,now){if(p.kind!=='borrow')return;if(!Number.isFinite(now)||!Number.isFinite(price)||price<=0||!Number.isFinite(p.feeDay)||!Number.isFinite(p.rate)||p.rate<0)return;let d=day(now),n=Math.max(0,d-p.feeDay);if(n){p.fees=(p.fees||0)+p.qty*price*p.rate*n;p.feeDay=d}}
function pnl(p,price){if(p.kind==='borrow')return p.qty*(p.entry-price)-(p.fees||0);if(p.kind==='margin')return (p.exposure??p.margin*p.lev)*p.direction*(price/p.entry-1);return p.qty*(price-p.entry)}
function value(p,price){return p.kind==='spot'?p.qty*price:Math.max(0,p.margin+pnl(p,price))}
function maintenance(p,price){return p.kind==='borrow'?p.qty*price*SHORTMAINT:p.kind==='margin'?(p.exposure??p.margin*p.lev)*price/p.entry*MAINT:0}
function liquidation(p){if(p.kind==='borrow')return Math.max(0,(p.margin+p.qty*p.entry-(p.fees||0))/(p.qty*(1+SHORTMAINT)));if(p.kind!=='margin')return null;let ratio=p.margin/(p.exposure??p.margin*p.lev);return p.direction===1?Math.max(0,p.entry*(1-ratio)/(1-MAINT)):p.entry*(1+ratio)/(1+MAINT)}
function risk(s,now,session,byId){let closed=[];s.positions=s.positions.filter(p=>{if(!['margin','borrow'].includes(p.kind))return true;let price=s.assets[p.id]?.p,x=byId(p.id);if(!x||!Number.isFinite(price)||price<=0)return true;accrue(p,price,now);if((root.NineActions&&!root.NineActions.tradable(s,p.id,now))||!session(x.market)||p.margin+pnl(p,price)>maintenance(p,price))return true;root.NineStats?.record(s,now,p.id,'강제청산',value(p,price)-p.margin,p.kind==='borrow'?p.qty*price:p.margin*p.lev);s.cash+=value(p,price);closed.push(p);return false});return closed}
function basket(bases,id,profile,state){let p=root.ThehanMarket?.ETF_PRODUCTS?.[id];if(!p||!state)return [];let rows=root.ThehanMarket.etfMembers(state,bases,p).map(b=>({id:b[1],name:b[2],sector:b[3],weight:root.ThehanMarket.etfWeight(state,b)}));let total=rows.reduce((n,b)=>n+b.weight,0);return rows.map(b=>({...b,weight:total?b.weight/total:0})).sort((a,b)=>b.weight-a.weight)}
root.NineRisk={lending,open,accrue,pnl,value,maintenance,liquidation,risk,basket,MAINT,SHORTMAINT};
})(typeof window==='undefined'?globalThis:window);