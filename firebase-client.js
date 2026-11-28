import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, sendPasswordResetEmail, sendEmailVerification, browserLocalPersistence, browserSessionPersistence, setPersistence } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, addDoc } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
const config={apiKey:"AIzaSyBh_ywmFYUbg1-GBYm7MyyAEST3dUFjdhg",authDomain:"ninestock.firebaseapp.com",projectId:"ninestock",storageBucket:"ninestock.firebasestorage.app",messagingSenderId:"904386170418",appId:"1:904386170418:web:3a7103adf7f1b5ed42b62b"};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app);
const normalize=n=>n.trim().normalize("NFKC").toLowerCase();
const valid=n=>/^[\p{L}\p{N}_-]{2,12}$/u.test(n.trim().normalize("NFKC"));
async function alias(n){if(!valid(n))throw Error("nickname-invalid");const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(normalize(n)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")+"@login.ninestock.invalid"}
window.NineFirebase={app,auth,db,valid,normalize,observe:fn=>onAuthStateChanged(auth,fn),async register(nickname,password,keep=true){await setPersistence(auth,keep?browserLocalPersistence:browserSessionPersistence);const c=await createUserWithEmailAndPassword(auth,await alias(nickname),password);await updateProfile(c.user,{displayName:nickname.trim().normalize("NFKC")});return c.user},async login(nickname,password,keep=true){await setPersistence(auth,keep?browserLocalPersistence:browserSessionPersistence);return (await signInWithEmailAndPassword(auth,await alias(nickname),password)).user},logout:()=>signOut(auth),async loadProfile(){const u=auth.currentUser;if(!u)throw Error("Not authenticated");const s=await getDoc(doc(db,"users",u.uid));return s.exists()?s.data():null},async saveProfile(nickname){const u=auth.currentUser;if(!u)throw Error("Not authenticated");const ref=doc(db,'users',u.uid),snap=await getDoc(ref);const data={nickname,updatedAt:serverTimestamp()};if(!snap.exists())data.createdAt=serverTimestamp();await setDoc(ref,data,{merge:true})}};
await auth.authStateReady();
async function recordVisit(){try{if(sessionStorage.getItem('nine-visit-v1'))return;await addDoc(collection(db,'visits'),{at:serverTimestamp()});sessionStorage.setItem('nine-visit-v1','1')}catch(e){console.warn('Visit statistics unavailable',e.code||e.name)}}
if(!location.pathname.includes('/admin/'))void recordVisit();
onAuthStateChanged(auth,u=>{if(u&&u.displayName)window.NineFirebase.saveProfile(u.displayName).catch(e=>console.warn('Profile statistics unavailable',e.code))});
window.NineAuthUser=auth.currentUser;
window.dispatchEvent(new Event("nine-firebase-ready"));
