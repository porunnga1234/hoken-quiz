/**
 * 全ビュー・5形式問題UI・比較表・解説レンダラー（Phase 2）
 */

import {
  MOCK_COUNT_OPTIONS,
  MOCK_SCOPE_OPTIONS,
  MOCK_TIME_MINUTES_OPTIONS,
  SPECIAL_TRAININGS,
  SPECIAL_TRAINING_TAGS,
  buildRedSheetUnitData,
  computeProgressSummary,
  isAnswerReady,
} from "./quizEngine.js";

const TYPE_LABELS = {
  choice: "4択問題",
  multi_blank: "複数穴埋め",
  true_false: "正誤判定（○×）",
  text_input: "用語記述",
  multi_select: "複数選択",
};

const ALL_QUESTION_TYPES = ["choice", "multi_blank", "true_false", "text_input", "multi_select"];

const DIFFICULTY_LABELS = {
  basic: "基礎",
  standard: "標準",
  normal: "標準",
  hard: "応用",
};

const STATUS_META = {
  unanswered: { label: "未回答", className: "badge-status-unanswered" },
  weak: { label: "苦手・△", className: "badge-status-weak" },
  learning: { label: "学習中", className: "badge-status-learning" },
  mastered: { label: "習得済", className: "badge-status-mastered" },
};

/**
 * XSS防止用HTMLエスケープ
 * @param {any} raw
 * @returns {string}
 */
export function escapeHtml(raw) {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatDuration(seconds) {
  const sec = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return `${rem}秒`;
  return `${mins}分${rem}秒`;
}

export function formatTimer(seconds) {
  const sec = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function getStatusNextReviewText(progressEntry) {
  const status = progressEntry?.status || "unanswered";
  if (status === "mastered") {
    return `習得済（連続${progressEntry.streak || 2}回正解・次回復習 +3日）`;
  }
  if (status === "learning") {
    return `学習中（連続${progressEntry.streak || 1}回正解・次回復習 +1日）`;
  }
  if (status === "weak") {
    return "苦手・要復習（今日の復習対象に追加）";
  }
  return "未回答";
}

/**
 * 読み込み中・エラー表示を描画する
 */
export function renderStatusView(container, { loading = false, errorMessage = "" }) {
  if (loading) {
    container.innerHTML = `
      <p class="status-message">問題データを読み込んでいます…</p>
    `;
    return;
  }

  container.innerHTML = `
    <p class="status-message status-error">${escapeHtml(errorMessage)}</p>
    <button type="button" class="btn btn-primary" data-action="retry-load" id="btn-retry-load">
      再読み込みする
    </button>
  `;
}

/**
 * ホーム画面を描画する（Phase 2: 習熟度サマリー・今日の復習・詳細フィルタ・3大特訓・単元別進捗）
 */
export function renderHomeView(
  container,
  { deckData, progressMap, stats, studyStreak, storageNotice, trainingCounts }
) {
  const questions = deckData.questions || [];
  const units = deckData.units || [];
  const overall = computeProgressSummary(questions, progressMap);

  const storageNoticeHtml = storageNotice
    ? `
      <div class="notice-banner notice-warn" role="alert">
        <div class="notice-body">
          <strong>保存データの復旧通知:</strong> ${escapeHtml(storageNotice)}
        </div>
        <button type="button" class="notice-close-btn" data-action="dismiss-storage-notice" aria-label="通知を閉じる">
          ✕
        </button>
      </div>
    `
    : "";

  const reviewActionHtml =
    overall.dueCount > 0
      ? `
        <button
          type="button"
          class="btn btn-review"
          id="btn-start-review"
          data-action="start-review"
        >
          🔁 今日の復習を始める
          <span class="btn-count-pill">${overall.dueCount}問</span>
        </button>
      `
      : `
        <div class="empty-inline-box" id="review-empty-fallback">
          <div class="empty-inline-title">🔁 今日の復習（対象 0件）</div>
          <p class="empty-inline-desc">
            現在、間違えた問題や自信なし（△）・復習期限到来の問題はありません。単元別演習や3大特訓から学習を進めましょう。
          </p>
        </div>
      `;

  const trainingCardsHtml = SPECIAL_TRAININGS.map((training) => {
    const count = trainingCounts?.[training.id] ?? 0;
    const tagChips = training.tags
      .map((tag) => `<span class="training-tag-chip">${escapeHtml(tag)}</span>`)
      .join("");

    return `
      <button
        type="button"
        class="training-card"
        data-action="start-training"
        data-training-id="${escapeHtml(training.id)}"
        ${count === 0 ? "disabled" : ""}
      >
        <div class="training-card-head">
          <span class="training-title">${escapeHtml(training.title)}</span>
          <span class="unit-count-badge ${count === 0 ? "is-empty" : ""}">${count}問</span>
        </div>
        <p class="training-subtitle">${escapeHtml(training.subtitle)}</p>
        <div class="training-tags-row">${tagChips}</div>
        ${
          count === 0
            ? `<p class="training-empty-note">現在のデータに該当問題がありません（0件）</p>`
            : ""
        }
      </button>
    `;
  }).join("");

  const unitCardsHtml = units
    .map((unit) => {
      const unitQuestions = questions.filter((q) => q.unitId === unit.id);
      const unitStats = computeProgressSummary(unitQuestions, progressMap);
      const unitTitle = unit.name || unit.title || unit.id;
      const unitPages = unit.pages ? `<span class="unit-pages">${escapeHtml(unit.pages)}</span>` : "";

      return `
        <button
          type="button"
          class="unit-card"
          data-action="start-unit"
          data-unit-id="${escapeHtml(unit.id)}"
          ${unitStats.total === 0 ? "disabled" : ""}
        >
          <div class="unit-card-main">
            <div class="unit-card-top">
              <span class="unit-name">${escapeHtml(unitTitle)}</span>
              <span class="unit-count-badge">${unitStats.total}問</span>
            </div>
            ${unitPages}
            <div class="unit-progress-row">
              <div class="progress-track progress-track-sm">
                <div class="progress-fill" style="width: ${unitStats.masteryRate}%;"></div>
              </div>
              <span class="unit-mastery-text">習得 ${unitStats.mastered}/${unitStats.total}（${unitStats.masteryRate}%）</span>
            </div>
          </div>
        </button>
      `;
    })
    .join("");

  container.innerHTML = `
    ${storageNoticeHtml}

    <div class="hero-card">
      <div class="hero-top-row">
        <span class="subject-eyebrow">${escapeHtml(deckData.subject || "高校保健")}</span>
        <span class="streak-badge" title="連続学習日数">🔥 ${studyStreak}日連続</span>
      </div>
      <h1 class="hero-title" id="home-deck-title">${escapeHtml(deckData.title || "定期テスト対策")}</h1>
      <p class="hero-desc">${escapeHtml(deckData.description || "")}</p>

      <div class="mastery-summary-box">
        <div class="mastery-header-row">
          <span class="mastery-label">全体習得率</span>
          <span class="mastery-pct">${overall.masteryRate}% <small>（${overall.mastered} / ${overall.total}問 習得済）</small></span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuenow="${overall.masteryRate}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-fill" style="width: ${overall.masteryRate}%;"></div>
        </div>
        <div class="status-breakdown-row">
          <span class="status-dot-chip is-mastered">習得済 ${overall.mastered}</span>
          <span class="status-dot-chip is-learning">学習中 ${overall.learning}</span>
          <span class="status-dot-chip is-weak">苦手・△ ${overall.weak}</span>
          <span class="status-dot-chip is-unanswered">未回答 ${overall.unanswered}</span>
          <span class="status-dot-chip is-bookmark">★ ${overall.bookmarked}</span>
        </div>
        <div class="kpi-sub-row">
          <span>累計解答数: <strong>${stats?.totalAnswered || 0}回</strong></span>
          <span>復習推奨: <strong>${overall.dueCount}件</strong></span>
        </div>
      </div>

      <div class="review-action-wrap">
        ${reviewActionHtml}
      </div>

      <div class="phase3-quick-actions">
        <button
          type="button"
          class="btn btn-mock"
          id="btn-open-mock-setup"
          data-action="open-mock-setup"
          ${questions.length === 0 ? "disabled" : ""}
        >
          ⏱ 本番模擬テスト
          ${
            stats?.mockHistory?.length > 0
              ? `<span class="btn-count-pill">前回 ${stats.mockHistory[0].score}/${stats.mockHistory[0].total}</span>`
              : ""
          }
        </button>
        <button
          type="button"
          class="btn btn-redsheet"
          id="btn-open-summary"
          data-action="open-summary"
          ${questions.length === 0 ? "disabled" : ""}
        >
          🟥 赤シート暗記まとめ
        </button>
      </div>

      <div class="start-actions">
        <button
          type="button"
          class="btn btn-primary"
          id="btn-open-setup"
          data-action="open-setup"
          ${questions.length === 0 ? "disabled" : ""}
        >
          🎯 詳細フィルタ演習
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          id="btn-start-shuffle"
          data-action="start-shuffle"
          ${questions.length === 0 ? "disabled" : ""}
        >
          シャッフル全問演習
        </button>
      </div>
      <div class="quick-sub-action">
        <button
          type="button"
          class="btn-text-link"
          id="btn-start-all"
          data-action="start-all"
          ${questions.length === 0 ? "disabled" : ""}
        >
          全${questions.length}問を順番通りに演習する →
        </button>
      </div>
    </div>

    <h2 class="section-heading">
      <span>保健専用・3大特訓</span>
      <span class="section-sub-label">タグ別ピンポイント対策</span>
    </h2>
    <div class="training-grid">
      ${trainingCardsHtml}
    </div>

    <h2 class="section-heading">
      <span>単元ごとに演習</span>
      <span class="section-sub-label">${units.length}単元</span>
    </h2>
    <div class="unit-list">
      ${unitCardsHtml}
    </div>

    <div class="shortcut-guide" aria-label="PCキーボードショートカット案内">
      <p class="shortcut-guide-title">PCキーボード操作に対応</p>
      <div class="shortcut-items">
        <span><kbd>1</kbd>〜<kbd>4</kbd> 選択肢を選択</span>
        <span><kbd>O</kbd> / <kbd>X</kbd> 正誤判定（○ / ×）</span>
        <span><kbd>H</kbd> ヒント開閉</span>
        <span><kbd>B</kbd> ★ブックマーク</span>
        <span><kbd>Enter</kbd> 解答する・次の問題へ</span>
      </div>
    </div>
  `;
}

/**
 * 詳細フィルタ演習画面（QuizSetup）を描画する
 */
export function renderSetupView(container, { deckData, setupState, matchedCount }) {
  const units = deckData.units || [];
  const questions = deckData.questions || [];
  const selectedUnitSet = new Set(setupState.unitIds);
  const selectedTypeSet = new Set(setupState.types);
  const selectedTagSet = new Set(setupState.trainingTags);

  const hasCh3 = units.some((u) => u.id.startsWith("ch3_"));
  const hasCh4 = units.some((u) => u.id.startsWith("ch4_"));

  const unitCheckboxesHtml = units
    .map((unit) => {
      const count = questions.filter((q) => q.unitId === unit.id).length;
      const checked = selectedUnitSet.has(unit.id);
      const unitTitle = unit.name || unit.title || unit.id;
      return `
        <label class="filter-check-item ${checked ? "is-checked" : ""}">
          <input
            type="checkbox"
            data-setup-unit="${escapeHtml(unit.id)}"
            ${checked ? "checked" : ""}
          />
          <span class="filter-check-label">${escapeHtml(unitTitle)}</span>
          <span class="filter-check-count">${count}問</span>
        </label>
      `;
    })
    .join("");

  const typeChipsHtml = ALL_QUESTION_TYPES.map((typeKey) => {
    const active = selectedTypeSet.has(typeKey);
    const count = questions.filter((q) => q.type === typeKey).length;
    return `
      <button
        type="button"
        class="filter-chip ${active ? "is-active" : ""}"
        data-action="setup-toggle-type"
        data-type="${escapeHtml(typeKey)}"
        aria-pressed="${active ? "true" : "false"}"
      >
        ${escapeHtml(TYPE_LABELS[typeKey] || typeKey)} <small>(${count})</small>
      </button>
    `;
  }).join("");

  const trainingTagChipsHtml = SPECIAL_TRAINING_TAGS.map((tag) => {
    const active = selectedTagSet.has(tag);
    return `
      <button
        type="button"
        class="filter-chip ${active ? "is-active" : ""}"
        data-action="setup-toggle-training-tag"
        data-tag="${escapeHtml(tag)}"
        aria-pressed="${active ? "true" : "false"}"
      >
        ${escapeHtml(tag)}
      </button>
    `;
  }).join("");

  const masteryOptions = [
    { value: "all", label: "すべて" },
    { value: "unanswered", label: "未回答" },
    { value: "weak", label: "苦手・△" },
    { value: "not_mastered", label: "習得済み以外" },
    { value: "bookmarked", label: "★ブックマークのみ" },
  ];

  const masteryHtml = masteryOptions
    .map(
      (opt) => `
      <button
        type="button"
        class="filter-chip ${setupState.mastery === opt.value ? "is-active" : ""}"
        data-action="setup-set-option"
        data-field="mastery"
        data-value="${opt.value}"
        aria-pressed="${setupState.mastery === opt.value ? "true" : "false"}"
      >
        ${opt.label}
      </button>
    `
    )
    .join("");

  const difficultyOptions = [
    { value: "all", label: "すべて" },
    { value: "basic", label: "基礎" },
    { value: "standard", label: "標準" },
    { value: "hard", label: "応用" },
  ];

  const difficultyHtml = difficultyOptions
    .map(
      (opt) => `
      <button
        type="button"
        class="filter-chip ${setupState.difficulty === opt.value ? "is-active" : ""}"
        data-action="setup-set-option"
        data-field="difficulty"
        data-value="${opt.value}"
        aria-pressed="${setupState.difficulty === opt.value ? "true" : "false"}"
      >
        ${opt.label}
      </button>
    `
    )
    .join("");

  const limitOptions = [
    { value: "5", label: "5問" },
    { value: "10", label: "10問" },
    { value: "20", label: "20問" },
    { value: "all", label: "全問" },
  ];

  const limitHtml = limitOptions
    .map(
      (opt) => `
      <button
        type="button"
        class="filter-chip ${String(setupState.limit) === opt.value ? "is-active" : ""}"
        data-action="setup-set-option"
        data-field="limit"
        data-value="${opt.value}"
      >
        ${opt.label}
      </button>
    `
    )
    .join("");

  const effectiveCount =
    setupState.limit === "all"
      ? matchedCount
      : Math.min(matchedCount, Number(setupState.limit) || matchedCount);

  container.innerHTML = `
    <div class="setup-topbar">
      <button type="button" class="btn-quit" data-action="go-home">← ホームへ戻る</button>
      <h1 class="setup-heading" id="setup-heading">詳細フィルタ演習</h1>
      <button type="button" class="btn-text-link" data-action="setup-reset">条件リセット</button>
    </div>

    <div class="setup-card">
      <div class="setup-group">
        <div class="setup-group-head">
          <h2 class="setup-group-title">1. 単元</h2>
          <div class="setup-quick-btns">
            <button type="button" class="btn-mini" data-action="setup-select-units" data-scope="all">全選択</button>
            <button type="button" class="btn-mini" data-action="setup-select-units" data-scope="none">全解除</button>
            ${hasCh3 ? `<button type="button" class="btn-mini" data-action="setup-select-units" data-scope="ch3">第3章のみ</button>` : ""}
            ${hasCh4 ? `<button type="button" class="btn-mini" data-action="setup-select-units" data-scope="ch4">第4章のみ</button>` : ""}
          </div>
        </div>
        <div class="filter-check-list">${unitCheckboxesHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">2. 出題形式</h2>
        <div class="filter-chip-row">${typeChipsHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">3. 保健特訓タグ（任意・複数選択可）</h2>
        <p class="helper-caption">未選択の場合はすべてのタグを対象にします</p>
        <div class="filter-chip-row">${trainingTagChipsHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">4. 習熟度・ブックマーク</h2>
        <div class="filter-chip-row">${masteryHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">5. 難易度</h2>
        <div class="filter-chip-row">${difficultyHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">6. 出題設定</h2>
        <div class="setup-inline-options">
          <div>
            <div class="setup-sub-label">問題数</div>
            <div class="filter-chip-row">${limitHtml}</div>
          </div>
          <div>
            <div class="setup-sub-label">出題順</div>
            <div class="filter-chip-row">
              <button type="button" class="filter-chip ${setupState.order === "random" ? "is-active" : ""}" data-action="setup-set-option" data-field="order" data-value="random">ランダム</button>
              <button type="button" class="filter-chip ${setupState.order === "sequential" ? "is-active" : ""}" data-action="setup-set-option" data-field="order" data-value="sequential">順番通り</button>
            </div>
          </div>
          <div>
            <div class="setup-sub-label">穴埋め方式</div>
            <div class="filter-chip-row">
              <button type="button" class="filter-chip ${setupState.blankMode === "wordBank" ? "is-active" : ""}" data-action="setup-set-option" data-field="blankMode" data-value="wordBank">語群タップ</button>
              <button type="button" class="filter-chip ${setupState.blankMode === "keyboard" ? "is-active" : ""}" data-action="setup-set-option" data-field="blankMode" data-value="keyboard">キーボード入力</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="setup-footer-card">
      <div class="setup-match-row">
        <span>条件に一致する問題</span>
        <strong class="setup-match-count ${matchedCount === 0 ? "is-zero" : ""}">${matchedCount}問</strong>
      </div>
      ${
        matchedCount === 0
          ? `
            <div class="empty-inline-box is-warn" role="status">
              <div class="empty-inline-title">該当する問題が0件です</div>
              <p class="empty-inline-desc">
                選択中のフィルタ条件に一致する問題がありません。単元・習熟度・特訓タグの条件を緩めるか、リセットしてください。
              </p>
              <button type="button" class="btn btn-secondary btn-sm" data-action="setup-reset">
                フィルタを初期状態に戻す
              </button>
            </div>
          `
          : ""
      }
      <button
        type="button"
        class="btn btn-primary setup-start-btn"
        id="btn-setup-start"
        data-action="setup-start"
        ${matchedCount === 0 ? "disabled" : ""}
      >
        ${matchedCount === 0 ? "該当問題なし（開始不可）" : `この条件で演習スタート（${effectiveCount}問）`}
      </button>
    </div>
  `;
}

/**
 * 比較表（referenceTable）のHTMLを生成する
 */
export function renderReferenceTableHtml(referenceTable) {
  if (!referenceTable || !Array.isArray(referenceTable.headers) || !Array.isArray(referenceTable.rows)) {
    return "";
  }

  const headersHtml = referenceTable.headers
    .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
    .join("");

  const rowsHtml = referenceTable.rows
    .map(
      (row) =>
        `<tr>${(row || []).map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
    )
    .join("");

  return `
    <div class="exp-section-title">整理・比較表</div>
    <div class="table-scroll-wrap">
      <table class="ref-table">
        <thead>
          <tr>${headersHtml}</tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * multi_blank の {{0}} プレースホルダ付き問題文を描画する
 */
function renderMultiBlankPromptHtml(question, quizUiState) {
  const { userAnswer, activeBlankIndex, gradeResult } = quizUiState;
  const blanksByIndex = new Map((question.blanks || []).map((b) => [Number(b.index), b]));
  const rawPrompt = String(question.prompt ?? "");
  const parts = rawPrompt.split(/\{\{(\d+)\}\}/g);

  return parts
    .map((segment, i) => {
      if (i % 2 === 0) {
        return escapeHtml(segment);
      }
      const blankIdx = Number(segment);
      const blankDef = blanksByIndex.get(blankIdx);
      const label = blankDef?.label || `空欄${blankIdx + 1}`;

      if (gradeResult) {
        const bRes = (gradeResult.blankResults || []).find((r) => r.index === blankIdx);
        if (bRes?.isCorrect) {
          return `<span class="inline-blank-slot is-correct">✓ ${escapeHtml(bRes.userValue)}</span>`;
        }
        const entered = bRes?.userValue ? bRes.userValue : "未入力";
        return `<span class="inline-blank-slot is-wrong">✗ ${escapeHtml(entered)} → ${escapeHtml(
          bRes?.displayAnswer ?? ""
        )}</span>`;
      }

      const currentVal = String(userAnswer?.[blankIdx] ?? "").trim();
      const isFilled = currentVal.length > 0;
      const isActive = activeBlankIndex === blankIdx;
      const classes = [
        "inline-blank-slot",
        isFilled ? "is-filled" : "",
        isActive ? "is-active" : "",
      ]
        .filter(Boolean)
        .join(" ");

      return `<button type="button" class="${classes}" data-action="select-blank-slot" data-blank-index="${blankIdx}">${escapeHtml(
        isFilled ? currentVal : label
      )}</button>`;
    })
    .join("");
}

/**
 * 各出題形式の解答入力エリアを描画する
 */
function renderAnswerControlHtml(question, quizUiState) {
  const { userAnswer, gradeResult, blankInputMode, activeBlankIndex } = quizUiState;
  const isAnswered = Boolean(gradeResult);

  switch (question.type) {
    case "choice": {
      const choices = question.choices || [];
      const buttonsHtml = choices
        .map((choice, idx) => {
          const isSelected = userAnswer === choice.id;
          let stateClass = "";
          if (isAnswered) {
            if (choice.id === question.answer) {
              stateClass = "is-correct";
            } else if (isSelected) {
              stateClass = "is-wrong";
            }
          } else if (isSelected) {
            stateClass = "is-selected";
          }

          return `
            <button
              type="button"
              class="choice-btn ${stateClass}"
              data-action="pick-choice"
              data-choice-id="${escapeHtml(choice.id)}"
              ${isAnswered ? "disabled" : ""}
            >
              <span class="choice-key">${idx + 1}</span>
              <span class="choice-text">${escapeHtml(choice.text)}</span>
            </button>
          `;
        })
        .join("");

      return `
        <p class="helper-caption">正しいものを1つ選択してください（キー 1〜${choices.length}）</p>
        <div class="choice-list">${buttonsHtml}</div>
      `;
    }

    case "multi_select": {
      const choices = question.choices || [];
      const selectedSet = new Set(Array.isArray(userAnswer) ? userAnswer : []);
      const correctSet = new Set(Array.isArray(question.answer) ? question.answer : []);

      const buttonsHtml = choices
        .map((choice, idx) => {
          const isSelected = selectedSet.has(choice.id);
          const isCorrectChoice = correctSet.has(choice.id);
          let stateClass = "";
          if (isAnswered) {
            if (isCorrectChoice) {
              stateClass = "is-correct";
            } else if (isSelected && !isCorrectChoice) {
              stateClass = "is-wrong";
            }
          } else if (isSelected) {
            stateClass = "is-selected";
          }

          const checkMark = isSelected ? "✓" : String(idx + 1);

          return `
            <button
              type="button"
              class="choice-btn ${stateClass}"
              data-action="toggle-multi-choice"
              data-choice-id="${escapeHtml(choice.id)}"
              aria-pressed="${isSelected ? "true" : "false"}"
              ${isAnswered ? "disabled" : ""}
            >
              <span class="choice-key">${escapeHtml(checkMark)}</span>
              <span class="choice-text">${escapeHtml(choice.text)}</span>
            </button>
          `;
        })
        .join("");

      return `
        <p class="helper-caption">当てはまるものをすべて選択してください（複数選択・キー 1〜${choices.length} で切替）</p>
        <div class="choice-list">${buttonsHtml}</div>
      `;
    }

    case "true_false": {
      const options = [
        { val: true, symbol: "○", label: "正しい（Oキー）" },
        { val: false, symbol: "×", label: "誤り（Xキー）" },
      ];

      const buttonsHtml = options
        .map((opt) => {
          const isSelected = userAnswer === opt.val;
          let stateClass = "";
          if (isAnswered) {
            if (question.answer === opt.val) {
              stateClass = "is-correct";
            } else if (isSelected) {
              stateClass = "is-wrong";
            }
          } else if (isSelected) {
            stateClass = "is-selected";
          }

          return `
            <button
              type="button"
              class="tf-btn ${stateClass}"
              data-action="pick-tf"
              data-tf-value="${opt.val}"
              ${isAnswered ? "disabled" : ""}
            >
              <span class="tf-symbol">${opt.symbol}</span>
              <span class="tf-label">${opt.label}</span>
            </button>
          `;
        })
        .join("");

      return `<div class="tf-grid">${buttonsHtml}</div>`;
    }

    case "text_input": {
      const val = typeof userAnswer === "string" ? userAnswer : "";
      let fieldClass = "";
      if (isAnswered) {
        fieldClass = gradeResult.isCorrect ? "is-correct" : "is-wrong";
      }

      return `
        <p class="helper-caption">用語を入力してください（全角・半角・空白の違いは自動で吸収されます）</p>
        <input
          type="text"
          id="text-input-answer"
          class="text-field ${fieldClass}"
          placeholder="ここに解答を入力…"
          value="${escapeHtml(val)}"
          autocomplete="off"
          ${isAnswered ? "disabled" : ""}
        />
      `;
    }

    case "multi_blank": {
      const hasWordBank = Array.isArray(question.wordBank) && question.wordBank.length > 0;
      const effectiveMode = hasWordBank ? blankInputMode : "keyboard";
      const blanks = question.blanks || [];

      const modeSwitchHtml = hasWordBank
        ? `
          <div class="blank-mode-bar">
            <span class="helper-caption" style="margin:0;">解答方式を切替できます</span>
            <div class="segmented-control" role="group" aria-label="穴埋め入力方式">
              <button
                type="button"
                class="segment-btn ${effectiveMode === "wordBank" ? "is-active" : ""}"
                data-action="set-blank-mode"
                data-mode="wordBank"
                ${isAnswered ? "disabled" : ""}
              >
                語群タップ
              </button>
              <button
                type="button"
                class="segment-btn ${effectiveMode === "keyboard" ? "is-active" : ""}"
                data-action="set-blank-mode"
                data-mode="keyboard"
                ${isAnswered ? "disabled" : ""}
              >
                キーボード入力
              </button>
            </div>
          </div>
        `
        : "";

      if (effectiveMode === "wordBank") {
        const currentBlank = blanks.find((b) => b.index === activeBlankIndex) || blanks[0];
        const activeLabel = currentBlank?.label || `空欄${(activeBlankIndex ?? 0) + 1}`;
        const usedValues = new Set(
          Object.values(userAnswer || {}).map((v) => String(v ?? "").trim()).filter(Boolean)
        );

        const chipsHtml = (question.wordBank || [])
          .map(
            (word, idx) => `
              <button
                type="button"
                class="word-chip ${usedValues.has(word) ? "is-used" : ""}"
                data-action="pick-wordbank"
                data-word="${escapeHtml(word)}"
                ${isAnswered ? "disabled" : ""}
              >
                ${idx < 9 ? `<small style="opacity:0.6;margin-right:4px;">${idx + 1}</small>` : ""}${escapeHtml(word)}
              </button>
            `
          )
          .join("");

        return `
          ${modeSwitchHtml}
          <div class="word-bank-panel">
            <div class="word-bank-header">
              <span>入力先: <strong>${escapeHtml(activeLabel)}</strong>（問題文中の枠をタップして変更可）</span>
              ${
                !isAnswered
                  ? `<button type="button" class="btn-clear-blank" data-action="clear-active-blank">この空欄をクリア</button>`
                  : ""
              }
            </div>
            <div class="word-bank-chips">${chipsHtml}</div>
          </div>
        `;
      }

      // キーボード入力モード
      const inputsHtml = blanks
        .map((blank) => {
          const val = String(userAnswer?.[blank.index] ?? "");
          const bRes = isAnswered
            ? (gradeResult.blankResults || []).find((r) => r.index === blank.index)
            : null;
          const statusClass = bRes ? (bRes.isCorrect ? "is-correct" : "is-wrong") : "";

          return `
            <div class="blank-input-row">
              <label class="blank-input-label" for="blank-input-${blank.index}">
                ${escapeHtml(blank.label || `空欄${blank.index + 1}`)}
              </label>
              <input
                type="text"
                id="blank-input-${blank.index}"
                class="text-field ${statusClass}"
                data-blank-input="${blank.index}"
                placeholder="${escapeHtml(blank.label || `空欄${blank.index + 1}`)}を入力…"
                value="${escapeHtml(val)}"
                autocomplete="off"
                ${isAnswered ? "disabled" : ""}
              />
            </div>
          `;
        })
        .join("");

      return `
        ${modeSwitchHtml}
        <div class="blank-inputs-grid">${inputsHtml}</div>
      `;
    }

    default:
      return `<p class="status-error">未対応の問題形式です: ${escapeHtml(question.type)}</p>`;
  }
}

/**
 * 解説パネルを描画する（Phase 2: 自己評価○/△・ステータス更新表示・自分用メモ）
 */
function renderExplanationHtml(question, quizUiState, questionProgress, isLastQuestion) {
  const { gradeResult, confidence } = quizUiState;
  if (!gradeResult) return "";

  const isUnsure = gradeResult.isCorrect && confidence === "unsure";
  const bannerClass = !gradeResult.isCorrect
    ? "is-wrong"
    : isUnsure
    ? "is-unsure"
    : "is-correct";
  const bannerTitle = gradeResult.isCorrect
    ? isUnsure
      ? "△ 正解（自信なし・要復習に登録）"
      : "✓ 正解！"
    : gradeResult.skipped
    ? "解説を確認（パス・要復習に登録）"
    : "✗ 不正解（要復習に登録）";

  const confidenceSelectorHtml = gradeResult.isCorrect
    ? `
      <div class="confidence-box" role="group" aria-label="理解度の自己評価">
        <span class="confidence-label">手応えを記録:</span>
        <div class="confidence-btns">
          <button
            type="button"
            class="confidence-btn ${confidence === "confident" ? "is-active-confident" : ""}"
            data-action="set-confidence"
            data-confidence="confident"
            aria-pressed="${confidence === "confident" ? "true" : "false"}"
          >
            ○ 自信あり
          </button>
          <button
            type="button"
            class="confidence-btn ${confidence === "unsure" ? "is-active-unsure" : ""}"
            data-action="set-confidence"
            data-confidence="unsure"
            aria-pressed="${confidence === "unsure" ? "true" : "false"}"
          >
            △ 自信なし・要復習
          </button>
        </div>
      </div>
    `
    : "";

  const statusMeta = STATUS_META[questionProgress?.status || "unanswered"] || STATUS_META.unanswered;
  const statusUpdateHtml = `
    <div class="status-update-row">
      <span class="badge ${statusMeta.className}">${escapeHtml(statusMeta.label)}</span>
      <span class="status-update-detail">${escapeHtml(getStatusNextReviewText(questionProgress))}</span>
    </div>
  `;

  const blankBreakdownHtml =
    question.type === "multi_blank" && Array.isArray(gradeResult.blankResults)
      ? `
        <div class="blank-breakdown-list">
          ${gradeResult.blankResults
            .map(
              (r) => `
                <div class="blank-breakdown-item">
                  <span>${r.isCorrect ? "✅" : "❌"}</span>
                  <strong>${escapeHtml(r.label)}:</strong>
                  <span>あなたの解答「${escapeHtml(r.userValue || "未入力")}」</span>
                  ${!r.isCorrect ? `<span>→ 正解: <strong>${escapeHtml(r.displayAnswer)}</strong></span>` : ""}
                </div>
              `
            )
            .join("")}
        </div>
      `
      : "";

  let choiceExplanationsHtml = "";
  if (question.choiceExplanations && Array.isArray(question.choices)) {
    const correctIds = new Set(
      Array.isArray(question.answer) ? question.answer : [question.answer]
    );
    const itemsHtml = question.choices
      .filter((c) => question.choiceExplanations[c.id])
      .map((c) => {
        const isCorrectChoice = correctIds.has(c.id);
        return `
          <div class="choice-exp-item ${isCorrectChoice ? "is-correct-choice" : ""}">
            <div class="choice-exp-head">${escapeHtml(c.id.toUpperCase())}. ${escapeHtml(c.text)}</div>
            <div>${escapeHtml(question.choiceExplanations[c.id])}</div>
          </div>
        `;
      })
      .join("");

    if (itemsHtml) {
      choiceExplanationsHtml = `
        <div class="exp-section-title">選択肢ごとの解説</div>
        <div class="choice-exp-list">${itemsHtml}</div>
      `;
    }
  }

  const savedMemo = questionProgress?.memo || "";

  return `
    <div class="explanation-card" id="explanation-panel">
      <div class="judge-banner ${bannerClass}">
        <span class="judge-title">${bannerTitle}</span>
      </div>

      ${confidenceSelectorHtml}
      ${statusUpdateHtml}

      <div class="model-answer-box">
        <div class="model-answer-label">模範解答</div>
        <div class="model-answer-value">${escapeHtml(gradeResult.correctDisplay)}</div>
        ${blankBreakdownHtml}
      </div>

      <div class="exp-section-title">解説</div>
      <p class="exp-body">${escapeHtml(question.explanation || "")}</p>

      ${choiceExplanationsHtml}
      ${renderReferenceTableHtml(question.referenceTable)}

      <div class="memo-box">
        <div class="memo-header-row">
          <label class="exp-section-title" style="margin:0;" for="question-memo-input">📝 自分用メモ（自動保存）</label>
          <span class="memo-saved-indicator" id="memo-saved-indicator">${savedMemo ? "保存済み" : ""}</span>
        </div>
        <input
          type="text"
          id="question-memo-input"
          class="text-field memo-input"
          data-memo-question-id="${escapeHtml(question.id)}"
          placeholder="覚え方のコツやひっかけ注意点を1行でメモ…"
          maxlength="300"
          value="${escapeHtml(savedMemo)}"
          autocomplete="off"
        />
      </div>

      <div class="next-btn-wrap">
        <button type="button" class="btn btn-primary" id="btn-next-question" data-action="next-question">
          ${isLastQuestion ? "結果画面へ進む（Enter）" : "次の問題へ（Enter）"}
        </button>
      </div>
    </div>
  `;
}

/**
 * クイズプレイ画面を描画する（通常演習 / 本番模擬テスト両対応）
 */
export function renderQuizView(
  container,
  { session, unitsMap, quizUiState, canSubmit, questionProgress }
) {
  const isMock = session.mode === "mock";
  const total = session.questions.length;
  const currentNum = session.currentIndex + 1;
  const progressPct = total > 0 ? Math.round((currentNum / total) * 100) : 0;
  const question = session.questions[session.currentIndex];
  const isLastQuestion = currentNum >= total;
  const isAnswered = !isMock && Boolean(quizUiState.gradeResult);

  const unitObj = unitsMap.get(question.unitId);
  const unitLabel = unitObj ? unitObj.name || unitObj.title : question.unitId;
  const typeLabel = TYPE_LABELS[question.type] || question.type;
  const diffKey = question.difficulty || "standard";
  const diffLabel = DIFFICULTY_LABELS[diffKey] || diffKey;
  const diffClass = diffKey === "hard" ? "badge-diff-hard" : "badge-diff-standard";
  const sourceText = question.source || question.sourceRef || "";

  const statusMeta = STATUS_META[questionProgress?.status || "unanswered"] || STATUS_META.unanswered;
  const isBookmarked = Boolean(questionProgress?.bookmarked);

  const tagsHtml =
    !isMock && Array.isArray(question.tags) && question.tags.length > 0
      ? `
        <div class="tag-row">
          ${question.tags.map((tag) => `<span class="tag-pill">#${escapeHtml(tag)}</span>`).join("")}
        </div>
      `
      : "";

  const promptInnerHtml =
    question.type === "multi_blank"
      ? renderMultiBlankPromptHtml(question, quizUiState)
      : escapeHtml(question.prompt || "");

  const hintHtml =
    !isMock && question.hint
      ? `
        <div class="hint-wrapper">
          <button
            type="button"
            class="hint-toggle-btn"
            data-action="toggle-hint"
            aria-expanded="${quizUiState.hintOpen ? "true" : "false"}"
          >
            💡 ${quizUiState.hintOpen ? "ヒントを隠す（H）" : "ヒントを見る（H）"}
          </button>
          ${
            quizUiState.hintOpen
              ? `<div class="hint-content">${escapeHtml(question.hint)}</div>`
              : ""
          }
        </div>
      `
      : "";

  let mockTimerHtml = "";
  let mockPaletteHtml = "";
  let answeredCount = 0;

  if (isMock) {
    const remainingSec = Math.max(0, Number(session.remainingSec ?? session.timeLimitSec ?? 0));
    const timerClass =
      remainingSec <= 10 ? "is-danger" : remainingSec <= 60 ? "is-warning" : "";

    mockTimerHtml = `
      <span
        class="mock-timer ${timerClass}"
        id="mock-timer-display"
        aria-live="off"
        title="残り時間"
      >
        ⏱ ${formatTimer(remainingSec)}
      </span>
    `;

    const paletteButtons = session.questions
      .map((q, idx) => {
        const ready = isAnswerReady(q, session.answers?.[idx]);
        if (ready) answeredCount += 1;
        const isCurrent = idx === session.currentIndex;
        const cls = [
          "mock-palette-btn",
          isCurrent ? "is-current" : "",
          ready ? "is-answered" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return `
          <button
            type="button"
            class="${cls}"
            data-action="mock-jump"
            data-index="${idx}"
            aria-label="第${idx + 1}問${ready ? "（回答済み）" : "（未回答）"}"
            aria-current="${isCurrent ? "step" : "false"}"
          >
            ${idx + 1}
          </button>
        `;
      })
      .join("");

    mockPaletteHtml = `
      <div class="mock-palette-bar" aria-label="問題ナビゲーション">
        <div class="mock-palette-meta">
          <span class="mock-mode-pill">本番模擬テスト</span>
          <span class="mock-answered-count">回答済み: <strong>${answeredCount} / ${total}</strong></span>
        </div>
        <div class="mock-palette-list">
          ${paletteButtons}
        </div>
      </div>
    `;
  }

  let actionsHtml = "";
  if (isMock) {
    actionsHtml = `
      <div class="mock-nav-actions">
        <button
          type="button"
          class="btn btn-secondary"
          id="btn-mock-prev"
          data-action="mock-prev"
          ${session.currentIndex <= 0 ? "disabled" : ""}
        >
          ← 前の問題
        </button>
        ${
          isLastQuestion
            ? `
              <button
                type="button"
                class="btn btn-mock"
                id="btn-mock-finish"
                data-action="mock-finish"
              >
                提出して採点する
              </button>
            `
            : `
              <button
                type="button"
                class="btn btn-primary"
                id="btn-mock-next"
                data-action="mock-next"
              >
                次の問題へ →
              </button>
            `
        }
      </div>
      ${
        !isLastQuestion
          ? `
            <div class="mock-early-finish-row">
              <button type="button" class="btn-text-link" data-action="mock-finish">
                回答を終了して採点へ進む（現在 ${answeredCount}/${total}問 回答済み）
              </button>
            </div>
          `
          : ""
      }
    `;
  } else if (!isAnswered) {
    actionsHtml = `
      <div class="quiz-actions">
        <button
          type="button"
          class="btn btn-primary"
          id="btn-submit-answer"
          data-action="submit-answer"
          ${canSubmit ? "" : "disabled"}
        >
          解答する（Enter）
        </button>
        <button
          type="button"
          class="btn btn-ghost"
          id="btn-give-up"
          data-action="give-up"
        >
          わからない（解説を見る）
        </button>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="quiz-topbar">
      <div class="quiz-topbar-row">
        <span class="quiz-progress-label">${currentNum} / ${total}</span>
        ${isMock ? mockTimerHtml : `<span class="quiz-unit-label">${escapeHtml(unitLabel)}</span>`}
        <div class="quiz-topbar-actions">
          <button
            type="button"
            class="btn-bookmark ${isBookmarked ? "is-active" : ""}"
            id="btn-toggle-bookmark"
            data-action="toggle-bookmark"
            aria-pressed="${isBookmarked ? "true" : "false"}"
            title="ブックマーク切替（Bキー）"
          >
            ${isBookmarked ? "★" : "☆"}
          </button>
          <button type="button" class="btn-quit" data-action="quit-quiz">中断</button>
        </div>
      </div>
      <div class="progress-track" role="progressbar" aria-valuenow="${currentNum}" aria-valuemin="1" aria-valuemax="${total}">
        <div class="progress-fill" style="width: ${progressPct}%;"></div>
      </div>
    </div>

    ${mockPaletteHtml}

    <article class="question-card">
      <div class="question-badges">
        <span class="badge badge-type">${escapeHtml(typeLabel)}</span>
        ${!isMock ? `<span class="badge ${statusMeta.className}">${escapeHtml(statusMeta.label)}</span>` : ""}
        <span class="badge ${diffClass}">難易度: ${escapeHtml(diffLabel)}</span>
        ${isMock ? `<span class="badge badge-source">${escapeHtml(unitLabel)}</span>` : ""}
        ${!isMock && sourceText ? `<span class="badge badge-source">出典: ${escapeHtml(sourceText)}</span>` : ""}
      </div>
      ${tagsHtml}
      <div class="question-prompt" id="question-prompt">${promptInnerHtml}</div>
      ${hintHtml}
      ${renderAnswerControlHtml(question, quizUiState)}
      ${actionsHtml}
    </article>

    ${!isMock ? renderExplanationHtml(question, quizUiState, questionProgress, isLastQuestion) : ""}
  `;
}

/**
 * 結果画面を描画する（通常演習 / 本番模擬テスト両対応）
 */
export function renderResultView(container, summary, progressMap = {}) {
  const isMock = Boolean(summary.isMock);
  const retryCount = summary.retryTargetQuestions?.length || 0;

  const reviewItemsHtml = summary.records
    .map((rec, idx) => {
      const q = rec.question;
      const r = rec.result;
      const isUnsure = !isMock && r.isCorrect && rec.confidence === "unsure";
      const progress = progressMap[q.id];
      const sourceText = q.source || q.sourceRef || "";
      const promptPreview = String(q.prompt || "")
        .replace(/\{\{(\d+)\}\}/g, " [空欄] ")
        .replace(/\s+/g, " ")
        .slice(0, 68);

      const markClass = !r.isCorrect ? "is-wrong" : isUnsure ? "is-unsure" : "is-correct";
      const markSymbol = !r.isCorrect ? "×" : isUnsure ? "△" : "○";
      const bookmarkMark = progress?.bookmarked
        ? `<span class="review-star" title="ブックマーク済み">★</span>`
        : "";

      let choiceExpHtml = "";
      if (isMock && q.choiceExplanations && Array.isArray(q.choices)) {
        const correctIds = new Set(Array.isArray(q.answer) ? q.answer : [q.answer]);
        const items = q.choices
          .filter((c) => q.choiceExplanations[c.id])
          .map(
            (c) => `
              <div class="choice-exp-item ${correctIds.has(c.id) ? "is-correct-choice" : ""}">
                <div class="choice-exp-head">${escapeHtml(c.id.toUpperCase())}. ${escapeHtml(c.text)}</div>
                <div>${escapeHtml(q.choiceExplanations[c.id])}</div>
              </div>
            `
          )
          .join("");
        if (items) {
          choiceExpHtml = `
            <div class="exp-section-title">選択肢ごとの解説</div>
            <div class="choice-exp-list">${items}</div>
          `;
        }
      }

      return `
        <details class="review-accordion">
          <summary class="review-summary">
            <span class="review-mark ${markClass}">
              ${markSymbol}
            </span>
            <span style="flex:1;">
              Q${idx + 1}. ${escapeHtml(promptPreview)}${q.prompt.length > 68 ? "…" : ""} ${bookmarkMark}
              ${
                sourceText
                  ? `<br><small style="color:var(--text-muted);font-weight:500;">出典: ${escapeHtml(sourceText)}</small>`
                  : ""
              }
            </span>
          </summary>
          <div class="review-detail-body">
            ${
              isMock
                ? `
                  <div class="exp-section-title">あなたの解答</div>
                  <div class="review-user-answer ${r.isCorrect ? "is-correct" : "is-wrong"}">
                    ${escapeHtml(rec.userDisplay || "未回答")}
                  </div>
                `
                : ""
            }
            <div class="exp-section-title">模範解答</div>
            <div style="font-weight:700;margin-bottom:0.5rem;">${escapeHtml(r.correctDisplay)}</div>
            <div class="exp-section-title">解説</div>
            <p class="exp-body">${escapeHtml(q.explanation || "")}</p>
            ${choiceExpHtml}
            ${
              progress?.memo
                ? `
                  <div class="exp-section-title">📝 自分用メモ</div>
                  <p class="exp-body review-memo-text">${escapeHtml(progress.memo)}</p>
                `
                : ""
            }
            ${renderReferenceTableHtml(q.referenceTable)}
          </div>
        </details>
      `;
    })
    .join("");

  const retryWeakHtml =
    retryCount > 0
      ? `
        <div class="result-primary-retry">
          <button
            type="button"
            class="btn btn-review"
            data-action="retry-weak"
            id="btn-retry-weak"
          >
            ${
              isMock
                ? "🔁 間違えた問題だけ演習モードで復習する"
                : "🔁 間違えた・△問題だけ今すぐ解き直す"
            }
            <span class="btn-count-pill">${retryCount}問</span>
          </button>
        </div>
      `
      : `
        <div class="empty-inline-box is-success" id="result-no-weak-fallback">
          <div class="empty-inline-title">
            ${isMock ? "🎉 全問正解です！素晴らしい！" : "✨ 間違い・自信なし（△）の問題は0件です！"}
          </div>
          <p class="empty-inline-desc">
            ${
              isMock
                ? "本番模擬テストで満点を達成しました。他の範囲や赤シートまとめも活用して定着させましょう。"
                : "今回のセッションは全問自信を持って正解できました。この調子で他の単元や特訓も進めましょう。"
            }
          </p>
        </div>
      `;

  const unitBreakdownHtml =
    isMock && Array.isArray(summary.unitBreakdown) && summary.unitBreakdown.length > 0
      ? `
        <section class="unit-breakdown-card" aria-label="単元別の正答率内訳">
          <h2 class="unit-breakdown-heading">単元別の正答率内訳</h2>
          <div class="unit-breakdown-list">
            ${summary.unitBreakdown
              .map(
                (u) => `
                  <div class="unit-breakdown-row">
                    <div class="unit-breakdown-top">
                      <span class="unit-breakdown-name">${escapeHtml(u.unitName)}</span>
                      <span class="unit-breakdown-score">
                        <strong>${u.correctCount} / ${u.total}</strong>（${u.accuracy}%）
                      </span>
                    </div>
                    <div class="progress-track progress-track-sm">
                      <div
                        class="progress-fill ${u.accuracy < 60 ? "is-low" : ""}"
                        style="width: ${u.accuracy}%;"
                      ></div>
                    </div>
                  </div>
                `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

  const mockRankHtml = isMock
    ? `
      <div class="mock-rank-wrap">
        <span class="mock-rank-badge rank-${escapeHtml(summary.rank || "C")}">
          ランク ${escapeHtml(summary.rank || "C")}
        </span>
      </div>
    `
    : "";

  const mockTimedOutBanner =
    isMock && summary.timedOut
      ? `
        <div class="notice-banner notice-warn" role="status" style="margin-bottom:0.85rem;text-align:left;">
          <div class="notice-body">
            <strong>⏰ 時間切れで自動採点されました。</strong> 未回答の問題は不正解として採点されています。
          </div>
        </div>
      `
      : "";

  container.innerHTML = `
    <div class="result-summary-card">
      <span class="subject-eyebrow">${isMock ? "本番模擬テスト 完了" : "演習完了"}</span>
      <h1 class="hero-title" id="result-heading">${isMock ? "模擬テスト結果" : "セッション結果"}</h1>
      ${mockTimedOutBanner}
      ${mockRankHtml}
      <div class="result-score-big">${summary.correctCount} / ${summary.total} 問正解</div>
      <div class="result-stats-row">
        <span>正答率: <strong>${summary.accuracy}%</strong></span>
        ${
          isMock
            ? `<span>回答数: <strong>${summary.answeredCount} / ${summary.total}問</strong></span>`
            : summary.unsureCount > 0
            ? `<span>自信なし（△）: <strong>${summary.unsureCount}問</strong></span>`
            : ""
        }
        <span>
          所要時間: <strong>${escapeHtml(formatDuration(summary.elapsedSec))}</strong>${
            isMock && summary.timeLimitSec
              ? ` / ${escapeHtml(formatDuration(summary.timeLimitSec))}`
              : ""
          }
        </span>
      </div>

      ${retryWeakHtml}

      <div class="start-actions">
        ${
          isMock
            ? `
              <button type="button" class="btn btn-secondary" data-action="retry-mock" id="btn-retry-mock">
                同じ設定で再挑戦
              </button>
              <button type="button" class="btn btn-secondary" data-action="open-mock-setup" id="btn-result-mock-setup">
                条件を変えて模擬テスト
              </button>
            `
            : `
              <button type="button" class="btn btn-secondary" data-action="retry-session" id="btn-retry-session">
                同じ問題をもう一度解く
              </button>
              <button type="button" class="btn btn-secondary" data-action="go-home" id="btn-result-home">
                ホームへ戻る
              </button>
            `
        }
      </div>
      ${
        isMock
          ? `
            <div class="quick-sub-action">
              <button type="button" class="btn-text-link" data-action="go-home" id="btn-result-home">
                ホームへ戻る →
              </button>
            </div>
          `
          : ""
      }
    </div>

    ${unitBreakdownHtml}

    <h2 class="section-heading">問題ごとの振り返り（タップで解説を表示）</h2>
    <div class="result-review-list">
      ${reviewItemsHtml}
    </div>
  `;
}

/**
 * 本番模擬テスト設定画面を描画する（Phase 3）
 */
export function renderMockSetupView(
  container,
  { mockSetup, candidateCount, mockHistory = [] }
) {
  const actualCount = Math.min(candidateCount, mockSetup.count);
  const scopeLabel =
    MOCK_SCOPE_OPTIONS.find((o) => o.value === mockSetup.scope)?.label || "全範囲";

  const scopeChipsHtml = MOCK_SCOPE_OPTIONS.map(
    (opt) => `
      <button
        type="button"
        class="filter-chip ${mockSetup.scope === opt.value ? "is-active" : ""}"
        data-action="mock-set-option"
        data-field="scope"
        data-value="${opt.value}"
        aria-pressed="${mockSetup.scope === opt.value ? "true" : "false"}"
      >
        ${escapeHtml(opt.label)}
      </button>
    `
  ).join("");

  const countChipsHtml = MOCK_COUNT_OPTIONS.map(
    (num) => `
      <button
        type="button"
        class="filter-chip ${mockSetup.count === num ? "is-active" : ""}"
        data-action="mock-set-option"
        data-field="count"
        data-value="${num}"
        aria-pressed="${mockSetup.count === num ? "true" : "false"}"
      >
        ${num}問
      </button>
    `
  ).join("");

  const timeChipsHtml = MOCK_TIME_MINUTES_OPTIONS.map(
    (mins) => `
      <button
        type="button"
        class="filter-chip ${mockSetup.timeMinutes === mins ? "is-active" : ""}"
        data-action="mock-set-option"
        data-field="timeMinutes"
        data-value="${mins}"
        aria-pressed="${mockSetup.timeMinutes === mins ? "true" : "false"}"
      >
        ${mins}分
      </button>
    `
  ).join("");

  const recentHistoryHtml =
    mockHistory.length > 0
      ? `
        <div class="setup-card mock-history-card">
          <h2 class="setup-group-title">直近の模擬テスト記録</h2>
          <div class="mock-history-list">
            ${mockHistory
              .slice(0, 3)
              .map((h) => {
                const pct = h.total > 0 ? Math.round((h.score / h.total) * 100) : 0;
                const d = h.date ? new Date(h.date) : null;
                const dateLabel =
                  d && !Number.isNaN(d.getTime())
                    ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(
                        d.getMinutes()
                      ).padStart(2, "0")}`
                    : "";
                const scopeText =
                  MOCK_SCOPE_OPTIONS.find((o) => o.value === h.scope)?.label || "全範囲";
                return `
                  <div class="mock-history-item">
                    <span class="mock-rank-mini rank-${escapeHtml(h.rank || "C")}">${escapeHtml(
                      h.rank || "C"
                    )}</span>
                    <div class="mock-history-main">
                      <strong>${h.score} / ${h.total}問（${pct}%）</strong>
                      <small>${escapeHtml(scopeText)}・${escapeHtml(formatDuration(h.timeSec || 0))}${
                        h.timedOut ? "・時間切れ" : ""
                      }</small>
                    </div>
                    <span class="mock-history-date">${escapeHtml(dateLabel)}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
      : "";

  container.innerHTML = `
    <div class="setup-topbar">
      <button type="button" class="btn-quit" data-action="go-home">← ホームへ戻る</button>
      <h1 class="setup-heading" id="mock-setup-heading">本番模擬テスト設定</h1>
      <span style="width:60px;"></span>
    </div>

    <div class="setup-card">
      <div class="setup-group">
        <h2 class="setup-group-title">1. 出題範囲</h2>
        <div class="filter-chip-row">${scopeChipsHtml}</div>
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">2. 問題数</h2>
        <div class="filter-chip-row">${countChipsHtml}</div>
        ${
          candidateCount > 0 && candidateCount < mockSetup.count
            ? `<p class="helper-caption" style="margin-top:0.5rem;">※「${escapeHtml(
                scopeLabel
              )}」の収録問題数は ${candidateCount}問 のため、全 ${candidateCount}問 を出題します。</p>`
            : ""
        }
      </div>

      <div class="setup-group">
        <h2 class="setup-group-title">3. 制限時間</h2>
        <div class="filter-chip-row">${timeChipsHtml}</div>
      </div>

      <div class="mock-rule-box">
        <div class="mock-rule-title">模擬テストのルール</div>
        <ul class="mock-rule-list">
          <li>テスト中は即時解説とヒントを表示せず、本番形式で解きます。</li>
          <li>問題番号パレットから前後の問題へ移動・見直しができます。</li>
          <li>全問回答または制限時間終了で一括採点し、単元別正答率と復習導線を表示します。</li>
        </ul>
      </div>
    </div>

    <div class="setup-footer-card">
      <div class="setup-match-row">
        <span>出題予定（${escapeHtml(scopeLabel)}・${mockSetup.timeMinutes}分）</span>
        <strong class="setup-match-count ${actualCount === 0 ? "is-zero" : ""}">${actualCount}問</strong>
      </div>
      ${
        actualCount === 0
          ? `
            <div class="empty-inline-box is-warn" role="status">
              <div class="empty-inline-title">選択した範囲に問題がありません（0件）</div>
              <p class="empty-inline-desc">別の出題範囲を選択してください。</p>
            </div>
          `
          : ""
      }
      <button
        type="button"
        class="btn btn-mock setup-start-btn"
        id="btn-mock-start"
        data-action="mock-start"
        ${actualCount === 0 ? "disabled" : ""}
      >
        ${
          actualCount === 0
            ? "対象問題なし（開始不可）"
            : `⏱ 模擬テストを開始する（${actualCount}問 / ${mockSetup.timeMinutes}分）`
        }
      </button>
    </div>

    ${recentHistoryHtml}
  `;
}

/**
 * 赤シートマスク要素（タップで個別開閉）のHTMLを生成する
 */
function renderRedMaskButtonHtml({ maskId, text, redSheetOn, revealedSet, inline = false }) {
  const isRevealed = !redSheetOn || revealedSet.has(maskId);
  const cls = [
    "red-sheet-mask",
    inline ? "is-inline" : "",
    redSheetOn ? "is-sheet-on" : "is-sheet-off",
    isRevealed ? "is-revealed" : "is-hidden",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    <button
      type="button"
      class="${cls}"
      data-action="toggle-red-mask"
      data-mask-id="${escapeHtml(maskId)}"
      aria-pressed="${isRevealed ? "true" : "false"}"
      title="${redSheetOn ? "タップで表示／隠すを切替" : "赤シートOFF中"}"
    ><span class="red-mask-text">${escapeHtml(text)}</span></button>
  `;
}

/**
 * 赤シート暗記ビュー用の multi_blank 本文HTMLを生成する
 */
function renderSummaryMultiBlankPrompt(item, redSheetOn, revealedSet) {
  const blanksByIndex = new Map((item.blanks || []).map((b) => [Number(b.index), b]));
  const parts = String(item.prompt || "").split(/\{\{(\d+)\}\}/g);

  return parts
    .map((segment, i) => {
      if (i % 2 === 0) {
        return escapeHtml(segment);
      }
      const blankIdx = Number(segment);
      const blankDef = blanksByIndex.get(blankIdx);
      const ansText = blankDef?.displayAnswer || `空欄${blankIdx + 1}`;
      return renderRedMaskButtonHtml({
        maskId: `item:${item.questionId}:blank:${blankIdx}`,
        text: ansText,
        redSheetOn,
        revealedSet,
        inline: true,
      });
    })
    .join("");
}

/**
 * 赤シート暗記ビューを描画する（Phase 3: 既存 questions から自動生成）
 */
export function renderSummaryView(container, { deckData, progressMap, summaryUi }) {
  const units = deckData?.units || [];
  const allQuestions = deckData?.questions || [];
  const { unitId, bookmarkedOnly, redSheetOn, revealedMaskIds } = summaryUi;

  const summaryData = buildRedSheetUnitData(deckData, progressMap, {
    unitId,
    bookmarkedOnly,
  });

  const allFilteredCount = allQuestions.filter(
    (q) => !bookmarkedOnly || progressMap?.[q.id]?.bookmarked
  ).length;

  const unitTabsHtml = [
    `
      <button
        type="button"
        class="summary-unit-tab ${unitId === "all" ? "is-active" : ""}"
        data-action="summary-select-unit"
        data-unit-id="all"
      >
        すべて <small>(${allFilteredCount})</small>
      </button>
    `,
    ...units.map((u) => {
      const count = allQuestions.filter(
        (q) => q.unitId === u.id && (!bookmarkedOnly || progressMap?.[q.id]?.bookmarked)
      ).length;
      const label = u.name || u.title || u.id;
      return `
        <button
          type="button"
          class="summary-unit-tab ${unitId === u.id ? "is-active" : ""}"
          data-action="summary-select-unit"
          data-unit-id="${escapeHtml(u.id)}"
        >
          ${escapeHtml(label)} <small>(${count})</small>
        </button>
      `;
    }),
  ].join("");

  const groupsHtml =
    summaryData.groups.length === 0
      ? `
        <div class="empty-inline-box" style="text-align:center;padding:1.5rem 1rem;">
          <div class="empty-inline-title">表示できる重要ポイントがありません</div>
          <p class="empty-inline-desc">
            ${
              bookmarkedOnly
                ? "★ブックマーク済みの問題が選択範囲にありません。★フィルタを解除するか、問題演習でブックマークを追加してください。"
                : "別の単元タブを選択してください。"
            }
          </p>
          ${
            bookmarkedOnly
              ? `
                <button type="button" class="btn btn-secondary btn-sm" data-action="summary-toggle-bookmark-filter">
                  ★ブックマーク絞り込みを解除
                </button>
              `
              : ""
          }
        </div>
      `
      : summaryData.groups
          .map((group) => {
            const itemsHtml = group.items
              .map((item) => {
                const typeLabel = TYPE_LABELS[item.type] || item.type;
                let contentHtml = "";

                if (item.type === "multi_blank") {
                  contentHtml = `
                    <div class="summary-prompt-text summary-blank-text">
                      ${renderSummaryMultiBlankPrompt(item, redSheetOn, revealedMaskIds)}
                    </div>
                  `;
                } else {
                  const answerLabel =
                    item.type === "text_input"
                      ? "重要用語"
                      : item.type === "true_false"
                      ? "正誤"
                      : item.type === "multi_select"
                      ? "正解（すべて）"
                      : "正解";

                  const masksHtml = item.answerItems
                    .map((ans, aIdx) =>
                      renderRedMaskButtonHtml({
                        maskId: `item:${item.questionId}:ans:${aIdx}`,
                        text: ans,
                        redSheetOn,
                        revealedSet: revealedMaskIds,
                      })
                    )
                    .join("");

                  contentHtml = `
                    <div class="summary-prompt-text">${escapeHtml(item.prompt)}</div>
                    <div class="summary-answer-block">
                      <span class="summary-answer-label">${answerLabel}</span>
                      <div class="summary-answer-masks">${masksHtml}</div>
                    </div>
                  `;
                }

                return `
                  <article class="summary-point-card">
                    <div class="summary-point-head">
                      <div class="summary-point-badges">
                        <span class="badge badge-type">${escapeHtml(typeLabel)}</span>
                        ${
                          item.source
                            ? `<span class="badge badge-source">${escapeHtml(item.source)}</span>`
                            : ""
                        }
                      </div>
                      <button
                        type="button"
                        class="btn-bookmark ${item.bookmarked ? "is-active" : ""}"
                        data-action="summary-toggle-item-bookmark"
                        data-question-id="${escapeHtml(item.questionId)}"
                        aria-pressed="${item.bookmarked ? "true" : "false"}"
                        title="ブックマーク切替"
                      >
                        ${item.bookmarked ? "★" : "☆"}
                      </button>
                    </div>

                    ${contentHtml}

                    ${
                      item.explanation
                        ? `
                          <div class="summary-explanation-box">
                            <span class="summary-exp-label">ポイント解説</span>
                            <p class="summary-exp-text">${escapeHtml(item.explanation)}</p>
                          </div>
                        `
                        : ""
                    }
                    ${
                      item.memo
                        ? `<p class="summary-memo-note">📝 メモ: ${escapeHtml(item.memo)}</p>`
                        : ""
                    }
                  </article>
                `;
              })
              .join("");

            const tablesHtml =
              group.tables.length > 0
                ? `
                  <div class="summary-tables-section">
                    <h3 class="summary-sub-heading">📊 比較表まとめ（セルをタップでめくれます）</h3>
                    ${group.tables
                      .map((tbl, tIdx) => {
                        const headersHtml = tbl.headers
                          .map((h) => `<th scope="col">${escapeHtml(h)}</th>`)
                          .join("");
                        const rowsHtml = tbl.rows
                          .map(
                            (row, rIdx) => `
                              <tr>
                                ${(row || [])
                                  .map((cell, cIdx) => {
                                    if (cIdx === 0) {
                                      return `<th scope="row" class="summary-table-rowhead">${escapeHtml(
                                        cell
                                      )}</th>`;
                                    }
                                    return `<td>${renderRedMaskButtonHtml({
                                      maskId: `tbl:${tbl.questionId}:${tIdx}:${rIdx}:${cIdx}`,
                                      text: cell,
                                      redSheetOn,
                                      revealedSet: revealedMaskIds,
                                    })}</td>`;
                                  })
                                  .join("")}
                              </tr>
                            `
                          )
                          .join("");

                        return `
                          <div class="summary-table-card">
                            <div class="summary-table-meta">
                              <span>${escapeHtml(tbl.caption || tbl.source || "整理・比較表")}</span>
                            </div>
                            <div class="table-scroll-wrap">
                              <table class="ref-table summary-ref-table">
                                <thead><tr>${headersHtml}</tr></thead>
                                <tbody>${rowsHtml}</tbody>
                              </table>
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>
                `
                : "";

            return `
              <section class="summary-unit-section">
                <div class="summary-unit-header">
                  <h2 class="summary-unit-title">${escapeHtml(group.unitName)}</h2>
                  <span class="unit-count-badge">${group.items.length}項目</span>
                </div>
                ${
                  group.unitPages
                    ? `<p class="unit-pages" style="margin:0 0 0.7rem;">${escapeHtml(group.unitPages)}</p>`
                    : ""
                }
                <div class="summary-point-list">
                  ${itemsHtml}
                </div>
                ${tablesHtml}
              </section>
            `;
          })
          .join("");

  container.innerHTML = `
    <div class="setup-topbar">
      <button type="button" class="btn-quit" data-action="go-home">← ホームへ戻る</button>
      <h1 class="setup-heading" id="summary-heading">赤シート暗記まとめ</h1>
      <span class="section-sub-label">${summaryData.totalItems}件</span>
    </div>

    <div class="summary-toolbar">
      <div class="summary-toolbar-row">
        <button
          type="button"
          class="btn-redsheet-toggle ${redSheetOn ? "is-on" : ""}"
          id="btn-redsheet-toggle"
          data-action="summary-toggle-red-sheet"
          aria-pressed="${redSheetOn ? "true" : "false"}"
        >
          ${redSheetOn ? "🟥 赤シート ON" : "⬜ 赤シート OFF"}
        </button>

        <div class="summary-bulk-btns">
          <button
            type="button"
            class="btn-mini"
            id="btn-summary-hide-all"
            data-action="summary-hide-all"
            ${!redSheetOn ? "disabled" : ""}
          >
            すべて隠す
          </button>
          <button
            type="button"
            class="btn-mini"
            id="btn-summary-show-all"
            data-action="summary-show-all"
            ${!redSheetOn ? "disabled" : ""}
          >
            すべて表示
          </button>
        </div>

        <button
          type="button"
          class="filter-chip summary-bm-chip ${bookmarkedOnly ? "is-active" : ""}"
          data-action="summary-toggle-bookmark-filter"
          aria-pressed="${bookmarkedOnly ? "true" : "false"}"
        >
          ★のみ
        </button>
      </div>
      <p class="summary-toolbar-hint">
        ${
          redSheetOn
            ? "赤いシート部分をタップすると個別にめくれます（もう一度タップで再度隠せます）。"
            : "赤シートOFF中：すべての重要語句・比較表セルを表示しています。"
        }
      </p>
    </div>

    <div class="summary-unit-tabs" role="tablist" aria-label="単元フィルタ">
      ${unitTabsHtml}
    </div>

    <div class="summary-groups-wrap">
      ${groupsHtml}
    </div>
  `;
}

