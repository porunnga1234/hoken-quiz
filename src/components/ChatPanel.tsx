import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import {
  getOrCreateClientUid,
  sendChatMessage,
  subscribeChatChannel,
} from '../services/firebaseService';
import type { ChatMessage } from '../types/battle';

interface ChatPanelProps {
  channelPath: string;
  title: string;
  nickname: string;
  myUid?: string;
  quickPhrases?: string[];
  compact?: boolean;
}

function formatTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function ChatPanel({
  channelPath,
  title,
  nickname,
  myUid,
  quickPhrases = ['よろしく！', 'ナイス！', 'もう1戦！', 'ありがとう！'],
  compact = false,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const effectiveUid = myUid || getOrCreateClientUid();

  useEffect(() => {
    const unsub = subscribeChatChannel(
      channelPath,
      (msgs) => {
        setMessages(msgs);
        setErrorMsg(null);
      },
      (err) => {
        setErrorMsg(err.message);
      }
    );
    return () => unsub();
  }, [channelPath]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      await sendChatMessage({
        channelPath,
        name: nickname,
        text,
      });
      if (!textToSend) setInput('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card" style={{ padding: compact ? '0.95rem 1.05rem' : '1.2rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '0.6rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            fontWeight: 800,
            fontSize: compact ? '0.92rem' : '1rem',
          }}
        >
          <MessageCircle size={17} color="var(--primary)" />
          <span>{title}</span>
        </div>
        <span style={{ fontSize: '0.74rem', color: 'var(--text-subtle)' }}>
          {messages.length}件
        </span>
      </div>

      <div
        ref={listRef}
        style={{
          height: compact ? 150 : 210,
          overflowY: 'auto',
          background: 'var(--surface-subtle)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-md)',
          padding: '0.65rem 0.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          marginBottom: '0.65rem',
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              margin: 'auto',
              fontSize: '0.82rem',
              color: 'var(--text-subtle)',
              textAlign: 'center',
            }}
          >
            まだメッセージはありません。挨拶してみよう！
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.uid === effectiveUid;
            return (
              <div
                key={m.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMine ? 'flex-end' : 'flex-start',
                }}
              >
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-subtle)',
                    marginBottom: '0.12rem',
                  }}
                >
                  {m.name} {formatTime(m.createdAt)}
                </div>
                <div
                  style={{
                    maxWidth: '85%',
                    padding: '0.42rem 0.72rem',
                    borderRadius: '11px',
                    fontSize: '0.85rem',
                    lineHeight: 1.45,
                    wordBreak: 'break-word',
                    background: isMine ? 'var(--primary)' : 'var(--surface)',
                    color: isMine ? '#ffffff' : 'var(--text)',
                    border: isMine ? 'none' : '1px solid var(--border)',
                  }}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {quickPhrases.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.35rem',
            marginBottom: '0.6rem',
          }}
        >
          {quickPhrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              disabled={sending}
              onClick={() => handleSend(phrase)}
              style={{
                border: '1px solid var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--text-muted)',
                borderRadius: 'var(--radius-full)',
                padding: '0.2rem 0.6rem',
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              {phrase}
            </button>
          ))}
        </div>
      )}

      {errorMsg && (
        <div
          style={{
            fontSize: '0.78rem',
            color: 'var(--danger)',
            marginBottom: '0.5rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.45rem' }}>
        <input
          type="text"
          className="input-field"
          placeholder="メッセージを入力（最大120文字）"
          value={input}
          maxLength={120}
          disabled={sending}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void handleSend();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={sending || !input.trim()}
          onClick={() => handleSend()}
          style={{ flexShrink: 0, padding: '0 0.9rem' }}
          aria-label="送信"
        >
          <Send size={15} />
        </button>
      </div>
    </div>
  );
}
