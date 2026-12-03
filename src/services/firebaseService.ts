import { getApps, initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  get,
  getDatabase,
  limitToLast,
  onDisconnect,
  onValue,
  push,
  query,
  ref,
  remove,
  runTransaction,
  set,
  type Database,
} from 'firebase/database';
import { STATIC_FIREBASE_CONFIG } from '../config/firebaseConfig';
import type {
  BattlePlayer,
  BattleRoom,
  BattleScope,
  ChatMessage,
  FirebaseWebConfig,
  QuestionPhase,
  RoomStatus,
} from '../types/battle';

const FB_CONFIG_STORAGE_KEY = 'hoken_quiz_firebase_config_v1';
const CLIENT_UID_STORAGE_KEY = 'hoken_quiz_client_uid_v1';

let appInstance: FirebaseApp | null = null;
let dbInstance: Database | null = null;

function withTimeout<T>(promise: Promise<T>, ms = 8000, label = 'Firebase通信'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label}がタイムアウトしました。ネットワーク接続またはRealtime DatabaseのURL・ルールを確認してください。`));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function formatFirebaseError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.toLowerCase().includes('permission_denied') || msg.toLowerCase().includes('permission denied')) {
    return new Error(
      'Firebase Realtime Database の権限が拒否されました。Firebase Console → Realtime Database →「ルール」で ".read": true, ".write": true に変更して「公開」を押してください。'
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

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

export function parseFirebaseConfigInput(raw: string): FirebaseWebConfig {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('設定内容が空です。');
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('有効な { ... } 形式のオブジェクトが見つかりません。');
  }

  const objSlice = trimmed.slice(firstBrace, lastBrace + 1);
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
    databaseURL: parsed.databaseURL
      ? String(parsed.databaseURL)
      : `https://${parsed.projectId}-default-rtdb.firebaseio.com`,
    projectId: String(parsed.projectId),
    storageBucket: parsed.storageBucket ? String(parsed.storageBucket) : undefined,
    messagingSenderId: parsed.messagingSenderId ? String(parsed.messagingSenderId) : undefined,
    appId: String(parsed.appId ?? ''),
    measurementId: parsed.measurementId ? String(parsed.measurementId) : undefined,
  };
}

export function getSavedFirebaseConfig(): FirebaseWebConfig | null {
  try {
    const raw = localStorage.getItem(FB_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
      if (parsed.apiKey && parsed.projectId) {
        return {
          ...(parsed as FirebaseWebConfig),
          databaseURL:
            parsed.databaseURL ??
            `https://${parsed.projectId}-default-rtdb.firebaseio.com`,
        };
      }
    }
  } catch {
    // fallback to static config
  }
  return STATIC_FIREBASE_CONFIG ?? null;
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
  dbInstance = null;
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

function ensureDatabase(): Database {
  if (dbInstance) return dbInstance;
  const config = getSavedFirebaseConfig();
  if (!config) {
    throw new Error('Firebaseが未設定です。「Firebase設定」から接続情報を登録してください。');
  }
  const existing = getApps();
  appInstance = existing.length > 0 ? existing[0] : initializeApp(config);
  dbInstance = getDatabase(appInstance, config.databaseURL);
  return dbInstance;
}

export async function resolvePlayerUid(): Promise<string> {
  const config = getSavedFirebaseConfig();
  if (!config) return getOrCreateClientUid();
  ensureDatabase();
  try {
    if (appInstance) {
      const auth = getAuth(appInstance);
      if (auth.currentUser) return auth.currentUser.uid;
      const cred = await signInAnonymously(auth);
      return cred.user.uid;
    }
  } catch {
    // Anonymous auth might not be enabled; fallback to stable local UID
  }
  return getOrCreateClientUid();
}

function normalizeRoom(raw: unknown): BattleRoom | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<BattleRoom>;
  const rawPlayers = (r.players ?? {}) as Record<string, Partial<BattlePlayer>>;
  const players: Record<string, BattlePlayer> = {};
  for (const [uid, p] of Object.entries(rawPlayers)) {
    players[uid] = {
      uid: p.uid ?? uid,
      name: p.name ?? 'プレイヤー',
      score: p.score ?? 0,
      correctCount: p.correctCount ?? 0,
      answeredUpTo: p.answeredUpTo ?? -1,
      answers: p.answers ?? {},
      connectedAt: p.connectedAt ?? Date.now(),
    };
  }
  return {
    roomCode: r.roomCode ?? '',
    roomName: r.roomName ?? '',
    status: r.status ?? 'waiting',
    questionPhase: r.questionPhase === 'review' ? 'review' : 'answering',
    isPublic: r.isPublic !== false,
    scope: r.scope ?? 'all',
    maxPlayers: typeof r.maxPlayers === 'number' && r.maxPlayers >= 2 ? r.maxPlayers : 8,
    timeLimitSec: typeof r.timeLimitSec === 'number' && r.timeLimitSec >= 5 ? r.timeLimitSec : 15,
    questionIds: Array.isArray(r.questionIds) ? r.questionIds : [],
    currentQuestionIndex: r.currentQuestionIndex ?? 0,
    questionStartedAt: r.questionStartedAt ?? Date.now(),
    hostUid: r.hostUid ?? '',
    guestUid: r.guestUid ?? null,
    players,
    messages: [],
    createdAt: r.createdAt ?? Date.now(),
    updatedAt: r.updatedAt ?? Date.now(),
  };
}

export async function testFirebaseConnection(): Promise<{
  ok: boolean;
  projectId: string;
  message: string;
}> {
  const config = getSavedFirebaseConfig();
  if (!config) {
    return { ok: false, projectId: '', message: 'Firebase設定が保存されていません。' };
  }
  try {
    const db = ensureDatabase();
    const uid = await resolvePlayerUid();
    const healthRef = ref(db, `battle_healthcheck/${uid}`);
    await set(healthRef, { checkedAt: Date.now() });
    await get(healthRef);
    return {
      ok: true,
      projectId: config.projectId,
      message: `Realtime Database (${config.projectId}) への読み書き接続に成功しました！`,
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
  isPublic?: boolean;
  roomName?: string;
  timeLimitSec?: number;
  maxPlayers?: number;
}): Promise<{ roomCode: string; uid: string }> {
  const db = ensureDatabase();
  const uid = await withTimeout(resolvePlayerUid(), 6000, '認証');

  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      const roomCode = generateRoomCode();
      const roomRef = ref(db, `battle_rooms/${roomCode}`);
      const snap = await withTimeout(get(roomRef), 8000, 'ルーム確認');
      if (snap.exists()) continue;

      const now = Date.now();
      const hostName = params.playerName.trim() || 'ホスト';
      const roomName = (params.roomName ?? '').trim().slice(0, 24) || `${hostName}の部屋`;
      const timeLimitSec = params.timeLimitSec && params.timeLimitSec >= 5 ? params.timeLimitSec : 15;
      const maxPlayers = params.maxPlayers && params.maxPlayers >= 2 ? params.maxPlayers : 8;

      const room: BattleRoom = {
        roomCode,
        roomName,
        status: 'waiting',
        questionPhase: 'answering',
        isPublic: params.isPublic !== false,
        scope: params.scope,
        maxPlayers,
        timeLimitSec,
        questionIds: params.questionIds,
        currentQuestionIndex: 0,
        questionStartedAt: now,
        hostUid: uid,
        guestUid: null,
        players: {
          [uid]: {
            uid,
            name: hostName,
            score: 0,
            correctCount: 0,
            answeredUpTo: -1,
            answers: {},
            connectedAt: now,
          },
        },
        messages: [],
        createdAt: now,
        updatedAt: now,
      };

      await withTimeout(set(roomRef, room), 8000, 'ルーム作成');
      // Auto-remove waiting room if host closes tab or disconnects
      void onDisconnect(roomRef).remove();
      return { roomCode, uid };
    }
  } catch (err) {
    throw formatFirebaseError(err);
  }

  throw new Error('ルームコードの作成に失敗しました。もう一度お試しください。');
}

export async function deleteBattleRoom(roomCode: string): Promise<void> {
  if (!roomCode || roomCode === 'CPU-SIM') return;
  try {
    const db = ensureDatabase();
    const roomRef = ref(db, `battle_rooms/${roomCode}`);
    await onDisconnect(roomRef).cancel().catch(() => {});
    await remove(roomRef);
    await remove(ref(db, `battle_rooms/__chat__/${roomCode}`)).catch(() => {});
  } catch {
    // ignore cleanup errors
  }
}

export async function leaveBattleRoomAsGuest(roomCode: string, uid: string): Promise<void> {
  if (!roomCode || roomCode === 'CPU-SIM' || !uid) return;
  try {
    const db = ensureDatabase();
    const playerRef = ref(db, `battle_rooms/${roomCode}/players/${uid}`);
    await onDisconnect(playerRef).cancel().catch(() => {});
    await remove(playerRef);
  } catch {
    // ignore
  }
}

export async function cancelRoomOnDisconnect(roomCode: string, uid?: string): Promise<void> {
  if (!roomCode || roomCode === 'CPU-SIM') return;
  try {
    const db = ensureDatabase();
    await onDisconnect(ref(db, `battle_rooms/${roomCode}`)).cancel().catch(() => {});
    if (uid) {
      await onDisconnect(ref(db, `battle_rooms/${roomCode}/players/${uid}`)).cancel().catch(() => {});
    }
  } catch {
    // ignore
  }
}

export async function startBattleRoom(params: {
  roomCode: string;
  hostUid: string;
}): Promise<void> {
  const db = ensureDatabase();
  const roomRef = ref(db, `battle_rooms/${params.roomCode}`);

  let startError: string | null = null;
  try {
    await withTimeout(
      runTransaction(roomRef, (currentRaw) => {
        const room = normalizeRoom(currentRaw);
        if (!room) {
          startError = 'ルームが見つかりません。';
          return currentRaw;
        }
        if (room.hostUid !== params.hostUid) {
          startError = 'ホストのみ対戦を開始できます。';
          return currentRaw;
        }
        if (room.status !== 'waiting') {
          return currentRaw;
        }
        const now = Date.now();
        return {
          ...room,
          status: 'playing' as RoomStatus,
          currentQuestionIndex: 0,
          questionStartedAt: now,
          updatedAt: now,
        };
      }),
      8000,
      '対戦開始'
    );
  } catch (err) {
    throw formatFirebaseError(err);
  }

  if (startError) {
    throw new Error(startError);
  }
}

export async function joinBattleRoom(params: {
  roomCode: string;
  playerName: string;
}): Promise<{ roomCode: string; uid: string }> {
  const db = ensureDatabase();
  const uid = await withTimeout(resolvePlayerUid(), 6000, '認証');
  const normalizedCode = params.roomCode.trim().toUpperCase();
  if (!normalizedCode) {
    throw new Error('ルームコードを入力してください。');
  }

  const roomRef = ref(db, `battle_rooms/${normalizedCode}`);
  const existingSnap = await withTimeout(get(roomRef), 8000, 'ルーム確認');
  if (!existingSnap.exists()) {
    throw new Error(`ルーム「${normalizedCode}」が見つかりません。`);
  }

  let joinError: string | null = null;
  try {
    await withTimeout(
      runTransaction(roomRef, (currentRaw) => {
        const room = normalizeRoom(currentRaw);
        if (!room) {
          joinError = `ルーム「${normalizedCode}」が見つかりません。`;
          return currentRaw;
        }
        if (room.players[uid]) {
          return room;
        }
        if (room.status !== 'waiting') {
          joinError = 'このルームはすでに対戦が開始されています。';
          return currentRaw;
        }
        const currentCount = Object.keys(room.players).length;
        if (currentCount >= room.maxPlayers) {
          joinError = `このルームは満員（${room.maxPlayers}人）です。`;
          return currentRaw;
        }
        const now = Date.now();
        return {
          ...room,
          updatedAt: now,
          players: {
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
          },
        };
      }),
      8000,
      'ルーム参加'
    );
  } catch (err) {
    throw formatFirebaseError(err);
  }

  if (joinError) {
    throw new Error(joinError);
  }

  // Auto-remove guest from waiting room if they disconnect before start
  const playerRef = ref(db, `battle_rooms/${normalizedCode}/players/${uid}`);
  void onDisconnect(playerRef).remove();

  return { roomCode: normalizedCode, uid };
}

export function subscribeBattleRoom(
  roomCode: string,
  onUpdate: (room: BattleRoom | null) => void,
  onError: (err: Error) => void
): () => void {
  const db = ensureDatabase();
  const roomRef = ref(db, `battle_rooms/${roomCode}`);
  return onValue(
    roomRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(normalizeRoom(snap.val()));
    },
    (err) => {
      onError(err);
    }
  );
}

export function subscribePublicRooms(
  onUpdate: (rooms: BattleRoom[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = ensureDatabase();
  const roomsQuery = query(ref(db, 'battle_rooms'), limitToLast(40));
  return onValue(
    roomsQuery,
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const rawMap = snap.val() as Record<string, unknown>;
      const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
      const list: BattleRoom[] = [];
      for (const [key, val] of Object.entries(rawMap)) {
        if (key.startsWith('__')) continue;
        const r = normalizeRoom(val);
        if (
          r &&
          r.roomCode &&
          r.status === 'waiting' &&
          r.isPublic !== false &&
          Object.keys(r.players).length < r.maxPlayers &&
          r.createdAt > twoHoursAgo
        ) {
          list.push(r);
        }
      }
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      onError?.(formatFirebaseError(err));
    }
  );
}

function parseChatSnapshot(raw: unknown): ChatMessage[] {
  if (!raw || typeof raw !== 'object') return [];
  const entries = Object.entries(raw as Record<string, Partial<ChatMessage>>);
  const msgs: ChatMessage[] = [];
  for (const [id, m] of entries) {
    if (!m || typeof m.text !== 'string') continue;
    msgs.push({
      id,
      uid: m.uid ?? '',
      name: m.name ?? 'プレイヤー',
      text: m.text,
      createdAt: m.createdAt ?? 0,
    });
  }
  msgs.sort((a, b) => a.createdAt - b.createdAt);
  return msgs;
}

export function subscribeChatChannel(
  channelPath: string,
  onUpdate: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = ensureDatabase();
  const chatQuery = query(ref(db, channelPath), limitToLast(40));
  return onValue(
    chatQuery,
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      onUpdate(parseChatSnapshot(snap.val()));
    },
    (err) => {
      onError?.(formatFirebaseError(err));
    }
  );
}

export async function sendChatMessage(params: {
  channelPath: string;
  name: string;
  text: string;
}): Promise<void> {
  const cleaned = params.text.trim().slice(0, 120);
  if (!cleaned) return;
  const db = ensureDatabase();
  const uid = await withTimeout(resolvePlayerUid(), 5000, '認証');
  const listRef = ref(db, params.channelPath);
  const newMsgRef = push(listRef);
  try {
    await withTimeout(
      set(newMsgRef, {
        uid,
        name: params.name.trim().slice(0, 16) || 'プレイヤー',
        text: cleaned,
        createdAt: Date.now(),
      }),
      6000,
      'チャット送信'
    );
  } catch (err) {
    throw formatFirebaseError(err);
  }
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
  const db = ensureDatabase();
  const roomRef = ref(db, `battle_rooms/${params.roomCode}`);

  await runTransaction(roomRef, (currentRaw) => {
    const room = normalizeRoom(currentRaw);
    if (!room || room.status !== 'playing') return currentRaw;

    const me = room.players[params.uid];
    if (!me) return currentRaw;

    const qKey = String(params.questionIndex);
    if (me.answers[qKey]) return currentRaw;

    const updatedMe: BattlePlayer = {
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

    const updatedPlayers: Record<string, BattlePlayer> = {
      ...room.players,
      [params.uid]: updatedMe,
    };

    const playerList = Object.values(updatedPlayers);
    const allAnsweredCurrent =
      playerList.length >= 2 &&
      playerList.every((p) => Boolean(p.answers[qKey]));

    const now = Date.now();
    let nextPhase: QuestionPhase = room.questionPhase;

    if (allAnsweredCurrent && room.currentQuestionIndex === params.questionIndex) {
      nextPhase = 'review';
    }

    return {
      ...room,
      players: updatedPlayers,
      questionPhase: nextPhase,
      updatedAt: now,
    };
  });
}

export async function forceAdvanceBattleQuestion(params: {
  roomCode: string;
  questionIndex: number;
}): Promise<void> {
  const db = ensureDatabase();
  const roomRef = ref(db, `battle_rooms/${params.roomCode}`);

  await runTransaction(roomRef, (currentRaw) => {
    const room = normalizeRoom(currentRaw);
    if (!room || room.status !== 'playing') return currentRaw;
    if (room.currentQuestionIndex !== params.questionIndex) return currentRaw;
    if (room.questionPhase !== 'answering') return currentRaw;

    return {
      ...room,
      questionPhase: 'review' as QuestionPhase,
      updatedAt: Date.now(),
    };
  });
}

export async function advanceFromReview(params: {
  roomCode: string;
  hostUid: string;
  questionIndex: number;
}): Promise<void> {
  const db = ensureDatabase();
  const roomRef = ref(db, `battle_rooms/${params.roomCode}`);

  await runTransaction(roomRef, (currentRaw) => {
    const room = normalizeRoom(currentRaw);
    if (!room || room.status !== 'playing') return currentRaw;
    if (room.hostUid !== params.hostUid) return currentRaw;
    if (room.currentQuestionIndex !== params.questionIndex) return currentRaw;

    const now = Date.now();
    const isLast = params.questionIndex + 1 >= room.questionIds.length;
    return {
      ...room,
      status: (isLast ? 'finished' : 'playing') as RoomStatus,
      questionPhase: 'answering' as QuestionPhase,
      currentQuestionIndex: isLast ? params.questionIndex : params.questionIndex + 1,
      questionStartedAt: now,
      updatedAt: now,
    };
  });
}
