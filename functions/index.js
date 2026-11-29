const {onCall,HttpsError}=require("firebase-functions/v2/https");
const {initializeApp}=require("firebase-admin/app");
const {getAuth}=require("firebase-admin/auth");
const {getFirestore,FieldValue}=require("firebase-admin/firestore");
const {createHash}=require("node:crypto");
initializeApp();
const auth=getAuth(),db=getFirestore();
const key=n=>createHash("sha256").update(n.trim().normalize("NFKC").toLowerCase()).digest("hex");
const valid=n=>typeof n==="string"&&/^[\p{L}\p{N}_-]{2,12}$/u.test(n.trim().normalize("NFKC"));
const options={region:"asia-northeast3",maxInstances:5,timeoutSeconds:30};
// S14: distributed request budget, no raw IP/credential storage. Fail closed on quota-store failure.
// App Check is opt-in until web clients have valid attestation.
const securityOptions={...options,enforceAppCheck:process.env.NINESTOCK_APP_CHECK==='1'};
async function requestBudget(req,scope,maximum,seconds=60,anonymous=false){
 const uid=req.auth?.uid;
 if(!uid&&!anonymous)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 const identity=uid?'uid:'+uid:'ip:'+(req.rawRequest?.ip||'unknown');
 const hash=createHash('sha256').update(identity).digest('hex'),now=Date.now(),window=Math.floor(now/(seconds*1000));
 const ref=db.doc('marketOperations/rate-'+scope+'-'+hash);
 await db.runTransaction(async tx=>{
  const prior=(await tx.get(ref)).data(),count=prior?.window===window?prior.count:0;
  if(!Number.isSafeInteger(count)||count<0||count>=maximum)throw new HttpsError('resource-exhausted','요청이 너무 많아요. 잠시 후 다시 시도해 주세요.');
  tx.set(ref,{window,count:count+1,expireAt:new Date((window+2)*seconds*1000)});
 });
}
function assertTradingAccount(acc){
 if(!acc||acc.accountReconciled!==true||acc.testAccount===true||acc.tradingSuspended===true||!Number.isSafeInteger(acc.cash)||acc.cash<0||!Number.isSafeInteger(acc.version)||acc.version<0)throw new HttpsError('failed-precondition','계좌 검증 또는 거래 제한 상태를 확인해 주세요.');
}

exports.claimNickname=onCall(securityOptions,async req=>{
 await requestBudget(req,"claim",5);
 if(!req.auth)throw new HttpsError("unauthenticated","로그인이 필요합니다.");
 const n=req.data?.nickname;
 if(!valid(n))throw new HttpsError("invalid-argument","닉네임 형식을 확인해 주세요.");
 const uid=req.auth.uid,user=await auth.getUser(uid),k=key(n),ref=db.doc("nicknameIndex/"+k),own=db.doc("nicknameOwners/"+uid);
 if(!user.email||user.email.endsWith(".invalid"))throw new HttpsError("failed-precondition","실제 이메일 계정이 필요합니다.");
 try{const legacy=await auth.getUserByEmail(k+"@login.ninestock.invalid");if(legacy.uid!==uid)throw new HttpsError("already-exists","이미 등록된 닉네임입니다.");}catch(e){if(e.code!=="auth/user-not-found")throw e}
 await db.runTransaction(async tx=>{const [a,b]=await Promise.all([tx.get(ref),tx.get(own)]);if(a.exists&&a.data().uid!==uid)throw new HttpsError("already-exists","이미 등록된 닉네임입니다.");if(b.exists&&b.data().key!==k)throw new HttpsError("failed-precondition","닉네임 변경은 지원하지 않습니다.");tx.set(ref,{uid});tx.set(own,{key:k,nickname:n.trim().normalize("NFKC")});});
 await auth.updateUser(uid,{displayName:n.trim().normalize("NFKC")});return {ok:true};
});
exports.nicknameLogin=onCall(securityOptions,async req=>{
 await requestBudget(req,"login",10,60,true);
 const n=req.data?.nickname,p=req.data?.password;
 if(!valid(n)||typeof p!=="string"||p.length<8||p.length>128)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const k=key(n),snap=await db.doc("nicknameIndex/"+k).get();
 if(!snap.exists)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const u=await auth.getUser(snap.data().uid);
 if(!u.email||u.disabled)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const apiKey=process.env.NINESTOCK_WEB_API_KEY;
 if(!apiKey)throw new HttpsError("failed-precondition","인증 서버 설정이 필요합니다.");
 const response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:u.email,password:p,returnSecureToken:true})});
 if(!response.ok)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const result=await response.json();if(result.localId!==u.uid)throw new HttpsError("unauthenticated","인증에 실패했습니다.");
 return {token:await auth.createCustomToken(u.uid)};
});

// S07: IPO operations use server account only. No client balance imports.
// Ratio allocation rounds down; leftover shares remain unallocated.
function ipoAllocation(qty,supply,demand){return Math.min(qty,Math.floor(qty*supply/Math.max(supply,demand)))}
function ipoArgs(req){if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');let {id,requestId,qty}=req.data||{};if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,60}$/.test(id)||typeof requestId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(requestId))throw new HttpsError('invalid-argument','청약 정보를 확인하세요.');return {uid:req.auth.uid,id,requestId,qty}}
async function readIPO(tx,id){const ptr=(await tx.get(db.doc('marketPublic/current'))).data();if(!ptr?.ready||Date.now()-ptr.simulationAt>45000||ptr.simulationAt>Date.now()+15000)throw new HttpsError('unavailable','시장 연결을 확인하세요.');const refs=(ptr.disclosures||[]).filter(x=>x.kind==='ipos');for(const ref of refs){const d=(await tx.get(db.doc('marketPublic/current/revisions/'+ptr.epoch+'-'+ptr.revision+'/disclosures/'+ref.id))).data();if(!d||d.epoch!==ptr.epoch||d.revision!==ptr.revision||createHash('sha256').update(d.json).digest('hex')!==ref.sha256)throw new HttpsError('unavailable','청약 데이터 확인 중');const p=JSON.parse(d.json).find(x=>x.id===id);if(p)return {...p,epoch:ptr.epoch,simulationAt:ptr.simulationAt}}throw new HttpsError('not-found','공모주를 찾을 수 없어요.')}
async function ipoChange(req,cancel){const {uid,id,requestId,qty}=ipoArgs(req);if(!cancel&&(!Number.isSafeInteger(qty)||qty<1||qty>1000))throw new HttpsError('invalid-argument','1~1,000주를 입력하세요.');const account=db.doc('accounts/'+uid),order=account.collection('ipoSubscriptions').doc(id),op=account.collection('ipoRequests').doc(requestId),total=db.doc('marketOperations/ipo-'+id);
return db.runTransaction(async tx=>{let [o,a,u,t]=await Promise.all([tx.get(op),tx.get(account),tx.get(order),tx.get(total)]);if(o.exists){let prior=o.data();if(prior.id!==id||prior.cancel!==cancel||prior.qty!==(cancel?0:qty))throw new HttpsError('already-exists','요청 번호가 중복됐어요.');return prior.result}
const p=await readIPO(tx,id),now=Date.now(),acc=a.data(),sub=u.data(),agg=t.data()||{demand:0,epoch:p.epoch};if(!acc||acc.marketEpoch!==p.epoch||!Number.isSafeInteger(acc.cash)||acc.cash<0)throw new HttpsError('failed-precondition','서버 계좌 초기화가 필요합니다.');if(p.status!=='open'||now<p.open||now>=p.close||p.simulationAt<p.open||agg.epoch!==p.epoch||agg.frozen||sub?.status==='settled')throw new HttpsError('failed-precondition','청약 가능 시간이 아니에요.');if(!cancel)assertTradingAccount(acc);const old=sub?.qty||0,next=cancel?0:old+qty,delta=(next-old)*p.price,demand=agg.demand+next-old;if(!Number.isSafeInteger(demand)||demand<0||next>1000||delta>acc.cash||!Number.isSafeInteger(acc.cash-delta)||sub&&sub.price!==p.price)throw new HttpsError('failed-precondition','청약 한도 또는 잔액을 확인하세요.');const result={id,qty:next,reserved:next*p.price,demand,supply:p.supply};tx.update(account,{cash:acc.cash-delta,version:FieldValue.increment(1)});tx.set(order,{id,epoch:p.epoch,qty:next,price:p.price,supply:p.supply,close:p.close,list:p.list,status:next?'reserved':'cancelled'});tx.set(total,{...agg,demand});tx.set(op,{id,cancel,qty:cancel?0:qty,result,at:FieldValue.serverTimestamp()});tx.set(db.doc('marketPublic/ipoTotals/items/'+id),{id,epoch:p.epoch,demand,supply:p.supply});return result})}
exports.subscribeIPO=onCall(securityOptions,async req=>{await requestBudget(req,"ipo",20);return ipoChange(req,false)});
exports.cancelIPO=onCall(securityOptions,async req=>{await requestBudget(req,"ipo",20);return ipoChange(req,true)});
exports.settleIPO=onCall(securityOptions,async req=>{await requestBudget(req,"ipo-settle",30);const {uid,id}=ipoArgs(req),account=db.doc('accounts/'+uid),order=account.collection('ipoSubscriptions').doc(id),total=db.doc('marketOperations/ipo-'+id),position=account.collection('positions').doc('ipo-'+id),ledger=account.collection('ledger').doc('ipo-'+id);return db.runTransaction(async tx=>{let [a,u,t,pos,l]=await Promise.all([tx.get(account),tx.get(order),tx.get(total),tx.get(position),tx.get(ledger)]);const acc=a.data(),sub=u.data(),agg=t.data();if(sub?.status==='settled')return sub.result;if(!acc||!sub||sub.status!=='reserved'||!agg||acc.marketEpoch!==sub.epoch||agg.epoch!==sub.epoch||pos.exists||l.exists)throw new HttpsError('failed-precondition','청약 기록을 확인하세요.');const p=await readIPO(tx,id);if(p.epoch!==sub.epoch||p.status!=='listed'||p.simulationAt<sub.list||Date.now()<sub.list||!Number.isSafeInteger(agg.demand)||agg.demand<sub.qty)throw new HttpsError('failed-precondition','배정 대기 중입니다.');const demand=agg.frozenDemand??agg.demand,allocated=ipoAllocation(sub.qty,sub.supply,demand),refund=(sub.qty-allocated)*sub.price,result={id,allocated,refund,demand,supply:sub.supply};if(!Number.isSafeInteger(acc.cash+refund))throw new HttpsError('failed-precondition','잔액 확인 필요');tx.set(total,{...agg,frozen:true,frozenDemand:demand});tx.update(account,{cash:acc.cash+refund,version:FieldValue.increment(1)});if(allocated)tx.set(position,{id,kind:'spot',qty:allocated,entry:sub.price,source:'ipo',marketEpoch:sub.epoch});tx.set(ledger,{type:'ipo-settlement',...result,at:FieldValue.serverTimestamp()});tx.update(order,{status:'settled',result});return result})});

// S09: authenticated account bootstrap and consistent private snapshot.
// Never accept client-supplied balances, holdings or another user's UID.
exports.openServerAccount=onCall(securityOptions,async req=>{
 await requestBudget(req,"open",5);
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 const uid=req.auth.uid,ref=db.doc('accounts/'+uid);
 return db.runTransaction(async tx=>{
  const existing=await tx.get(ref);
  if(existing.exists)return {created:false,version:existing.data().version,marketEpoch:existing.data().marketEpoch};
  const market=(await tx.get(db.doc('marketPublic/current'))).data();
  if(!market?.ready||typeof market.epoch!=='string'||!Number.isFinite(market.simulationAt)||Math.abs(Date.now()-market.simulationAt)>45000)throw new HttpsError('unavailable','공통 시장 연결을 확인하세요.');
  const account={schemaVersion:1,marketEpoch:market.epoch,cash:20000000,initialCapital:20000000,version:0,createdAt:FieldValue.serverTimestamp()};
  tx.create(ref,account);
  return {created:true,version:0,marketEpoch:market.epoch};
 });
});
exports.getServerAccount=onCall(securityOptions,async req=>{
 await requestBudget(req,"account",30);
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 const ref=db.doc('accounts/'+req.auth.uid);
 return db.runTransaction(async tx=>{
  const a=await tx.get(ref);
  if(!a.exists)throw new HttpsError('not-found','서버 계좌가 아직 개설되지 않았어요.');
  const [market,positions,orders,subscriptions,ledger]=await Promise.all([
   tx.get(db.doc('marketPublic/current')),
   tx.get(ref.collection('positions').limit(501)),
   tx.get(ref.collection('orders').limit(501)),
   tx.get(ref.collection('ipoSubscriptions').limit(501)),
   tx.get(ref.collection('ledger').orderBy('at','desc').limit(50))
  ]);
  if([positions,orders,subscriptions].some(s=>s.size>500))throw new HttpsError('resource-exhausted','계좌 조회 범위를 확인해 주세요.');
  const acc=a.data(),rows=s=>s.docs.map(d=>({...d.data(),recordId:d.id}));
  return {account:acc,positions:rows(positions),orders:rows(orders),ipoSubscriptions:rows(subscriptions),recentLedger:rows(ledger),marketMatches:market.exists&&market.data().epoch===acc.marketEpoch};
 },{readOnly:true});
});

// S10: spot order foundation. Disabled until account migration and corporate-action reconciliation are deployed.
function spotError(message){throw new HttpsError('failed-precondition',message)}
function spotEnabled(req){if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');if(process.env.NINESTOCK_SERVER_SPOT!=='1')spotError('서버 거래 준비 중입니다.')}
function spotMoney(n){if(!Number.isSafeInteger(n)||n<0)spotError('거래 금액 범위를 확인하세요.');return n}
async function spotQuote(tx,id){
 const ptr=(await tx.get(db.doc('marketPublic/current'))).data(),now=Date.now();
 if(!ptr?.ready||!Number.isFinite(ptr.simulationAt)||now-ptr.simulationAt>45000||ptr.simulationAt>now+15000||!Array.isArray(ptr.shards))throw new HttpsError('unavailable','시장 연결을 확인하세요.');
 for(const s of ptr.shards){
  const d=(await tx.get(db.doc('marketPublic/current/revisions/'+ptr.epoch+'-'+ptr.revision+'/quotes/'+s.id))).data();
  if(!d||d.epoch!==ptr.epoch||d.revision!==ptr.revision||typeof d.json!=='string'||createHash('sha256').update(d.json).digest('hex')!==s.sha256)throw new HttpsError('unavailable','시세 검증 중입니다.');
  const q=JSON.parse(d.json).find(v=>v.id===id);
  if(q)return {q,ptr,now};
 }
 throw new HttpsError('not-found','종목을 찾을 수 없어요.');
}
exports.submitSpotOrder=onCall(securityOptions,async req=>{
 await requestBudget(req,"spot",30);
 spotEnabled(req);
 const {id,requestId,side,kind,qty,limit}=req.data||{};
 if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,60}$/.test(id)||typeof requestId!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)||!['buy','sell'].includes(side)||!['market','limit'].includes(kind)||!Number.isSafeInteger(qty)||qty<1||qty>1000||(kind==='limit'&&(!Number.isSafeInteger(limit)||limit<1||limit>1e9)))throw new HttpsError('invalid-argument','주문 정보를 확인하세요.');
 const account=db.doc('accounts/'+req.auth.uid),order=account.collection('orders').doc(requestId),ledger=account.collection('ledger').doc('spot-'+requestId);
 const signature=JSON.stringify([id,side,kind,qty,kind==='limit'?limit:null]);
 return db.runTransaction(async tx=>{
  const [a,o,l,positions,pending]=await Promise.all([tx.get(account),tx.get(order),tx.get(ledger),tx.get(account.collection('positions').where('id','==',id).limit(501)),tx.get(account.collection('orders').where('id','==',id).limit(501))]);
  if(o.exists){if(o.data().signature!==signature)throw new HttpsError('already-exists','주문 번호가 중복됐어요.');return o.data().result}
  if(l.exists||positions.size>500||pending.size>500)spotError('계좌 기록 확인이 필요합니다.');
  const {q,ptr,now}=await spotQuote(tx,id),acc=a.data();
  assertTradingAccount(acc);
  if(!acc||acc.marketEpoch!==ptr.epoch||!Number.isSafeInteger(acc.cash)||acc.cash<0)spotError('서버 계좌를 확인하세요.');
  if(q.dead||q.unlisted||!Number.isFinite(q.p)||q.p<=0||!['KR','US','ETF','COM'].includes(q.market))spotError('거래할 수 없는 종목입니다.');
  const tick=q.p>=100000?100:q.p>=10000?10:q.p>=100?1:0.01;
  // S10 uses a simplified single executable quote, not shared depth matching.
  const price=side==='buy'?Math.ceil((q.p+tick)):Math.floor(q.p-tick);
  const session=ptr.sessionDetails?.[q.market],open=ptr.sessions?.[q.market]===true&&!(q.haltUntil>now)&&!(session?.scheduledClose<=now&&now<session?.scheduledOpen)&&!(session?.next!=null&&session.next<=now);
  if(kind==='market'&&(!open||price<1))spotError('현재 시장가 거래가 불가능합니다.');
  const lots=positions.docs.filter(d=>d.data().kind==='spot');
  if(lots.some(d=>{const v=d.data();return v.marketEpoch!==ptr.epoch||!Number.isSafeInteger(v.qty)||v.qty<1||!Number.isFinite(v.entry)||v.entry<0}))spotError('보유 자산 확인이 필요합니다.');
  const held=lots.reduce((n,d)=>n+d.data().qty,0),reserved=pending.docs.filter(d=>d.data().status==='pending'&&d.data().side==='sell').reduce((n,d)=>n+d.data().qty,0);
  if(side==='sell'&&qty>held-reserved)spotError('매도 가능 수량이 부족합니다.');
  const fill=open&&price>=1&&(kind==='market'||(side==='buy'?price<=limit:price>=limit));
  const gross=spotMoney(qty*(fill?price:limit)),fee=spotMoney(Math.ceil(gross*.00015)),cost=spotMoney(gross+fee);
  let cash=acc.cash,profit=null;
  if(side==='buy'){if(cash<cost)spotError('주문 가능 금액이 부족합니다.');cash-=cost;if(fill)tx.create(account.collection('positions').doc('spot-'+requestId),{id,kind:'spot',qty,entry:cost/qty,marketEpoch:ptr.epoch,source:'trade'})}
  else if(fill){let left=qty,basis=0;for(const d of lots){if(!left)break;const v=d.data(),n=Math.min(left,v.qty);basis+=n*v.entry;left-=n;if(n===v.qty)tx.delete(d.ref);else tx.update(d.ref,{qty:v.qty-n})}cash+=gross-fee;profit=Math.round(gross-fee-basis)}
  spotMoney(cash);
  const result={orderId:requestId,id,side,kind,qty,status:fill?'filled':'pending',price:fill?price:null,limit:kind==='limit'?limit:null,fee:fill?fee:0,profit,reservedCash:!fill&&side==='buy'?cost:0,revision:ptr.revision,marketEpoch:ptr.epoch};
  tx.create(order,{...result,signature,result,at:FieldValue.serverTimestamp()});
  if(fill)tx.create(ledger,{...result,type:'spot-fill',gross,at:FieldValue.serverTimestamp()});
  tx.update(account,{cash,version:FieldValue.increment(1)});return result;
 });
});
exports.cancelSpotOrder=onCall(securityOptions,async req=>{
 await requestBudget(req,"cancel",30);
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 const id=req.data?.orderId;if(typeof id!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(id))throw new HttpsError('invalid-argument','주문 번호를 확인하세요.');
 const account=db.doc('accounts/'+req.auth.uid),order=account.collection('orders').doc(id);
 return db.runTransaction(async tx=>{
 const [a,o]=await Promise.all([tx.get(account),tx.get(order)]),acc=a.data(),v=o.data();
 if(!acc||!v||!v.signature||acc.marketEpoch!==v.marketEpoch)spotError('주문 기록을 확인하세요.');
 if(v.status==='cancelled')return v.result;
 if(v.status!=='pending')spotError('취소 가능한 주문이 아닙니다.');
 const refund=spotMoney(v.reservedCash),cash=spotMoney(acc.cash+refund),result={...v.result,status:'cancelled',reservedCash:0,refund};
 tx.update(account,{cash,version:FieldValue.increment(1)});tx.update(order,{status:'cancelled',reservedCash:0,result,cancelledAt:FieldValue.serverTimestamp()});return result;
 });
});

// S11: one published ranking for all clients. Only operator-verified, opted-in accounts qualify.
const {onSchedule}=require('firebase-functions/v2/scheduler');
const rankHidden=n=>typeof n!=='string'||!n.trim()||/^(?:로컬\s*투자자|local\s*investor|테스트|test)(?:\s*[-_]?\s*\d*)$/iu.test(n.trim().normalize('NFKC'));
function rankingRow(id,name,kind,equity,initial){
 if(rankHidden(name)||!Number.isFinite(equity)||!Number.isFinite(initial)||initial<=0||!Number.isSafeInteger(Math.round(equity)))return null;
 return {id,name:name.trim().slice(0,40),kind,label:kind==='simulated'?'가상 투자자':'회원 투자자',equity:Math.round(equity),returnRate:Math.round((equity/initial-1)*10000)/100};
}
exports.refreshUnifiedRanking=onSchedule({region:'asia-northeast3',schedule:'every 1 minutes',timeoutSeconds:120,maxInstances:1},async()=>{
 if(process.env.NINESTOCK_UNIFIED_RANKING!=='1')return;
 const pointer=db.doc('marketPublic/current'),target=db.doc('rankings/current');
 const snapshot=await db.runTransaction(async tx=>{
  const p=(await tx.get(pointer)).data(),now=Date.now();
  if(!p?.ready||!Number.isFinite(p.simulationAt)||now-p.simulationAt>45000||p.simulationAt>now+15000)throw Error('Ranking market unavailable');
  const rev=pointer.collection('revisions').doc(p.epoch+'-'+p.revision),prices=new Map(),rows=[];
  async function verified(ref,manifest){const d=(await tx.get(ref)).data();if(!d||d.epoch!==p.epoch||d.revision!==p.revision||typeof d.json!=='string'||createHash('sha256').update(d.json).digest('hex')!==manifest.sha256)throw Error('Ranking revision verification failed');return JSON.parse(d.json)}
  for(const s of p.shards||[])for(const q of await verified(rev.collection('quotes').doc(s.id),s))prices.set(q.id,q);
  if(prices.size!==p.count)throw Error('Incomplete ranking quotes');
  for(const s of (p.disclosures||[]).filter(v=>v.kind==='investors'))for(const v of await verified(rev.collection('disclosures').doc(s.id),s)){
   if(v.kind!=='simulated'||!/^SIM-\d+$/.test(v.id))continue;
   const row=rankingRow(v.id,v.name,'simulated',v.equity,v.initialCapital);if(row)rows.push(row);
  }
  const eligible=await tx.get(db.collection('accounts').where('rankingEligible','==',true).limit(201));
  if(eligible.size>200)throw Error('Ranking capacity exceeded; paginate before enabling');
  let excluded=0;
  for(const doc of eligible.docs){
   const a=doc.data();
   if(a.rankingVisible!==true||a.testAccount===true||a.marketEpoch!==p.epoch||!Number.isSafeInteger(a.cash)||a.cash<0||!Number.isFinite(a.initialCapital)||a.initialCapital<=0){excluded++;continue}
   const [profile,positions,orders,ipos]=await Promise.all([tx.get(db.doc('nicknameOwners/'+doc.id)),tx.get(doc.ref.collection('positions').limit(501)),tx.get(doc.ref.collection('orders').where('status','==','pending').limit(501)),tx.get(doc.ref.collection('ipoSubscriptions').where('status','==','reserved').limit(501))]);
   const name=profile.data()?.nickname;
   if(rankHidden(name)||[positions,orders,ipos].some(v=>v.size>500)){excluded++;continue}
   // Until margin, debt and corporate actions are reconciled, exclude incomplete accounts.
   if(a.deposit||a.loanLow||a.loanHigh||a.debt||a.margin||a.accountReconciled!==true){excluded++;continue}
   let equity=a.cash,ok=true;
   for(const d of positions.docs){const v=d.data(),q=prices.get(v.id);if(v.kind!=='spot'||v.marketEpoch!==p.epoch||!Number.isSafeInteger(v.qty)||v.qty<=0||!q||q.dead||q.unlisted||!Number.isFinite(q.p)||q.p<0){ok=false;break}equity+=v.qty*q.p}
   for(const d of orders.docs){const v=d.data();if(v.marketEpoch!==p.epoch||!['buy','sell'].includes(v.side)||!Number.isSafeInteger(v.reservedCash)||v.reservedCash<0){ok=false;break}if(v.side==='buy')equity+=v.reservedCash}
   for(const d of ipos.docs){const v=d.data();if(v.epoch!==p.epoch||!Number.isSafeInteger(v.qty)||v.qty<0||!Number.isSafeInteger(v.price)||v.price<1){ok=false;break}equity+=v.qty*v.price}
   const publicId='MEM-'+createHash('sha256').update('ninestock-ranking:'+doc.id).digest('hex').slice(0,24);
   const row=ok?rankingRow(publicId,name,'member',equity,a.initialCapital):null;if(row)rows.push(row);else excluded++;
  }
  rows.sort((a,b)=>b.equity-a.equity||a.id.localeCompare(b.id));
  return {schemaVersion:1,epoch:p.epoch,revision:p.revision,simulationAt:p.simulationAt,calculatedAt:now,total:rows.length,excluded,rows:rows.slice(0,100).map((v,i)=>({...v,rank:i+1}))};
 },{readOnly:true});
 await db.runTransaction(async tx=>{const prior=(await tx.get(target)).data(),market=(await tx.get(pointer)).data();if(market?.epoch!==snapshot.epoch||Date.now()-snapshot.simulationAt>120000)return;if(prior?.epoch===snapshot.epoch&&(prior.revision>snapshot.revision||prior.calculatedAt>=snapshot.calculatedAt))return;tx.set(target,{...snapshot,publishedAt:FieldValue.serverTimestamp()})});
});

// S12: privacy-checked investor detail at the published ranking revision.
exports.getInvestorDetail=onCall(securityOptions,async req=>{
 await requestBudget(req,"detail",20);
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 if(process.env.NINESTOCK_UNIFIED_RANKING!=='1')throw new HttpsError('unavailable','투자자 정보 준비 중입니다.');
 const id=req.data?.id;
 if(typeof id!=='string'||! /^(?:SIM-\d{2,4}|MEM-[a-f0-9]{24})$/.test(id))throw new HttpsError('invalid-argument','투자자 정보를 확인하세요.');
 return db.runTransaction(async tx=>{
  const ranking=(await tx.get(db.doc('rankings/current'))).data();
  if(!ranking||!Number.isFinite(ranking.simulationAt)||Math.abs(Date.now()-ranking.simulationAt)>120000)throw new HttpsError('unavailable','순위 갱신 중입니다.');
  const row=ranking.rows?.find(v=>v.id===id);
  if(!row||rankHidden(row.name))throw new HttpsError('not-found','투자자를 찾을 수 없어요.');
  const rev=db.doc('marketPublic/current/revisions/'+ranking.epoch+'-'+ranking.revision),meta=(await tx.get(rev)).data();
  if(!meta||meta.epoch!==ranking.epoch||meta.revision!==ranking.revision)throw new HttpsError('unavailable','시장 기록 갱신 중입니다.');
  async function read(ref,m){const d=(await tx.get(ref)).data();if(!d||d.epoch!==ranking.epoch||d.revision!==ranking.revision||typeof d.json!=='string'||createHash('sha256').update(d.json).digest('hex')!==m.sha256)throw new HttpsError('unavailable','시장 기록 검증 중입니다.');return JSON.parse(d.json)}
  const prices=new Map();
  for(const m of meta.shards||[])for(const q of await read(rev.collection('quotes').doc(m.id),m))prices.set(q.id,q);
  if(prices.size!==meta.count)throw new HttpsError('unavailable','시세 확인 중입니다.');
  let holdings=[],trades=[],cash=0,reservedCash=0,ipoCash=0,realized=null,style=null,risk=null,initialCapital=0,detailAt=ranking.simulationAt,ledgerComplete=false;
  if(row.kind==='simulated'){
   let v;
   for(const m of (meta.disclosures||[]).filter(m=>m.kind==='investors')){v=(await read(rev.collection('disclosures').doc(m.id),m)).find(x=>x.id===id);if(v)break}
   if(!v||rankHidden(v.name))throw new HttpsError('not-found','투자자를 찾을 수 없어요.');
   holdings=v.holdings||[];trades=v.trades||[];cash=v.cash;realized=Number.isFinite(v.realized)?v.realized:null;style=v.style||null;risk=v.risk||null;initialCapital=v.initialCapital;
  }else{
   const eligible=await tx.get(db.collection('accounts').where('rankingEligible','==',true).limit(201));
   if(eligible.size>200)throw new HttpsError('unavailable','투자자 정보 갱신 중입니다.');
   const doc=eligible.docs.find(d=>'MEM-'+createHash('sha256').update('ninestock-ranking:'+d.id).digest('hex').slice(0,24)===id),a=doc?.data();
   if(!a||a.rankingVisible!==true||a.portfolioVisible!==true||a.testAccount===true||a.accountReconciled!==true||a.marketEpoch!==ranking.epoch||a.deposit||a.loanLow||a.loanHigh||a.debt||a.margin)throw new HttpsError('permission-denied','공개된 포트폴리오가 없어요.');
   const [profile,positions,orders,ipos,ledger]=await Promise.all([tx.get(db.doc('nicknameOwners/'+doc.id)),tx.get(doc.ref.collection('positions').limit(501)),tx.get(doc.ref.collection('orders').where('status','==','pending').limit(501)),tx.get(doc.ref.collection('ipoSubscriptions').where('status','==','reserved').limit(501)),tx.get(doc.ref.collection('ledger').orderBy('at','desc').limit(501))]);
   if(rankHidden(profile.data()?.nickname)||[positions,orders,ipos].some(s=>s.size>500))throw new HttpsError('unavailable','포트폴리오 확인 중입니다.');
   cash=a.cash;initialCapital=a.initialCapital;detailAt=Date.now();
   for(const d of positions.docs){const v=d.data(),q=prices.get(v.id);if(v.kind!=='spot'||v.marketEpoch!==ranking.epoch||!Number.isSafeInteger(v.qty)||v.qty<=0||!Number.isFinite(v.entry)||v.entry<0||!q||q.dead||q.unlisted)throw new HttpsError('unavailable','보유 자산 확인 중입니다.');holdings.push({id:v.id,qty:v.qty,entry:v.entry,price:q.p})}
   for(const d of orders.docs){const v=d.data();if(v.marketEpoch!==ranking.epoch||!Number.isSafeInteger(v.reservedCash)||v.reservedCash<0)throw new HttpsError('unavailable','예약금 확인 중입니다.');if(v.side==='buy')reservedCash+=v.reservedCash}
   for(const d of ipos.docs){const v=d.data();if(v.epoch!==ranking.epoch||!Number.isSafeInteger(v.qty)||v.qty<0||!Number.isSafeInteger(v.price)||v.price<1)throw new HttpsError('unavailable','청약금 확인 중입니다.');ipoCash+=v.qty*v.price}
   ledgerComplete=ledger.size<=500;
   trades=ledger.docs.slice(0,500).map(d=>d.data()).filter(v=>v.type==='spot-fill'&&v.marketEpoch===ranking.epoch).map(v=>({id:v.id,side:v.side,qty:v.qty,price:v.price,amount:v.gross,profit:v.profit,at:v.at?.toMillis?.()||0}));
   if(ledgerComplete)realized=trades.reduce((n,t)=>n+(Number.isFinite(t.profit)?t.profit:0),0);
  }
  if(!Number.isFinite(cash)||cash<-.001||!Number.isFinite(initialCapital)||initialCapital<=0)throw new HttpsError('unavailable','투자자 자산 확인 중입니다.');
  const groups=new Map(),profits=new Map();
  for(const h of holdings){if(!Number.isSafeInteger(h.qty)||h.qty<=0||!Number.isFinite(h.entry)||h.entry<0||!Number.isFinite(h.price)||h.price<0)throw new HttpsError('unavailable','보유 종목 확인 중입니다.');const g=groups.get(h.id)||{id:h.id,qty:0,cost:0,value:0};g.qty+=h.qty;g.cost+=h.qty*h.entry;g.value+=h.qty*h.price;groups.set(h.id,g)}
  const cleanTrades=trades.filter(t=>typeof t.id==='string'&&['buy','sell'].includes(t.side)&&Number.isSafeInteger(t.qty)&&t.qty>0&&Number.isFinite(t.price)&&t.price>=0&&Number.isFinite(t.at)&&t.at>0).sort((a,b)=>b.at-a.at);
  for(const t of cleanTrades){if(t.side==='sell'&&Number.isFinite(t.profit))profits.set(t.id,(profits.get(t.id)||0)+t.profit)}
  const equity=cash+reservedCash+ipoCash+[...groups.values()].reduce((n,g)=>n+g.value,0);
  const round=n=>Math.round(n),rate=(n,d)=>d>0?Math.round(n/d*10000)/100:null,name=k=>prices.get(k)?.name||k;
  const items=[...groups.values()].map(g=>({id:g.id,name:name(g.id),qty:g.qty,average:Math.round(g.cost/g.qty*100)/100,value:round(g.value),unrealized:round(g.value-g.cost),returnRate:rate(g.value-g.cost,g.cost),weight:rate(g.value,equity)})).sort((a,b)=>b.value-a.value);
  const contributions=[...new Set([...groups.keys(),...profits.keys()])].map(k=>{const g=groups.get(k),u=g?g.value-g.cost:0,r=profits.get(k)||0;return {id:k,name:name(k),unrealized:round(u),recordedRealized:round(r),recordedTotal:round(u+r)}}).sort((a,b)=>b.recordedTotal-a.recordedTotal||a.id.localeCompare(b.id));
  return {id:row.id,name:row.name,kind:row.kind,label:row.label,rank:row.rank,rankingEquity:row.equity,equity:round(equity),initialCapital,cash:round(cash),reservedCash,ipoCash,returnRate:rate(equity-initialCapital,initialCapital),unrealized:round([...groups.values()].reduce((n,g)=>n+g.value-g.cost,0)),realized,style,risk,holdings:items.slice(0,100),holdingCount:items.length,contributions:contributions.slice(0,100),contributionScope:ledgerComplete?'available-ledger':'recent-records',trades:cleanTrades.slice(0,20).map(t=>({id:t.id,name:name(t.id),side:t.side,qty:t.qty,price:t.price,at:t.at,amount:Number.isFinite(t.amount)?round(t.amount):round(t.qty*t.price),profit:Number.isFinite(t.profit)?round(t.profit):null})),revision:ranking.revision,simulationAt:ranking.simulationAt,detailAt};
 },{readOnly:true});
});

// S13: server-derived milestones; no client financial claims or cash minting.
const achievementGroups=[
 ['wealth','순자산','equity',[21000000,25000000,30000000,50000000,100000000,1000000000],['첫 성장','성장 투자자','삼천만 클럽','오천만 클럽','억대 자산가','십억 클럽']],
 ['profit','누적 실현손익','realized',[100000,1000000,5000000,10000000,50000000,100000000],['첫 수익','백만의 결실','수익 달인','천만의 결실','수익 거장','억대 수익']],
 ['trade','누적 체결 횟수','fills',[1,10,30,100,300,1000],['첫 체결','시장 입문','실전 투자자','백전노장','거래 전문가','천 번의 기록']],
 ['diversity','동시 보유 종목','diversity',[2,5,10,20],['분산의 시작','균형 투자자','포트폴리오 장인','다각화 전문가']],
 ['ipo','배정 성공 공모주 수','ipo',[1,3,10,30],['첫 공모주','청약 탐험가','공모주 전문가','신규 상장 마스터']],
 ['activity','거래 활동 일수','days',[3,7,30,90],['꾸준한 시작','일주일의 기록','한 달의 여정','장기 레이스']]
];
const badgeNames=[
 ['성장의 씨앗','그린 스타','자산 빌더','골드 빌더','센추리','빌리언'],
 ['첫 결실','밀리언','프로핏 메이커','텐 밀리언','골든 리턴','프로핏 레전드'],
 ['첫 발걸음','마켓 루키','트레이더','센추리 트레이더','마켓 베테랑','마켓 마스터'],
 ['듀얼 포트폴리오','밸런스','다이버시티','와이드 포트폴리오'],
 ['뉴 리스팅','IPO 헌터','IPO 엑스퍼트','IPO 레전드'],
 ['삼일의 기록','위클리','먼슬리','쿼터 클럽']
];
const questCatalog=achievementGroups.flatMap(([group,label,metric,targets,names],gi)=>targets.map((target,i)=>({id:group+'-'+(i+1),group,metric,target,title:names[i],description:label+' '+target.toLocaleString('ko-KR')+(group==='wealth'||group==='profit'?'원':'개/회/일'.split('/')[group==='activity'?2:group==='trade'?1:0])+' 달성',badge:{id:'badge-'+group+'-'+(i+1),title:badgeNames[gi][i]},rewardType:'badge'})));
exports.getAchievementCatalog=onCall(options,async req=>{if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');return {version:1,quests:questCatalog}});
exports.refreshMyAchievements=onCall(securityOptions,async req=>{
 await requestBudget(req,"achievements",5);
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 if(process.env.NINESTOCK_SERVER_ACHIEVEMENTS!=='1')throw new HttpsError('unavailable','업적 시스템 준비 중입니다.');
 const account=db.doc('accounts/'+req.auth.uid),progress=account.collection('achievements').doc('current');
 return db.runTransaction(async tx=>{
  const [a,old,market]=await Promise.all([tx.get(account),tx.get(progress),tx.get(db.doc('marketPublic/current'))]),acc=a.data(),p=market.data(),now=Date.now(),prior=old.data();
  if(!acc||acc.accountReconciled!==true||acc.testAccount===true||!p?.ready||acc.marketEpoch!==p.epoch||!Number.isFinite(p.simulationAt)||Math.abs(now-p.simulationAt)>45000||!Number.isSafeInteger(acc.cash)||acc.cash<0||acc.deposit||acc.loanLow||acc.loanHigh||acc.debt||acc.margin)throw new HttpsError('failed-precondition','서버 계좌 검증이 필요합니다.');
  if(prior?.marketEpoch===p.epoch&&Number.isFinite(prior.updatedAtMs)&&now-prior.updatedAtMs<60000)return prior;
  const [positions,orders,ipos,ledger]=await Promise.all([tx.get(account.collection('positions').limit(501)),tx.get(account.collection('orders').where('status','==','pending').limit(501)),tx.get(account.collection('ipoSubscriptions').limit(1001)),tx.get(account.collection('ledger').limit(10001))]);
  if(positions.size>500||orders.size>500||ipos.size>1000||ledger.size>10000)throw new HttpsError('resource-exhausted','업적 집계 범위를 확인하세요.');
  const prices=new Map(),rev=db.doc('marketPublic/current/revisions/'+p.epoch+'-'+p.revision);
  for(const m of p.shards||[]){const d=(await tx.get(rev.collection('quotes').doc(m.id))).data();if(!d||d.epoch!==p.epoch||d.revision!==p.revision||typeof d.json!=='string'||createHash('sha256').update(d.json).digest('hex')!==m.sha256)throw new HttpsError('unavailable','시장 정보 검증 중입니다.');for(const q of JSON.parse(d.json))prices.set(q.id,q)}
  if(prices.size!==p.count)throw new HttpsError('unavailable','시세 확인 중입니다.');
  let equity=acc.cash,realized=0,fills=0,ipo=0;const distinct=new Set(),days=new Set();
  for(const d of positions.docs){const v=d.data(),q=prices.get(v.id);if(v.kind!=='spot'||v.marketEpoch!==p.epoch||!Number.isSafeInteger(v.qty)||v.qty<=0||!q||q.dead||q.unlisted||!Number.isFinite(q.p)||q.p<0)throw new HttpsError('failed-precondition','보유 자산 정산이 필요합니다.');equity+=v.qty*q.p;distinct.add(v.id)}
  for(const d of orders.docs){const v=d.data();if(v.marketEpoch!==p.epoch||!Number.isSafeInteger(v.reservedCash)||v.reservedCash<0)throw new HttpsError('failed-precondition','예약금 확인이 필요합니다.');if(v.side==='buy')equity+=v.reservedCash}
  for(const d of ipos.docs){const v=d.data();if(v.epoch!==p.epoch)continue;if(v.status==='reserved'){if(!Number.isSafeInteger(v.qty)||v.qty<0||!Number.isSafeInteger(v.price)||v.price<=0)throw new HttpsError('failed-precondition','청약금 확인이 필요합니다.');equity+=v.qty*v.price}if(v.status==='settled'&&Number.isSafeInteger(v.result?.allocated)&&v.result.allocated>0)ipo++}
  for(const d of ledger.docs){const v=d.data();if(v.type!=='spot-fill'||v.marketEpoch!==p.epoch||!['buy','sell'].includes(v.side))continue;const at=v.at?.toMillis?.();if(!Number.isFinite(at)||at>now)continue;fills++;days.add(Math.floor((at+32400000)/86400000));if(v.side==='sell'&&Number.isFinite(v.profit))realized+=v.profit}
  if(!Number.isSafeInteger(Math.round(equity))||!Number.isSafeInteger(Math.round(realized)))throw new HttpsError('failed-precondition','자산 집계 범위를 확인하세요.');
  const metrics={equity:Math.round(equity),realized:Math.round(realized),fills,diversity:distinct.size,ipo,days:days.size};
  const earned={...(prior?.earned||{})},newlyEarned=[];
  for(const q of questCatalog){if(metrics[q.metric]>=q.target&&!Object.hasOwn(earned,q.id)){earned[q.id]={at:now,badgeId:q.badge.id,marketEpoch:p.epoch};newlyEarned.push(q.id)}}
  const result={version:1,marketEpoch:p.epoch,revision:p.revision,metrics,earned,newlyEarned,completed:questCatalog.filter(q=>Object.hasOwn(earned,q.id)).length,updatedAtMs:now};
  tx.set(progress,result);return result;
 });
});

// B06: one-time beta migration from operator-reviewed gift records, never browser claims.
// Accounts with existing server financial activity require manual reconciliation.
exports.migrateMyBetaAccount=onCall(securityOptions,async req=>{
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 if(process.env.NINESTOCK_BETA_MIGRATION!=='1')throw new HttpsError('unavailable','계좌 이전 준비 중입니다.');
 await requestBudget(req,'beta-migration',5);
 const uid=req.auth.uid,account=db.doc('accounts/'+uid),approval=db.doc('marketOperations/beta-migration-'+uid),receipt=account.collection('migrations').doc('B06-v1');
 return db.runTransaction(async tx=>{
  const [a,approved,done,market,positions,orders,ipos,ledger]=await Promise.all([tx.get(account),tx.get(approval),tx.get(receipt),tx.get(db.doc('marketPublic/current')),tx.get(account.collection('positions').limit(1)),tx.get(account.collection('orders').limit(1)),tx.get(account.collection('ipoSubscriptions').limit(1)),tx.get(account.collection('ledger').limit(1))]);
  if(done.exists)return done.data().result;
  const acc=a.data(),grant=approved.data(),p=market.data();
  if(!grant||grant.uid!==uid||grant.approved!==true||grant.consumed===true||grant.version!==1||grant.marketEpoch!==p?.epoch)throw new HttpsError('failed-precondition','가입 선물 기록 검토가 필요합니다.');
  if(!p?.ready||!Number.isFinite(p.simulationAt)||Math.abs(Date.now()-p.simulationAt)>45000)throw new HttpsError('unavailable','공통 시장 연결을 확인하세요.');
  if(positions.size||orders.size||ipos.size||ledger.size||acc&&(acc.version!==0||acc.cash!==20000000||acc.initialCapital!==20000000||acc.marketEpoch!==p.epoch||acc.deposit||acc.loanLow||acc.loanHigh||acc.debt||acc.margin||acc.tradingSuspended===true||acc.accountReconciled===true))throw new HttpsError('failed-precondition','기존 서버 계좌 정산이 필요합니다.');
  const gifts=grant.gifts;
  if(!Array.isArray(gifts)||gifts.length>6||(!gifts.length&&grant.noGiftConfirmed!==true)||new Set(gifts.map(g=>g.id)).size!==gifts.length)throw new HttpsError('failed-precondition','선물 지급 기록을 확인하세요.');
  const checked=[];
  for(const g of gifts){
   if(typeof g.id!=='string'||!/^[A-Za-z0-9-]{1,60}$/.test(g.id)||/-[LS][1235]$/.test(g.id)||!Number.isSafeInteger(g.qty)||g.qty<1||g.qty>10||!Number.isFinite(g.entry)||g.entry<=0||g.entry>1e12)throw new HttpsError('failed-precondition','선물 지급 기록을 확인하세요.');
   const {q,ptr}=await spotQuote(tx,g.id);
   if(ptr.epoch!==p.epoch||ptr.revision!==p.revision||!['KR','US'].includes(q.market)||q.dead||q.unlisted)throw new HttpsError('failed-precondition','선물 종목 정산이 필요합니다.');
   checked.push({id:g.id,qty:g.qty,entry:g.entry,kind:'spot',source:'welcome-gift',marketEpoch:p.epoch});
  }
  const result={migration:'B06-v1',cash:20000000,giftCount:checked.length,marketEpoch:p.epoch};
  tx.set(account,{schemaVersion:1,marketEpoch:p.epoch,cash:20000000,initialCapital:20000000,version:1,accountReconciled:true,tradingSuspended:true,rankingEligible:false,rankingVisible:false,portfolioVisible:false,migrationVersion:'B06-v1',migratedAt:FieldValue.serverTimestamp(),...(!a.exists?{createdAt:FieldValue.serverTimestamp()}:{})},{merge:true});
  for(const g of checked)tx.create(account.collection('positions').doc('gift-'+g.id),g);
  tx.create(receipt,{result,at:FieldValue.serverTimestamp()});tx.update(approval,{consumed:true,consumedAt:FieldValue.serverTimestamp()});return result;
 });
});
exports.getMyBetaMigrationStatus=onCall(securityOptions,async req=>{
 if(!req.auth)throw new HttpsError('unauthenticated','로그인이 필요합니다.');
 await requestBudget(req,'beta-status',15);
 const uid=req.auth.uid,[a,g,m]=await Promise.all([db.doc('accounts/'+uid).get(),db.doc('marketOperations/beta-migration-'+uid).get(),db.doc('accounts/'+uid+'/migrations/B06-v1').get()]);
 return {completed:m.exists,approved:g.data()?.approved===true,serverAccount:a.exists,tradingSuspended:a.data()?.tradingSuspended===true,result:m.data()?.result||null};
});

// Firebase-only common market: scheduled independently of browser activity.
exports.publishFirebaseMarketMinute=onSchedule({region:'asia-northeast3',schedule:'every 1 minutes',timeZone:'Asia/Seoul',timeoutSeconds:120,memory:'1GiB',maxInstances:1,concurrency:1,retryCount:0},async()=>{
 if(process.env.NINESTOCK_FIREBASE_MARKET!=='1')return;
 const {runFirebaseMarket}=require('./firebase-market.cjs');
 const result=await runFirebaseMarket(db,FieldValue);console.log('Common market minute',JSON.stringify(result));
});
