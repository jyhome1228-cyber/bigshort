(function(root){
'use strict';
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function calculate(s,b,now=Date.now()){
const id=b[1],a=s.assets[id],p=root.ThehanCorporate.record(s,b,now),h=hash(id),shares=p.shares;
if(!p.finance){let book=Math.max(1,a.p*shares/Math.max(.1,a.pbr||1.5)),annualProfit=p.profit*4,net=Math.round(annualProfit*.78),debt=Math.round(book*(.25+(h%180)/100));p.finance={book,debt,baseRevenue:p.revenue,baseProfit:p.profit,baseNet:Math.round(p.profit*.78),applied:[],dividendRate:(h%5===0?0:.12+(h%35)/100)}}
let q=p.finance;for(const r of [...p.reports].reverse()){if(q.applied.includes(r.at))continue;let net=Math.round(r.profit*.78);q.book=Math.max(1,q.book+net-Math.max(0,net*q.dividendRate));q.applied.push(r.at)}q.applied=q.applied.slice(-16);
let reports=p.reports.slice(0,4),revenue=reports.reduce((v,r)=>v+r.revenue,0)+(4-reports.length)*q.baseRevenue,operating=reports.reduce((v,r)=>v+r.profit,0)+(4-reports.length)*q.baseProfit,net=Math.round(operating*.78),eps=net/shares,bps=q.book/shares,cap=a.p*shares,dividend=Math.max(0,net*q.dividendRate)/shares;
return {cap,shares,revenue,operating,net,assets:q.book+q.debt,debt:q.debt,equity:q.book,eps,bps,per:eps>0?a.p/eps:null,pbr:a.p/bps,roe:net/q.book*100,debtRatio:q.debt/q.book*100,margin:revenue?operating/revenue*100:0,dividend,yield:dividend/a.p*100,short:a.short||0,volume:a.volume||0,estimated:reports.length<4,reports:reports.map(r=>({...r,net:Math.round(r.profit*.78)}))};
}
root.ThehanFinance={calculate};
})(typeof window==='undefined'?globalThis:window);
