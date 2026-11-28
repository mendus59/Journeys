import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

// Firebase web config is public by design (access is enforced by Auth + firestore.rules).
// Env vars (VITE_FIREBASE_*) override these defaults, e.g. for the local emulators.
const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyALQUBhL5zlgPaZLHLO5l8bt7vWZxbGeSs',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'journeys-28c1a.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'journeys-28c1a',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'journeys-28c1a.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '463871118072',
  appId: env.VITE_FIREBASE_APP_ID || '1:463871118072:web:56f807175dd4acc17ec90d',
}

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.authDomain)

const app = firebaseConfigured ? initializeApp(config) : null
export const auth = app ? getAuth(app) : (null as never)
export const db = app ? getFirestore(app) : (null as never)
export const googleProvider = new GoogleAuthProvider()

// `VITE_USE_EMULATORS=true npm run dev` (with `npm run emulators` running) for fully local development.
if (app && import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
