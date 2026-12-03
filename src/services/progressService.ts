import type { QuestionStat, UserProgressStore } from '../types/quiz';

const STORAGE_KEY = 'hoken_quiz_progress_v1';

export function createInitialProgress(): UserProgressStore {
  return {
    statsByQuestion: {},
    totalAnswered: 0,
    totalCorrect: 0,
    bestStreak: 0,
    nickname: 'プレイヤー',
  };
}

export function loadProgress(): UserProgressStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProgress();
    const parsed = JSON.parse(raw) as Partial<UserProgressStore>;
    return {
      statsByQuestion: parsed.statsByQuestion ?? {},
      totalAnswered: parsed.totalAnswered ?? 0,
      totalCorrect: parsed.totalCorrect ?? 0,
      bestStreak: parsed.bestStreak ?? 0,
      nickname: parsed.nickname || 'プレイヤー',
    };
  } catch {
    return createInitialProgress();
  }
}

export function saveProgress(store: UserProgressStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.error('Failed to save progress:', err);
  }
}

export function recordQuestionAnswer(
  store: UserProgressStore,
  questionId: string,
  isCorrect: boolean,
  currentStreak: number
): UserProgressStore {
  const prev: QuestionStat = store.statsByQuestion[questionId] ?? {
    attempts: 0,
    correct: 0,
    bookmarked: false,
  };

  const next: UserProgressStore = {
    ...store,
    totalAnswered: store.totalAnswered + 1,
    totalCorrect: store.totalCorrect + (isCorrect ? 1 : 0),
    bestStreak: Math.max(store.bestStreak, currentStreak),
    statsByQuestion: {
      ...store.statsByQuestion,
      [questionId]: {
        ...prev,
        attempts: prev.attempts + 1,
        correct: prev.correct + (isCorrect ? 1 : 0),
        lastAttemptAt: Date.now(),
      },
    },
  };
  saveProgress(next);
  return next;
}

export function toggleQuestionBookmark(
  store: UserProgressStore,
  questionId: string
): UserProgressStore {
  const prev: QuestionStat = store.statsByQuestion[questionId] ?? {
    attempts: 0,
    correct: 0,
    bookmarked: false,
  };
  const next: UserProgressStore = {
    ...store,
    statsByQuestion: {
      ...store.statsByQuestion,
      [questionId]: {
        ...prev,
        bookmarked: !prev.bookmarked,
      },
    },
  };
  saveProgress(next);
  return next;
}

export function updateNickname(
  store: UserProgressStore,
  nickname: string
): UserProgressStore {
  const cleaned = nickname.trim().slice(0, 16) || 'プレイヤー';
  const next: UserProgressStore = {
    ...store,
    nickname: cleaned,
  };
  saveProgress(next);
  return next;
}
