export type ChapterId = 3 | 4;

export type QuestionType =
  | 'single_choice'
  | 'true_false'
  | 'multi_blank'
  | 'matching'
  | 'short_answer';

export interface UnitMeta {
  id: string;
  chapter: string;
  chapterNum: ChapterId;
  title: string;
  pages: string;
}

export interface ReferenceTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface SingleChoiceOption {
  id: string;
  text: string;
  rationale?: string;
}

export interface BlankItem {
  index: number;
  answer: string;
  acceptableAnswers?: string[];
  choices: string[];
}

export interface MatchingPair {
  id: string;
  left: string;
  right: string;
}

export interface QuizQuestion {
  id: string;
  unitId: string;
  chapterNum: ChapterId;
  type: QuestionType;
  difficulty: string;
  speedBattle: boolean;
  tags: string[];
  prompt: string;
  explanation: string;
  sourceRef?: string;
  referenceTable?: ReferenceTable;

  // single_choice
  choices?: SingleChoiceOption[];
  correctChoiceId?: string;

  // true_false
  answer?: boolean | string;

  // short_answer
  acceptableAnswers?: string[];
  hint?: string;

  // multi_blank
  template?: string;
  blanks?: BlankItem[];

  // matching
  pairs?: MatchingPair[];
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
