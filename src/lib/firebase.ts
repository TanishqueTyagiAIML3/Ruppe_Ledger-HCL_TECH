import { initializeApp } from '@firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from '@firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let auth: Auth | null = null;
let googleAuthProvider: GoogleAuthProvider | null = null;

try {
  if (firebaseConfig && firebaseConfig.apiKey) {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    googleAuthProvider = new GoogleAuthProvider();
    googleAuthProvider.setCustomParameters({
      prompt: 'select_account',
    });
  }
} catch (error) {
  console.warn('Firebase Auth unavailable in offline/local mode; continuing with local INR ledger.', error);
  auth = null;
  googleAuthProvider = null;
}

export { auth, googleAuthProvider };
