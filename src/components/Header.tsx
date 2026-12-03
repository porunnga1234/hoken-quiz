import { BookOpen, Flame, Layers, Settings, Swords } from 'lucide-react';

export type AppTab = 'home' | 'flashcards' | 'battle';

interface HeaderProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  firebaseReady: boolean;
  onOpenFirebaseModal: () => void;
}

export function Header({
  activeTab,
  onChangeTab,
  firebaseReady,
  onOpenFirebaseModal,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand"
          onClick={() => onChangeTab('home')}
        >
          <div className="brand-icon" aria-hidden="true">
            <BookOpen size={20} />
          </div>
          <div>
            <div className="brand-title">保健マスター</div>
            <div className="brand-sub">高校保健 第3章・第4章 定期テスト対策</div>
          </div>
        </button>

        <nav className="nav-tabs" aria-label="メインメニュー">
          <button
            type="button"
            id="nav-tab-home"
            className={`nav-tab ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => onChangeTab('home')}
          >
            <Flame size={16} />
            <span>クイズ演習</span>
          </button>
          <button
            type="button"
            id="nav-tab-flashcards"
            className={`nav-tab ${activeTab === 'flashcards' ? 'active' : ''}`}
            onClick={() => onChangeTab('flashcards')}
          >
            <Layers size={16} />
            <span>暗記カード</span>
          </button>
          <button
            type="button"
            id="nav-tab-battle"
            className={`nav-tab ${activeTab === 'battle' ? 'active' : ''}`}
            onClick={() => onChangeTab('battle')}
          >
            <Swords size={16} />
            <span>リアルタイム対戦</span>
          </button>
        </nav>

        <button
          type="button"
          id="btn-open-firebase-modal"
          className={`fb-status-btn ${firebaseReady ? 'connected' : ''}`}
          onClick={onOpenFirebaseModal}
          title="Firebase 接続設定"
        >
          <span className={`status-dot ${firebaseReady ? 'connected' : ''}`} />
          <Settings size={14} />
          <span>{firebaseReady ? 'Firebase接続済' : 'Firebase設定'}</span>
        </button>
      </div>
    </header>
  );
}
