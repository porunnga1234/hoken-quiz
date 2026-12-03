import type { ChapterId } from './quiz';

export type BattleScope = 'all' | 'ch3' | 'ch4';

export type RoomStatus = 'waiting' | 'playing' | 'finished';

export type QuestionPhase = 'answering' | 'review';

export interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  createdAt: number;
}

export interface BattlePlayer {
  uid: string;
  name: string;
  score: number;
  correctCount: number;
  /** Index of the last question answered (0-based), -1 if none */
  answeredUpTo: number;
  /** Answers keyed by question index as string ("0", "1", ...) */
  answers: Record<
    string,
    {
      choiceIndex: number;
      isCorrect: boolean;
      points: number;
      elapsedMs: number;
    }
  >;
  connectedAt: number;
}

export interface BattleRoom {
  roomCode: string;
  roomName: string;
  status: RoomStatus;
  questionPhase: QuestionPhase;
  isPublic: boolean;
  scope: BattleScope;
  maxPlayers: number;
  timeLimitSec: number;
  questionIds: string[];
  currentQuestionIndex: number;
  questionStartedAt: number;
  hostUid: string;
  guestUid: string | null;
  players: Record<string, BattlePlayer>;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  databaseURL?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

export interface BattleResultSummary {
  roomCode: string;
  isCpuMatch: boolean;
  scope: BattleScope | ChapterId;
  myScore: number;
  opponentScore: number;
  myName: string;
  opponentName: string;
  myCorrect: number;
  opponentCorrect: number;
  totalQuestions: number;
}
