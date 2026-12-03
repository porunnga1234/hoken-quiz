import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { UNITS } from '../data/questions';
import type { QuizQuestion, UserProgressStore } from '../types/quiz';

interface SoloQuizViewProps {
  title: string;
  questions: QuizQuestion[];
  progress: UserProgressStore;
  onRecordAnswer: (questionId: string, isCorrect: boolean, streak: number) => void;
  onToggleBookmark: (questionId: string) => void;
  onExit: () => void;
}

interface ShuffledQuestion {
  original: QuizQuestion;
  choices: string[];
  correctIndex: number;
}

function shuffleChoices(q: QuizQuestion): ShuffledQuestion {
  const indexed = q.choices.map((text, idx) => ({
    text,
    isCorrect: idx === q.answerIndex,
  }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  return {
    original: q,
    choices: indexed.map((item) => item.text),
    correctIndex: indexed.findIndex((item) => item.isCorrect),
  };
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

export function SoloQuizView({
  title,
  questions,
  progress,
  onRecordAnswer,
  onToggleBookmark,
  onExit,
}: SoloQuizViewProps) {
  const [seed, setSeed] = useState(0);
  const shuffledList = useMemo(
    () => questions.map((q) => shuffleChoices(q)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, seed]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);

  if (shuffledList.length === 0) {
    return (
      <div className="quiz-container">
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <p style={{ margin: '0 0 1rem', fontWeight: 700 }}>
            該当する問題がありません。
          </p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            ホームに戻る
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    const accuracy = Math.round((correctCount / shuffledList.length) * 100);
    const missedQuestions = questions.filter((q) => missedIds.includes(q.id));
    return (
      <div className="quiz-container">
        <div className="card" style={{ padding: '2rem 1.5rem' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: accuracy >= 80 ? 'var(--success-soft)' : 'var(--primary-soft)',
                color: accuracy >= 80 ? 'var(--success)' : 'var(--primary-text)',
                display: 'inline-grid',
                placeItems: 'center',
                marginBottom: '0.75rem',
              }}
            >
              <Trophy size={28} />
            </div>
            <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.4rem', fontWeight: 800 }}>
              演習完了！
            </h2>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.92rem' }}>
              {title}
            </p>
          </div>

          <div className="stats-row" style={{ marginBottom: '1.5rem' }}>
            <div className="stat-card">
              <div className="stat-label">正答数</div>
              <div className="stat-value">
                {correctCount} / {shuffledList.length}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">正答率</div>
              <div className="stat-value">{accuracy}%</div>
            </div>
          </div>

          {missedQuestions.length > 0 && (
            <div style={{ marginBottom: '1.5rem' }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 800, margin: '0 0 0.6rem' }}>
                間違えた問題の復習（{missedQuestions.length}問）
              </h3>
              <div style={{ display: 'grid', gap: '0.65rem' }}>
                {missedQuestions.map((q) => (
                  <div
                    key={q.id}
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-subtle)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: '0.25rem' }}>
                      {q.question}
                    </div>
                    <div style={{ color: 'var(--success)', fontWeight: 700 }}>
                      正解: {q.choices[q.answerIndex]}
                    </div>
                    <div style={{ color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      {q.explanation}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setCurrentIdx(0);
                setSelectedChoice(null);
                setStreak(0);
                setCorrectCount(0);
                setMissedIds([]);
                setFinished(false);
                setSeed((s) => s + 1);
              }}
            >
              <RotateCcw size={16} />
              <span>もう一度挑戦</span>
            </button>
            <button type="button" className="btn btn-outline" onClick={onExit}>
              <ArrowLeft size={16} />
              <span>ホームへ戻る</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const current = shuffledList[currentIdx];
  const q = current.original;
  const unitMeta = UNITS.find((u) => u.id === q.unit);
  const isBookmarked = progress.statsByQuestion[q.id]?.bookmarked ?? false;
  const hasAnswered = selectedChoice !== null;
  const isCorrect = selectedChoice === current.correctIndex;

  const handleSelect = (idx: number) => {
    if (hasAnswered) return;
    setSelectedChoice(idx);
    const ok = idx === current.correctIndex;
    const nextStreak = ok ? streak + 1 : 0;
    setStreak(nextStreak);
    if (ok) {
      setCorrectCount((c) => c + 1);
    } else {
      setMissedIds((prev) => [...prev, q.id]);
    }
    onRecordAnswer(q.id, ok, nextStreak);
  };

  const handleNext = () => {
    if (currentIdx + 1 >= shuffledList.length) {
      setFinished(true);
    } else {
      setCurrentIdx((i) => i + 1);
      setSelectedChoice(null);
    }
  };

  return (
    <div className="quiz-container">
      <div className="quiz-topbar">
        <button type="button" className="btn btn-outline btn-sm" onClick={onExit}>
          <ArrowLeft size={15} />
          <span>終了</span>
        </button>
        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-muted)' }}>
          {title}（{currentIdx + 1} / {shuffledList.length}）
        </div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--warning)' }}>
          {streak > 1 ? `${streak}連続正解！` : ''}
        </div>
      </div>

      <div className="progress-bar-track" style={{ marginBottom: '1rem' }}>
        <div
          className="progress-bar-fill"
          style={{
            width: `${((currentIdx + (hasAnswered ? 1 : 0)) / shuffledList.length) * 100}%`,
          }}
        />
      </div>

      <div className="quiz-question-card">
        <div className="quiz-meta">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className={`chapter-badge ${q.chapter === 4 ? 'ch4' : ''}`}>
              第{q.chapter}章
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-subtle)' }}>
              {unitMeta?.title}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onToggleBookmark(q.id)}
            aria-label="ブックマーク"
            style={{
              borderColor: isBookmarked ? 'var(--warning)' : undefined,
              color: isBookmarked ? 'var(--warning)' : undefined,
            }}
          >
            <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? '保存済' : '保存'}</span>
          </button>
        </div>

        <h2 className="quiz-q-text">{q.question}</h2>

        <div className="choices-list">
          {current.choices.map((choiceText, idx) => {
            let className = 'choice-btn';
            if (hasAnswered) {
              if (idx === current.correctIndex) className += ' correct';
              else if (idx === selectedChoice) className += ' wrong';
            }
            return (
              <button
                key={idx}
                type="button"
                className={className}
                disabled={hasAnswered}
                onClick={() => handleSelect(idx)}
              >
                <span className="choice-label">{CHOICE_LABELS[idx]}</span>
                <span>{choiceText}</span>
              </button>
            );
          })}
        </div>

        {hasAnswered && (
          <div className={`explanation-box ${isCorrect ? '' : 'is-wrong'}`}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontWeight: 800,
                marginBottom: '0.35rem',
                color: isCorrect ? 'var(--success)' : 'var(--danger)',
              }}
            >
              {isCorrect ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span>{isCorrect ? '正解！' : '不正解…'}</span>
            </div>
            <p style={{ margin: '0 0 0.65rem', fontSize: '0.9rem' }}>{q.explanation}</p>
            <div
              style={{
                fontSize: '0.82rem',
                padding: '0.5rem 0.7rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
              }}
            >
              <strong>重要語句：{q.keyTerm}</strong> — {q.termDefinition}
            </div>
            <div style={{ marginTop: '0.9rem', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary" onClick={handleNext}>
                <span>
                  {currentIdx + 1 >= shuffledList.length ? '結果を見る' : '次の問題へ'}
                </span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
