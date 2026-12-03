import type { FirebaseWebConfig } from '../types/battle';

export const STATIC_FIREBASE_CONFIG: FirebaseWebConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY
    ? String(import.meta.env.VITE_FIREBASE_API_KEY)
    : 'AIzaSyB3CzIvxpAKARPNdnyBok8RjBsf8uIMy5g',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN
    ? String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN)
    : 'hoken-quiz-b4149.firebaseapp.com',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL
    ? String(import.meta.env.VITE_FIREBASE_DATABASE_URL)
    : 'https://hoken-quiz-b4149-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID
    ? String(import.meta.env.VITE_FIREBASE_PROJECT_ID)
    : 'hoken-quiz-b4149',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
    ? String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET)
    : 'hoken-quiz-b4149.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
    ? String(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID)
    : '14930041687',
  appId: import.meta.env.VITE_FIREBASE_APP_ID
    ? String(import.meta.env.VITE_FIREBASE_APP_ID)
    : '1:14930041687:web:4bc81939ebd51e6548bc12',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
    ? String(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID)
    : 'G-JL7NW7DR1C',
};
