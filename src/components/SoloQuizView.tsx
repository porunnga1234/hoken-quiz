import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { UNITS } from '../data/questions';
import type { QuizQuestion, ReferenceTable, UserProgressStore } from '../types/quiz';

interface SoloQuizViewProps {
  title: string;
  questions: QuizQuestion[];
  progress: UserProgressStore;
  onRecordAnswer: (questionId: string, isCorrect: boolean, streak: number) => void;
  onToggleBookmark: (questionId: string) => void;
  onExit: () => void;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

function shuffleList<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeAnswer(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, '')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (s) =>
      String.fromCharCode(s.charCodeAt(0) - 0xfee0)
    )
    .toLowerCase();
}

function ReferenceTableBox({ table }: { table: ReferenceTable }) {
  return (
    <div
      style={{
        marginBottom: '1.1rem',
        overflowX: 'auto',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--surface-subtle)',
        padding: '0.75rem',
      }}
    >
      <div
        style={{
          fontSize: '0.8rem',
          fontWeight: 700,
          color: 'var(--text-muted)',
          marginBottom: '0.45rem',
        }}
      >
        {table.caption}
      </div>
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: '0.8rem',
          background: 'var(--surface)',
        }}
      >
        <thead>
          <tr>
            {table.headers.map((h, i) => (
              <th
                key={i}
                style={{
                  border: '1px solid var(--border)',
                  padding: '0.35rem 0.5rem',
                  background: '#f8fafc',
                  textAlign: 'left',
                  fontWeight: 700,
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rIdx) => (
            <tr key={rIdx}>
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  style={{
                    border: '1px solid var(--border)',
                    padding: '0.35rem 0.5rem',
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TYPE_BADGE: Record<QuizQuestion['type'], string> = {
  single_choice: '4択',
  true_false: '○×判定',
  multi_blank: '空欄補充',
  matching: '組み合わせ',
  short_answer: '記述・用語',
};

export function SoloQuizView({
  title,
  questions,
  progress,
  onRecordAnswer,
  onToggleBookmark,
  onExit,
}: SoloQuizViewProps) {
  const [seed, setSeed] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);

  // Per-question answer states
  const [answered, setAnswered] = useState(false);
  const [isCorrectState, setIsCorrectState] = useState(false);

  // single_choice / true_false
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [selectedTf, setSelectedTf] = useState<boolean | null>(null);

  // short_answer
  const [shortInput, setShortInput] = useState('');
  const [showHint, setShowHint] = useState(false);

  // multi_blank
  const [blankSelections, setBlankSelections] = useState<Record<number, string>>({});

  // matching
  const [matchSelections, setMatchSelections] = useState<Record<string, string>>({});

  const current = questions[currentIdx];

  // Shuffled choices for current question
  const shuffledChoices = useMemo(() => {
    if (!current || current.type !== 'single_choice' || !current.choices) return [];
    return shuffleList(current.choices);
  }, [current, seed]);

  const shuffledBlankChoices = useMemo(() => {
    if (!current || current.type !== 'multi_blank' || !current.blanks) return {};
    const map: Record<number, string[]> = {};
    for (const b of current.blanks) {
      map[b.index] = shuffleList(b.choices);
    }
    return map;
  }, [current, seed]);

  const shuffledMatchRights = useMemo(() => {
    if (!current || current.type !== 'matching' || !current.pairs) return [];
    return shuffleList(current.pairs.map((p) => p.right));
  }, [current, seed]);

  useEffect(() => {
    setAnswered(false);
    setIsCorrectState(false);
    setSelectedChoiceId(null);
    setSelectedTf(null);
    setShortInput('');
    setShowHint(false);
    setBlankSelections({});
    setMatchSelections({});
  }, [currentIdx, seed]);

  if (questions.length === 0) {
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
    const accuracy = Math.round((correctCount / questions.length) * 100);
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
                {correctCount} / {questions.length}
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
                      {q.prompt}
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

  const unitMeta = UNITS.find((u) => u.id === current.unitId);
  const isBookmarked = progress.statsByQuestion[current.id]?.bookmarked ?? false;

  const finalizeAnswer = (ok: boolean) => {
    setAnswered(true);
    setIsCorrectState(ok);
    const nextStreak = ok ? streak + 1 : 0;
    setStreak(nextStreak);
    if (ok) {
      setCorrectCount((c) => c + 1);
    } else {
      setMissedIds((prev) => [...prev, current.id]);
    }
    onRecordAnswer(current.id, ok, nextStreak);
  };

  const handleSingleChoice = (choiceId: string) => {
    if (answered) return;
    setSelectedChoiceId(choiceId);
    finalizeAnswer(choiceId === current.correctChoiceId);
  };

  const handleTrueFalse = (val: boolean) => {
    if (answered) return;
    setSelectedTf(val);
    finalizeAnswer(val === Boolean(current.answer));
  };

  const handleShortAnswer = () => {
    if (answered || !shortInput.trim()) return;
    const norm = normalizeAnswer(shortInput);
    const accepted = [
      String(current.answer ?? ''),
      ...(current.acceptableAnswers ?? []),
    ].map(normalizeAnswer);
    finalizeAnswer(accepted.includes(norm));
  };

  const handleMultiBlank = () => {
    if (answered || !current.blanks) return;
    const allOk = current.blanks.every(
      (b) => blankSelections[b.index] === b.answer
    );
    finalizeAnswer(allOk);
  };

  const handleMatching = () => {
    if (answered || !current.pairs) return;
    const allOk = current.pairs.every(
      (p) => matchSelections[p.id] === p.right
    );
    finalizeAnswer(allOk);
  };

  const handleNext = () => {
    if (currentIdx + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrentIdx((i) => i + 1);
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
          {title}（{currentIdx + 1} / {questions.length}）
        </div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--warning)' }}>
          {streak > 1 ? `${streak}連続正解！` : ''}
        </div>
      </div>

      <div className="progress-bar-track" style={{ marginBottom: '1rem' }}>
        <div
          className="progress-bar-fill"
          style={{
            width: `${((currentIdx + (answered ? 1 : 0)) / questions.length) * 100}%`,
          }}
        />
      </div>

      <div className="quiz-question-card">
        <div className="quiz-meta">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <span className={`chapter-badge ${current.chapterNum === 4 ? 'ch4' : ''}`}>
              第{current.chapterNum}章
            </span>
            <span
              style={{
                fontSize: '0.73rem',
                fontWeight: 700,
                padding: '0.18rem 0.55rem',
                borderRadius: 'var(--radius-full)',
                background: 'var(--surface-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {TYPE_BADGE[current.type]}
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-subtle)' }}>
              {unitMeta?.title}
            </span>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onToggleBookmark(current.id)}
            style={{
              borderColor: isBookmarked ? 'var(--warning)' : undefined,
              color: isBookmarked ? 'var(--warning)' : undefined,
            }}
          >
            <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
            <span>{isBookmarked ? '保存済' : '保存'}</span>
          </button>
        </div>

        <h2 className="quiz-q-text">{current.prompt}</h2>

        {current.referenceTable && (
          <ReferenceTableBox table={current.referenceTable} />
        )}

        {/* 1. single_choice */}
        {current.type === 'single_choice' && (
          <div className="choices-list">
            {shuffledChoices.map((opt, idx) => {
              let className = 'choice-btn';
              if (answered) {
                if (opt.id === current.correctChoiceId) className += ' correct';
                else if (opt.id === selectedChoiceId) className += ' wrong';
              }
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={className}
                  disabled={answered}
                  onClick={() => handleSingleChoice(opt.id)}
                >
                  <span className="choice-label">{CHOICE_LABELS[idx]}</span>
                  <span>{opt.text}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 2. true_false */}
        {current.type === 'true_false' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {[
              { val: true, label: '○ 正しい' },
              { val: false, label: '× 誤り' },
            ].map((btn) => {
              let className = 'choice-btn';
              if (answered) {
                if (btn.val === Boolean(current.answer)) className += ' correct';
                else if (btn.val === selectedTf) className += ' wrong';
              }
              return (
                <button
                  key={String(btn.val)}
                  type="button"
                  className={className}
                  disabled={answered}
                  onClick={() => handleTrueFalse(btn.val)}
                  style={{ justifyContent: 'center', fontWeight: 700, fontSize: '1.05rem' }}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        )}

        {/* 3. short_answer */}
        {current.type === 'short_answer' && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                className="input-field"
                placeholder="答えを入力してください"
                value={shortInput}
                disabled={answered}
                onChange={(e) => setShortInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleShortAnswer();
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={answered || !shortInput.trim()}
                onClick={handleShortAnswer}
                style={{ flexShrink: 0 }}
              >
                回答
              </button>
            </div>
            {current.hint && !answered && (
              <div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowHint((h) => !h)}
                >
                  <HelpCircle size={14} />
                  <span>{showHint ? current.hint : 'ヒントを見る'}</span>
                </button>
              </div>
            )}
            {answered && (
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--success)' }}>
                正解：{String(current.answer)}
              </div>
            )}
          </div>
        )}

        {/* 4. multi_blank */}
        {current.type === 'multi_blank' && current.template && current.blanks && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div
              style={{
                lineHeight: 2.1,
                fontSize: '0.96rem',
                background: 'var(--surface-subtle)',
                padding: '1rem 1.1rem',
                borderRadius: 'var(--radius-md)',
              }}
            >
              {current.template.split(/(\{\{\d+\}\})/g).map((part, i) => {
                const match = part.match(/^\{\{(\d+)\}\}$/);
                if (!match) return <span key={i}>{part}</span>;
                const bIdx = Number(match[1]);
                const blankObj = current.blanks?.find((b) => b.index === bIdx);
                const opts = shuffledBlankChoices[bIdx] ?? blankObj?.choices ?? [];
                const val = blankSelections[bIdx] ?? '';
                const ok = answered && val === blankObj?.answer;
                const ng = answered && val !== blankObj?.answer;
                return (
                  <select
                    key={i}
                    disabled={answered}
                    value={val}
                    onChange={(e) =>
                      setBlankSelections((prev) => ({
                        ...prev,
                        [bIdx]: e.target.value,
                      }))
                    }
                    style={{
                      margin: '0 0.25rem',
                      padding: '0.2rem 0.45rem',
                      borderRadius: '6px',
                      border: `1.5px solid ${
                        ok ? 'var(--success)' : ng ? 'var(--danger)' : 'var(--primary)'
                      }`,
                      background: ok
                        ? 'var(--success-soft)'
                        : ng
                        ? 'var(--danger-soft)'
                        : '#fff',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                    }}
                  >
                    <option value="">（選択）</option>
                    {opts.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                );
              })}
            </div>

            {!answered ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={current.blanks.some((b) => !blankSelections[b.index])}
                onClick={handleMultiBlank}
              >
                回答を確定する
              </button>
            ) : (
              <div style={{ fontSize: '0.86rem', color: 'var(--success)', fontWeight: 700 }}>
                正解：{current.blanks.map((b) => `(${b.index + 1}) ${b.answer}`).join(' ／ ')}
              </div>
            )}
          </div>
        )}

        {/* 5. matching */}
        {current.type === 'matching' && current.pairs && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {current.pairs.map((pair) => {
              const selected = matchSelections[pair.id] ?? '';
              const ok = answered && selected === pair.right;
              const ng = answered && selected !== pair.right;
              return (
                <div
                  key={pair.id}
                  style={{
                    display: 'grid',
                    gap: '0.4rem',
                    padding: '0.75rem 0.9rem',
                    borderRadius: 'var(--radius-md)',
                    border: `1.5px solid ${
                      ok ? 'var(--success)' : ng ? 'var(--danger)' : 'var(--border)'
                    }`,
                    background: ok
                      ? 'var(--success-soft)'
                      : ng
                      ? 'var(--danger-soft)'
                      : 'var(--surface-subtle)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{pair.left}</div>
                  <select
                    className="input-field"
                    disabled={answered}
                    value={selected}
                    onChange={(e) =>
                      setMatchSelections((prev) => ({
                        ...prev,
                        [pair.id]: e.target.value,
                      }))
                    }
                  >
                    <option value="">── 対応する説明を選択 ──</option>
                    {shuffledMatchRights.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {ng && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 700 }}>
                      正解：{pair.right}
                    </div>
                  )}
                </div>
              );
            })}
            {!answered && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={current.pairs.some((p) => !matchSelections[p.id])}
                onClick={handleMatching}
              >
                組み合わせを確定する
              </button>
            )}
          </div>
        )}

        {answered && (
          <div className={`explanation-box ${isCorrectState ? '' : 'is-wrong'}`}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontWeight: 800,
                marginBottom: '0.35rem',
                color: isCorrectState ? 'var(--success)' : 'var(--danger)',
              }}
            >
              {isCorrectState ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span>{isCorrectState ? '正解！' : '不正解…'}</span>
            </div>
            <p style={{ margin: '0 0 0.5rem', fontSize: '0.9rem' }}>
              {current.explanation}
            </p>
            {current.sourceRef && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-subtle)' }}>
                出典：{current.sourceRef}
              </div>
            )}
            <div style={{ marginTop: '0.9rem', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary" onClick={handleNext}>
                <span>
                  {currentIdx + 1 >= questions.length ? '結果を見る' : '次の問題へ'}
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
