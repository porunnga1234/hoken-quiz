export type ChapterId = 3 | 4;

export type UnitId =
  | 'adolescence'
  | 'marriage'
  | 'aging'
  | 'medical_system'
  | 'environment'
  | 'food_safety'
  | 'labor_health'
  | 'first_aid';

export interface UnitMeta {
  id: UnitId;
  chapter: ChapterId;
  title: string;
  subtitle: string;
}

export interface QuizQuestion {
  id: string;
  chapter: ChapterId;
  unit: UnitId;
  question: string;
  choices: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  keyTerm: string;
  termDefinition: string;
}

export interface QuestionStat {
  attempts: number;
  correct: number;
  bookmarked: boolean;
  lastAttemptAt?: number;
}

export interface UserProgressStore {
  statsByQuestion: Record<string, QuestionStat>;
  totalAnswered: number;
  totalCorrect: number;
  bestStreak: number;
  nickname: string;
}
