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
exports.claimNickname=onCall(options,async req=>{
 if(!req.auth)throw new HttpsError("unauthenticated","로그인이 필요합니다.");
 const n=req.data?.nickname;
 if(!valid(n))throw new HttpsError("invalid-argument","닉네임 형식을 확인해 주세요.");
 const uid=req.auth.uid,user=await auth.getUser(uid),k=key(n),ref=db.doc("nicknameIndex/"+k),own=db.doc("nicknameOwners/"+uid);
 if(!user.email||user.email.endsWith(".invalid"))throw new HttpsError("failed-precondition","실제 이메일 계정이 필요합니다.");
 try{const legacy=await auth.getUserByEmail(k+"@login.ninestock.invalid");if(legacy.uid!==uid)throw new HttpsError("already-exists","이미 등록된 닉네임입니다.");}catch(e){if(e.code!=="auth/user-not-found")throw e}
 await db.runTransaction(async tx=>{const [a,b]=await Promise.all([tx.get(ref),tx.get(own)]);if(a.exists&&a.data().uid!==uid)throw new HttpsError("already-exists","이미 등록된 닉네임입니다.");if(b.exists&&b.data().key!==k)throw new HttpsError("failed-precondition","닉네임 변경은 지원하지 않습니다.");tx.set(ref,{uid});tx.set(own,{key:k,nickname:n.trim().normalize("NFKC")});});
 await auth.updateUser(uid,{displayName:n.trim().normalize("NFKC")});return {ok:true};
});
exports.nicknameLogin=onCall(options,async req=>{
 const n=req.data?.nickname,p=req.data?.password;
 if(!valid(n)||typeof p!=="string"||p.length<8||p.length>128)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const k=key(n),snap=await db.doc("nicknameIndex/"+k).get();
 if(!snap.exists)throw new HttpsError("not-found","등록된 닉네임을 확인해 주세요.");
 const u=await auth.getUser(snap.data().uid);
 if(!u.email||u.disabled)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const apiKey=process.env.NINESTOCK_WEB_API_KEY;
 if(!apiKey)throw new HttpsError("failed-precondition","인증 서버 설정이 필요합니다.");
 const response=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:u.email,password:p,returnSecureToken:true})});
 if(!response.ok)throw new HttpsError("unauthenticated","닉네임 또는 비밀번호를 확인해 주세요.");
 const result=await response.json();if(result.localId!==u.uid)throw new HttpsError("unauthenticated","인증에 실패했습니다.");
 return {token:await auth.createCustomToken(u.uid)};
});
