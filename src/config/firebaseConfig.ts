import type { FirebaseWebConfig } from '../types/battle';

/**
 * 【任意】リポジトリに直接Firebase設定を埋め込みたい場合はここに記入してください。
 * アプリ画面右上の「Firebase設定」からブラウザ上で貼り付けて保存することも可能です。
 */
export const STATIC_FIREBASE_CONFIG: FirebaseWebConfig | null =
  import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID
    ? {
        apiKey: String(import.meta.env.VITE_FIREBASE_API_KEY),
        authDomain: String(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? ''),
        projectId: String(import.meta.env.VITE_FIREBASE_PROJECT_ID),
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
          ? String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET)
          : undefined,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
          ? String(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID)
          : undefined,
        appId: String(import.meta.env.VITE_FIREBASE_APP_ID ?? ''),
      }
    : null;
