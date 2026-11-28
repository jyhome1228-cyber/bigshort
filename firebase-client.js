import { initializeApp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, updateProfile, sendPasswordResetEmail, sendEmailVerification, browserLocalPersistence, browserSessionPersistence, setPersistence } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.1.0/firebase-firestore.js";
const config={apiKey:"AIzaSyBh_ywmFYUbg1-GBYm7MyyAEST3dUFjdhg",authDomain:"ninestock.firebaseapp.com",projectId:"ninestock",storageBucket:"ninestock.firebasestorage.app",messagingSenderId:"904386170418",appId:"1:904386170418:web:3a7103adf7f1b5ed42b62b"};
const app=initializeApp(config),auth=getAuth(app),db=getFirestore(app);
const normalize=n=>n.trim().normalize("NFKC").toLowerCase();
const valid=n=>/^[\p{L}\p{N}_-]{2,12}$/u.test(n.trim().normalize("NFKC"));
async function alias(n){if(!valid(n))throw Error("nickname-invalid");const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(normalize(n)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")+"@login.ninestock.invalid"}
window.NineFirebase={app,auth,db,valid,normalize,observe:fn=>onAuthStateChanged(auth,fn),async register(nickname,password,keep=true){await setPersistence(auth,keep?browserLocalPersistence:browserSessionPersistence);const c=await createUserWithEmailAndPassword(auth,await alias(nickname),password);await updateProfile(c.user,{displayName:nickname.trim().normalize("NFKC")});return c.user},async login(nickname,password,keep=true){await setPersistence(auth,keep?browserLocalPersistence:browserSessionPersistence);return (await signInWithEmailAndPassword(auth,await alias(nickname),password)).user},logout:()=>signOut(auth),async loadProfile(){const u=auth.currentUser;if(!u)throw Error("Not authenticated");const s=await getDoc(doc(db,"users",u.uid));return s.exists()?s.data():null},async saveProfile(nickname){const u=auth.currentUser;if(!u)throw Error("Not authenticated");await setDoc(doc(db,"users",u.uid),{nickname,updatedAt:serverTimestamp()},{merge:true})}};
await auth.authStateReady();
window.NineAuthUser=auth.currentUser;
window.dispatchEvent(new Event("nine-firebase-ready"));
