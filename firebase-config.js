// ============================================================
//  FIREBASE CONFIG — FILL THIS IN WITH YOUR OWN FIREBASE PROJECT
// ============================================================
//  1. Go to https://console.firebase.google.com
//  2. Create a project (or open an existing one)
//  3. Project settings (gear icon) -> General -> "Your apps"
//     -> Web app ( </> ) -> register the app
//  4. Copy the firebaseConfig values it shows into the fields below
//  5. In the Firebase console, also enable:
//       - Firestore Database  (Build -> Firestore Database -> Create)
//       - Authentication      (Build -> Authentication -> Email/Password ON)
//       - Create your own login user (Authentication -> Users -> Add user)
// ============================================================

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// The public address of this site, used to build the short links
// that go inside the QR codes and NFC cards.
// After deploying, set this to your real domain, e.g. "https://go.devstudio.space"
// Leave it empty ("") to use whatever domain the site is currently opened on.
const SITE_BASE_URL = "";
