'use strict';
const crypto=require('node:crypto');
const finite=v=>Number.isFinite(v)?v:null;
const text=(v,n=1000)=>typeof v==='string'?v.slice(0,n):'';
const numFields=(v,ks)=>Object.fromEntries(ks.map(k=>[k,finite(v?.[k])]));
function report(r,now){if(!r||!Number.isFinite(r.at)||r.at>now)return null;return {...numFields(r,['at','scheduledAt','revenue','profit','net','eps','forecastRevenue','forecastProfit','surprise','revenueGrowth','margin']),label:text(r.label,100)}}
function news(n,now){if(!Number.isFinite(n.timestamp)||n.timestamp>now)return null;return {eventId:text(n.eventId,200)||crypto.createHash('sha256').update([n.id,n.timestamp,n.title].join('|')).digest('hex'),id:text(n.id,100),market:text(n.market,10),category:text(n.category,100),title:text(n.title,300),body:text(n.body,2500),timestamp:n.timestamp,importance:text(n.importance,50)||'일반',affected:Array.isArray(n.affected)?n.affected.filter(x=>typeof x==='string').slice(0,500):[],report:report(n.report,now),fictional:true}}
function project(state,bases,now,finance){
 const events=[],seen=new Set();for(const n of state.news||[]){let v=news(n,now);if(v&&!seen.has(v.eventId)){seen.add(v.eventId);events.push(v)}}events.sort((a,b)=>b.timestamp-a.timestamp);
 const macro=[];for(const p of Object.values(state.calendar?.plans||{})){if(p.at<now-7*86400000||p.at>now+7*86400000)continue;let r=(state.calendar?.results||[]).find(x=>x.id===p.id&&x.published<=now&&x.at<=now);macro.push({id:p.id,market:p.market,name:p.name,kind:p.kind,at:p.at,previous:finite(p.previous),forecast:finite(p.forecast),unit:p.unit,status:r?'released':p.at>now?'scheduled':'missed',actual:r?finite(r.actual):null,published:r?finite(r.published):null})}
 const companies=[];for(const b of bases){if(!['KR','US'].includes(b[0]))continue;let a=state.assets[b[1]],p=state.corporate?.profiles?.[b[1]];if(!a||a.unlisted||a.dead||!p)continue;
 let f=finance[b[1]]||{},reports=(p.reports||[]).map(r=>report(r,now)).filter(Boolean).sort((a,b)=>b.at-a.at).slice(0,4),[latest,prior]=reports,strategies=[];
 if(f.per>0&&f.per<=10&&f.pbr>0&&f.pbr<=1.5)strategies.push('value');if(f.yield>=3)strategies.push('yield');if(latest&&prior&&prior.revenue>0&&latest.revenue>=prior.revenue*1.1&&latest.profit>0)strategies.push('growth');if(p.next>=now&&p.next<=now+7*86400000)strategies.push('earnings');
 companies.push({id:b[1],name:b[2],market:b[0],next:finite(p.next),forecastRevenue:finite(p.forecastRevenue),forecastProfit:finite(p.forecastProfit),metrics:{...numFields(f,['per','pbr','yield','roe','cap','revenue','operating','net','eps','dividend']),estimated:!!f.estimated},reports,strategies})}
 return {events:events.slice(0,200),macro:macro.sort((a,b)=>a.at-b.at),companies:companies.sort((a,b)=>a.id.localeCompare(b.id))};
}
module.exports={project};
