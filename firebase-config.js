// ============================================================
//  FIREBASE CONFIG — QR Link Manager (Dev Studio)
//  Project: qr-link-manager-c5d68
//  Connected 7 Dec 2026. Firestore + Email/Password Auth are
//  enabled in the Firebase console; security rules are in
//  firestore.rules (already published).
//  One step remains: create the dashboard login user in
//  Firebase console -> Authentication -> Users -> Add user.
// ============================================================

const firebaseConfig = {
  apiKey: "AIzaSyAlfDCkx9e1enZvsUTgFUQq_JC1kuuLv0M",
  authDomain: "qr-link-manager-c5d68.firebaseapp.com",
  projectId: "qr-link-manager-c5d68",
  storageBucket: "qr-link-manager-c5d68.firebasestorage.app",
  messagingSenderId: "579792246287",
  appId: "1:579792246287:web:9fb37105b289e3444ff57a"
};

// The public address of this site, used to build the short links
// that go inside the QR codes and NFC cards.
const SITE_BASE_URL = "https://qr-link-manager-five.vercel.app";
