const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const source=fs.readFileSync('firebase-client.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const admin=fs.readFileSync('admin/index.html','utf8');
async function fixture(){
 const accounts=new Map(),docs=new Map(),auth={currentUser:null,authStateReady:async()=>{}};
 let failWrite=false,seq=0;
 const error=code=>Object.assign(new Error(code),{code});
 const ctx={window:{},location:{pathname:'/admin/',reload(){}},Event:class{},console,crypto:webcrypto,TextEncoder,auth,db:{},initializeApp:()=>({}),getAuth:()=>auth,getFirestore:()=>({}),onAuthStateChanged:()=>()=>{},setPersistence:async()=>{},browserLocalPersistence:{},browserSessionPersistence:{},createUserWithEmailAndPassword:async(a,email,password)=>{if(accounts.has(email))throw error('auth/email-already-in-use');const user={uid:'u'+ ++seq,email,metadata:{creationTime:'2026-11-30T00:00:00Z'}};accounts.set(email,{user,password});auth.currentUser=user;return {user}},signInWithEmailAndPassword:async(a,email,password)=>{const record=accounts.get(email);if(!record||record.password!==password)throw error('auth/invalid-credential');auth.currentUser=record.user;return {user:record.user}},updateProfile:async(u,p)=>Object.assign(u,p),signOut:async()=>{auth.currentUser=null},reload:async()=>{},EmailAuthProvider:{credential:(email,password)=>({email,password})},reauthenticateWithCredential:async(u,c)=>{if(accounts.get(u.email).password!==c.password)throw error('auth/wrong-password')},updatePassword:async(u,p)=>{accounts.get(u.email).password=p},doc:(_db,col,id)=>col+'/'+id,getDocFromServer:async key=>({exists:()=>docs.has(key),data:()=>docs.get(key)}),setDoc:async(key,data)=>{if(failWrite)throw error('permission-denied');docs.set(key,{...docs.get(key),...data})},serverTimestamp:()=>Date.now(),getDoc:async()=>{},collection:()=>{},addDoc:async()=>{}};
 ctx.window.dispatchEvent=()=>{};
 const body=source.replace(/^import .*;\s*$/gm,'');
 await vm.runInNewContext('(async()=>{'+body+'})()',ctx);
 return {api:ctx.window.NineFirebase,auth,docs,accounts,fail:v=>{failWrite=v}};
}
test('new account, profile and UID match; aliases collide',async()=>{const f=await fixture(),u=await f.api.register('totsos','Password1');await f.api.saveProfile('totsos');assert.equal(f.docs.get('users/'+u.uid).nickname,'totsos');await f.api.logout();for(const n of ['TOTSOS',' totsos ','ｔｏｔｓｏｓ'])await assert.rejects(f.api.register(n,'Password1'),{code:'auth/email-already-in-use'});assert.equal(f.accounts.size,1)});
test('unknown login and wrong password never create accounts',async()=>{const f=await fixture();await assert.rejects(f.api.login('unknown','Password1'));assert.equal(f.accounts.size,0);await f.api.register('known','Password1');await f.api.logout();await assert.rejects(f.api.login('known','wrongpass'));assert.equal(f.accounts.size,1)});
test('failed profile write rejects and login can recover missing record',async()=>{const f=await fixture();const u=await f.api.register('tester','Password1');f.fail(true);await assert.rejects(f.api.saveProfile('tester'));await f.api.logout();f.fail(false);await f.api.login('tester','Password1');await f.api.saveProfile('tester');assert.equal(f.docs.size,1);assert.equal(f.docs.get('users/'+u.uid).nickname,'tester');await assert.rejects(f.api.saveProfile('other'))});
test('password change requires current password',async()=>{const f=await fixture();await f.api.register('tester','Password1');await assert.rejects(f.api.changePassword('wrongpass','Password2'));await f.api.changePassword('Password1','Password2');await f.api.logout();await assert.rejects(f.api.login('tester','Password1'));await f.api.login('tester','Password2')});
test('UI source guards and admin diagnostics',()=>{assert.ok(html.includes('if(nineAuthPending)return'));assert.ok(html.includes("catch(e){await api.logout();const err=Error('account-profile-pending')"));assert.ok(html.includes('currentUser?.uid!==profile'));assert.ok(admin.includes("getDocs(collection(db,'users'))"));assert.ok(admin.includes('r.duplicate='));});
