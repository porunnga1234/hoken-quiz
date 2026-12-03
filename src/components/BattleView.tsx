import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Copy,
  Crown,
  Flame,
  LogOut,
  Play,
  PlusCircle,
  SlidersHorizontal,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import { QUESTIONS, UNITS } from '../data/questions';
import {
  advanceFromReview,
  cancelRoomOnDisconnect,
  createBattleRoom,
  deleteBattleRoom,
  forceAdvanceBattleQuestion,
  getOrCreateClientUid,
  joinBattleRoom,
  leaveBattleRoomAsGuest,
  startBattleRoom,
  subscribeBattleRoom,
  subscribePublicRooms,
  submitBattleAnswer,
} from '../services/firebaseService';
import type { BattlePlayer, BattleRoom, BattleScope } from '../types/battle';
import type { QuizQuestion } from '../types/quiz';
import { ChatPanel } from './ChatPanel';

interface BattleViewProps {
  nickname: string;
  onChangeNickname: (name: string) => void;
  firebaseReady: boolean;
  onOpenFirebaseModal: () => void;
  initialRoomCode?: string;
}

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

function sortPlayersByRank(players: BattlePlayer[]): BattlePlayer[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.connectedAt - b.connectedAt;
  });
}

export function BattleView({
  nickname,
  onChangeNickname,
  firebaseReady,
  onOpenFirebaseModal,
  initialRoomCode = '',
}: BattleViewProps) {
  // Room Settings
  const [roomName, setRoomName] = useState('');
  const [scope, setScope] = useState<BattleScope>('all');
  const [questionCount, setQuestionCount] = useState<number>(8);
  const [timeLimitSec, setTimeLimitSec] = useState<number>(15);
  const [maxPlayers, setMaxPlayers] = useState<number>(8);
  const [isPublic, setIsPublic] = useState(true);

  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingAction, setLoadingAction] = useState<'create' | 'join' | 'start' | null>(null);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [myUid, setMyUid] = useState<string>('');
  const [room, setRoom] = useState<BattleRoom | null>(null);
  const [isCpuMatch, setIsCpuMatch] = useState(false);
  const [publicRooms, setPublicRooms] = useState<BattleRoom[]>([]);

  const [nowMs, setNowMs] = useState(Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const cpuTimerRef = useRef<number | null>(null);

  const roomTimeLimitMs = (room?.timeLimitSec ?? 15) * 1000;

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
        if (!updated) {
          setRoom(null);
          setActiveRoomCode(null);
          setErrorMsg('ホストがルームを解散しました。');
          return;
        }
        setRoom(updated);
        if (updated.status === 'playing') {
          void cancelRoomOnDisconnect(activeRoomCode, myUid);
        }
      },
      (err) => {
        setErrorMsg(`通信エラー: ${err.message}`);
      }
    );
    return () => unsub();
  }, [activeRoomCode, isCpuMatch, myUid]);

  useEffect(() => {
    if (!room || room.status !== 'playing' || room.questionPhase !== 'answering') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [room?.status, room?.questionPhase, room?.currentQuestionIndex]);

  useEffect(() => {
    if (!room || room.status !== 'playing' || room.questionPhase !== 'answering') return;
    const elapsed = nowMs - room.questionStartedAt;
    if (elapsed < roomTimeLimitMs + 600) return;

    if (isCpuMatch) {
      setRoom((prev) => {
        if (
          !prev ||
          prev.currentQuestionIndex !== room.currentQuestionIndex ||
          prev.questionPhase !== 'answering'
        ) {
          return prev;
        }
        return {
          ...prev,
          questionPhase: 'review',
        };
      });
    } else if (room.hostUid === myUid && activeRoomCode) {
      void forceAdvanceBattleQuestion({
        roomCode: activeRoomCode,
        questionIndex: room.currentQuestionIndex,
      });
    }
  }, [nowMs, room, roomTimeLimitMs, isCpuMatch, myUid, activeRoomCode]);

  useEffect(() => {
    if (!isCpuMatch || !room || room.status !== 'playing' || room.questionPhase !== 'answering') return;
    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const cpuPlayer = room.players['cpu_bot'];
    if (!cpuPlayer || cpuPlayer.answers[qKey]) return;

    const qId = room.questionIds[qIdx];
    const qObj = QUESTIONS.find((q) => q.id === qId);
    if (!qObj) return;

    const { choices, correctIndex } = getBattleChoices(qObj);
    const maxDelay = Math.min(roomTimeLimitMs - 1500, 6500);
    const delay = 2000 + Math.floor(Math.random() * Math.max(1500, maxDelay - 2000));
    cpuTimerRef.current = window.setTimeout(() => {
      const cpuCorrect = Math.random() < 0.72;
      const choiceIndex = cpuCorrect
        ? correctIndex
        : (correctIndex + 1) % choices.length;
      const remaining = Math.max(0, roomTimeLimitMs - delay);
      const pts = cpuCorrect ? 100 + Math.round((remaining / roomTimeLimitMs) * 50) : 0;

      setRoom((prev) => {
        if (
          !prev ||
          prev.status !== 'playing' ||
          prev.currentQuestionIndex !== qIdx ||
          prev.questionPhase !== 'answering'
        ) {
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
        return {
          ...prev,
          players: nextPlayers,
          questionPhase: meDone ? 'review' : 'answering',
        };
      });
    }, delay);

    return () => {
      if (cpuTimerRef.current) {
        window.clearTimeout(cpuTimerRef.current);
      }
    };
  }, [isCpuMatch, room?.status, room?.questionPhase, room?.currentQuestionIndex, roomTimeLimitMs, myUid]);

  const questionMap = useMemo(() => {
    const map = new Map<string, QuizQuestion>();
    for (const q of QUESTIONS) map.set(q.id, q);
    return map;
  }, []);

  const handleCreateRoom = async () => {
    setErrorMsg(null);
    setLoadingAction('create');
    try {
      const qIds = pickBattleQuestions(scope, questionCount);
      const res = await createBattleRoom({
        scope,
        questionIds: qIds,
        playerName: nickname,
        isPublic,
        roomName,
        timeLimitSec,
        maxPlayers,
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

  const handleStartRoom = async () => {
    if (!activeRoomCode || !myUid) return;
    setErrorMsg(null);
    setLoadingAction('start');
    try {
      await startBattleRoom({ roomCode: activeRoomCode, hostUid: myUid });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingAction(null);
    }
  };

  const handleStartCpuMatch = () => {
    setErrorMsg(null);
    const qIds = pickBattleQuestions(scope, questionCount);
    const uid = 'local_user';
    const now = Date.now();
    const cpuRoom: BattleRoom = {
      roomCode: 'CPU-SIM',
      roomName: 'CPU対戦',
      status: 'playing',
      questionPhase: 'answering',
      isPublic: false,
      scope,
      maxPlayers: 2,
      timeLimitSec,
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
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    setIsCpuMatch(true);
    setMyUid(uid);
    setActiveRoomCode('CPU-SIM');
    setRoom(cpuRoom);
  };

  const handleAnswer = async (choiceIndex: number) => {
    if (!room || room.status !== 'playing' || room.questionPhase !== 'answering') return;
    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const me = room.players[myUid];
    if (!me || me.answers[qKey]) return;

    const qObj = questionMap.get(room.questionIds[qIdx]);
    if (!qObj) return;

    const { correctIndex } = getBattleChoices(qObj);
    const elapsedMs = Math.max(0, Date.now() - room.questionStartedAt);
    const remainingMs = Math.max(0, roomTimeLimitMs - elapsedMs);
    const isCorrect = choiceIndex === correctIndex;
    const points = isCorrect ? 100 + Math.round((remainingMs / roomTimeLimitMs) * 50) : 0;

    if (isCpuMatch) {
      setRoom((prev) => {
        if (!prev || prev.currentQuestionIndex !== qIdx || prev.questionPhase !== 'answering') return prev;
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
        return {
          ...prev,
          players: nextPlayers,
          questionPhase: cpuDone ? 'review' : 'answering',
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

  const handleAdvanceFromReview = async () => {
    if (!room || room.status !== 'playing') return;
    const qIdx = room.currentQuestionIndex;
    const isLast = qIdx + 1 >= room.questionIds.length;

    if (isCpuMatch) {
      setRoom((prev) => {
        if (!prev || prev.currentQuestionIndex !== qIdx) return prev;
        return {
          ...prev,
          status: isLast ? 'finished' : 'playing',
          questionPhase: 'answering',
          currentQuestionIndex: isLast ? prev.currentQuestionIndex : qIdx + 1,
          questionStartedAt: Date.now(),
        };
      });
    } else if (activeRoomCode && room.hostUid === myUid) {
      await advanceFromReview({
        roomCode: activeRoomCode,
        hostUid: myUid,
        questionIndex: qIdx,
      });
    }
  };

  const handleLeaveRoom = async () => {
    if (!isCpuMatch && room && room.status === 'waiting' && activeRoomCode) {
      if (room.hostUid === myUid) {
        await deleteBattleRoom(activeRoomCode);
      } else {
        await leaveBattleRoomAsGuest(activeRoomCode, myUid);
      }
    }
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

  const formatScope = (sc: BattleScope) =>
    sc === 'ch3' ? '第3章のみ' : sc === 'ch4' ? '第4章のみ' : '第3章・第4章';

  // === 1. Waiting Room (Multi-player lobby) ===
  if (room && room.status === 'waiting') {
    const players = Object.values(room.players).sort(
      (a, b) => a.connectedAt - b.connectedAt
    );
    const isHost = room.hostUid === myUid;

    return (
      <div className="quiz-container" style={{ display: 'grid', gap: '1rem' }}>
        <div className="card" style={{ textAlign: 'center', padding: '1.75rem 1.5rem' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--primary)' }}>
            メンバー待機中（{players.length} / {room.maxPlayers}人）
          </div>
          <h2 style={{ margin: '0.3rem 0 0.25rem', fontSize: '1.35rem', fontWeight: 800 }}>
            {room.roomName || '対戦ルーム'}
          </h2>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-subtle)', marginBottom: '1rem' }}>
            {formatScope(room.scope)} ／ {room.questionIds.length}問 ／ 1問{room.timeLimitSec}秒 ／{' '}
            {room.isPublic ? '公開ルーム' : '招待限定'}
          </div>

          <div className="room-code-display">{room.roomCode}</div>

          {/* Participants list */}
          <div
            style={{
              marginTop: '1.25rem',
              marginBottom: '1.25rem',
              textAlign: 'left',
              background: 'var(--surface-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: '0.85rem 1rem',
              border: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                color: 'var(--text-muted)',
                marginBottom: '0.55rem',
              }}
            >
              参加メンバー（{players.length} / {room.maxPlayers}人）
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {players.map((p) => (
                <div
                  key={p.uid}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.35rem 0.7rem',
                    borderRadius: 'var(--radius-full)',
                    background: p.uid === myUid ? 'var(--primary-soft)' : 'var(--surface)',
                    border: `1px solid ${p.uid === myUid ? 'var(--primary)' : 'var(--border)'}`,
                    fontSize: '0.84rem',
                    fontWeight: 700,
                  }}
                >
                  {p.uid === room.hostUid && <Crown size={14} color="var(--warning)" />}
                  <span>{p.name}</span>
                  {p.uid === myUid && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--primary-text)' }}>
                      (あなた)
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div style={{ color: 'var(--danger)', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.85rem' }}>
              {errorMsg}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {isHost ? (
              <button
                type="button"
                id="btn-host-start-battle"
                className="btn btn-primary"
                disabled={players.length < 2 || loadingAction === 'start'}
                onClick={handleStartRoom}
              >
                <Play size={16} />
                <span>
                  {loadingAction === 'start'
                    ? '開始中...'
                    : players.length < 2
                    ? '2人以上集まると開始できます'
                    : `${players.length}人で対戦スタート！`}
                </span>
              </button>
            ) : (
              <div
                style={{
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  color: 'var(--primary-text)',
                  background: 'var(--primary-soft)',
                  padding: '0.55rem 1rem',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                ホストが「対戦スタート」を押すのを待っています...
              </div>
            )}

            <button
              type="button"
              className="btn btn-outline"
              onClick={() => handleCopyInvite(room.roomCode)}
            >
              <Copy size={16} />
              <span>{copiedCode ? 'コピーしました！' : '招待リンク'}</span>
            </button>

            <button type="button" className="btn btn-outline" onClick={handleLeaveRoom}>
              <LogOut size={16} />
              <span>{isHost ? '部屋を解散' : '退出'}</span>
            </button>
          </div>
        </div>

        <ChatPanel
          channelPath={`battle_rooms/__chat__/${room.roomCode}`}
          title="ルーム内チャット"
          nickname={nickname}
          myUid={myUid}
          quickPhrases={['よろしく！', '準備OK！', 'もうちょっと待って！', 'スタートしよう！']}
          compact
        />
      </div>
    );
  }

  // === 2. Playing or Finished ===
  if (room) {
    const rankedPlayers = sortPlayersByRank(Object.values(room.players));
    const me = room.players[myUid] ?? rankedPlayers[0];

    if (room.status === 'finished') {
      const myRank = rankedPlayers.findIndex((p) => p.uid === me?.uid) + 1;
      const medals = ['🥇', '🥈', '🥉'];

      return (
        <div className="quiz-container" style={{ display: 'grid', gap: '1rem' }}>
          <div className="card" style={{ padding: '2rem 1.5rem', textAlign: 'center' }}>
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: '50%',
                margin: '0 auto 0.85rem',
                display: 'grid',
                placeItems: 'center',
                background: myRank === 1 ? 'var(--warning-soft)' : 'var(--primary-soft)',
                color: myRank === 1 ? 'var(--warning)' : 'var(--primary)',
              }}
            >
              <Crown size={30} />
            </div>

            <h2 style={{ margin: '0 0 0.3rem', fontSize: '1.55rem', fontWeight: 800 }}>
              {myRank === 1
                ? '🏆 1位！おめでとうございます！'
                : `${myRank}位 / ${rankedPlayers.length}人中`}
            </h2>
            <p style={{ margin: '0 0 1.4rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {room.roomName}（全{room.questionIds.length}問・1問{room.timeLimitSec}秒）
            </p>

            {/* Full ranking table */}
            <div style={{ display: 'grid', gap: '0.5rem', textAlign: 'left', marginBottom: '1.5rem' }}>
              {rankedPlayers.map((p, idx) => {
                const isMe = p.uid === me?.uid;
                return (
                  <div
                    key={p.uid}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--radius-md)',
                      background: isMe ? 'var(--primary-soft)' : 'var(--surface-subtle)',
                      border: `1.5px solid ${isMe ? 'var(--primary)' : 'var(--border)'}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <span style={{ fontSize: '1.15rem', fontWeight: 800, minWidth: 28 }}>
                        {medals[idx] ?? `${idx + 1}位`}
                      </span>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                          {p.name}
                          {isMe && (
                            <span style={{ marginLeft: '0.35rem', fontSize: '0.75rem', color: 'var(--primary-text)' }}>
                              (あなた)
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-subtle)' }}>
                          正解 {p.correctCount} / {room.questionIds.length}問
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--primary)' }}>
                      {p.score} pt
                    </div>
                  </div>
                );
              })}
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

          {!isCpuMatch && (
            <ChatPanel
              channelPath={`battle_rooms/__chat__/${room.roomCode}`}
              title="対戦チャット（感想戦）"
              nickname={nickname}
              myUid={myUid}
              quickPhrases={['対戦ありがとう！', '強かった！', 'もう1戦やろう！', 'GG!']}
              compact
            />
          )}
        </div>
      );
    }

    const qIdx = room.currentQuestionIndex;
    const qKey = String(qIdx);
    const qObj = questionMap.get(room.questionIds[qIdx]);
    const myAnswer = me?.answers[qKey];
    const isReview = room.questionPhase === 'review';
    const isHostOrCpu = isCpuMatch || room.hostUid === myUid;
    const isLastQuestion = qIdx + 1 >= room.questionIds.length;
    const answeredCount = rankedPlayers.filter((p) => Boolean(p.answers[qKey])).length;

    const elapsedMs = Math.max(0, nowMs - room.questionStartedAt);
    const remainingSec = isReview
      ? 0
      : Math.max(0, Math.ceil((roomTimeLimitMs - elapsedMs) / 1000));
    const timerPercent = isReview
      ? 0
      : Math.max(0, Math.min(100, ((roomTimeLimitMs - elapsedMs) / roomTimeLimitMs) * 100));

    const { choices, correctIndex } = qObj
      ? getBattleChoices(qObj)
      : { choices: [], correctIndex: 0 };

    return (
      <div className="quiz-container" style={{ display: 'grid', gap: '1rem' }}>
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.75rem',
            }}
          >
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              {room.roomName} — 第 {qIdx + 1} 問 / {room.questionIds.length} 問（回答済 {answeredCount}/{rankedPlayers.length}人）
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="vs-badge" style={{ color: remainingSec <= 4 && !isReview ? 'var(--danger)' : undefined }}>
                {isReview ? '解説タイム' : `残り ${remainingSec}s`}
              </span>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleLeaveRoom}>
                退出
              </button>
            </div>
          </div>

          {/* Multi-player real-time leaderboard strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: '0.5rem',
              marginBottom: '0.75rem',
            }}
          >
            {rankedPlayers.map((p, idx) => {
              const isMe = p.uid === me?.uid;
              const pAns = p.answers[qKey];
              return (
                <div
                  key={p.uid}
                  style={{
                    background: isMe ? '#f0fdfa' : 'var(--surface)',
                    border: `1.5px solid ${isMe ? 'var(--primary)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    padding: '0.55rem 0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {idx + 1}位 {p.name}
                    </div>
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: isReview
                          ? pAns?.isCorrect
                            ? 'var(--success)'
                            : 'var(--danger)'
                          : pAns
                          ? 'var(--success)'
                          : 'var(--text-subtle)',
                        fontWeight: isReview ? 700 : 500,
                      }}
                    >
                      {isReview
                        ? pAns
                          ? pAns.isCorrect
                            ? `正解 +${pAns.points}pt`
                            : '不正解'
                          : '時間切れ'
                        : pAns
                        ? '回答済 ✓'
                        : '思考中...'}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.98rem', fontWeight: 800, color: isMe ? 'var(--primary)' : 'var(--accent)', flexShrink: 0 }}>
                    {p.score}pt
                  </div>
                </div>
              );
            })}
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
                  if (myAnswer || isReview) {
                    if (idx === correctIndex) cls += ' correct';
                    else if (myAnswer && idx === myAnswer.choiceIndex) cls += ' wrong';
                  }
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={cls}
                      disabled={Boolean(myAnswer) || isReview}
                      onClick={() => handleAnswer(idx)}
                    >
                      <span className="choice-label">{CHOICE_LABELS[idx]}</span>
                      <span>{choice}</span>
                    </button>
                  );
                })}
              </div>

              {(myAnswer || isReview) && (
                <div className={`explanation-box ${myAnswer?.isCorrect ? '' : 'is-wrong'}`}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      fontWeight: 800,
                      marginBottom: '0.35rem',
                      color: myAnswer?.isCorrect ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    <CheckCircle2 size={17} />
                    <span>
                      {myAnswer
                        ? myAnswer.isCorrect
                          ? `正解！ +${myAnswer.points}pt`
                          : '不正解…'
                        : '時間切れ…'}
                      {!isReview && '（他のメンバーの回答を待っています）'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text)', lineHeight: 1.6 }}>
                    {qObj.explanation}
                  </div>
                  {qObj.sourceRef && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-subtle)', marginTop: '0.35rem' }}>
                      出典：{qObj.sourceRef}
                    </div>
                  )}

                  {isReview && (
                    <div
                      style={{
                        marginTop: '0.95rem',
                        display: 'flex',
                        justifyContent: 'flex-end',
                        alignItems: 'center',
                      }}
                    >
                      {isHostOrCpu ? (
                        <button
                          type="button"
                          id="btn-next-after-review"
                          className="btn btn-primary"
                          onClick={handleAdvanceFromReview}
                        >
                          <span>{isLastQuestion ? '結果を見る' : '次の問題へ'}</span>
                          <ArrowRight size={16} />
                        </button>
                      ) : (
                        <span
                          style={{
                            fontSize: '0.84rem',
                            fontWeight: 700,
                            color: 'var(--primary-text)',
                          }}
                        >
                          ホストが「{isLastQuestion ? '結果を見る' : '次の問題へ'}」を押すのを待っています...
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {!isCpuMatch && (
          <ChatPanel
            channelPath={`battle_rooms/__chat__/${room.roomCode}`}
            title="ルームチャット"
            nickname={nickname}
            myUid={myUid}
            quickPhrases={['よろしく！', 'ナイス！', 'むずい！', 'おしい！']}
            compact
          />
        )}
      </div>
    );
  }

  // === 3. Battle Lobby ===
  return (
    <div style={{ maxWidth: 940, margin: '0 auto' }}>
      {/* Player & Room Settings Card */}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.85rem',
          }}
        >
          <SlidersHorizontal size={19} color="var(--primary)" />
          <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
            プレイヤー＆ルーム設定
          </h2>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div>
            <label
              htmlFor="battle-nickname"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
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
            />
          </div>

          <div>
            <label
              htmlFor="battle-room-name"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
              }}
            >
              ルーム名（任意）
            </label>
            <input
              id="battle-room-name"
              type="text"
              className="input-field"
              placeholder={`${nickname || 'ホスト'}の部屋`}
              value={roomName}
              maxLength={24}
              onChange={(e) => setRoomName(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="battle-max-players"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
              }}
            >
              最大人数
            </label>
            <select
              id="battle-max-players"
              className="input-field"
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
            >
              <option value={2}>2人（1対1）</option>
              <option value={4}>4人まで</option>
              <option value={6}>6人まで</option>
              <option value={8}>8人まで</option>
              <option value={16}>16人まで</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="battle-scope"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
              }}
            >
              出題範囲
            </label>
            <select
              id="battle-scope"
              className="input-field"
              value={scope}
              onChange={(e) => setScope(e.target.value as BattleScope)}
            >
              <option value="all">第3章・第4章すべて</option>
              <option value="ch3">第3章のみ</option>
              <option value="ch4">第4章のみ</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="battle-qcount"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
              }}
            >
              問題数
            </label>
            <select
              id="battle-qcount"
              className="input-field"
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
            >
              <option value={5}>5問（サクッと）</option>
              <option value={8}>8問（標準）</option>
              <option value={10}>10問（しっかり）</option>
              <option value={15}>15問（テスト直前）</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="battle-timelimit"
              style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'var(--text-subtle)',
                marginBottom: '0.25rem',
              }}
            >
              1問の制限時間
            </label>
            <select
              id="battle-timelimit"
              className="input-field"
              value={timeLimitSec}
              onChange={(e) => setTimeLimitSec(Number(e.target.value))}
            >
              <option value={10}>10秒（ハイスピード）</option>
              <option value={15}>15秒（標準）</option>
              <option value={20}>20秒（じっくり）</option>
              <option value={30}>30秒（ゆったり）</option>
            </select>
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
              <span>オンライン対戦（複数人対応）</span>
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
                    : `この設定で部屋を作る（最大${maxPlayers}人）`}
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
              <span>CPU対戦（すぐ遊べる）</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              上の設定（{formatScope(scope)}・{questionCount}問・1問{timeLimitSec}秒）でAI対戦相手（保健ロボ）と1対1のスピード勝負ができます。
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
        <div className="battle-lobby-grid" style={{ marginTop: '1.15rem' }}>
          {/* Public Rooms List */}
          <div className="card">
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
              <span style={{ fontSize: '0.74rem', color: 'var(--text-subtle)' }}>
                自動更新
              </span>
            </div>

            {publicRooms.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                現在待機中の公開ルームはありません。「この設定で部屋を作る」から公開ルームを作成するとここに表示されます。
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '0.6rem' }}>
                {publicRooms.map((r) => {
                  const host = r.players[r.hostUid];
                  const count = Object.keys(r.players).length;
                  return (
                    <div
                      key={r.roomCode}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                        padding: '0.75rem 0.9rem',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--surface-subtle)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                          {r.roomName || `${host?.name ?? 'ホスト'}の部屋`}
                          <span
                            style={{
                              marginLeft: '0.45rem',
                              fontSize: '0.73rem',
                              fontFamily: 'monospace',
                              color: 'var(--primary-text)',
                              background: 'var(--primary-soft)',
                              padding: '0.1rem 0.42rem',
                              borderRadius: '6px',
                            }}
                          >
                            {r.roomCode}
                          </span>
                          <span
                            style={{
                              marginLeft: '0.4rem',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              color: 'var(--accent)',
                              background: 'var(--accent-soft)',
                              padding: '0.1rem 0.45rem',
                              borderRadius: '6px',
                            }}
                          >
                            {count}/{r.maxPlayers}人
                          </span>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-subtle)', marginTop: '0.15rem' }}>
                          ホスト：{host?.name ?? 'ホスト'} ／ {formatScope(r.scope)} ／{' '}
                          {r.questionIds.length}問・{r.timeLimitSec}秒
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        {r.hostUid === getOrCreateClientUid() && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => void deleteBattleRoom(r.roomCode)}
                            title="この部屋を削除"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={loadingAction !== null}
                          onClick={() => handleJoinRoom(r.roomCode)}
                        >
                          <Swords size={14} />
                          <span>参加する</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Lobby Chat */}
          <ChatPanel
            channelPath="battle_rooms/__lobby_chat__"
            title="ロビーチャット（対戦募集・雑談）"
            nickname={nickname}
            quickPhrases={['対戦相手募集！', '第3章で勝負！', '第4章で勝負！', 'よろしく！']}
          />
        </div>
      )}
    </div>
  );
}
