import { getApps, initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { STATIC_FIREBASE_CONFIG } from '../config/firebaseConfig';
import type { BattleRoom, BattleScope, FirebaseWebConfig, RoomStatus } from '../types/battle';

const FB_CONFIG_STORAGE_KEY = 'hoken_quiz_firebase_config_v1';
const CLIENT_UID_STORAGE_KEY = 'hoken_quiz_client_uid_v1';

let appInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;

export function getOrCreateClientUid(): string {
  try {
    const existing = localStorage.getItem(CLIENT_UID_STORAGE_KEY);
    if (existing) return existing;
    const generated = `player_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem(CLIENT_UID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `player_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * Parses either strict JSON or a JS snippet copied from Firebase Console:
 * e.g. `const firebaseConfig = { apiKey: "...", projectId: "...", ... };`
 */
export function parseFirebaseConfigInput(raw: string): FirebaseWebConfig {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('設定内容が空です。');
  }

  // Extract object literal between first { and last }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('有効な { ... } 形式のオブジェクトが見つかりません。');
  }

  const objSlice = trimmed.slice(firstBrace, lastBrace + 1);

  // Convert JS object keys / single quotes / trailing commas into valid JSON
  const jsonNormalized = objSlice
    .replace(/\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
    .replace(/'([^']*)'/g, '"$1"')
    .replace(/,\s*([}\]])/g, '$1');

  let parsed: Partial<FirebaseWebConfig>;
  try {
    parsed = JSON.parse(jsonNormalized) as Partial<FirebaseWebConfig>;
  } catch {
    throw new Error('設定の解析に失敗しました。Firebase ConsoleのfirebaseConfigをそのまま貼り付けてください。');
  }

  if (!parsed.apiKey || !parsed.projectId) {
    throw new Error('apiKey と projectId は必須です。');
  }

  return {
    apiKey: String(parsed.apiKey),
    authDomain: String(parsed.authDomain ?? `${parsed.projectId}.firebaseapp.com`),
    projectId: String(parsed.projectId),
    storageBucket: parsed.storageBucket ? String(parsed.storageBucket) : undefined,
    messagingSenderId: parsed.messagingSenderId ? String(parsed.messagingSenderId) : undefined,
    appId: String(parsed.appId ?? ''),
  };
}

export function getSavedFirebaseConfig(): FirebaseWebConfig | null {
  if (STATIC_FIREBASE_CONFIG) return STATIC_FIREBASE_CONFIG;
  try {
    const raw = localStorage.getItem(FB_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
    if (!parsed.apiKey || !parsed.projectId) return null;
    return parsed as FirebaseWebConfig;
  } catch {
    return null;
  }
}

export async function saveFirebaseConfig(config: FirebaseWebConfig): Promise<void> {
  localStorage.setItem(FB_CONFIG_STORAGE_KEY, JSON.stringify(config));
  await resetFirebaseInstances();
}

export async function clearFirebaseConfig(): Promise<void> {
  localStorage.removeItem(FB_CONFIG_STORAGE_KEY);
  await resetFirebaseInstances();
}

async function resetFirebaseInstances(): Promise<void> {
  firestoreInstance = null;
  if (appInstance) {
    try {
      await deleteApp(appInstance);
    } catch {
      // ignore
    }
    appInstance = null;
  }
  const existing = getApps();
  for (const app of existing) {
    try {
      await deleteApp(app);
    } catch {
      // ignore
    }
  }
}

export function isFirebaseConfigured(): boolean {
  return getSavedFirebaseConfig() !== null;
}

function ensureFirestore(): Firestore {
  if (firestoreInstance) return firestoreInstance;
  const config = getSavedFirebaseConfig();
  if (!config) {
    throw new Error('Firebaseが未設定です。「Firebase設定」から接続情報を登録してください。');
  }
  const existing = getApps();
  appInstance = existing.length > 0 ? existing[0] : initializeApp(config);
  firestoreInstance = getFirestore(appInstance);
  return firestoreInstance;
}

export async function resolvePlayerUid(): Promise<string> {
  const config = getSavedFirebaseConfig();
  if (!config) return getOrCreateClientUid();
  ensureFirestore();
  try {
    if (appInstance) {
      const auth = getAuth(appInstance);
      if (auth.currentUser) return auth.currentUser.uid;
      const cred = await signInAnonymously(auth);
      return cred.user.uid;
    }
  } catch {
    // Anonymous auth might not be enabled in Firebase Console; fallback to stable local UID
  }
  return getOrCreateClientUid();
}

export async function testFirebaseConnection(): Promise<{ ok: boolean; projectId: string; message: string }> {
  const config = getSavedFirebaseConfig();
  if (!config) {
    return { ok: false, projectId: '', message: 'Firebase設定が保存されていません。' };
  }
  try {
    const db = ensureFirestore();
    const uid = await resolvePlayerUid();
    const healthRef = doc(db, 'battle_healthcheck', uid);
    await setDoc(healthRef, { checkedAt: Date.now() }, { merge: true });
    await getDoc(healthRef);
    return {
      ok: true,
      projectId: config.projectId,
      message: `Firestore (${config.projectId}) への読み書き接続に成功しました！`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      projectId: config.projectId,
      message: `接続エラー: ${msg}`,
    };
  }
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createBattleRoom(params: {
  scope: BattleScope;
  questionIds: string[];
  playerName: string;
}): Promise<{ roomCode: string; uid: string }> {
  const db = ensureFirestore();
  const uid = await resolvePlayerUid();

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateRoomCode();
    const roomRef = doc(db, 'battle_rooms', roomCode);
    const snap = await getDoc(roomRef);
    if (snap.exists()) continue;

    const now = Date.now();
    const room: BattleRoom = {
      roomCode,
      status: 'waiting',
      scope: params.scope,
      questionIds: params.questionIds,
      currentQuestionIndex: 0,
      questionStartedAt: now,
      hostUid: uid,
      guestUid: null,
      players: {
        [uid]: {
          uid,
          name: params.playerName.trim() || 'ホスト',
          score: 0,
          correctCount: 0,
          answeredUpTo: -1,
          answers: {},
          connectedAt: now,
        },
      },
      createdAt: now,
      updatedAt: now,
    };

    await setDoc(roomRef, room);
    return { roomCode, uid };
  }

  throw new Error('ルームコードの作成に失敗しました。もう一度お試しください。');
}

export async function joinBattleRoom(params: {
  roomCode: string;
  playerName: string;
}): Promise<{ roomCode: string; uid: string }> {
  const db = ensureFirestore();
  const uid = await resolvePlayerUid();
  const normalizedCode = params.roomCode.trim().toUpperCase();
  if (!normalizedCode) {
    throw new Error('ルームコードを入力してください。');
  }

  const roomRef = doc(db, 'battle_rooms', normalizedCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) {
      throw new Error(`ルーム「${normalizedCode}」が見つかりません。`);
    }
    const room = snap.data() as BattleRoom;

    if (room.players[uid]) {
      // Re-joining same room
      return;
    }

    if (room.status !== 'waiting' || room.guestUid) {
      throw new Error('このルームはすでに対戦中または満員です。');
    }

    const now = Date.now();
    const updatedPlayers = {
      ...room.players,
      [uid]: {
        uid,
        name: params.playerName.trim() || 'チャレンジャー',
        score: 0,
        correctCount: 0,
        answeredUpTo: -1,
        answers: {},
        connectedAt: now,
      },
    };

    tx.update(roomRef, {
      guestUid: uid,
      status: 'playing',
      currentQuestionIndex: 0,
      questionStartedAt: now,
      players: updatedPlayers,
      updatedAt: now,
    });
  });

  return { roomCode: normalizedCode, uid };
}

export function subscribeBattleRoom(
  roomCode: string,
  onUpdate: (room: BattleRoom | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const db = ensureFirestore();
  const roomRef = doc(db, 'battle_rooms', roomCode);
  return onSnapshot(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(snap.data() as BattleRoom);
    },
    (err) => {
      onError(err);
    }
  );
}

export async function submitBattleAnswer(params: {
  roomCode: string;
  uid: string;
  questionIndex: number;
  choiceIndex: number;
  isCorrect: boolean;
  points: number;
  elapsedMs: number;
}): Promise<void> {
  const db = ensureFirestore();
  const roomRef = doc(db, 'battle_rooms', params.roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as BattleRoom;
    if (room.status !== 'playing') return;

    const me = room.players[params.uid];
    if (!me) return;

    const qKey = String(params.questionIndex);
    if (me.answers[qKey]) {
      // Already answered this question
      return;
    }

    const updatedMe = {
      ...me,
      score: me.score + params.points,
      correctCount: me.correctCount + (params.isCorrect ? 1 : 0),
      answeredUpTo: Math.max(me.answeredUpTo, params.questionIndex),
      answers: {
        ...me.answers,
        [qKey]: {
          choiceIndex: params.choiceIndex,
          isCorrect: params.isCorrect,
          points: params.points,
          elapsedMs: params.elapsedMs,
        },
      },
    };

    const updatedPlayers = {
      ...room.players,
      [params.uid]: updatedMe,
    };

    const playerList = Object.values(updatedPlayers);
    const allAnsweredCurrent =
      playerList.length >= 2 &&
      playerList.every((p) => Boolean(p.answers[qKey]));

    const now = Date.now();
    let nextStatus: RoomStatus = room.status;
    let nextIndex = room.currentQuestionIndex;
    let nextStartedAt = room.questionStartedAt;

    if (allAnsweredCurrent && room.currentQuestionIndex === params.questionIndex) {
      if (params.questionIndex + 1 >= room.questionIds.length) {
        nextStatus = 'finished';
      } else {
        nextIndex = params.questionIndex + 1;
        nextStartedAt = now;
      }
    }

    tx.update(roomRef, {
      players: updatedPlayers,
      status: nextStatus,
      currentQuestionIndex: nextIndex,
      questionStartedAt: nextStartedAt,
      updatedAt: now,
    });
  });
}

export async function forceAdvanceBattleQuestion(params: {
  roomCode: string;
  questionIndex: number;
}): Promise<void> {
  const db = ensureFirestore();
  const roomRef = doc(db, 'battle_rooms', params.roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as BattleRoom;
    if (room.status !== 'playing') return;
    if (room.currentQuestionIndex !== params.questionIndex) return;

    const now = Date.now();
    const isLast = params.questionIndex + 1 >= room.questionIds.length;
    tx.update(roomRef, {
      status: isLast ? 'finished' : 'playing',
      currentQuestionIndex: isLast ? params.questionIndex : params.questionIndex + 1,
      questionStartedAt: now,
      updatedAt: now,
    });
  });
}
