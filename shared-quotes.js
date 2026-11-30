// The application bootstrap owns authentication; do not initialize a second Firebase module.
if(!window.NineFirebase?.auth)throw Error('Authentication is not initialized');
import {doc,getDocFromServer} from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js';
const db=window.NineFirebase.db;
let snapshot=null,error='',busy=false,lastSuccess=0,receivedMono=0,historyCache=null,historyPending=null;
const freshness=m=>m?.writerMode==='firebase-minute'&&m?.updateIntervalMs===60000?120000:45000;
async function hash(s){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('')}
async function poll(){if(busy)return;busy=true;try{
 if(!window.NineFirebase.auth.currentUser)throw Error('로그인이 필요해요.');
 const p=await getDocFromServer(doc(db,'marketPublic/current')),m=p.data();
 if(!m||m.schemaVersion!==1||!m.ready||!Number.isSafeInteger(m.revision)||typeof m.epoch!=='string'||!Number.isFinite(m.simulationAt)||!Array.isArray(m.shards)||!m.shards.length||m.shards.length>400)throw Error('시장 준비 중');
 if(Date.now()-m.simulationAt>freshness(m)||m.simulationAt>Date.now()+15000)throw Error('시장 시세 지연');
 if(snapshot&&snapshot.epoch!==m.epoch)throw Error('시장 변경 확인 필요');
 if(snapshot&&m.revision<snapshot.revision)throw Error('이전 시장 버전');
 if(snapshot?.revision===m.revision){lastSuccess=Date.now();error='';return}
 const results=await Promise.all(m.shards.map(async s=>{
 const d=(await getDocFromServer(doc(db,'marketPublic/current/revisions',m.epoch+'-'+m.revision,'quotes',s.id))).data();
 if(!d||d.epoch!==m.epoch||d.revision!==m.revision||typeof d.json!=='string'||await hash(d.json)!==s.sha256)throw Error('시세 검증 실패');
 const rows=JSON.parse(d.json);if(!Array.isArray(rows)||rows.length!==s.count)throw Error('시세 누락');return rows;
 }));
 const assets=Object.create(null);for(const q of results.flat()){if(typeof q.id!=='string'||Object.hasOwn(assets,q.id)||!Number.isFinite(q.p)||q.p<0||!Number.isFinite(q.prev)||q.prev<=0)throw Error('종목 데이터 오류');assets[q.id]=q}
 if(Object.keys(assets).length!==m.count)throw Error('종목 수 불일치');
 const disclosures={events:[],macro:[],companies:[],ipos:[],investors:[]};for(const c of await Promise.all((m.disclosures||[]).map(async s=>{if(!Object.hasOwn(disclosures,s.kind))throw Error('공시 유형 오류');const d=(await getDocFromServer(doc(db,'marketPublic/current/revisions',m.epoch+'-'+m.revision,'disclosures',s.id))).data();if(!d||d.epoch!==m.epoch||d.revision!==m.revision||await hash(d.json)!==s.sha256)throw Error('공시 검증 실패');const rows=JSON.parse(d.json);if(!Array.isArray(rows))throw Error('공시 오류');return {kind:s.kind,rows}}))){disclosures[c.kind].push(...c.rows)}
 const indexSeries=typeof m.indexSeriesJson==='string'?JSON.parse(m.indexSeriesJson):(m.indexSeries||[]);
 if(!Array.isArray(indexSeries)||indexSeries.length>6||indexSeries.some(s=>!s||['ticks','daily','seedDaily','seedTicks'].some(k=>!Array.isArray(s[k])||s[k].length>600||s[k].some(p=>!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[1]<=0))))throw Error('지수 차트 데이터 오류');
 snapshot={...m,indexSeries,assets,disclosures};receivedMono=performance.now();lastSuccess=Date.now();error='';
 }catch(e){error=e.message||'시장 연결 실패'}finally{busy=false;window.dispatchEvent(new Event('nine-shared-quotes'))}}
function status(){return {busy,error,ready:!!snapshot&&!error&&Date.now()-snapshot.simulationAt<=freshness(snapshot)&&Date.now()-lastSuccess<=freshness(snapshot),readOnly:true}}
function session(m){const v=snapshot?.sessionDetails?.[m];if(!v||!status().ready)return {active:false,reason:'disconnected',seconds:null,readOnly:true};const now=snapshot.simulationAt+Math.max(0,performance.now()-receivedMono),seconds=v.next===null?null:Math.max(0,Math.ceil((v.next-now)/1000));return {...v,seconds,active:v.active&&(seconds===null||seconds>0),awaitingConfirmation:seconds===0,readOnly:true}}
async function daily(id){
 if(!status().ready)throw Error('공통 시장 연결 대기');
 const epoch=snapshot.epoch,day=snapshot.historyDay,version=snapshot.historyVersion||1,key=epoch+':'+day+':'+version,revisionKey=epoch+'-'+day+(version>=2?'-v'+version:'');
 if(!historyCache||historyCache.key!==key){
  if(!historyPending||historyPending.key!==key){
   const promise=(async()=>{const m=(await getDocFromServer(doc(db,'marketPublic/history/revisions',revisionKey))).data();if(!m||m.epoch!==epoch||m.day!==day||(version>=2&&m.version!==version)||!Array.isArray(m.chunks)||m.chunks.length>400)throw Error('공통 과거 시세 준비 중');
   const chunks=await Promise.all(m.chunks.map(async c=>{const v=(await getDocFromServer(doc(db,'marketPublic/history/revisions',revisionKey,'chunks',c.id))).data();if(!v||v.epoch!==epoch||v.day!==day||(version>=2&&v.version!==version)||await hash(v.json)!==c.sha256)throw Error('과거 시세 검증 실패');return JSON.parse(v.json)}));
   const rows=chunks.flat();if(rows.length!==m.count)throw Error('과거 시세 누락');return {key,rows:new Map(rows.map(r=>[r.id,r.bars]))}})();
   historyPending={key,promise};
  }
  const pending=historyPending;try{historyCache=await pending.promise}finally{if(historyPending===pending)historyPending=null}
 }
 return historyCache.rows.get(id)||[];
}
async function rollout(){const p=(await getDocFromServer(doc(db,'marketPublic/current'))).data();return {active:p?.writerMode==='firebase-minute'&&p?.cutoverReady===true,writerMode:p?.writerMode||null,revision:p?.revision??null}}
window.NineSharedQuotes={poll,get:()=>snapshot,status,session,daily,rollout};
