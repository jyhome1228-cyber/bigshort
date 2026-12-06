/* D05 candidate: deterministic corporate news, macro events and earnings; not wired into live UI or prices. */
(function(root){'use strict';
function createNews(clock,prices,market,corporate,economy,calendar,bases){
 if(clock?.VERSION!=='ninestock-market-v1'||prices?.VERSION!=='D02-v1'||!Array.isArray(corporate?.items)||!Array.isArray(economy?.templates)||!Array.isArray(calendar?.specs)||typeof market?.profile!=='function')throw Error('D05 dependencies required');
 const VERSION='D05-v1',D=86400000,M=60000,K=32400000,epochDay=Math.floor((clock.EPOCH+K)/D);
 const all=bases.filter(b=>['KR','US','COM'].includes(b[0])).map(b=>b.slice(0,4)).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0),companies=all.filter(b=>b[0]!=='COM');
 if(!companies.length||new Set(all.map(b=>b[1])).size!==all.length)throw Error('invalid catalog');
 const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0},round=n=>Math.round(n*100)/100,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),day=t=>Math.floor((t+K)/D),stamp=(d,m)=>d*D-K+m*M;
 function rng(stream,d){return clock.random(VERSION+':'+stream,d-epochDay+370)}
 const time=t=>{let m=Math.floor(((t+K)%D+D)%D/M);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+':00'};
 function row(data){return {...data,time:time(data.timestamp),fictional:true}}
 function corporateDay(d){const out=[];for(let n=0;n<48;n++){let r=rng('corp:'+n,d),b=companies[Math.floor(r()*companies.length)],pool=[...corporate.items,...(corporate.sectorItems?.[b[3]]||[])],t=pool[Math.floor(r()*pool.length)],at=stamp(d,n*30+Math.floor(r()*30)),impact=round(t[3]*(.6+r()*.8)*10000)/10000,id='D05:C:'+d+':'+n;out.push(row({id:b[1],eventId:id,storyId:id,category:t[0],title:b[2]+' · '+t[1],body:t[2],timestamp:at,market:b[0],sector:b[3],affected:[b[1]],impact,importance:Math.abs(impact)>=.055?'중대 공시':Math.abs(impact)>=.025?'주요':'일반',stage:t[0]==='미확인 소문'?'rumor':'initial',sentiment:impact>0?'positive':impact<0?'negative':'neutral'}))}return out}
 function macroDay(d){const out=[];for(let n=0;n<24;n++){const r=rng('macro:'+n,d),t=economy.templates[Math.floor(r()*economy.templates.length)],at=stamp(d,n*60+Math.floor(r()*60)),id='D05:M:'+d+':'+n,impacts={};for(const b of all){let v=b[0]==='COM'?(t[5][b[1]]||0):(t[4][b[3]]||0);if(v)impacts[b[1]]=round(v*(.65+r()*.7)*10000)/10000}out.push(row({id:'ALL',eventId:id,storyId:id,category:t[2],title:t[1],body:t[3],timestamp:at,affected:Object.keys(impacts),impacts,importance:'글로벌',stage:'initial'}))}return out}
 function earningsAt(b,d){let h=hash(b[1]);return d%7===h%7?stamp(d,(b[0]==='KR'?12:22)*60+5+h%50):null}
 function forecast(b,d){const h=hash(b[1]),shares=market.profile(b).shares,prev=prices.dayAnchor(b,d-1),r=rng('forecast:'+b[1],d),margin=.05+(h%180)/1000,profit=Math.round(prev*shares/(4*(8+h%31))*(.95+r()*.10)),revenue=Math.round(profit/margin);return {forecastRevenue:revenue,forecastProfit:profit,shares}}
 function earnings(b,d){const at=earningsAt(b,d);if(at===null)return null;const f=forecast(b,d),r=rng('earn:'+b[1],d),revenue=Math.max(1,Math.round(f.forecastRevenue*(.88+r()*.24))),profit=Math.round(revenue*clamp(f.forecastProfit/f.forecastRevenue+(r()-.5)*.13,-.65,.55)),net=Math.round(profit*(profit>0?.78:1)),surprise=(profit-f.forecastProfit)/Math.max(1,Math.abs(f.forecastProfit),f.forecastRevenue*.01),label=surprise>=.5?'초대형 어닝 서프라이즈':surprise<=-.5?'어닝 쇼크':surprise>.08?'어닝 서프라이즈':surprise<-.08?'실적 전망 하회':'시장 전망 부합',id='D05:E:'+b[1]+':'+d;return row({id:b[1],eventId:id,storyId:id,category:'실적 발표',title:b[2]+' · '+label,body:'영업이익 예상 대비 '+round(surprise*100)+'% 차이가 발생했어요.',timestamp:at,market:b[0],sector:b[3],affected:[b[1]],importance:Math.abs(surprise)>=.5?'속보':'주요',stage:'report',report:{at,scheduledAt:at,revenue,profit,net,eps:round(net/f.shares),forecastRevenue:f.forecastRevenue,forecastProfit:f.forecastProfit,surprise,label,margin:profit/revenue,impactTarget:clamp(surprise*.35,-.30,.26)}})}
 function indicators(d){const out=[];for(const sp of calendar.specs){if(new Date(d*D).getUTCDay()!==sp[3])continue;const id=sp[0]+'-'+sp[1]+'-'+d,r=rng('indicator:'+id,d),forecast=sp[5],actual=clamp(round(forecast+(r()-.5)*4*sp[6]),sp[7],sp[8]),at=stamp(d,sp[0]==='KR'?750:1350),unit=sp[1]==='pmi'?'pt':'%',affected=companies.filter(b=>b[0]===sp[0]).map(b=>b[1]);out.push(row({id:'ALL',eventId:'D05:I:'+id,category:'경제지표 발표',title:(sp[0]==='KR'?'한국':'미국')+' · '+sp[2],body:'예상 '+forecast+unit+' / 실제 '+actual+unit,timestamp:at,market:sp[0],affected,importance:'주요',report:{forecast,actual,surprise:round(actual-forecast),unit}}))}return out}
 // F05: shared three-to-five-day sector stories, independent of account and catalogue order.
 const F05_DAY=Math.floor(Date.UTC(2026,11,8)/D),sectors=[...new Set(companies.map(b=>b[3]))].sort();
 function sectorCycle(d){
  if(d<F05_DAY||!sectors.length)return [];
  const block=Math.floor((d-F05_DAY)/7),offset=(d-F05_DAY)%7,r=rng('f05-sector-cycle',F05_DAY+block*7);
  const sector=sectors[Math.floor(r()*sectors.length)],direction=r()<.5?-1:1,duration=3+Math.floor(r()*3),start=Math.floor(r()*2),strength=.008+r()*.012;
  if(offset<start||offset>=start+duration)return [];
  const phase=offset-start,at=stamp(d,600+Math.floor(rng('f05-release',d)()*180)),storyId='F05:S:'+block,impacts={};
  for(const b of companies.filter(b=>b[3]===sector)){const q=rng('f05-company:'+b[1],d),variation=.6+q()*.8;impacts[b[1]]=direction*strength*variation*(1-phase/(duration+1))}
  const initial=phase===0,title=sector+' · '+(direction>0?(initial?'산업 수요 확대':'신규 수요 흐름 지속'):(initial?'산업 수요 둔화':'사업 환경 불확실성 지속'));
  return [row({id:'ALL',eventId:storyId+':'+phase,storyId,category:'산업 동향',title,body:direction>0?'관련 업종의 수요 개선 소식이 전해졌어요. 개별 기업의 반응은 다를 수 있어요.':'관련 업종의 수요와 사업 환경에 부담이 커졌어요. 기업별 영향은 다를 수 있어요.',timestamp:at,sector,affected:Object.keys(impacts),impacts,importance:'주요',stage:initial?'initial':'followup',sentiment:direction>0?'positive':'negative'})];
 }
 const cache=new Map();function events(d){if(cache.has(d))return cache.get(d);const rows=[...corporateDay(d),...macroDay(d),...sectorCycle(d),...companies.map(b=>earnings(b,d)).filter(Boolean),...indicators(d)].sort((a,b)=>a.timestamp-b.timestamp||(a.eventId<b.eventId?-1:1));if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(d,rows);return rows}
 function feed(now,days=7){const at=clock.at(clock.slot(now));if(!Number.isInteger(days)||days<1||days>30)throw Error('invalid lookback');let rows=[];for(let d=day(at)-days+1;d<=day(at);d++)rows.push(...events(d).filter(e=>e.timestamp<=at));return JSON.parse(JSON.stringify(rows.reverse()))}
 function schedule(now,days=7){const at=clock.at(clock.slot(now));if(!Number.isInteger(days)||days<1||days>30)throw Error('invalid horizon');let rows=[];for(let d=day(at);d<day(at)+days;d++)for(const b of companies){const t=earningsAt(b,d);if(t===null||t<=at)continue;const f=forecast(b,d);rows.push({id:b[1],name:b[2],market:b[0],at:t,eventId:'D05:E:'+b[1]+':'+d,confirmed:true,forecastRevenue:f.forecastRevenue,forecastProfit:f.forecastProfit})}return rows.sort((a,b)=>a.at-b.at||(a.id<b.id?-1:1))}
 function reports(id,now,count=4){const b=companies.find(x=>x[1]===id);if(!b)return [];const at=clock.at(clock.slot(now)),out=[];for(let d=day(at);d>=day(at)-35&&out.length<count;d--){const e=earnings(b,d);if(e&&e.timestamp<=at)out.push(e.report)}return out}
 // V07: index the very same published event rows by symbol, once per day.
 const impactCache=new Map();
 function priceEvents(b,d){
 if(!impactCache.has(d)){const map=new Map(),add=(id,e,impact)=>{if(!Number.isFinite(impact)||!impact)return;const list=map.get(id)||[];list.push({timestamp:e.timestamp,impact,eventId:e.eventId});map.set(id,list)};
 for(const e of events(d)){if(e.id!=='ALL'){add(e.id,e,e.report?.impactTarget??(e.stage==='rumor'?(e.impact||0)*.25:e.impact));continue}if(e.impacts)for(const [id,v] of Object.entries(e.impacts))add(id,e,v*.45);
 else if(e.report)for(const id of e.affected||[])add(id,e,clamp(-e.report.surprise*.003,-.015,.015))}
 if(impactCache.size>=32)impactCache.delete(impactCache.keys().next().value);impactCache.set(d,map)}
 return impactCache.get(d).get(b[1])||[]
 }
 return Object.freeze({VERSION,feed,schedule,reports,priceEvents});
}
if(typeof module==='object'&&module.exports)module.exports=createNews;else root.NineDeterministicNews=createNews;
})(typeof window==='undefined'?globalThis:window);
