import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, RotateCw } from 'lucide-react';
import { QUESTIONS, UNITS } from '../data/questions';
import type { UserProgressStore } from '../types/quiz';

interface FlashcardViewProps {
  progress: UserProgressStore;
  onToggleBookmark: (questionId: string) => void;
}

export function FlashcardView({ progress, onToggleBookmark }: FlashcardViewProps) {
  const [filter, setFilter] = useState<'all' | 'ch3' | 'ch4' | 'bookmarked'>('all');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const cards = useMemo(() => {
    return QUESTIONS.filter((q) => {
      if (filter === 'ch3') return q.chapter === 3;
      if (filter === 'ch4') return q.chapter === 4;
      if (filter === 'bookmarked') return progress.statsByQuestion[q.id]?.bookmarked;
      return true;
    });
  }, [filter, progress.statsByQuestion]);

  const safeIdx = cards.length > 0 ? Math.min(index, cards.length - 1) : 0;
  const current = cards[safeIdx];

  const handleFilterChange = (next: 'all' | 'ch3' | 'ch4' | 'bookmarked') => {
    setFilter(next);
    setIndex(0);
    setFlipped(false);
  };

  return (
    <div className="flashcard-stage">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>
          重要語句 暗記カード
        </h2>
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {(
            [
              { id: 'all', label: '全範囲' },
              { id: 'ch3', label: '第3章' },
              { id: 'ch4', label: '第4章' },
              { id: 'bookmarked', label: '保存済' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`btn btn-sm ${filter === tab.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => handleFilterChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            表示できるカードがありません。クイズで「保存」した問題がここに表示されます。
          </p>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.65rem',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              fontWeight: 700,
            }}
          >
            <span>
              {safeIdx + 1} / {cards.length}（タップで裏返す）
            </span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onToggleBookmark(current.id)}
            >
              <Bookmark
                size={14}
                fill={
                  progress.statsByQuestion[current.id]?.bookmarked
                    ? 'currentColor'
                    : 'none'
                }
              />
              <span>
                {progress.statsByQuestion[current.id]?.bookmarked ? '保存済' : '保存'}
              </span>
            </button>
          </div>

          <div
            className="flashcard-box"
            role="button"
            tabIndex={0}
            onClick={() => setFlipped((f) => !f)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setFlipped((f) => !f);
              }
            }}
          >
            <div style={{ marginBottom: '0.85rem' }}>
              <span className={`chapter-badge ${current.chapter === 4 ? 'ch4' : ''}`}>
                第{current.chapter}章・
                {UNITS.find((u) => u.id === current.unit)?.title}
              </span>
            </div>

            {!flipped ? (
              <>
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: 'var(--text-subtle)',
                    marginBottom: '0.4rem',
                  }}
                >
                  重要語句
                </div>
                <div style={{ fontSize: '1.45rem', fontWeight: 800, lineHeight: 1.4 }}>
                  {current.keyTerm}
                </div>
                <div
                  style={{
                    marginTop: '1.25rem',
                    fontSize: '0.82rem',
                    color: 'var(--primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    fontWeight: 700,
                  }}
                >
                  <RotateCw size={14} />
                  <span>クリックして解説を見る</span>
                </div>
              </>
            ) : (
              <>
                <div
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: 'var(--primary)',
                    marginBottom: '0.4rem',
                  }}
                >
                  {current.keyTerm}
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.65 }}>
                  {current.termDefinition}
                </div>
              </>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: '1rem',
              gap: '0.75rem',
            }}
          >
            <button
              type="button"
              className="btn btn-outline"
              disabled={safeIdx === 0}
              onClick={() => {
                setIndex((i) => Math.max(0, i - 1));
                setFlipped(false);
              }}
            >
              <ArrowLeft size={16} />
              <span>前へ</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={safeIdx >= cards.length - 1}
              onClick={() => {
                setIndex((i) => Math.min(cards.length - 1, i + 1));
                setFlipped(false);
              }}
            >
              <span>次へ</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
