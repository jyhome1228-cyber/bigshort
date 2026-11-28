(function(root){
'use strict';
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
function calculate(s,b,now=Date.now()){
const id=b[1],a=s.assets[id],p=root.ThehanCorporate.record(s,b,now),h=hash(id),shares=p.shares;
if(!p.finance){let book=Math.max(1,a.p*shares/Math.max(.1,a.pbr||1.5)),annualProfit=p.profit*4,net=Math.round(annualProfit*.78),debt=Math.round(book*(.25+(h%180)/100));p.finance={book,debt,baseRevenue:p.revenue,baseProfit:p.profit,baseNet:Math.round(p.profit*.78),applied:[],dividendRate:(h%5===0?0:.12+(h%35)/100)}}
let q=p.finance;for(const r of [...p.reports].reverse()){if(q.applied.includes(r.at))continue;let net=(Number.isFinite(r.net)?r.net:Math.round(r.profit*.78));q.book=Math.max(1,q.book+net-Math.max(0,net*q.dividendRate));q.applied.push(r.at)}q.applied=q.applied.slice(-16);
let reports=p.reports.slice(0,4),revenue=reports.reduce((v,r)=>v+r.revenue,0)+(4-reports.length)*q.baseRevenue,operating=reports.reduce((v,r)=>v+r.profit,0)+(4-reports.length)*q.baseProfit,net=reports.reduce((v,r)=>v+(Number.isFinite(r.net)?r.net:Math.round(r.profit*.78)),0)+(4-reports.length)*q.baseNet,eps=net/shares,bps=q.book/shares,cap=a.p*shares,dividend=Math.max(0,net*q.dividendRate)/shares;
return {cap,shares,revenue,operating,net,assets:q.book+q.debt,debt:q.debt,equity:q.book,eps,bps,per:eps>0?a.p/eps:null,pbr:a.p/bps,roe:net/q.book*100,debtRatio:q.debt/q.book*100,margin:revenue?operating/revenue*100:0,dividend,yield:dividend/a.p*100,short:a.short||0,volume:a.volume||0,estimated:reports.length<4,reports:reports.map(r=>({...r,net:Math.round(r.profit*.78)}))};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),finite=(v,f=0)=>Number.isFinite(v)?v:f;
function outlook(s,b,now,p=root.ThehanCorporate.record(s,b,now)){
 let id=b[1],f=calculate(s,b,now),c=s.credit?.profiles?.[id]||{},g=finite(root.NineGrowth?.bias(s,b,now)),theme=finite(root.NineThemes?.signal(s,b)?.forecast),macro=finite(root.NineCycle?.signal(s,b)?.forecast),crisis=s.crisis?.active?.[id]?.stage,stress=crisis?(.12+(crisis==='review'?.18:0)):0;
 let news=clamp(finite(p.businessImpact),-.35,.35),growth=clamp(.025+g*.20+theme+macro+news*.45-stress,-.5,.5),margin=clamp(finite(p.profit)/Math.max(1,p.revenue)+(finite(c.management,65)-65)*.0007+g*.04+news*.12-stress*.45,-.55,.45);
 let revenue=Math.max(1,Math.round(p.revenue*(1+growth))),profit=Math.round(revenue*margin),net=Math.round(profit*(profit>0?.78:1));
 return {revenue,profit,net,eps:net/Math.max(1,p.shares),growth,margin,stress,news,theme,macro,debtRatio:f.debtRatio};
}
root.ThehanFinance={calculate,outlook};
})(typeof window==='undefined'?globalThis:window);
