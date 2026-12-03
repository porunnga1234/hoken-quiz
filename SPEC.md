# 高校保健 定期テスト対策アプリ 設計書 (`SPEC.md`)

## 1. プロジェクト概要と Non-Goals

### 1.1 目的
高校保健（第3章「生涯を通じる健康」・第4章「健康を支える環境づくり」、教科書＋資料集 全10単元）の定期テストで高得点を取るための専用・多機能Web学習アプリ。
5種類の出題形式、保健特化の3大特訓モード、制限時間付き模擬テスト、赤シートまとめ、苦手分析ダッシュボードを備える。

### 1.2 Non-Goals（今回あえて作らないもの）
Antigravityの消費枠を抑えつつ学習機能を最大化するため、以下はスコープ外とする。
- バックエンドサーバー・外部DB・ログイン認証機能
- ビルドツール（Webpack / Vite / npmパッケージ）や外部JSライブラリ依存
- 他科目用の汎用デッキ管理・JSON作成エディタ機能（データファイルは `data/questions.json` 固定。開発中は `data/sample_questions.json` を使用）

---

## 2. 技術スタックと制約

- **言語**: HTML5 / CSS3（CSS Custom Properties + Flexbox/Grid） / Vanilla JavaScript（ES2022 Modules）
- **ビルド構成**: ビルド不要の完全静的構成（ローカル簡易サーバーおよび GitHub Pages でそのまま動作）
- **対応端末**: スマートフォン縦持ち（片手操作最優先）＋ PCブラウザ（キーボードショートカット対応）
- **データ永続化**: `localStorage`（＋学習履歴のJSONバックアップ／復元機能）
- **効果音**: 外部音声ファイル不要の Web Audio API による軽量シンセ音（ON/OFF切替可）

---

## 3. ディレクトリ・ファイル構成

責務ごとにファイルを厳密に分離し、Antigravityでスレッドを分けても1〜2ファイルの参照で作業できる構成にする。

```text
/
├── SPEC.md                     # 本設計書
├── index.html                  # 単一HTMLエントリーポイント（各ビューの骨格）
├── css/
│   └── style.css               # テーマ（ライト/ダーク）・文字サイズ・赤シート・レスポンシブUI
├── js/
│   ├── app.js                  # 画面遷移・状態管理・キーボードショートカット制御
│   ├── storage.js              # localStorage読み書き・習熟度/メモ/履歴管理・バックアップ
│   ├── quizEngine.js           # 出題抽出・シャッフル・正規化採点・簡易SRS・模擬テスト管理
│   ├── uiRenderer.js           # 5形式の問題UI・比較表・解説・赤シート・ダッシュボード描画
│   └── sound.js                # Web Audio API による正解/不正解/完了の軽量効果音
└── data/
    └── sample_questions.json   # 開発・検証用データ（全5形式・5問）※完成後に本番データへ差替
```

---

## 4. データ構造（厳密なスキーマ定義）

### 4.1 問題データ JSON スキーマ（`schemaVersion: "1.0"`）
`data/sample_questions.json` の構造に完全準拠する。

```json
{
  "schemaVersion": "1.0",
  "deck": {
    "id": "string",
    "subject": "高校保健",
    "title": "string",
    "description": "string",
    "createdAt": "YYYY-MM-DD"
  },
  "units": [
    {
      "id": "ch3_08",
      "chapter": "第3章 生涯を通じる健康",
      "title": "8 働くことと健康",
      "pages": "教科書 p.100-101 / 資料集 p.98-99"
    }
  ],
  "questions": [ "...QuestionObject" ]
}
```

#### 共通フィールド
| キー | 型 | 必須 | 説明 |
| :--- | :--- | :---: | :--- |
| `id` | string | 必須 | 一意の問題ID（進捗・ブックマーク・メモのキー） |
| `unitId` | string | 必須 | `units[].id` に対応 |
| `type` | string | 必須 | `"multi_blank"` \| `"single_choice"` \| `"true_false"` \| `"short_answer"` \| `"matching"` |
| `difficulty` | string | 任意 | `"basic"` \| `"normal"` \| `"hard"` |
| `tags` | string[] | 任意 | 特訓モード・苦手分析用タグ（例: `["過労死ライン", "統計", "水質汚濁"]`） |
| `prompt` | string | 必須 | 問題文 |
| `hint` | string | 任意 | ヒント（タップで展開） |
| `explanation` | string | 必須 | 解説文 |
| `sourceRef` | string | 任意 | 教材の出典（例: `"教科書 p.114 図1"`） |
| `referenceTable` | object | 任意 | `{ "caption": string, "headers": string[], "rows": string[][] }` |

#### 形式別固有フィールド（全5形式）
1. **`multi_blank`（複数穴埋め）**
   - `template`: 空欄を `{{0}}`, `{{1}}`, ... で表した本文
   - `blanks`: `{ "index": number, "answer": string, "acceptableAnswers": string[], "choices"?: string[], "unit"?: string }[]`
   - 入力方式：「選択肢タップ（`choices`使用）」と「キーボード入力」を切替可能
2. **`single_choice`（単一選択4択）**
   - `choices`: `{ "id": string, "text": string, "rationale"?: string }[]`
   - `correctChoiceId`: `string`
3. **`true_false`（○×正誤判定）**
   - `answer`: `boolean`（`true` = ○, `false` = ×）
4. **`short_answer`（用語記述）**
   - `answer`: `string`（模範解答表示用）
   - `acceptableAnswers`: `string[]`（表記揺れ・別解配列）
5. **`matching`（ペアマッチング）**
   - `pairs`: `{ "id": string, "left": string, "right": string }[]`（左項目とシャッフルされた右項目をすべて紐づけるUI）

### 4.2 `localStorage` 保存スキーマ（プレフィックス: `hokenApp_v1_`）

- **`hokenApp_v1_progress`**: 問題IDごとの習熟度・メモ・ブックマーク
  ```json
  {
    "q_sample_01": {
      "status": "mastered",
      "streak": 2,
      "correctCount": 3,
      "wrongCount": 1,
      "bookmarked": true,
      "memo": "月45・80・100をセットで覚える",
      "lastAnsweredAt": "2026-12-02T19:00:00Z",
      "nextReviewAt": "2026-12-05T19:00:00Z"
    }
  }
  ```
  - `status` 遷移ルール：
    - `"unanswered"`: 未回答
    - `"weak"`: 不正解、「わからない」、または正解後に「自信なし（△）」を選択（`streak = 0`, `nextReviewAt = 今すぐ`）
    - `"learning"`: 「自信あり（○）」で1回正解（`streak = 1`, `nextReviewAt = +1日`）
    - `"mastered"`: 「自信あり（○）」で連続2回以上正解（`streak >= 2`, `nextReviewAt = +3日`）
- **`hokenApp_v1_stats`**: `{ "totalAnswered": number, "studyDates": string[], "mockHistory": { "date": string, "score": number, "total": number, "timeSec": number }[] }`
- **`hokenApp_v1_settings`**: `{ "theme": "light"|"dark", "fontSize": "normal"|"large", "sound": true, "blankMode": "choices"|"keyboard", "shuffleChoices": true }`

---

## 5. 画面構成と機能一覧

```mermaid
stateDiagram-v2
    [*] --> Home : 起動
    Home --> QuizSetup : 単元・詳細フィルタ演習
    Home --> QuizPlay : 3大特訓 / 今日の復習 / 模擬テスト開始
    Home --> SummaryView : 赤シート直前まとめ
    Home --> Dashboard : 成績・苦手分析＆設定
    QuizSetup --> QuizPlay : スタート
    QuizPlay --> QuizResult : 全問終了
    QuizResult --> QuizPlay : 間違い＆△だけ解き直し
    QuizResult --> Home : ホームへ
    SummaryView --> Home : 戻る
    Dashboard --> Home : 戻る
```

### 1. ホーム画面 (`Home`)
- **学習サマリーヘッダー**: 全体習得率プログレスバー、連続学習日数（ストリーク）、復習推奨（期限到来＋苦手）件数バッジ
- **クイック開始ボタン**:
  - **「今日の復習」**（`weak` または `nextReviewAt` 到来問題を優先出題）
  - **「本番模擬テスト」**（全範囲からランダム20問［データ不足時は全問］・制限時間15分・最後にまとめて採点）
- **保健専用・3大特訓カード**:
  1. **数値・基準値スパルタ**（タグ・形式から数値系・`multi_blank` を優先抽出）
  2. **汚染物質 × 健康影響**（`matching`・大気/水質/土壌汚染タグを抽出）
  3. **法律・制度・グラフ正誤**（`true_false`・統計/法律/制度タグを抽出）
- **章別・単元別リスト**: 第3章・第4章ごとに単元カード（教科書・資料集ページ、習得率バー、タップでその単元を即演習）
- **下部ナビゲーション（スマホ片手操作用）**: ホーム / 条件演習 / 赤シート / 分析・設定

### 2. 詳細フィルタ演習画面 (`QuizSetup`)
- 単元チェックボックス（第3章一括・第4章一括・全選択/解除）
- 出題形式フィルタ（全5形式から複数選択可）
- 習熟度フィルタ（すべて / 未回答 / 苦手・△ / 習得済み以外 / ★ブックマークのみ）
- 難易度フィルタ（すべて / basic / normal / hard）
- 問題数（5 / 10 / 20 / 全問）、出題順（ランダム / 順番通り）、穴埋め方式（選択肢タップ / キーボード入力）
- 条件に一致する問題数をリアルタイム表示（0件時は開始ボタン無効化）

### 3. クイズプレイ画面 (`QuizPlay`)
- **上部バー**: 進捗バー（`3 / 10`）、模擬テスト時は残り時間タイマー、出典バッジ（`sourceRef`）、★ブックマークトグル、中断ボタン
- **問題エリア**: 問題文、ヒント開閉ボタン、5形式それぞれの専用解答UI
- **操作**: 「解答する」「わからない（解説を見る）」（※模擬テストモードでは解説を隠して「次へ」で進み、最後に一括採点）
- **即時解説エリア（通常モード）**:
  - 正誤バナー＋模範解答
  - 正解時の自己評価ボタン **「自信あり（○）」／「自信なし・要復習（△）」**
  - 解説文、`single_choice` の選択肢別解説（`rationale`）、`referenceTable` の比較表表示
  - **自分用メモ入力欄**（1行メモを保存・次回解説時に表示）
  - 「次の問題へ」ボタン
- **PCキーボードショートカット**: `1〜4`（4択選択）、`O`/`X`（○×選択）、`Enter`（解答確定／次へ）、`B`（ブックマーク）

### 4. 結果・復習画面 (`QuizResult`)
- スコア・正答率・所要時間・模擬テスト時は評価ランク（S/A/B/C）
- 全問の正誤・△・出典一覧（タップで解説と参照表をアコーディオン展開）
- **「間違えた・△問題だけ今すぐ解き直す」** ボタン

### 5. 赤シート直前まとめ画面 (`SummaryView`)
- 単元タブ切替＋「★ブックマークのみ表示」フィルタ
- 各問題の重要解答を赤いマスクで表示し、タップで個別開閉＋画面上部に「すべて隠す／すべて表示」ボタン
- `referenceTable` を持つ問題は、テスト直前に見返しやすい「比較表まとめ」としても一覧表示

### 6. 成績・苦手分析＆設定画面 (`Dashboard`)
- **苦手タグランキング**: 正答率が低いタグ上位5件を棒グラフ表示し、タップでそのタグの問題を即演習
- **単元別マスター状況** & **模擬テスト履歴一覧**
- **表示・操作設定**: ライト／ダークモード、文字サイズ（標準／大）、効果音ON/OFF、選択肢シャッフルON/OFF
- **学習データ管理**: 学習履歴のJSONエクスポート／インポート、進捗リセット（確認ダイアログ付き）

---

## 6. コアロジックとエッジケース仕様

- **文字列正規化 (`quizEngine.js`)**: `short_answer` と `multi_blank`（キーボード入力）では、入力値と `acceptableAnswers` の双方に `normalize("NFKC")` → 空白除去 → 小文字化を適用して判定する。
- **複数穴埋め (`multi_blank`)**: 全空欄正解で問題正解。不正解時は空欄ごとに正誤を色分け表示。`choices` が未定義の空欄は自動でキーボード入力にフォールバック。
- **マッチング (`matching`)**: 左項目をタップ→右項目をタップでペア紐づけ（再タップで解除）。全ペア完全一致で正解、不正解時は誤ったペアを赤表示して正しい対応を提示。
- **エッジケース**:
  - 出題対象0件時はメッセージを表示し開始不可にする。
  - `localStorage` 破損時は `try-catch` で安全に初期化。
  - `fetch("./data/sample_questions.json")` 失敗時はエラーメッセージと再試行ボタンを表示。
  - 回答途中の中断・リロードでも、1問解答ごとに即時保存されるため進捗は失われない（模擬テスト途中離脱時は確認ダイアログを表示）。
  - HTML描画時は外部文字列を必ずエスケープしXSSを防止する。

---

## 7. 実装マイルストーン（Antigravity用：1機能＝1スレッド分割計画）

| Phase | 実装スコープ | 主な対象ファイル | 完了条件（動作確認チェックリスト） |
| :---: | :--- | :--- | :--- |
| **Phase 1** | **骨格＋全5形式プレイ＆正規化採点＋効果音** | `index.html`, `css/style.css`, `js/quizEngine.js`, `js/uiRenderer.js`, `js/sound.js`, `js/app.js` | `sample_questions.json`（5問）の全5形式（複数穴埋め［選択＆入力］・4択・○×・用語記述・マッチング）が解答・採点・解説＆比較表表示でき、PCショートカットが動く |
| **Phase 2** | **進捗保存・簡易SRS・詳細フィルタ・3大特訓・解き直し** | `js/storage.js`, `js/quizEngine.js`, `js/app.js` | 習熟度4段階・△評価・★ブックマーク・自分用メモが `localStorage` に保存される。単元別・詳細フィルタ・3大特訓・今日の復習・間違い解き直しが動作する |
| **Phase 3** | **本番模擬テストモード（タイマー・一括採点・履歴）** | `js/quizEngine.js`, `js/uiRenderer.js`, `js/app.js` | 15分カウントダウンタイマー付きで解説を隠して全問解き、終了後に一括採点・ランク表示・履歴保存が動作する |
| **Phase 4** | **赤シート直前まとめ画面** | `js/uiRenderer.js`, `css/style.css`, `js/app.js` | 単元別・★フィルタ付きで赤シートの個別／一括開閉、および比較表カード一覧がスマホ幅でも崩れず表示される |
| **Phase 5** | **成績ダッシュボード・苦手分析・設定・バックアップ＆UI仕上げ** | `js/uiRenderer.js`, `js/storage.js`, `css/style.css`, `js/app.js` | 苦手タグ分析、ライト/ダーク切替、文字サイズ切替、学習履歴のJSONエクスポート/インポート、スマホ幅（375px）での最終確認が完了する |

---

## 8. エージェント向け実装ルール（Agent Guidelines）

1. **スキーマ厳守**: `data/sample_questions.json` のキー名・型・5つの `type` 名を無断変更しない。
2. **最小データ開発**: 開発・検証は `data/sample_questions.json`（5問）のみで行い、教材 `.md` ファイルや本番用の大量問題ファイルは読み込まない。
3. **Phase厳守**: 指示された Phase の対象ファイルと完了条件のみを実装する。
4. **ブラウザ自動操作の抑制**: 動作確認はユーザー側ブラウザで行うため、エージェントによる過剰な自動ブラウザ操作やスクリーンショット取得ループは行わず、変更点と確認項目のみを簡潔に報告する。