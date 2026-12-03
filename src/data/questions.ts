import rawDataset from './health_questions_all.json';
import type { QuizQuestion, UnitMeta } from '../types/quiz';

interface RawDataset {
  schemaVersion: string;
  deck: {
    id: string;
    subject: string;
    title: string;
    description: string;
    createdAt: string;
  };
  units: Array<{
    id: string;
    chapter: string;
    title: string;
    pages: string;
  }>;
  questions: Array<Omit<QuizQuestion, 'chapterNum'>>;
}

const dataset = rawDataset as RawDataset;

export const DECK = dataset.deck;

export const UNITS: UnitMeta[] = dataset.units.map((u) => ({
  ...u,
  chapterNum: u.id.startsWith('ch3') ? 3 : 4,
}));

export const QUESTIONS: QuizQuestion[] = dataset.questions.map((q) => ({
  ...q,
  chapterNum: q.unitId.startsWith('ch3') ? 3 : 4,
}));

export const DRILL_TAGS = [
  { tag: '特訓:法律・制度', label: '法律・制度 特訓' },
  { tag: '特訓:対応・分類', label: '対応・分類 特訓' },
  { tag: '特訓:グラフ・統計', label: 'グラフ・統計 特訓' },
] as const;
