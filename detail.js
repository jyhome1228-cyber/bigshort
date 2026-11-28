(function(root){
'use strict';
function holdings(state,id){let lots=state.positions.filter(p=>p.id===id&&p.kind==='spot'),qty=lots.reduce((n,p)=>n+p.qty,0),cost=lots.reduce((n,p)=>n+p.qty*p.entry,0),price=state.assets[id].p,value=qty*price;return {qty,cost,average:qty?cost/qty:0,value,pnl:value-cost,returnRate:cost?(value/cost-1)*100:0}}
function quote(state,id){let a=state.assets[id],history=a.history||[],bars=a.bars||[];return {price:a.terminalPrice??a.p,previous:a.prev,change:(a.terminalPrice??a.p)-a.prev,rate:((a.terminalPrice??a.p)/a.prev-1)*100,high:history.length?Math.max(a.p,...history):a.p,low:history.length?Math.min(a.p,...history):a.p,volume:a.volume||0,bars:bars.length}}
function news(state,id,all){return all.filter(n=>n.id===id||(n.id==='ALL'&&(!n.affected||n.affected.includes(id)))).sort((a,b)=>(b.timestamp||0)-(a.timestamp||0))}
root.NineDetail={holdings,quote,news};
})(typeof window==='undefined'?globalThis:window);