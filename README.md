# 保健マスター（hoken-quiz）

高校保健 定期テスト対策 Web学習アプリ（第3章・第4章）

- 公開URL（GitHub Pages）: https://porunnga1234.github.io/hoken-quiz/

## 主な機能
- **クイズ演習（第3章・第4章 全60問）**: 単元別演習、ランダム10問テスト、苦手・未回答・保存問題の復習
- **重要語句 暗記カード**: 第3章・第4章の頻出キーワードをカード形式で暗記
- **リアルタイム対戦モード（Firebase Cloud Firestore）**:
  - ルームコード（6桁）を作成して友だちとリアルタイム1対1対戦（スピードボーナス付き）
  - 設定不要で遊べる「CPU対戦」も搭載

## Firebase（リアルタイム対戦）の設定方法
1. [Firebase Console](https://console.firebase.google.com/) で新規プロジェクトを作成
2. 「Firestore Database」を作成（テストモードで開始）
3. プロジェクト設定 → マイアプリ → ウェブアプリ（`</>`）を追加し、`firebaseConfig` をコピー
4. 公開サイトの右上「Firebase設定」ボタンから `firebaseConfig` を貼り付けて「保存して接続テスト」を実行

※ リポジトリに直接埋め込む場合は `src/config/firebaseConfig.ts` または環境変数（`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID` 等）に設定し、`npm run build` してください。

## 開発コマンド
```bash
npm install
npm run dev      # ローカル開発サーバー
npm run build    # docs/ へ本番ビルド（GitHub Pages用）
```
