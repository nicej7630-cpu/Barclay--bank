// ITRACE BANK FINANCIAL — shared data layer (Firebase)
// Every page uses these functions instead of localStorage.
// ═══════════════════════════════════════════════════════════════
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, updateDoc, deleteDoc, collection, collectionGroup,
  getDocs, addDoc, setDoc, query, where, orderBy, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ── 1. FIREBASE CONFIG ──────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyAEpYhNaKUIlS8lI18fDzvH2ls3QBI5NSU",
  authDomain: "trace-bank-2.firebaseapp.com",
  projectId: "trace-bank-2",
  storageBucket: "trace-bank-2.firebasestorage.app",
  messagingSenderId: "298361279013",
  appId: "1:298361279013:web:0a30ad1a3d35a980e8a5cc",
  measurementId: "G-E8RZ6PMSY9"
};

export const PROJECT_ID = firebaseConfig.projectId;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// A second app instance lets the admin create customer logins
// without being signed out of the admin account.
const secondaryApp = initializeApp(firebaseConfig, "secondary");
const secondaryAuth = getAuth(secondaryApp);

// ── 2. CUSTOMER SIGN-IN ─────────────────────────────────────────
// Customers type an account number and password. Behind the scenes the
// account number becomes an email-style login.
const ACCOUNT_DOMAIN = "accounts.itracebank.org";
export const emailFor = acc => acc.toLowerCase() + "@" + ACCOUNT_DOMAIN;

export async function customerSignIn(acc, password){
  await signInWithEmailAndPassword(auth, emailFor(acc), password);
  const c = await getCustomer(acc);
  if(!c){
    await signOut(auth);
    throw new Error("ACCOUNT_NOT_FOUND");
  }
  if(c.status === "Frozen") throw new Error("FROZEN");
  return c;
}
export const customerSignOut = () => signOut(auth);

// ── 2b. ACCOUNT CREATION ────────────────────────────────────────
// Customer signs up themselves. Balance starts at $0.00; the admin
// credits the opening deposit after checking it.
export async function registerCustomer(acc, password, profile){
  await createUserWithEmailAndPassword(auth, emailFor(acc), password);
  await setDoc(doc(db, "customers", acc), {
    ...profile,
    accNum: acc,
    balance: "$0.00",
    status: "Active",
    createdAt: serverTimestamp()
  });
}

// Admin creates a login for an approved or generated customer.
// The admin stays signed in; the new login is created on the second app.
export async function createCustomerLogin(acc, password){
  const cred = await createUserWithEmailAndPassword(secondaryAuth, emailFor(acc), password);
  await signOut(secondaryAuth);
  return cred.user.uid;
}

// ── 3. CUSTOMER DATA ────────────────────────────────────────────
export async function getCustomer(acc){
  const snap = await getDoc(doc(db, "customers", acc));
  return snap.exists() ? { acc, ...snap.data() } : null;
}

export async function listCustomers(){
  const snap = await getDocs(collection(db, "customers"));
  return snap.docs.map(d => ({ acc: d.id, ...d.data() }));
}

export async function saveCustomer(acc, data){
  await setDoc(doc(db, "customers", acc), data);
}

export async function addRequest(acc, data){
  await addDoc(collection(db, "customers", acc, "requests"),
    { ...data, createdAt: serverTimestamp() });
}

export async function setBalance(acc, balance){
  await updateDoc(doc(db, "customers", acc), { balance });
}

export async function setPhoto(acc, photo){
  await updateDoc(doc(db, "customers", acc), { photo });
}

export async function setCustomerCard(acc, card){
  await updateDoc(doc(db, "customers", acc), { card });
}

export async function setStatus(acc, status){
  await updateDoc(doc(db, "customers", acc), { status });
}

// ── 3b. DEMO CUSTOMERS (for testing only) ───────────────────────
export async function createDemoCustomer(c){
  // c = { acc, name, email, password, balance }
  await createCustomerLogin(c.acc, c.password);
  await setDoc(doc(db, "customers", c.acc), {
    name: c.name, email: c.email, accNum: c.acc,
    balance: c.balance, status: "Active", demo: true,
    createdAt: serverTimestamp()
  });
}

export async function listDemoCustomers(){
  const snap = await getDocs(query(collection(db, "customers"), where("demo", "==", true)));
  return snap.docs.map(d => ({ acc: d.id, ...d.data() }));
}

// Removes the database record only. The login stays until a Cloud Function
// is added, because the browser cannot delete other users' logins.
export async function removeDemoCustomer(acc){
  await deleteDoc(doc(db, "customers", acc));
}

// ── 4. TRANSACTIONS ─────────────────────────────────────────────
// tx.when (optional) is a Date, used to back-date an entry so it sorts correctly.
export async function addTransaction(acc, tx){
  const { when, ...rest } = tx;
  await addDoc(collection(db, "customers", acc, "transactions"),
    { ...rest, createdAt: when ? Timestamp.fromDate(when) : serverTimestamp() });
}

export async function deleteTransaction(acc, id){
  await deleteDoc(doc(db, "customers", acc, "transactions", id));
}

export async function listTransactions(acc){
  const q = query(collection(db, "customers", acc, "transactions"), orderBy("createdAt", "desc"));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function listAllTransactions(){
  const q = query(collectionGroup(db, "transactions"), orderBy("createdAt", "desc"));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, acc: d.ref.parent.parent.id, ...d.data() }));
}

export async function listRequests(acc){
  const snap = await getDocs(collection(db, "customers", acc, "requests"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function updateRequest(acc, id, data){
  await updateDoc(doc(db, "customers", acc, "requests", id), data);
}

export async function completeTransaction(acc, ref, status){
  const list = await listTransactions(acc);
  const hit = list.find(t => t.ref === ref);
  if(!hit) return false;
  await updateDoc(doc(db, "customers", acc, "transactions", hit.id), { status });
  return true;
}

export async function submitApplication(app){
  await addDoc(collection(db, "applications"), { ...app, createdAt: serverTimestamp() });
}

export async function listApplications(){
  const snap = await getDocs(collection(db, "applications"));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function updateApplication(id, data){
  await updateDoc(doc(db, "applications", id), data);
}

// ── 5. LOANS ────────────────────────────────────────────────────
export async function addLoan(acc, loan){
  await addDoc(collection(db, "customers", acc, "loans"),
    { ...loan, createdAt: serverTimestamp() });
}

export async function listAllLoans(){
  const q = query(collectionGroup(db, "loans"), orderBy("createdAt", "desc"));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, acc: d.ref.parent.parent.id, ...d.data() }));
}

// ── 5b. CUSTOMER MESSAGES ───────────────────────────────────────
// Admin writes a message to a customer; the customer's dashboard reads it.
export async function sendMessage(acc, { template, subject, body }){
  await addDoc(collection(db, "customers", acc, "messages"),
    { template, subject, body, read: false, createdAt: serverTimestamp() });
}

export async function listMessages(acc){
  const q = query(collection(db, "customers", acc, "messages"), orderBy("createdAt", "desc"));
  return (await getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() }));
}

export async function markMessageRead(acc, id){
  await updateDoc(doc(db, "customers", acc, "messages", id), { read: true });
}

// ── 6. ADMIN SIGN-IN ────────────────────────────────────────────
export const adminSignIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const adminSignOut = () => signOut(auth);
export const onAuthChange = cb => onAuthStateChanged(auth, cb);

// ── 7. NOT IN THIS FILE ─────────────────────────────────────────
// Deleting logins and resetting customer passwords need a Cloud Function,
// because only the server can change other users' accounts.
