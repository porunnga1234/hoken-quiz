import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Copy,
  Crown,
  Flame,
  LogOut,
  PlusCircle,
  Swords,
  Users,
} from 'lucide-react';
import { QUESTIONS, UNITS } from '../data/questions';
import {
  createBattleRoom,
  forceAdvanceBattleQuestion,
  joinBattleRoom,
  subscribeBattleRoom,
  subscribePublicRooms,
  submitBattleAnswer,
} from '../services/firebaseService';
import type { BattlePlayer, BattleRoom, BattleScope } from '../types/battle';
import type { QuizQuestion } from '../types/quiz';

interface BattleViewProps {
  nickname: string;
  onChangeNickname: (name: string) => void;
  firebaseReady: boolean;
  onOpenFirebaseModal: () => void;
  initialRoomCode?: string;
}

const QUESTION_TIME_MS = 15000;
const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

function getBattleChoices(q: QuizQuestion): {
  choices: string[];
  correctIndex: number;
} {
  if (q.type === 'true_false') {
    return {
      choices: ['○ 正しい', '× 誤り'],
      correctIndex: q.answer ? 0 : 1,
    };
  }
  const opts = q.choices ?? [];
  return {
    choices: opts.map((o) => o.text),
    correctIndex: Math.max(
      0,
      opts.findIndex((o) => o.id === q.correctChoiceId)
    ),
  };
}

function pickBattleQuestions(scope: BattleScope, count = 8): string[] {
  const pool = QUESTIONS.filter((q) => {
    if (!q.speedBattle) return false;
    if (q.type !== 'single_choice' && q.type !== 'true_false') return false;
    if (scope === 'ch3') return q.chapterNum === 3;
    if (scope === 'ch4') return q.chapterNum === 4;
    return true;
  });
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length)).map((q) => q.id);
}

export function BattleView({
  nickname,
  onChangeNickname,
  firebaseReady,
  onOpenFirebaseModal,
  initialRoomCode = '',
}: BattleViewProps) {
  const [scope, setScope] = useState<BattleScope>('all');
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<'create' | 'join' | null>(null);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [myUid, setMyUid] = useState<string>('');
  const [room, setRoom] = useState<BattleRoom | null>(null);
  const [isCpuMatch, setIsCpuMatch] = useState(false);
  const [publicRooms, setPublicRooms] = useState<BattleRoom[]>([]);

  const [nowMs, setNowMs] = useState(Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const cpuTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeRoomCode || !firebaseReady) return;
    const unsub = subscribePublicRooms(
      (rooms) => setPublicRooms(rooms),
      () => {
        // Ignore transient lobby list errors; create/join will surface explicit errors
      }
    );
    return () => unsub();
  }, [activeRoomCode, firebaseReady]);

  useEffect(() => {
    if (!activeRoomCode || isCpuMatch) return;
    const unsub = subscribeBattleRoom(
      activeRoomCode,
      (updated) => {
        setRoom(updated);
      },
      (err) => {
        setErrorMsg(`通信エラー: ${err.message}`);
      }
    );
    return () => unsub();
  }, [activeRoomCode, isCpuMatch]);

  useEffect(() => {
    if (!room || room.status !== 'playing') return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [room?.status, room?.currentQuestionIndex]);

  useEffect(() => {
    if (!room || room.status !== 'playing') return;
    const elapsed = nowMs - room.questionStartedAt;
    if (elapsed < QUESTION_TIME_MS + 600) return;

    if (isCpuMatch) {
      const isLast = room.currentQuestionIndex + 1 >= room.questionIds.length;
      setRoom((prev) => {
        if (!prev || prev.currentQuestionIndex !== room.currentQuestionIndex) return prev;
        return {
          ...prev,
          status: isLast ? 'finished' : 'playing',
          currentQuestionIndex: isLast
            ? prev.currentQuestionIndex
            : prev.currentQuestionIndex + 1,
          questionStartedAt: Date.now(),
        };
      });
    } else if (room.hostUid === myUid && activeRoomCode) {
      void forceAdvanceBattleQuestion({
        roomCode: activeRoomCode,
        questionIndex: room.currentQuestionIndex,
      });
    }
  }, [nowMs, room, isCpuMatch, myUid, activeRoomCode]);

  useEffect(() => {
    if (!isCpuMatch || !room || room.status !== 'playing') return;
    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const cpuPlayer = room.players['cpu_bot'];
    if (!cpuPlayer || cpuPlayer.answers[qKey]) return;

    const qId = room.questionIds[qIdx];
    const qObj = QUESTIONS.find((q) => q.id === qId);
    if (!qObj) return;

    const { choices, correctIndex } = getBattleChoices(qObj);
    const delay = 2400 + Math.floor(Math.random() * 4200);
    cpuTimerRef.current = window.setTimeout(() => {
      const cpuCorrect = Math.random() < 0.72;
      const choiceIndex = cpuCorrect
        ? correctIndex
        : (correctIndex + 1) % choices.length;
      const remaining = Math.max(0, QUESTION_TIME_MS - delay);
      const pts = cpuCorrect ? 100 + Math.round((remaining / QUESTION_TIME_MS) * 50) : 0;

      setRoom((prev) => {
        if (!prev || prev.status !== 'playing' || prev.currentQuestionIndex !== qIdx) {
          return prev;
        }
        const prevCpu = prev.players['cpu_bot'];
        if (prevCpu.answers[qKey]) return prev;
        const nextCpu = {
          ...prevCpu,
          score: prevCpu.score + pts,
          correctCount: prevCpu.correctCount + (cpuCorrect ? 1 : 0),
          answeredUpTo: qIdx,
          answers: {
            ...prevCpu.answers,
            [qKey]: {
              choiceIndex,
              isCorrect: cpuCorrect,
              points: pts,
              elapsedMs: delay,
            },
          },
        };
        const nextPlayers: Record<string, BattlePlayer> = { ...prev.players, cpu_bot: nextCpu };
        const meDone = Boolean(nextPlayers[myUid]?.answers[qKey]);
        const isLast = qIdx + 1 >= prev.questionIds.length;
        return {
          ...prev,
          players: nextPlayers,
          status: meDone && isLast ? 'finished' : 'playing',
          currentQuestionIndex: meDone && !isLast ? qIdx + 1 : qIdx,
          questionStartedAt: meDone ? Date.now() : prev.questionStartedAt,
        };
      });
    }, delay);

    return () => {
      if (cpuTimerRef.current) {
        window.clearTimeout(cpuTimerRef.current);
      }
    };
  }, [isCpuMatch, room?.status, room?.currentQuestionIndex, myUid]);

  const questionMap = useMemo(() => {
    const map = new Map<string, QuizQuestion>();
    for (const q of QUESTIONS) map.set(q.id, q);
    return map;
  }, []);

  const handleCreateRoom = async () => {
    setErrorMsg(null);
    setLoadingAction('create');
    try {
      const qIds = pickBattleQuestions(scope, 8);
      const res = await createBattleRoom({
        scope,
        questionIds: qIds,
        playerName: nickname,
        isPublic,
      });
      setIsCpuMatch(false);
      setMyUid(res.uid);
      setActiveRoomCode(res.roomCode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingAction(null);
    }
  };

  const handleJoinRoom = async (targetCode?: string) => {
    setErrorMsg(null);
    setLoadingAction('join');
    try {
      const res = await joinBattleRoom({
        roomCode: targetCode ?? joinCode,
        playerName: nickname,
      });
      setIsCpuMatch(false);
      setMyUid(res.uid);
      setActiveRoomCode(res.roomCode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingAction(null);
    }
  };

  const handleStartCpuMatch = () => {
    setErrorMsg(null);
    const qIds = pickBattleQuestions(scope, 8);
    const uid = 'local_user';
    const now = Date.now();
    const cpuRoom: BattleRoom = {
      roomCode: 'CPU-SIM',
      status: 'playing',
      scope,
      questionIds: qIds,
      currentQuestionIndex: 0,
      questionStartedAt: now,
      hostUid: uid,
      guestUid: 'cpu_bot',
      players: {
        [uid]: {
          uid,
          name: nickname.trim() || 'あなた',
          score: 0,
          correctCount: 0,
          answeredUpTo: -1,
          answers: {},
          connectedAt: now,
        },
        cpu_bot: {
          uid: 'cpu_bot',
          name: '保健ロボ (CPU)',
          score: 0,
          correctCount: 0,
          answeredUpTo: -1,
          answers: {},
          connectedAt: now,
        },
      },
      createdAt: now,
      updatedAt: now,
    };
    setIsCpuMatch(true);
    setMyUid(uid);
    setActiveRoomCode('CPU-SIM');
    setRoom(cpuRoom);
  };

  const handleAnswer = async (choiceIndex: number) => {
    if (!room || room.status !== 'playing') return;
    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const me = room.players[myUid];
    if (!me || me.answers[qKey]) return;

    const qObj = questionMap.get(room.questionIds[qIdx]);
    if (!qObj) return;

    const { correctIndex } = getBattleChoices(qObj);
    const elapsedMs = Math.max(0, Date.now() - room.questionStartedAt);
    const remainingMs = Math.max(0, QUESTION_TIME_MS - elapsedMs);
    const isCorrect = choiceIndex === correctIndex;
    const points = isCorrect ? 100 + Math.round((remainingMs / QUESTION_TIME_MS) * 50) : 0;

    if (isCpuMatch) {
      setRoom((prev) => {
        if (!prev || prev.currentQuestionIndex !== qIdx) return prev;
        const prevMe = prev.players[myUid];
        if (!prevMe || prevMe.answers[qKey]) return prev;
        const nextMe = {
          ...prevMe,
          score: prevMe.score + points,
          correctCount: prevMe.correctCount + (isCorrect ? 1 : 0),
          answeredUpTo: qIdx,
          answers: {
            ...prevMe.answers,
            [qKey]: { choiceIndex, isCorrect, points, elapsedMs },
          },
        };
        const nextPlayers: Record<string, BattlePlayer> = { ...prev.players, [myUid]: nextMe };
        const cpuDone = Boolean(nextPlayers['cpu_bot']?.answers[qKey]);
        const isLast = qIdx + 1 >= prev.questionIds.length;
        return {
          ...prev,
          players: nextPlayers,
          status: cpuDone && isLast ? 'finished' : 'playing',
          currentQuestionIndex: cpuDone && !isLast ? qIdx + 1 : qIdx,
          questionStartedAt: cpuDone ? Date.now() : prev.questionStartedAt,
        };
      });
    } else if (activeRoomCode) {
      await submitBattleAnswer({
        roomCode: activeRoomCode,
        uid: myUid,
        questionIndex: qIdx,
        choiceIndex,
        isCorrect,
        points,
        elapsedMs,
      });
    }
  };

  const handleLeaveRoom = () => {
    setActiveRoomCode(null);
    setRoom(null);
    setIsCpuMatch(false);
    setErrorMsg(null);
  };

  const handleCopyInvite = async (code: string) => {
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  if (room && room.status === 'waiting') {
    return (
      <div className="quiz-container">
        <div className="card" style={{ textAlign: 'center', padding: '2.25rem 1.5rem' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--primary)' }}>
            対戦相手を待っています...
          </div>
          <h2 style={{ margin: '0.35rem 0 1rem', fontSize: '1.35rem', fontWeight: 800 }}>
            ルームコード
          </h2>
          <div className="room-code-display">{room.roomCode}</div>
          <p style={{ margin: '1rem 0 1.25rem', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            友だちにこの6桁のコード（または下の招待リンク）を共有してください。相手が参加すると自動で対戦が始まります。
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleCopyInvite(room.roomCode)}
            >
              <Copy size={16} />
              <span>{copiedCode ? '招待リンクをコピーしました！' : '招待リンクをコピー'}</span>
            </button>
            <button type="button" className="btn btn-outline" onClick={handleLeaveRoom}>
              <LogOut size={16} />
              <span>キャンセル</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (room) {
    const playerList = Object.values(room.players);
    const me = room.players[myUid] ?? playerList[0];
    const opponent = playerList.find((p) => p.uid !== me?.uid) ?? null;

    if (room.status === 'finished') {
      const myScore = me?.score ?? 0;
      const oppScore = opponent?.score ?? 0;
      const outcome =
        myScore > oppScore ? 'win' : myScore < oppScore ? 'lose' : 'draw';

      return (
        <div className="quiz-container">
          <div className="card" style={{ padding: '2rem 1.5rem', textAlign: 'center' }}>
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: '50%',
                margin: '0 auto 0.85rem',
                display: 'grid',
                placeItems: 'center',
                background:
                  outcome === 'win'
                    ? 'var(--warning-soft)'
                    : outcome === 'draw'
                    ? 'var(--primary-soft)'
                    : 'var(--surface-subtle)',
                color:
                  outcome === 'win'
                    ? 'var(--warning)'
                    : outcome === 'draw'
                    ? 'var(--primary)'
                    : 'var(--text-muted)',
              }}
            >
              <Crown size={30} />
            </div>

            <h2 style={{ margin: '0 0 0.3rem', fontSize: '1.6rem', fontWeight: 800 }}>
              {outcome === 'win'
                ? 'VICTORY! あなたの勝利！'
                : outcome === 'lose'
                ? 'DEFEAT... あと一歩！'
                : 'DRAW! 引き分け！'}
            </h2>
            <p style={{ margin: '0 0 1.4rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              全{room.questionIds.length}問のリアルタイムバトル結果
            </p>

            <div className="battle-scoreboard" style={{ textAlign: 'left', marginBottom: '1.5rem' }}>
              <div className="player-panel">
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{me?.name}</div>
                <div className="player-score">{myScore} pt</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
                  正解 {me?.correctCount ?? 0} / {room.questionIds.length}
                </div>
              </div>
              <div className="vs-badge">FINAL</div>
              <div className="player-panel right">
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                  {opponent?.name ?? '相手'}
                </div>
                <div className="player-score">{oppScore} pt</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
                  正解 {opponent?.correctCount ?? 0} / {room.questionIds.length}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              {isCpuMatch && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleStartCpuMatch}
                >
                  <Swords size={16} />
                  <span>もう一度CPUと対戦</span>
                </button>
              )}
              <button type="button" className="btn btn-outline" onClick={handleLeaveRoom}>
                <span>ロビーに戻る</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const qObj = questionMap.get(room.questionIds[qIdx]);
    const myAnswer = me?.answers[qKey];
    const oppAnswer = opponent?.answers[qKey];

    const elapsedMs = Math.max(0, nowMs - room.questionStartedAt);
    const remainingSec = Math.max(0, Math.ceil((QUESTION_TIME_MS - elapsedMs) / 1000));
    const timerPercent = Math.max(0, Math.min(100, ((QUESTION_TIME_MS - elapsedMs) / QUESTION_TIME_MS) * 100));

    const { choices, correctIndex } = qObj
      ? getBattleChoices(qObj)
      : { choices: [], correctIndex: 0 };

    return (
      <div className="quiz-container">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            第 {qIdx + 1} 問 / {room.questionIds.length} 問
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleLeaveRoom}>
            退出
          </button>
        </div>

        <div className="battle-scoreboard">
          <div className="player-panel">
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
              {me?.name}（あなた）
            </div>
            <div className="player-score">{me?.score ?? 0} pt</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-subtle)' }}>
              {myAnswer ? '回答済み ✓' : '回答中...'}
            </div>
          </div>

          <div className="vs-badge">{remainingSec}s</div>

          <div className="player-panel right">
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
              {opponent?.name ?? '相手'}
            </div>
            <div className="player-score">{opponent?.score ?? 0} pt</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-subtle)' }}>
              {oppAnswer ? '回答済み ✓' : '思考中...'}
            </div>
          </div>
        </div>

        <div className="progress-bar-track" style={{ marginBottom: '1rem' }}>
          <div
            className="progress-bar-fill"
            style={{
              width: `${timerPercent}%`,
              background: remainingSec <= 4 ? 'var(--danger)' : 'var(--accent)',
            }}
          />
        </div>

        {qObj && (
          <div className="quiz-question-card">
            <div className="quiz-meta">
              <span className={`chapter-badge ${qObj.chapterNum === 4 ? 'ch4' : ''}`}>
                第{qObj.chapterNum}章・{UNITS.find((u) => u.id === qObj.unitId)?.title}
              </span>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', fontWeight: 600 }}>
                スピードボーナス最大 +50pt
              </span>
            </div>

            <h2 className="quiz-q-text">{qObj.prompt}</h2>

            <div className="choices-list">
              {choices.map((choice, idx) => {
                let cls = 'choice-btn';
                if (myAnswer) {
                  if (idx === correctIndex) cls += ' correct';
                  else if (idx === myAnswer.choiceIndex) cls += ' wrong';
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    className={cls}
                    disabled={Boolean(myAnswer)}
                    onClick={() => handleAnswer(idx)}
                  >
                    <span className="choice-label">{CHOICE_LABELS[idx]}</span>
                    <span>{choice}</span>
                  </button>
                );
              })}
            </div>

            {myAnswer && (
              <div className={`explanation-box ${myAnswer.isCorrect ? '' : 'is-wrong'}`}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontWeight: 800,
                    marginBottom: '0.25rem',
                    color: myAnswer.isCorrect ? 'var(--success)' : 'var(--danger)',
                  }}
                >
                  <CheckCircle2 size={17} />
                  <span>
                    {myAnswer.isCorrect
                      ? `正解！ +${myAnswer.points}pt`
                      : '不正解… 相手の回答を待っています'}
                  </span>
                </div>
                <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  {qObj.explanation}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div>
            <h2
              style={{
                margin: '0 0 0.25rem',
                fontSize: '1.3rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Swords size={22} color="var(--primary)" />
              リアルタイム早押し対戦ロビー
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              早押し対応問題（4択・○×）から8問出題！正確さと回答スピードでポイントを競おう。
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <label
                htmlFor="battle-nickname"
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--text-subtle)',
                  marginBottom: '0.2rem',
                }}
              >
                ニックネーム
              </label>
              <input
                id="battle-nickname"
                type="text"
                className="input-field"
                value={nickname}
                maxLength={16}
                onChange={(e) => onChangeNickname(e.target.value)}
                style={{ width: 165 }}
              />
            </div>

            <div>
              <label
                htmlFor="battle-scope"
                style={{
                  display: 'block',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--text-subtle)',
                  marginBottom: '0.2rem',
                }}
              >
                出題範囲
              </label>
              <select
                id="battle-scope"
                className="input-field"
                value={scope}
                onChange={(e) => setScope(e.target.value as BattleScope)}
                style={{ width: 150 }}
              >
                <option value="all">第3章・第4章</option>
                <option value="ch3">第3章のみ</option>
                <option value="ch4">第4章のみ</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
            padding: '0.85rem 1rem',
            borderRadius: 'var(--radius-md)',
            background: 'var(--danger-soft)',
            color: '#991b1b',
            fontSize: '0.88rem',
            fontWeight: 600,
            marginBottom: '1rem',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div>{errorMsg}</div>
            {errorMsg.includes('権限') && (
              <div style={{ marginTop: '0.4rem' }}>
                <a
                  href="https://console.firebase.google.com/project/hoken-quiz-b4149/database/hoken-quiz-b4149-default-rtdb/rules"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: '#991b1b', textDecoration: 'underline', fontWeight: 800 }}
                >
                  Firebase Console のルール設定画面を開く →
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="battle-lobby-grid">
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800 }}>
              <Users size={19} color="var(--primary)" />
              <span>オンライン対戦（Firebase）</span>
            </div>
            <span
              style={{
                fontSize: '0.74rem',
                fontWeight: 700,
                padding: '0.2rem 0.55rem',
                borderRadius: 'var(--radius-full)',
                background: firebaseReady ? 'var(--success-soft)' : 'var(--warning-soft)',
                color: firebaseReady ? '#065f46' : '#92400e',
              }}
            >
              {firebaseReady ? '接続OK' : '未設定'}
            </span>
          </div>

          {!firebaseReady ? (
            <div
              style={{
                background: 'var(--surface-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '1rem',
                fontSize: '0.86rem',
              }}
            >
              <p style={{ margin: '0 0 0.75rem', color: 'var(--text-muted)' }}>
                友だちとオンライン対戦するには、Firebase の接続設定を貼り付けてください。
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onOpenFirebaseModal}
              >
                <Flame size={15} />
                <span>Firebase を設定する</span>
              </button>
            </div>
          ) : (
            <>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                />
                <span>公開ルームにする（下の待機リストに表示）</span>
              </label>

              <button
                type="button"
                id="btn-create-battle-room"
                className="btn btn-primary"
                disabled={loadingAction !== null}
                onClick={handleCreateRoom}
              >
                <PlusCircle size={17} />
                <span>
                  {loadingAction === 'create'
                    ? 'ルーム作成中...'
                    : '新しく部屋を作る（ホスト）'}
                </span>
              </button>

              <div
                style={{
                  borderTop: '1px solid var(--border)',
                  paddingTop: '0.9rem',
                  display: 'flex',
                  gap: '0.5rem',
                }}
              >
                <input
                  type="text"
                  id="input-join-room-code"
                  className="input-field"
                  placeholder="6桁のルームコード (例: HK4829)"
                  value={joinCode}
                  maxLength={8}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  id="btn-join-battle-room"
                  className="btn btn-accent"
                  disabled={loadingAction !== null || !joinCode.trim()}
                  onClick={() => handleJoinRoom()}
                  style={{ flexShrink: 0 }}
                >
                  {loadingAction === 'join' ? '参加中...' : '参加'}
                </button>
              </div>
            </>
          )}
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontWeight: 800,
                marginBottom: '0.45rem',
              }}
            >
              <Bot size={19} color="var(--accent)" />
              <span>CPU対戦（設定不要・すぐ遊べる）</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              AI対戦相手（保健ロボ）と1対1のスピード勝負をすぐに体験できます。定期テスト前の腕試しに！
            </p>
          </div>
          <button
            type="button"
            id="btn-start-cpu-battle"
            className="btn btn-accent"
            onClick={handleStartCpuMatch}
          >
            <Swords size={17} />
            <span>CPUと対戦スタート</span>
          </button>
        </div>
      </div>

      {firebaseReady && (
        <div className="card" style={{ marginTop: '1.15rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '0.75rem',
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>
              公開ルーム一覧（待機中：{publicRooms.length}件）
            </h3>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-subtle)' }}>
              リアルタイム自動更新
            </span>
          </div>

          {publicRooms.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              現在待機中の公開ルームはありません。「新しく部屋を作る」から公開ルームを作成するとここに表示されます。
            </p>
          ) : (
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              {publicRooms.map((r) => {
                const host = r.players[r.hostUid];
                const scopeLabel =
                  r.scope === 'ch3'
                    ? '第3章のみ'
                    : r.scope === 'ch4'
                    ? '第4章のみ'
                    : '第3章・第4章';
                return (
                  <div
                    key={r.roomCode}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                      padding: '0.75rem 0.95rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                        {host?.name ?? 'ホスト'} の部屋
                        <span
                          style={{
                            marginLeft: '0.5rem',
                            fontSize: '0.75rem',
                            fontFamily: 'monospace',
                            color: 'var(--primary-text)',
                            background: 'var(--primary-soft)',
                            padding: '0.12rem 0.45rem',
                            borderRadius: '6px',
                          }}
                        >
                          {r.roomCode}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-subtle)' }}>
                        出題範囲：{scopeLabel}（{r.questionIds.length}問）
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={loadingAction !== null}
                      onClick={() => handleJoinRoom(r.roomCode)}
                    >
                      <Swords size={14} />
                      <span>対戦する</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
