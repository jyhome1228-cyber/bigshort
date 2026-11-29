(function(root){
'use strict';
const DAY=86400000,KST=32400000,day=t=>Math.floor((t+KST)/DAY),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const specs=[
['KR','rate','기준금리 결정',1,14,3.0,.25,0,12],['US','rate','기준금리 결정',3,23,4.0,.25,0,12],
['KR','cpi','소비자물가 상승률',2,10,2.3,.2,-3,15],['US','cpi','소비자물가 상승률',4,22,2.6,.2,-3,15],
['KR','gdp','경제성장률',4,11,2.0,.3,-10,15],['US','gdp','경제성장률',1,22,2.4,.3,-10,15],
['KR','jobs','실업률',3,10,3.2,.15,0,30],['US','jobs','실업률',5,22,4.1,.15,0,30],
['KR','pmi','제조업 경기지수',5,11,51,1,0,100],['US','pmi','제조업 경기지수',2,23,51,1,0,100],
['KR','retail','소매판매 증가율',6,13,1.5,.4,-15,20],['US','retail','소매판매 증가율',6,22,1.8,.4,-15,20],['KR','pmi','제조업 경기지수',0,12,51,1,0,100],['US','pmi','제조업 경기지수',0,22,51,1,0,100]];
const sectorBeta={rate:{'금융':.6,'건설':-1.4,'AI':-1.2,'바이오':-1.1},cpi:{'금융':.3,'식품':-.7,'유통':-1,'건설':-1},gdp:{'제조':1.3,'자동차':1.2,'물류':1.2},jobs:{'유통':-1.2,'자동차':-1.1},pmi:{'제조':1.5,'반도체':1.3,'자동차':1.2},retail:{'유통':1.6,'화장품':1.4,'식품':1.2}};
function init(s,now){return s.calendar??={start:now,results:[],last:{},pending:{},plans:{}}}
function key(sp){return sp[0]+'-'+sp[1]}
function make(s,sp,d){let c=s.calendar,k=key(sp),id=k+'-'+d,prev=c.last[k]??sp[5];let at=d*DAY-KST+(sp[0]==='KR'?12.5:22.5)*3600000;let p=c.plans[id]??={id,market:sp[0],kind:sp[1],name:sp[2],at,previous:prev,forecast:prev,unit:sp[1]==='pmi'?'pt':'%'};if(!c.results.some(r=>r.id===id)&&p.at>=Date.now())p.at=at;return p}
function schedule(s,now,offset=0,length=7){init(s,now);let out=[],d=day(now)+offset;for(let i=0;i<length;i++){let dd=d+i,weekday=new Date(dd*DAY).getUTCDay();for(let sp of specs)if(sp[3]===weekday)out.push(make(s,sp,dd))}return out.sort((a,b)=>a.at-b.at)}
function advance(s,bases,now,rng=Math.random){let c=init(s,now),out=[];for(let p of schedule(s,now,-1,2)){if(p.at>now||p.at<c.start||c.results.some(r=>r.id===p.id))continue;let sp=specs.find(x=>key(x)===p.market+'-'+p.kind),actual=clamp(Math.round((p.forecast+(rng()-.5)*4*sp[6])*100)/100,sp[7],sp[8]);let surprise=actual-p.forecast,signal=clamp(surprise/sp[6]*.009,-.035,.035),affected=[];for(let b of bases){if(b[0]!==p.market)continue;let beta=sectorBeta[p.kind]?.[b[3]]??(['rate','cpi','jobs'].includes(p.kind)?-.7:.7);c.pending[b[1]]=clamp((c.pending[b[1]]||0)+signal*beta,-.15,.15);affected.push(b[1])}let r={...p,actual,surprise,published:now};c.results.unshift(r);c.last[key(sp)]=actual;out.push({id:'ALL',eventId:'CAL-'+p.id,category:'경제지표 발표',title:(p.market==='KR'?'한국':'미국')+' · '+p.name,body:'지표 발표: 이전 '+p.previous+p.unit+' / 예상 '+p.forecast+p.unit+' / 실제 '+actual+p.unit+'. 예상과의 차이는 거래 재개 이후 시장에 반영돼요.',timestamp:now,time:new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}),affected})}c.results=c.results.slice(0,100);for(let k of Object.keys(c.plans))if(c.plans[k].at<now-14*DAY)delete c.plans[k];return out}
function consume(s,id){let c=s.calendar;if(!c)return 0;let v=c.pending[id]||0;delete c.pending[id];return v}
root.NineCalendar={init,schedule,advance,consume,day,specs};
})(typeof window==='undefined'?globalThis:window);