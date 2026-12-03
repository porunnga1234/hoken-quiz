import { useMemo, useState } from 'react';
import { Bookmark, Play, RotateCcw, Sparkles, Swords, Target } from 'lucide-react';
import { BattleView } from './components/BattleView';
import { FirebaseModal } from './components/FirebaseModal';
import { FlashcardView } from './components/FlashcardView';
import { Header, type AppTab } from './components/Header';
import { SoloQuizView } from './components/SoloQuizView';
import { DECK, DRILL_TAGS, QUESTIONS, UNITS } from './data/questions';
import { isFirebaseConfigured } from './services/firebaseService';
import {
  loadProgress,
  recordQuestionAnswer,
  toggleQuestionBookmark,
  updateNickname,
} from './services/progressService';
import type { QuizQuestion, UserProgressStore } from './types/quiz';

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function App() {
  const initialRoomParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').trim().toUpperCase();
  }, []);

  const [activeTab, setActiveTab] = useState<AppTab>(
    initialRoomParam ? 'battle' : 'home'
  );
  const [progress, setProgress] = useState<UserProgressStore>(() => loadProgress());
  const [firebaseReady, setFirebaseReady] = useState<boolean>(() =>
    isFirebaseConfigured()
  );
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);

  const [quizSession, setQuizSession] = useState<{
    title: string;
    questions: QuizQuestion[];
  } | null>(null);

  const handleRecordAnswer = (
    questionId: string,
    isCorrect: boolean,
    streak: number
  ) => {
    setProgress((prev) =>
      recordQuestionAnswer(prev, questionId, isCorrect, streak)
    );
  };

  const handleToggleBookmark = (questionId: string) => {
    setProgress((prev) => toggleQuestionBookmark(prev, questionId));
  };

  const handleNicknameChange = (name: string) => {
    setProgress((prev) => updateNickname(prev, name));
  };

  const startRandomQuiz = (count = 10, chapter?: 3 | 4) => {
    const pool = chapter
      ? QUESTIONS.filter((q) => q.chapterNum === chapter)
      : QUESTIONS;
    const picked = shuffleArray(pool).slice(0, Math.min(count, pool.length));
    const title = chapter
      ? `第${chapter}章 ランダム${picked.length}問`
      : `全範囲 ランダム${picked.length}問`;
    setQuizSession({ title, questions: picked });
  };

  const startUnitQuiz = (unitId: string) => {
    const unit = UNITS.find((u) => u.id === unitId);
    const pool = QUESTIONS.filter((q) => q.unitId === unitId);
    setQuizSession({
      title: unit ? unit.title : '単元テスト',
      questions: pool,
    });
  };

  const startDrillQuiz = (tag: string, label: string) => {
    const pool = QUESTIONS.filter((q) => q.tags.includes(tag));
    setQuizSession({
      title: label,
      questions: shuffleArray(pool),
    });
  };

  const startWeakQuiz = () => {
    const weak = QUESTIONS.filter((q) => {
      const st = progress.statsByQuestion[q.id];
      if (!st || st.attempts === 0) return true;
      return st.correct / st.attempts < 0.7 || st.bookmarked;
    });
    const picked = shuffleArray(weak).slice(0, Math.min(10, weak.length));
    setQuizSession({
      title: '苦手・未回答・保存問題の復習',
      questions: picked,
    });
  };

  const masteredCount = useMemo(() => {
    return QUESTIONS.filter((q) => {
      const st = progress.statsByQuestion[q.id];
      return st && st.correct > 0;
    }).length;
  }, [progress.statsByQuestion]);

  const accuracyPercent =
    progress.totalAnswered > 0
      ? Math.round((progress.totalCorrect / progress.totalAnswered) * 100)
      : 0;

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onChangeTab={(tab) => {
          setQuizSession(null);
          setActiveTab(tab);
        }}
        firebaseReady={firebaseReady}
        onOpenFirebaseModal={() => setShowFirebaseModal(true)}
      />

      <main className="main-container">
        {activeTab === 'home' && quizSession ? (
          <SoloQuizView
            title={quizSession.title}
            questions={quizSession.questions}
            progress={progress}
            onRecordAnswer={handleRecordAnswer}
            onToggleBookmark={handleToggleBookmark}
            onExit={() => setQuizSession(null)}
          />
        ) : activeTab === 'home' ? (
          <>
            <section className="hero-banner">
              <div style={{ maxWidth: 560 }}>
                <h1 className="hero-title">{DECK.title}</h1>
                <p className="hero-desc">{DECK.description}</p>
              </div>
              <div className="hero-actions">
                <button
                  type="button"
                  id="btn-start-random-10"
                  className="btn btn-primary"
                  onClick={() => startRandomQuiz(10)}
                >
                  <Sparkles size={17} />
                  <span>ランダム10問テスト</span>
                </button>
                <button
                  type="button"
                  id="btn-start-weak"
                  className="btn btn-outline"
                  onClick={startWeakQuiz}
                >
                  <RotateCcw size={16} />
                  <span>苦手・未回答を復習</span>
                </button>
                <button
                  type="button"
                  id="btn-go-battle"
                  className="btn btn-accent"
                  onClick={() => setActiveTab('battle')}
                >
                  <Swords size={16} />
                  <span>リアルタイム対戦</span>
                </button>
              </div>
            </section>

            <section className="stats-row" aria-label="学習データ">
              <div className="stat-card">
                <div className="stat-label">学習済み問題</div>
                <div className="stat-value">
                  {masteredCount} / {QUESTIONS.length}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">通算正答率</div>
                <div className="stat-value">{accuracyPercent}%</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">最高連続正解</div>
                <div className="stat-value">{progress.bestStreak}問</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">保存した問題</div>
                <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Bookmark size={18} color="var(--warning)" />
                  <span>
                    {
                      Object.values(progress.statsByQuestion).filter(
                        (s) => s.bookmarked
                      ).length
                    }
                  </span>
                </div>
              </div>
            </section>

            {/* 3大特訓メニュー */}
            <section style={{ marginBottom: '1.75rem' }}>
              <div className="section-header">
                <h2 className="section-title">
                  <Target size={18} color="var(--primary)" />
                  <span>3大テーマ別特訓</span>
                </h2>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                {DRILL_TAGS.map((drill) => {
                  const count = QUESTIONS.filter((q) =>
                    q.tags.includes(drill.tag)
                  ).length;
                  return (
                    <button
                      key={drill.tag}
                      type="button"
                      className="btn btn-outline"
                      onClick={() => startDrillQuiz(drill.tag, drill.label)}
                    >
                      <Play size={14} />
                      <span>
                        {drill.label}（{count}問）
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {[3, 4].map((chapterNum) => {
              const ch = chapterNum as 3 | 4;
              const chapterUnits = UNITS.filter((u) => u.chapterNum === ch);
              return (
                <section key={ch}>
                  <div className="section-header">
                    <h2 className="section-title">
                      <span className={`chapter-badge ${ch === 4 ? 'ch4' : ''}`}>
                        第{ch}章
                      </span>
                      <span>
                        {ch === 3
                          ? '生涯を通じる健康'
                          : '健康を支える環境づくり'}
                      </span>
                    </h2>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => startRandomQuiz(10, ch)}
                    >
                      <Play size={14} />
                      <span>第{ch}章 10問テスト</span>
                    </button>
                  </div>

                  <div className="unit-grid">
                    {chapterUnits.map((unit) => {
                      const unitQs = QUESTIONS.filter((q) => q.unitId === unit.id);
                      const cleared = unitQs.filter(
                        (q) => (progress.statsByQuestion[q.id]?.correct ?? 0) > 0
                      ).length;
                      const pct =
                        unitQs.length > 0
                          ? Math.round((cleared / unitQs.length) * 100)
                          : 0;

                      return (
                        <div key={unit.id} className="unit-card">
                          <div>
                            <h3 className="unit-title">{unit.title}</h3>
                            <p className="unit-sub">{unit.pages}</p>
                          </div>

                          <div>
                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                color: 'var(--text-subtle)',
                                marginBottom: '0.35rem',
                              }}
                            >
                              <span>
                                クリア {cleared} / {unitQs.length}問
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <div className="progress-bar-track" style={{ marginBottom: '0.85rem' }}>
                              <div
                                className="progress-bar-fill"
                                style={{
                                  width: `${pct}%`,
                                  background: ch === 4 ? 'var(--accent)' : 'var(--primary)',
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              style={{ width: '100%' }}
                              onClick={() => startUnitQuiz(unit.id)}
                            >
                              <Play size={14} />
                              <span>演習する（{unitQs.length}問）</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </>
        ) : activeTab === 'flashcards' ? (
          <FlashcardView
            progress={progress}
            onToggleBookmark={handleToggleBookmark}
          />
        ) : (
          <BattleView
            nickname={progress.nickname}
            onChangeNickname={handleNicknameChange}
            firebaseReady={firebaseReady}
            onOpenFirebaseModal={() => setShowFirebaseModal(true)}
            initialRoomCode={initialRoomParam}
          />
        )}
      </main>

      {showFirebaseModal && (
        <FirebaseModal
          onClose={() => setShowFirebaseModal(false)}
          onConfigUpdated={() => setFirebaseReady(isFirebaseConfigured())}
        />
      )}
    </div>
  );
}

export default App;
