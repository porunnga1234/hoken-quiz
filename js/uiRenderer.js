/**
 * 全ビュー・5形式問題UI・比較表・解説レンダラー（Phase 1）
 */

const TYPE_LABELS = {
  choice: "4択問題",
  multi_blank: "複数穴埋め",
  true_false: "正誤判定（○×）",
  text_input: "用語記述",
  multi_select: "複数選択",
};

const DIFFICULTY_LABELS = {
  basic: "基礎",
  standard: "標準",
  normal: "標準",
  hard: "応用",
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
 * ホーム画面を描画する（Phase 1 基本骨格）
 */
export function renderHomeView(container, deckData) {
  const questions = deckData.questions || [];
  const units = deckData.units || [];

  const unitCardsHtml = units
    .map((unit) => {
      const count = questions.filter((q) => q.unitId === unit.id).length;
      const unitTitle = unit.name || unit.title || unit.id;
      return `
        <button
          type="button"
          class="unit-card"
          data-action="start-unit"
          data-unit-id="${escapeHtml(unit.id)}"
          ${count === 0 ? "disabled" : ""}
        >
          <span class="unit-name">${escapeHtml(unitTitle)}</span>
          <span class="unit-count-badge">${count}問</span>
        </button>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="hero-card">
      <span class="subject-eyebrow">${escapeHtml(deckData.subject || "高校保健")}</span>
      <h1 class="hero-title" id="home-deck-title">${escapeHtml(deckData.title || "定期テスト対策")}</h1>
      <p class="hero-desc">${escapeHtml(deckData.description || "")}</p>
      <div class="hero-meta-row">
        <span class="meta-chip">収録問題数: ${questions.length}問</span>
        <span class="meta-chip">対象単元: ${units.length}単元</span>
        <span class="meta-chip">全5出題形式対応</span>
      </div>
      <div class="start-actions">
        <button
          type="button"
          class="btn btn-primary"
          id="btn-start-all"
          data-action="start-all"
          ${questions.length === 0 ? "disabled" : ""}
        >
          全${questions.length}問を順番に演習
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          id="btn-start-shuffle"
          data-action="start-shuffle"
          ${questions.length === 0 ? "disabled" : ""}
        >
          シャッフルして演習
        </button>
      </div>
    </div>

    <h2 class="section-heading">
      <span>単元ごとに演習</span>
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
        <span><kbd>Enter</kbd> 解答する・次の問題へ</span>
      </div>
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
 * 解説パネルを描画する
 */
function renderExplanationHtml(question, gradeResult, isLastQuestion) {
  if (!gradeResult) return "";

  const bannerClass = gradeResult.isCorrect ? "is-correct" : "is-wrong";
  const bannerTitle = gradeResult.isCorrect
    ? "✓ 正解！"
    : gradeResult.skipped
    ? "解説を確認（パス）"
    : "✗ 不正解";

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

  return `
    <div class="explanation-card" id="explanation-panel">
      <div class="judge-banner ${bannerClass}">
        <span class="judge-title">${bannerTitle}</span>
      </div>

      <div class="model-answer-box">
        <div class="model-answer-label">模範解答</div>
        <div class="model-answer-value">${escapeHtml(gradeResult.correctDisplay)}</div>
        ${blankBreakdownHtml}
      </div>

      <div class="exp-section-title">解説</div>
      <p class="exp-body">${escapeHtml(question.explanation || "")}</p>

      ${choiceExplanationsHtml}
      ${renderReferenceTableHtml(question.referenceTable)}

      <div class="next-btn-wrap">
        <button type="button" class="btn btn-primary" id="btn-next-question" data-action="next-question">
          ${isLastQuestion ? "結果画面へ進む（Enter）" : "次の問題へ（Enter）"}
        </button>
      </div>
    </div>
  `;
}

/**
 * クイズプレイ画面を描画する
 */
export function renderQuizView(container, { session, unitsMap, quizUiState, canSubmit }) {
  const total = session.questions.length;
  const currentNum = session.currentIndex + 1;
  const progressPct = total > 0 ? Math.round((currentNum / total) * 100) : 0;
  const question = session.questions[session.currentIndex];
  const isLastQuestion = currentNum >= total;
  const isAnswered = Boolean(quizUiState.gradeResult);

  const unitObj = unitsMap.get(question.unitId);
  const unitLabel = unitObj ? unitObj.name || unitObj.title : question.unitId;
  const typeLabel = TYPE_LABELS[question.type] || question.type;
  const diffKey = question.difficulty || "standard";
  const diffLabel = DIFFICULTY_LABELS[diffKey] || diffKey;
  const diffClass = diffKey === "hard" ? "badge-diff-hard" : "badge-diff-standard";
  const sourceText = question.source || question.sourceRef || "";

  const tagsHtml =
    Array.isArray(question.tags) && question.tags.length > 0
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

  const hintHtml = question.hint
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

  const actionsHtml = !isAnswered
    ? `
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
    `
    : "";

  container.innerHTML = `
    <div class="quiz-topbar">
      <div class="quiz-topbar-row">
        <span class="quiz-progress-label">${currentNum} / ${total}</span>
        <span class="quiz-unit-label">${escapeHtml(unitLabel)}</span>
        <button type="button" class="btn-quit" data-action="quit-quiz">中断して戻る</button>
      </div>
      <div class="progress-track" role="progressbar" aria-valuenow="${currentNum}" aria-valuemin="1" aria-valuemax="${total}">
        <div class="progress-fill" style="width: ${progressPct}%;"></div>
      </div>
    </div>

    <article class="question-card">
      <div class="question-badges">
        <span class="badge badge-type">${escapeHtml(typeLabel)}</span>
        <span class="badge ${diffClass}">難易度: ${escapeHtml(diffLabel)}</span>
        ${sourceText ? `<span class="badge badge-source">出典: ${escapeHtml(sourceText)}</span>` : ""}
      </div>
      ${tagsHtml}
      <div class="question-prompt" id="question-prompt">${promptInnerHtml}</div>
      ${hintHtml}
      ${renderAnswerControlHtml(question, quizUiState)}
      ${actionsHtml}
    </article>

    ${renderExplanationHtml(question, quizUiState.gradeResult, isLastQuestion)}
  `;
}

/**
 * 結果画面を描画する（Phase 1 セッション結果一覧）
 */
export function renderResultView(container, summary) {
  const reviewItemsHtml = summary.records
    .map((rec, idx) => {
      const q = rec.question;
      const r = rec.result;
      const sourceText = q.source || q.sourceRef || "";
      const promptPreview = String(q.prompt || "")
        .replace(/\{\{(\d+)\}\}/g, " [空欄] ")
        .replace(/\s+/g, " ")
        .slice(0, 68);

      return `
        <details class="review-accordion">
          <summary class="review-summary">
            <span class="review-mark ${r.isCorrect ? "is-correct" : "is-wrong"}">
              ${r.isCorrect ? "○" : "×"}
            </span>
            <span style="flex:1;">
              Q${idx + 1}. ${escapeHtml(promptPreview)}${q.prompt.length > 68 ? "…" : ""}
              ${
                sourceText
                  ? `<br><small style="color:var(--text-muted);font-weight:500;">出典: ${escapeHtml(sourceText)}</small>`
                  : ""
              }
            </span>
          </summary>
          <div class="review-detail-body">
            <div class="exp-section-title">模範解答</div>
            <div style="font-weight:700;margin-bottom:0.5rem;">${escapeHtml(r.correctDisplay)}</div>
            <div class="exp-section-title">解説</div>
            <p class="exp-body">${escapeHtml(q.explanation || "")}</p>
            ${renderReferenceTableHtml(q.referenceTable)}
          </div>
        </details>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="result-summary-card">
      <span class="subject-eyebrow">演習完了</span>
      <h1 class="hero-title" id="result-heading">セッション結果</h1>
      <div class="result-score-big">${summary.correctCount} / ${summary.total} 問正解</div>
      <div class="result-stats-row">
        <span>正答率: <strong>${summary.accuracy}%</strong></span>
        <span>所要時間: <strong>${escapeHtml(formatDuration(summary.elapsedSec))}</strong></span>
      </div>
      <div class="start-actions">
        <button type="button" class="btn btn-primary" data-action="retry-session" id="btn-retry-session">
          同じ問題をもう一度解く
        </button>
        <button type="button" class="btn btn-secondary" data-action="go-home" id="btn-result-home">
          ホームへ戻る
        </button>
      </div>
    </div>

    <h2 class="section-heading">問題ごとの振り返り（タップで解説を表示）</h2>
    <div class="result-review-list">
      ${reviewItemsHtml}
    </div>
  `;
}
