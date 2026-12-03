/**
 * アプリケーションエントリーポイント：画面遷移・状態管理・PCキーボードショートカット制御（Phase 1）
 */

import {
  createQuizSession,
  gradeQuestion,
  isAnswerReady,
  summarizeSession,
} from "./quizEngine.js";
import {
  renderHomeView,
  renderQuizView,
  renderResultView,
  renderStatusView,
} from "./uiRenderer.js";
import {
  isSoundEnabled,
  playComplete,
  playCorrect,
  playTap,
  playWrong,
  toggleSound,
} from "./sound.js";

const DATA_URL = "./data/sample_questions.json";

const state = {
  view: "status", // "status" | "home" | "quiz" | "result"
  deckData: null,
  unitsMap: new Map(),
  session: null,
  lastSessionQuestions: [],
  quizUi: {
    userAnswer: null,
    hintOpen: false,
    blankInputMode: "wordBank", // "wordBank" | "keyboard"
    activeBlankIndex: 0,
    gradeResult: null,
  },
};

const dom = {
  viewStatus: document.getElementById("view-status"),
  viewHome: document.getElementById("view-home"),
  viewQuiz: document.getElementById("view-quiz"),
  viewResult: document.getElementById("view-result"),
  statusContainer: document.getElementById("status-container"),
  homeContainer: document.getElementById("home-container"),
  quizContainer: document.getElementById("quiz-container"),
  resultContainer: document.getElementById("result-container"),
  btnHeaderHome: document.getElementById("btn-header-home"),
  btnSoundToggle: document.getElementById("btn-sound-toggle"),
  soundIcon: document.getElementById("sound-icon"),
  soundLabel: document.getElementById("sound-label"),
};

function switchView(nextView) {
  state.view = nextView;
  dom.viewStatus.hidden = nextView !== "status";
  dom.viewHome.hidden = nextView !== "home";
  dom.viewQuiz.hidden = nextView !== "quiz";
  dom.viewResult.hidden = nextView !== "result";
  window.scrollTo({ top: 0, behavior: "instant" });
}

function updateSoundButtonUi() {
  const enabled = isSoundEnabled();
  dom.btnSoundToggle.setAttribute("aria-pressed", enabled ? "true" : "false");
  dom.soundIcon.textContent = enabled ? "🔊" : "🔇";
  dom.soundLabel.textContent = enabled ? "音 ON" : "音 OFF";
}

function initQuestionUiState(question) {
  let initialAnswer = null;
  let activeBlankIndex = 0;

  if (question.type === "multi_blank") {
    initialAnswer = {};
    const firstBlank = (question.blanks || [])[0];
    activeBlankIndex = firstBlank ? firstBlank.index : 0;
  } else if (question.type === "multi_select") {
    initialAnswer = [];
  } else if (question.type === "text_input") {
    initialAnswer = "";
  }

  state.quizUi = {
    userAnswer: initialAnswer,
    hintOpen: false,
    blankInputMode:
      Array.isArray(question.wordBank) && question.wordBank.length > 0
        ? state.quizUi.blankInputMode || "wordBank"
        : "keyboard",
    activeBlankIndex,
    gradeResult: null,
  };
}

function getCurrentQuestion() {
  if (!state.session) return null;
  return state.session.questions[state.session.currentIndex] || null;
}

function renderCurrentQuiz({ focusInput = false } = {}) {
  const question = getCurrentQuestion();
  if (!question) return;

  const canSubmit = isAnswerReady(question, state.quizUi.userAnswer);
  renderQuizView(dom.quizContainer, {
    session: state.session,
    unitsMap: state.unitsMap,
    quizUiState: state.quizUi,
    canSubmit,
  });

  if (focusInput && !state.quizUi.gradeResult) {
    if (question.type === "text_input") {
      document.getElementById("text-input-answer")?.focus();
    } else if (question.type === "multi_blank" && state.quizUi.blankInputMode === "keyboard") {
      document.getElementById(`blank-input-${state.quizUi.activeBlankIndex}`)?.focus();
    }
  }
}

function syncSubmitButtonOnly() {
  const question = getCurrentQuestion();
  const submitBtn = document.getElementById("btn-submit-answer");
  if (!question || !submitBtn) return;
  submitBtn.disabled = !isAnswerReady(question, state.quizUi.userAnswer);
}

function syncInlineBlankSlotPreview(blankIndex) {
  const question = getCurrentQuestion();
  if (!question || question.type !== "multi_blank") return;
  const slotEl = dom.quizContainer.querySelector(
    `.inline-blank-slot[data-blank-index="${blankIndex}"]`
  );
  if (!slotEl) return;

  const blankDef = (question.blanks || []).find((b) => b.index === blankIndex);
  const label = blankDef?.label || `空欄${blankIndex + 1}`;
  const currentVal = String(state.quizUi.userAnswer?.[blankIndex] ?? "").trim();
  slotEl.textContent = currentVal.length > 0 ? currentVal : label;
  slotEl.classList.toggle("is-filled", currentVal.length > 0);
}

function startQuizWithQuestions(questions, { shuffle = false } = {}) {
  if (!Array.isArray(questions) || questions.length === 0) return;
  state.lastSessionQuestions = [...questions];
  state.session = createQuizSession(questions, { shuffle });
  initQuestionUiState(state.session.questions[0]);
  switchView("quiz");
  renderCurrentQuiz({ focusInput: true });
}

function submitAnswer({ skipped = false } = {}) {
  const question = getCurrentQuestion();
  if (!question || state.quizUi.gradeResult) return;
  if (!skipped && !isAnswerReady(question, state.quizUi.userAnswer)) return;

  const result = gradeQuestion(question, state.quizUi.userAnswer, { skipped });
  state.quizUi.gradeResult = result;
  state.session.records.push({
    question,
    result,
  });

  if (result.isCorrect) {
    playCorrect();
  } else {
    playWrong();
  }

  renderCurrentQuiz();
  document.getElementById("explanation-panel")?.scrollIntoView({
    behavior: "smooth",
    block: "nearest",
  });
}

function advanceToNext() {
  if (!state.session || !state.quizUi.gradeResult) return;

  const nextIdx = state.session.currentIndex + 1;
  if (nextIdx >= state.session.questions.length) {
    state.session.finishedAt = Date.now();
    playComplete();
    const summary = summarizeSession(state.session);
    renderResultView(dom.resultContainer, summary);
    switchView("result");
    return;
  }

  state.session.currentIndex = nextIdx;
  initQuestionUiState(state.session.questions[nextIdx]);
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderCurrentQuiz({ focusInput: true });
}

function goHome() {
  if (!state.deckData) return;
  renderHomeView(dom.homeContainer, state.deckData);
  switchView("home");
}

function pickWordBankValue(word) {
  const question = getCurrentQuestion();
  if (!question || question.type !== "multi_blank" || state.quizUi.gradeResult) return;

  const blanks = question.blanks || [];
  if (blanks.length === 0) return;

  const targetIdx = state.quizUi.activeBlankIndex;
  const nextAnswer = { ...(state.quizUi.userAnswer || {}), [targetIdx]: word };
  state.quizUi.userAnswer = nextAnswer;

  // 次の未入力空欄があればそこへ自動フォーカス移動
  const currentPos = blanks.findIndex((b) => b.index === targetIdx);
  let nextActive = targetIdx;
  for (let offset = 1; offset <= blanks.length; offset += 1) {
    const candidate = blanks[(currentPos + offset) % blanks.length];
    const candidateVal = String(nextAnswer[candidate.index] ?? "").trim();
    if (!candidateVal) {
      nextActive = candidate.index;
      break;
    }
  }
  state.quizUi.activeBlankIndex = nextActive;
  playTap();
  renderCurrentQuiz();
}

async function loadQuestionData() {
  switchView("status");
  renderStatusView(dom.statusContainer, { loading: true });

  try {
    const res = await fetch(DATA_URL, { cache: "no-cache" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!data || !Array.isArray(data.questions)) {
      throw new Error("問題データの形式が不正です。");
    }

    state.deckData = data;
    state.unitsMap = new Map((data.units || []).map((u) => [u.id, u]));
    goHome();
  } catch (err) {
    const detail = err instanceof Error ? err.message : "不明なエラー";
    renderStatusView(dom.statusContainer, {
      loading: false,
      errorMessage: `問題データ（sample_questions.json）の読み込みに失敗しました（${detail}）。ローカルサーバー経由で開いているか確認してください。`,
    });
  }
}

/* イベント委譲（クリック操作） */
document.addEventListener("click", (e) => {
  const actionEl = e.target.closest("[data-action]");
  if (!actionEl) return;

  const action = actionEl.dataset.action;

  switch (action) {
    case "retry-load":
      loadQuestionData();
      break;

    case "start-all":
      playTap();
      startQuizWithQuestions(state.deckData?.questions || [], { shuffle: false });
      break;

    case "start-shuffle":
      playTap();
      startQuizWithQuestions(state.deckData?.questions || [], { shuffle: true });
      break;

    case "start-unit": {
      const unitId = actionEl.dataset.unitId;
      const filtered = (state.deckData?.questions || []).filter((q) => q.unitId === unitId);
      playTap();
      startQuizWithQuestions(filtered, { shuffle: false });
      break;
    }

    case "quit-quiz":
    case "go-home":
      playTap();
      goHome();
      break;

    case "retry-session":
      playTap();
      startQuizWithQuestions(state.lastSessionQuestions, { shuffle: false });
      break;

    case "toggle-hint":
      if (state.view !== "quiz") return;
      state.quizUi.hintOpen = !state.quizUi.hintOpen;
      playTap();
      renderCurrentQuiz();
      break;

    case "pick-choice": {
      if (state.quizUi.gradeResult) return;
      state.quizUi.userAnswer = actionEl.dataset.choiceId;
      playTap();
      renderCurrentQuiz();
      break;
    }

    case "toggle-multi-choice": {
      if (state.quizUi.gradeResult) return;
      const id = actionEl.dataset.choiceId;
      const prev = Array.isArray(state.quizUi.userAnswer) ? state.quizUi.userAnswer : [];
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      state.quizUi.userAnswer = next;
      playTap();
      renderCurrentQuiz();
      break;
    }

    case "pick-tf": {
      if (state.quizUi.gradeResult) return;
      state.quizUi.userAnswer = actionEl.dataset.tfValue === "true";
      playTap();
      renderCurrentQuiz();
      break;
    }

    case "select-blank-slot": {
      if (state.quizUi.gradeResult) return;
      const idx = Number(actionEl.dataset.blankIndex);
      state.quizUi.activeBlankIndex = idx;
      playTap();
      renderCurrentQuiz({ focusInput: state.quizUi.blankInputMode === "keyboard" });
      break;
    }

    case "set-blank-mode": {
      if (state.quizUi.gradeResult) return;
      const nextMode = actionEl.dataset.mode === "keyboard" ? "keyboard" : "wordBank";
      state.quizUi.blankInputMode = nextMode;
      playTap();
      renderCurrentQuiz({ focusInput: nextMode === "keyboard" });
      break;
    }

    case "pick-wordbank": {
      const word = actionEl.dataset.word ?? "";
      pickWordBankValue(word);
      break;
    }

    case "clear-active-blank": {
      if (state.quizUi.gradeResult) return;
      const idx = state.quizUi.activeBlankIndex;
      state.quizUi.userAnswer = { ...(state.quizUi.userAnswer || {}), [idx]: "" };
      playTap();
      renderCurrentQuiz();
      break;
    }

    case "submit-answer":
      submitAnswer({ skipped: false });
      break;

    case "give-up":
      submitAnswer({ skipped: true });
      break;

    case "next-question":
      advanceToNext();
      break;

    default:
      break;
  }
});

/* テキスト入力同期（IME変換を妨げないよう全体再描画せず差分更新） */
document.addEventListener("input", (e) => {
  if (state.view !== "quiz" || state.quizUi.gradeResult) return;
  const target = e.target;
  if (!(target instanceof HTMLInputElement)) return;

  if (target.id === "text-input-answer") {
    state.quizUi.userAnswer = target.value;
    syncSubmitButtonOnly();
    return;
  }

  if (target.dataset.blankInput !== undefined) {
    const blankIdx = Number(target.dataset.blankInput);
    state.quizUi.activeBlankIndex = blankIdx;
    state.quizUi.userAnswer = {
      ...(state.quizUi.userAnswer || {}),
      [blankIdx]: target.value,
    };
    syncInlineBlankSlotPreview(blankIdx);
    syncSubmitButtonOnly();
  }
});

/* 入力欄フォーカス時に該当空欄をハイライト */
document.addEventListener("focusin", (e) => {
  if (state.view !== "quiz" || state.quizUi.gradeResult) return;
  const target = e.target;
  if (target instanceof HTMLInputElement && target.dataset.blankInput !== undefined) {
    const blankIdx = Number(target.dataset.blankInput);
    state.quizUi.activeBlankIndex = blankIdx;
    dom.quizContainer.querySelectorAll(".inline-blank-slot").forEach((el) => {
      el.classList.toggle("is-active", Number(el.dataset.blankIndex) === blankIdx);
    });
  }
});

/* ヘッダー操作 */
dom.btnHeaderHome.addEventListener("click", () => {
  if (!state.deckData) return;
  playTap();
  goHome();
});

dom.btnSoundToggle.addEventListener("click", () => {
  toggleSound();
  updateSoundButtonUi();
});

/* PCキーボードショートカット */
document.addEventListener("keydown", (e) => {
  if (state.view !== "quiz") return;
  if (e.isComposing || e.keyCode === 229) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const question = getCurrentQuestion();
  if (!question) return;

  const activeEl = document.activeElement;
  const isTypingField =
    activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;

  if (e.key === "Enter") {
    if (state.quizUi.gradeResult) {
      e.preventDefault();
      advanceToNext();
      return;
    }
    if (isAnswerReady(question, state.quizUi.userAnswer)) {
      e.preventDefault();
      submitAnswer({ skipped: false });
    }
    return;
  }

  // テキスト入力中は文字キーショートカットを無効化
  if (isTypingField) return;

  const lowerKey = e.key.toLowerCase();

  if (lowerKey === "h" && question.hint) {
    e.preventDefault();
    state.quizUi.hintOpen = !state.quizUi.hintOpen;
    playTap();
    renderCurrentQuiz();
    return;
  }

  if (state.quizUi.gradeResult) return;

  if (question.type === "choice" || question.type === "multi_select") {
    const num = Number(e.key);
    const choices = question.choices || [];
    if (Number.isInteger(num) && num >= 1 && num <= choices.length) {
      e.preventDefault();
      const pickedId = choices[num - 1].id;
      if (question.type === "choice") {
        state.quizUi.userAnswer = pickedId;
      } else {
        const prev = Array.isArray(state.quizUi.userAnswer) ? state.quizUi.userAnswer : [];
        state.quizUi.userAnswer = prev.includes(pickedId)
          ? prev.filter((item) => item !== pickedId)
          : [...prev, pickedId];
      }
      playTap();
      renderCurrentQuiz();
    }
    return;
  }

  if (question.type === "true_false") {
    if (lowerKey === "o" || e.key === "1") {
      e.preventDefault();
      state.quizUi.userAnswer = true;
      playTap();
      renderCurrentQuiz();
    } else if (lowerKey === "x" || e.key === "2") {
      e.preventDefault();
      state.quizUi.userAnswer = false;
      playTap();
      renderCurrentQuiz();
    }
    return;
  }

  if (
    question.type === "multi_blank" &&
    state.quizUi.blankInputMode === "wordBank" &&
    Array.isArray(question.wordBank)
  ) {
    const num = Number(e.key);
    if (Number.isInteger(num) && num >= 1 && num <= question.wordBank.length) {
      e.preventDefault();
      pickWordBankValue(question.wordBank[num - 1]);
    }
  }
});

/* 初期化 */
updateSoundButtonUi();
loadQuestionData();
