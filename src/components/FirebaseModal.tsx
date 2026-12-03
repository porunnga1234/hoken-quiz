import { useState } from 'react';
import { CheckCircle2, Copy, Flame, Trash2, X, AlertCircle } from 'lucide-react';
import {
  clearFirebaseConfig,
  getSavedFirebaseConfig,
  parseFirebaseConfigInput,
  saveFirebaseConfig,
  testFirebaseConnection,
} from '../services/firebaseService';

interface FirebaseModalProps {
  onClose: () => void;
  onConfigUpdated: () => void;
}

const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /battle_rooms/{roomCode} {
      allow read, write: if true;
    }
    match /battle_healthcheck/{docId} {
      allow read, write: if true;
    }
  }
}`;

export function FirebaseModal({ onClose, onConfigUpdated }: FirebaseModalProps) {
  const existing = getSavedFirebaseConfig();
  const [rawInput, setRawInput] = useState(
    existing ? JSON.stringify(existing, null, 2) : ''
  );
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [testing, setTesting] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const handleSaveAndTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const parsed = parseFirebaseConfigInput(rawInput);
      await saveFirebaseConfig(parsed);
      const res = await testFirebaseConnection();
      setStatusMsg({ ok: res.ok, text: res.message });
      onConfigUpdated();
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    await clearFirebaseConfig();
    setRawInput('');
    setStatusMsg({ ok: true, text: 'Firebase設定を削除しました。' });
    onConfigUpdated();
  };

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_SNIPPET);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="firebase-modal-title"
    >
      <div className="modal-panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
          }}
        >
          <h2
            id="firebase-modal-title"
            style={{
              margin: 0,
              fontSize: '1.15rem',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <Flame size={20} color="#d97706" />
            Firebase 接続設定（リアルタイム対戦用）
          </h2>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onClose}
            aria-label="閉じる"
          >
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 0.9rem', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
          友だちとルームコードでリアルタイム対戦をするには、無料の Firebase プロジェクト（Cloud Firestore）を接続します。
          CPU対戦やクイズ演習・暗記カードは設定なしでもそのまま使えます。
        </p>

        <div
          style={{
            background: 'var(--surface-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '0.9rem 1rem',
            marginBottom: '1rem',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>
            かんたん4ステップ設定手順
          </div>
          <ol style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.3rem' }}>
            <li>
              <a
                href="https://console.firebase.google.com/"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--accent)', fontWeight: 600 }}
              >
                Firebase Console
              </a>{' '}
              で新しいプロジェクトを作成（無料プランでOK）
            </li>
            <li>
              左メニュー「構築」→「Firestore Database」→「データベースの作成」を押し、テストモードで開始
            </li>
            <li>
              プロジェクト設定（歯車アイコン）→「マイアプリ」→ ウェブ（<code>&lt;/&gt;</code>）を追加し、表示された{' '}
              <code>firebaseConfig</code> をコピー
            </li>
            <li>下の欄にそのまま貼り付けて「保存して接続テスト」をクリック！</li>
          </ol>
        </div>

        <label
          htmlFor="firebase-config-textarea"
          style={{
            display: 'block',
            fontSize: '0.84rem',
            fontWeight: 700,
            marginBottom: '0.35rem',
          }}
        >
          firebaseConfig（JSON または JSオブジェクト形式をそのまま貼り付け）
        </label>
        <textarea
          id="firebase-config-textarea"
          className="textarea-field"
          rows={7}
          placeholder={`const firebaseConfig = {\n  apiKey: "AIzaSy...",\n  authDomain: "your-app.firebaseapp.com",\n  projectId: "your-app",\n  appId: "1:12345:web:abcde"\n};`}
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          style={{ fontFamily: 'monospace', fontSize: '0.8rem', marginBottom: '0.75rem' }}
        />

        {statusMsg && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              padding: '0.7rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              marginBottom: '0.85rem',
              fontSize: '0.85rem',
              background: statusMsg.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
              color: statusMsg.ok ? '#065f46' : '#991b1b',
            }}
          >
            {statusMsg.ok ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.6rem',
            justifyContent: 'space-between',
            marginBottom: '1.15rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              id="btn-save-firebase-config"
              className="btn btn-primary"
              disabled={testing || !rawInput.trim()}
              onClick={handleSaveAndTest}
            >
              {testing ? '接続テスト中...' : '保存して接続テスト'}
            </button>
            {existing && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleClear}
              >
                <Trash2 size={15} />
                <span>削除</span>
              </button>
            )}
          </div>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            閉じる
          </button>
        </div>

        <details style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 700, marginBottom: '0.4rem' }}>
            Firestore ルール（テスト期間終了後の設定例）
          </summary>
          <div style={{ position: 'relative' }}>
            <pre className="code-block">{FIRESTORE_RULES_SNIPPET}</pre>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleCopyRules}
              style={{ marginTop: '0.4rem' }}
            >
              <Copy size={13} />
              <span>{copiedRules ? 'コピーしました！' : 'ルールをコピー'}</span>
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
