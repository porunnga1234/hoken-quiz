/**
 * localStorage 永続化・習熟度ステータス・学習履歴・設定管理モジュール（Phase 2）
 * プレフィックス: hokenApp_v1_
 */

export const STORAGE_KEYS = {
  PROGRESS: "hokenApp_v1_progress",
  STATS: "hokenApp_v1_stats",
  SETTINGS: "hokenApp_v1_settings",
};

const VALID_STATUSES = new Set(["unanswered", "weak", "learning", "mastered"]);
const VALID_BLANK_MODES = new Set(["wordBank", "choices", "keyboard"]);

let progressCache = {};
let statsCache = createDefaultStats();
let settingsCache = createDefaultSettings();
let corruptionNotice = null;

export function createDefaultProgressEntry() {
  return {
    status: "unanswered",
    streak: 0,
    correctCount: 0,
    wrongCount: 0,
    bookmarked: false,
    memo: "",
    lastAnsweredAt: null,
    nextReviewAt: null,
  };
}

export function createDefaultStats() {
  return {
    totalAnswered: 0,
    studyDates: [],
    mockHistory: [],
  };
}

export function createDefaultSettings() {
  return {
    theme: "light",
    fontSize: "normal",
    sound: true,
    blankMode: "wordBank",
    shuffleChoices: true,
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

function toIsoDateOrNull(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/**
 * ローカルタイムゾーンで YYYY-MM-DD 文字列を生成する
 * @param {Date} [date]
 * @returns {string}
 */
export function formatLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

function sanitizeProgressMap(raw) {
  if (!isPlainObject(raw)) {
    return { valid: false, data: {} };
  }
  const clean = {};
  let hadInvalidEntry = false;

  for (const [questionId, entry] of Object.entries(raw)) {
    if (!questionId || !isPlainObject(entry)) {
      hadInvalidEntry = true;
      continue;
    }
    const status = VALID_STATUSES.has(entry.status) ? entry.status : "unanswered";
    clean[questionId] = {
      status,
      streak: toNonNegativeInt(entry.streak, 0),
      correctCount: toNonNegativeInt(entry.correctCount, 0),
      wrongCount: toNonNegativeInt(entry.wrongCount, 0),
      bookmarked: Boolean(entry.bookmarked),
      memo: typeof entry.memo === "string" ? entry.memo.slice(0, 300) : "",
      lastAnsweredAt: toIsoDateOrNull(entry.lastAnsweredAt),
      nextReviewAt: toIsoDateOrNull(entry.nextReviewAt),
    };
  }

  return { valid: !hadInvalidEntry, data: clean };
}

function sanitizeStats(raw) {
  if (!isPlainObject(raw)) {
    return { valid: false, data: createDefaultStats() };
  }

  const rawDates = Array.isArray(raw.studyDates) ? raw.studyDates : [];
  const validDates = [
    ...new Set(
      rawDates.filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
    ),
  ].sort();

  const mockHistory = Array.isArray(raw.mockHistory)
    ? raw.mockHistory.filter((item) => isPlainObject(item))
    : [];

  const valid =
    (raw.studyDates === undefined || Array.isArray(raw.studyDates)) &&
    (raw.mockHistory === undefined || Array.isArray(raw.mockHistory));

  return {
    valid,
    data: {
      totalAnswered: toNonNegativeInt(raw.totalAnswered, 0),
      studyDates: validDates,
      mockHistory,
    },
  };
}

function sanitizeSettings(raw) {
  if (!isPlainObject(raw)) {
    return { valid: false, data: createDefaultSettings() };
  }
  const defaults = createDefaultSettings();
  const blankMode = VALID_BLANK_MODES.has(raw.blankMode) ? raw.blankMode : defaults.blankMode;
  return {
    valid: true,
    data: {
      theme: raw.theme === "dark" ? "dark" : "light",
      fontSize: raw.fontSize === "large" ? "large" : "normal",
      sound: typeof raw.sound === "boolean" ? raw.sound : defaults.sound,
      blankMode: blankMode === "choices" ? "wordBank" : blankMode,
      shuffleChoices:
        typeof raw.shuffleChoices === "boolean" ? raw.shuffleChoices : defaults.shuffleChoices,
    },
  };
}

function safeWriteJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function safeReadAndSanitize(key, fallbackFactory, sanitizer, corruptedKeys) {
  let raw = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return fallbackFactory();
  }

  if (raw === null) {
    return fallbackFactory();
  }

  try {
    const parsed = JSON.parse(raw);
    const { valid, data } = sanitizer(parsed);
    if (!valid) {
      corruptedKeys.push(key);
      safeWriteJson(key, data);
    }
    return data;
  } catch {
    corruptedKeys.push(key);
    const fallback = fallbackFactory();
    safeWriteJson(key, fallback);
    return fallback;
  }
}

/**
 * localStorage から全データを安全に読み込む（破損時は自動初期化して通知をセット）
 */
export function initStorage() {
  const corruptedKeys = [];

  progressCache = safeReadAndSanitize(
    STORAGE_KEYS.PROGRESS,
    () => ({}),
    sanitizeProgressMap,
    corruptedKeys
  );
  statsCache = safeReadAndSanitize(
    STORAGE_KEYS.STATS,
    createDefaultStats,
    sanitizeStats,
    corruptedKeys
  );
  settingsCache = safeReadAndSanitize(
    STORAGE_KEYS.SETTINGS,
    createDefaultSettings,
    sanitizeSettings,
    corruptedKeys
  );

  if (corruptedKeys.length > 0) {
    corruptionNotice =
      "保存データの一部が破損していたため、破損箇所を安全に初期化しました。学習はそのまま続けられます。";
  } else {
    corruptionNotice = null;
  }

  return {
    progress: progressCache,
    stats: statsCache,
    settings: settingsCache,
    notice: corruptionNotice,
  };
}

export function getStorageNotice() {
  return corruptionNotice;
}

export function dismissStorageNotice() {
  corruptionNotice = null;
}

export function getProgressMap() {
  return progressCache;
}

export function getQuestionProgress(questionId) {
  const existing = progressCache[questionId];
  if (!existing) {
    return createDefaultProgressEntry();
  }
  return { ...createDefaultProgressEntry(), ...existing };
}

export function getStats() {
  return statsCache;
}

export function getSettings() {
  return settingsCache;
}

export function updateSettings(partial) {
  settingsCache = {
    ...settingsCache,
    ...partial,
  };
  safeWriteJson(STORAGE_KEYS.SETTINGS, settingsCache);
  return settingsCache;
}

/**
 * 1問解答した結果を即時保存する（SPEC 4.2 習熟度遷移ルール準拠）
 * @param {string} questionId
 * @param {{ isCorrect: boolean, confidence?: "confident" | "unsure", now?: Date }} options
 */
export function recordQuestionAnswer(
  questionId,
  { isCorrect, confidence = "confident", now = new Date() }
) {
  const prev = getQuestionProgress(questionId);
  const prevStreak = prev.streak;
  const nowIso = now.toISOString();

  let nextStatus = "weak";
  let nextStreak = 0;
  let nextReviewIso = nowIso;

  if (isCorrect && confidence !== "unsure") {
    nextStreak = prevStreak + 1;
    if (nextStreak >= 2) {
      nextStatus = "mastered";
      nextReviewIso = addDays(now, 3).toISOString();
    } else {
      nextStatus = "learning";
      nextReviewIso = addDays(now, 1).toISOString();
    }
  } else {
    nextStatus = "weak";
    nextStreak = 0;
    nextReviewIso = nowIso;
  }

  const updated = {
    ...prev,
    status: nextStatus,
    streak: nextStreak,
    correctCount: prev.correctCount + (isCorrect ? 1 : 0),
    wrongCount: prev.wrongCount + (isCorrect ? 0 : 1),
    lastAnsweredAt: nowIso,
    nextReviewAt: nextReviewIso,
  };

  progressCache = {
    ...progressCache,
    [questionId]: updated,
  };
  safeWriteJson(STORAGE_KEYS.PROGRESS, progressCache);

  const todayKey = formatLocalDateKey(now);
  const nextStudyDates = statsCache.studyDates.includes(todayKey)
    ? statsCache.studyDates
    : [...statsCache.studyDates, todayKey].sort();

  statsCache = {
    ...statsCache,
    totalAnswered: statsCache.totalAnswered + 1,
    studyDates: nextStudyDates,
  };
  safeWriteJson(STORAGE_KEYS.STATS, statsCache);

  return { entry: updated, prevStreak };
}

/**
 * 正解後に「自信あり（○）／自信なし（△）」を切り替えたときのステータス再計算
 * （解答回数・正解回数は二重加算しない）
 * @param {string} questionId
 * @param {"confident" | "unsure"} confidence
 * @param {{ prevStreak?: number, now?: Date }} [options]
 */
export function updateAnswerConfidence(
  questionId,
  confidence,
  { prevStreak = 0, now = new Date() } = {}
) {
  const current = getQuestionProgress(questionId);
  const nowIso = now.toISOString();

  let nextStatus = "weak";
  let nextStreak = 0;
  let nextReviewIso = nowIso;

  if (confidence === "confident") {
    nextStreak = prevStreak + 1;
    if (nextStreak >= 2) {
      nextStatus = "mastered";
      nextReviewIso = addDays(now, 3).toISOString();
    } else {
      nextStatus = "learning";
      nextReviewIso = addDays(now, 1).toISOString();
    }
  }

  const updated = {
    ...current,
    status: nextStatus,
    streak: nextStreak,
    lastAnsweredAt: current.lastAnsweredAt || nowIso,
    nextReviewAt: nextReviewIso,
  };

  progressCache = {
    ...progressCache,
    [questionId]: updated,
  };
  safeWriteJson(STORAGE_KEYS.PROGRESS, progressCache);
  return updated;
}

/**
 * ブックマークをトグルして保存する
 * @param {string} questionId
 */
export function toggleQuestionBookmark(questionId) {
  const current = getQuestionProgress(questionId);
  const updated = {
    ...current,
    bookmarked: !current.bookmarked,
  };
  progressCache = {
    ...progressCache,
    [questionId]: updated,
  };
  safeWriteJson(STORAGE_KEYS.PROGRESS, progressCache);
  return updated;
}

/**
 * 自分用メモを保存する
 * @param {string} questionId
 * @param {string} memoText
 */
export function saveQuestionMemo(questionId, memoText) {
  const current = getQuestionProgress(questionId);
  const updated = {
    ...current,
    memo: String(memoText ?? "").slice(0, 300),
  };
  progressCache = {
    ...progressCache,
    [questionId]: updated,
  };
  safeWriteJson(STORAGE_KEYS.PROGRESS, progressCache);
  return updated;
}

/**
 * 連続学習日数（ストリーク）を算出する
 * @param {string[]} studyDates
 * @param {Date} [now]
 * @returns {number}
 */
export function calculateStudyStreak(studyDates, now = new Date()) {
  if (!Array.isArray(studyDates) || studyDates.length === 0) return 0;
  const dateSet = new Set(studyDates);
  const todayKey = formatLocalDateKey(now);
  const yesterday = addDays(now, -1);
  const yesterdayKey = formatLocalDateKey(yesterday);

  let cursor = null;
  if (dateSet.has(todayKey)) {
    cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (dateSet.has(yesterdayKey)) {
    cursor = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate());
  } else {
    return 0;
  }

  let streak = 0;
  while (dateSet.has(formatLocalDateKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/**
 * 模擬テストの受験履歴を hokenApp_v1_stats.mockHistory に保存する
 * @param {{ score: number, total: number, timeSec: number, scope?: string, limitSec?: number, rank?: string, timedOut?: boolean, now?: Date }} entry
 */
export function recordMockHistory({
  score,
  total,
  timeSec,
  scope = "all",
  limitSec = 900,
  rank = "C",
  timedOut = false,
  now = new Date(),
}) {
  const nowIso = now.toISOString();
  const todayKey = formatLocalDateKey(now);
  const nextStudyDates = statsCache.studyDates.includes(todayKey)
    ? statsCache.studyDates
    : [...statsCache.studyDates, todayKey].sort();

  const record = {
    date: nowIso,
    score: toNonNegativeInt(score, 0),
    total: toNonNegativeInt(total, 0),
    timeSec: toNonNegativeInt(timeSec, 0),
    scope: typeof scope === "string" ? scope : "all",
    limitSec: toNonNegativeInt(limitSec, 900),
    rank: typeof rank === "string" ? rank : "C",
    timedOut: Boolean(timedOut),
  };

  const nextHistory = [record, ...(statsCache.mockHistory || [])].slice(0, 50);

  statsCache = {
    ...statsCache,
    studyDates: nextStudyDates,
    mockHistory: nextHistory,
  };
  safeWriteJson(STORAGE_KEYS.STATS, statsCache);
  return record;
}

