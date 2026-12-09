import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getAnalytics } from "firebase/analytics";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

// Non-essential Firebase Analytics is disabled by default unless explicitly enabled and approved.
let analytics = null;
if (
  typeof window !== "undefined" &&
  import.meta.env.VITE_ENABLE_FIREBASE_ANALYTICS === "true" &&
  firebaseConfig.measurementId
) {
  try {
    analytics = getAnalytics(app);
  } catch {
    analytics = null;
  }
}

export { app, auth, googleProvider, analytics };
