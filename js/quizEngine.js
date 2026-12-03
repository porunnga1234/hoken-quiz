/**
 * 出題管理・シャッフル・文字列正規化採点エンジン（Phase 1）
 */

/**
 * 全角英数記号・空白・大文字小文字の揺れを吸収する正規化関数
 * NFKC正規化 → 空白除去 → 小文字化
 * @param {string} value
 * @returns {string}
 */
export function normalizeAnswer(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/**
 * Fisher-Yates シャッフル（元の配列は破壊しない）
 * @template T
 * @param {T[]} items
 * @returns {T[]}
 */
export function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 「解答する」ボタンを有効化できるか判定する
 * @param {object} question
 * @param {any} userAnswer
 * @returns {boolean}
 */
export function isAnswerReady(question, userAnswer) {
  if (!question) return false;
  switch (question.type) {
    case "choice":
      return typeof userAnswer === "string" && userAnswer.length > 0;
    case "multi_blank":
      if (!userAnswer || typeof userAnswer !== "object") return false;
      return (question.blanks || []).every((blank) => {
        const val = userAnswer[blank.index];
        return typeof val === "string" && val.trim().length > 0;
      });
    case "true_false":
      return typeof userAnswer === "boolean";
    case "text_input":
      return typeof userAnswer === "string" && userAnswer.trim().length > 0;
    case "multi_select":
      return Array.isArray(userAnswer) && userAnswer.length > 0;
    default:
      return false;
  }
}

/**
 * 問題形式ごとの模範解答テキストを生成する
 * @param {object} question
 * @returns {string}
 */
export function getCorrectDisplayText(question) {
  switch (question.type) {
    case "choice": {
      const target = (question.choices || []).find((c) => c.id === question.answer);
      return target ? `${target.id.toUpperCase()}. ${target.text}` : String(question.answer ?? "");
    }
    case "multi_blank":
      return (question.blanks || [])
        .map((b) => `${b.label || `空欄${b.index + 1}`}: ${b.displayAnswer}`)
        .join(" ／ ");
    case "true_false":
      return question.answer ? "○（正しい）" : "×（誤り）";
    case "text_input":
      return question.displayAnswer || (question.acceptedAnswers && question.acceptedAnswers[0]) || "";
    case "multi_select": {
      const correctSet = new Set(question.answer || []);
      return (question.choices || [])
        .filter((c) => correctSet.has(c.id))
        .map((c) => `${c.id.toUpperCase()}. ${c.text}`)
        .join(" ／ ");
    }
    default:
      return "";
  }
}

/**
 * 1問分の解答を採点する
 * @param {object} question
 * @param {any} userAnswer
 * @param {{ skipped?: boolean }} [options]
 */
export function gradeQuestion(question, userAnswer, options = {}) {
  const skipped = Boolean(options.skipped);
  const correctDisplay = getCorrectDisplayText(question);

  if (skipped) {
    const blankResults =
      question.type === "multi_blank"
        ? (question.blanks || []).map((blank) => ({
            index: blank.index,
            label: blank.label || `空欄${blank.index + 1}`,
            userValue: String(userAnswer?.[blank.index] ?? "").trim(),
            isCorrect: false,
            displayAnswer: blank.displayAnswer,
          }))
        : undefined;

    return {
      isCorrect: false,
      skipped: true,
      userAnswer,
      correctDisplay,
      blankResults,
    };
  }

  switch (question.type) {
    case "choice": {
      const isCorrect = userAnswer === question.answer;
      return {
        isCorrect,
        skipped: false,
        userAnswer,
        correctDisplay,
      };
    }

    case "multi_blank": {
      const blankResults = (question.blanks || []).map((blank) => {
        const rawVal = String(userAnswer?.[blank.index] ?? "").trim();
        const normUser = normalizeAnswer(rawVal);
        const accepted = (blank.acceptedAnswers || [blank.displayAnswer]).map(normalizeAnswer);
        const blankCorrect = normUser.length > 0 && accepted.includes(normUser);
        return {
          index: blank.index,
          label: blank.label || `空欄${blank.index + 1}`,
          userValue: rawVal,
          isCorrect: blankCorrect,
          displayAnswer: blank.displayAnswer,
        };
      });
      const isCorrect = blankResults.length > 0 && blankResults.every((r) => r.isCorrect);
      return {
        isCorrect,
        skipped: false,
        userAnswer: { ...(userAnswer || {}) },
        correctDisplay,
        blankResults,
      };
    }

    case "true_false": {
      const isCorrect = typeof userAnswer === "boolean" && userAnswer === question.answer;
      return {
        isCorrect,
        skipped: false,
        userAnswer,
        correctDisplay,
      };
    }

    case "text_input": {
      const rawVal = String(userAnswer ?? "").trim();
      const normUser = normalizeAnswer(rawVal);
      const accepted = (question.acceptedAnswers || [question.displayAnswer]).map(normalizeAnswer);
      const isCorrect = normUser.length > 0 && accepted.includes(normUser);
      return {
        isCorrect,
        skipped: false,
        userAnswer: rawVal,
        correctDisplay,
      };
    }

    case "multi_select": {
      const selected = Array.isArray(userAnswer) ? [...new Set(userAnswer)] : [];
      const expected = Array.isArray(question.answer) ? [...new Set(question.answer)] : [];
      const isCorrect =
        selected.length === expected.length && expected.every((id) => selected.includes(id));
      return {
        isCorrect,
        skipped: false,
        userAnswer: selected,
        correctDisplay,
      };
    }

    default:
      return {
        isCorrect: false,
        skipped: false,
        userAnswer,
        correctDisplay,
      };
  }
}

/**
 * 演習セッションを生成する
 * @param {object[]} questions
 * @param {{ shuffle?: boolean }} [options]
 */
export function createQuizSession(questions, options = {}) {
  const list = options.shuffle ? shuffleArray(questions) : [...questions];
  return {
    questions: list,
    currentIndex: 0,
    startedAt: Date.now(),
    finishedAt: null,
    records: [],
  };
}

/**
 * セッションの集計結果を返す
 * @param {object} session
 */
export function summarizeSession(session) {
  const total = session.questions.length;
  const correctCount = session.records.filter((r) => r.result.isCorrect).length;
  const unsureCount = session.records.filter(
    (r) => r.result.isCorrect && r.confidence === "unsure"
  ).length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const endMs = session.finishedAt || Date.now();
  const elapsedSec = Math.max(1, Math.round((endMs - session.startedAt) / 1000));
  const retryTargetQuestions = session.records
    .filter((r) => !r.result.isCorrect || r.confidence === "unsure")
    .map((r) => r.question);

  return {
    total,
    correctCount,
    unsureCount,
    accuracy,
    elapsedSec,
    records: session.records,
    retryTargetQuestions,
  };
}

/**
 * 保健特訓モード用 5大タグ定義
 */
export const SPECIAL_TRAINING_TAGS = [
  "特訓:数値・基準",
  "特訓:汚染物質",
  "特訓:法律・制度",
  "特訓:グラフ・統計",
  "特訓:対応・分類",
];

/**
 * タグごとのフォールバック判定（sample_questions.json 等、特訓:* タグ未付与データ用）
 */
const TRAINING_TAG_FALLBACKS = {
  "特訓:数値・基準": {
    types: ["multi_blank"],
    tagPattern: /数値|基準|過労死|ライン|上限|時間/,
  },
  "特訓:汚染物質": {
    types: [],
    tagPattern: /汚染|大気|水質|土壌|PM2\.5|SPM|オキシダント/i,
  },
  "特訓:法律・制度": {
    types: [],
    tagPattern: /法律|制度|義務|改革|法/,
  },
  "特訓:グラフ・統計": {
    types: ["true_false"],
    tagPattern: /グラフ|統計|調査|割合|推移/,
  },
  "特訓:対応・分類": {
    types: ["matching"],
    tagPattern: /表暗記|対応|分類|組み合わせ/,
  },
};

/**
 * 保健専用・3大特訓カード定義
 */
export const SPECIAL_TRAININGS = [
  {
    id: "numbers",
    title: "数値・基準値スパルタ",
    subtitle: "過労死ライン・環境基準・法定数値などを集中的に攻略",
    tags: ["特訓:数値・基準"],
  },
  {
    id: "pollutants",
    title: "汚染物質 × 健康影響",
    subtitle: "汚染物質の特徴・健康影響の対応と分類を徹底整理",
    tags: ["特訓:汚染物質", "特訓:対応・分類"],
  },
  {
    id: "laws_graphs",
    title: "法律・制度・グラフ正誤",
    subtitle: "働き方改革・法改正・統計グラフの正誤ひっかけ対策",
    tags: ["特訓:法律・制度", "特訓:グラフ・統計"],
  },
];

/**
 * デッキ全体が明示的な「特訓:*」タグを持つか判定する
 * @param {object[]} questions
 * @returns {boolean}
 */
export function hasExplicitTrainingTags(questions) {
  return (questions || []).some(
    (q) =>
      Array.isArray(q.tags) &&
      q.tags.some((t) => typeof t === "string" && t.startsWith("特訓:"))
  );
}

/**
 * 単一の特訓タグに問題が一致するか判定する
 * @param {object} question
 * @param {string} trainingTag
 * @param {boolean} useStrictTags
 * @returns {boolean}
 */
export function matchesTrainingTag(question, trainingTag, useStrictTags) {
  const tags = Array.isArray(question.tags) ? question.tags : [];
  if (tags.includes(trainingTag)) return true;
  if (useStrictTags) return false;

  const fallback = TRAINING_TAG_FALLBACKS[trainingTag];
  if (!fallback) return false;
  if (fallback.types.includes(question.type)) return true;
  return tags.some((t) => fallback.tagPattern.test(String(t)));
}

/**
 * 保健3大特訓の対象問題を抽出する
 * @param {object[]} questions
 * @param {string} trainingId
 * @returns {object[]}
 */
export function getSpecialTrainingQuestions(questions, trainingId) {
  const training = SPECIAL_TRAININGS.find((t) => t.id === trainingId);
  if (!training || !Array.isArray(questions)) return [];

  const strict = hasExplicitTrainingTags(questions);
  return questions.filter((q) =>
    training.tags.some((tag) => matchesTrainingTag(q, tag, strict))
  );
}

/**
 * 習熟度ステータスを安全に取得する
 * @param {Record<string, object>} progressMap
 * @param {string} questionId
 * @returns {"unanswered" | "weak" | "learning" | "mastered"}
 */
export function getStatusForQuestion(progressMap, questionId) {
  const entry = progressMap?.[questionId];
  return entry?.status || "unanswered";
}

/**
 * 今日の復習対象（weak または nextReviewAt 到来）か判定する
 * @param {object | undefined} progressEntry
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isQuestionDueForReview(progressEntry, now = new Date()) {
  if (!progressEntry || progressEntry.status === "unanswered") return false;
  if (progressEntry.status === "weak") return true;
  if (!progressEntry.nextReviewAt) return false;
  const dueMs = Date.parse(progressEntry.nextReviewAt);
  return !Number.isNaN(dueMs) && dueMs <= now.getTime();
}

/**
 * 「今日の復習」対象問題を優先度順（苦手・誤答多い順 → 復習期限到来順）に抽出する
 * @param {object[]} questions
 * @param {Record<string, object>} progressMap
 * @param {Date} [now]
 * @returns {object[]}
 */
export function getReviewQuestions(questions, progressMap, now = new Date()) {
  if (!Array.isArray(questions)) return [];
  const targets = questions.filter((q) => isQuestionDueForReview(progressMap?.[q.id], now));

  return targets.sort((a, b) => {
    const pa = progressMap?.[a.id] || {};
    const pb = progressMap?.[b.id] || {};
    const aWeak = pa.status === "weak" ? 0 : 1;
    const bWeak = pb.status === "weak" ? 0 : 1;
    if (aWeak !== bWeak) return aWeak - bWeak;

    if (aWeak === 0) {
      const wrongDiff = (pb.wrongCount || 0) - (pa.wrongCount || 0);
      if (wrongDiff !== 0) return wrongDiff;
    }

    const aTime = Date.parse(pa.nextReviewAt || pa.lastAnsweredAt || 0) || 0;
    const bTime = Date.parse(pb.nextReviewAt || pb.lastAnsweredAt || 0) || 0;
    return aTime - bTime;
  });
}

/**
 * 難易度フィルタ用正規化（standard / normal を同一視）
 * @param {string | undefined} difficulty
 * @returns {string}
 */
function normalizeDifficultyKey(difficulty) {
  if (!difficulty || difficulty === "normal") return "standard";
  return difficulty;
}

/**
 * 詳細フィルタ条件に基づいて問題リストを抽出する
 * @param {object[]} questions
 * @param {Record<string, object>} progressMap
 * @param {object} criteria
 * @returns {object[]}
 */
export function filterQuestions(questions, progressMap, criteria) {
  if (!Array.isArray(questions)) return [];

  const unitSet = new Set(criteria.unitIds || []);
  const typeSet = new Set(criteria.types || []);
  const trainingTags = Array.isArray(criteria.trainingTags) ? criteria.trainingTags : [];
  const mastery = criteria.mastery || "all";
  const difficulty = criteria.difficulty || "all";
  const strictTrainingTags = hasExplicitTrainingTags(questions);

  const matched = questions.filter((q) => {
    if (!unitSet.has(q.unitId)) return false;
    if (!typeSet.has(q.type)) return false;

    if (trainingTags.length > 0) {
      const tagHit = trainingTags.some((tag) => matchesTrainingTag(q, tag, strictTrainingTags));
      if (!tagHit) return false;
    }

    if (difficulty !== "all") {
      if (normalizeDifficultyKey(q.difficulty) !== normalizeDifficultyKey(difficulty)) {
        return false;
      }
    }

    const entry = progressMap?.[q.id];
    const status = entry?.status || "unanswered";
    if (mastery === "unanswered" && status !== "unanswered") return false;
    if (mastery === "weak" && status !== "weak") return false;
    if (mastery === "not_mastered" && status === "mastered") return false;
    if (mastery === "bookmarked" && !entry?.bookmarked) return false;

    return true;
  });

  const ordered = criteria.order === "random" ? shuffleArray(matched) : matched;
  if (criteria.limit && criteria.limit !== "all") {
    const maxCount = Number(criteria.limit);
    if (Number.isFinite(maxCount) && maxCount > 0) {
      return ordered.slice(0, maxCount);
    }
  }
  return ordered;
}

/**
 * 問題リスト全体の習熟度サマリーを集計する
 * @param {object[]} questions
 * @param {Record<string, object>} progressMap
 * @param {Date} [now]
 */
export function computeProgressSummary(questions, progressMap, now = new Date()) {
  const list = Array.isArray(questions) ? questions : [];
  let mastered = 0;
  let learning = 0;
  let weak = 0;
  let unanswered = 0;
  let bookmarked = 0;
  let dueCount = 0;

  for (const q of list) {
    const entry = progressMap?.[q.id];
    const status = entry?.status || "unanswered";
    if (status === "mastered") mastered += 1;
    else if (status === "learning") learning += 1;
    else if (status === "weak") weak += 1;
    else unanswered += 1;

    if (entry?.bookmarked) bookmarked += 1;
    if (isQuestionDueForReview(entry, now)) dueCount += 1;
  }

  const total = list.length;
  const masteryRate = total > 0 ? Math.round((mastered / total) * 100) : 0;

  return {
    total,
    mastered,
    learning,
    weak,
    unanswered,
    bookmarked,
    dueCount,
    masteryRate,
  };
}

/* ================================
   Phase 3: 模擬テスト・赤シート暗記
   ================================ */

export const MOCK_SCOPE_OPTIONS = [
  { value: "all", label: "全範囲" },
  { value: "ch3", label: "第3章のみ" },
  { value: "ch4", label: "第4章のみ" },
];

export const MOCK_COUNT_OPTIONS = [10, 20, 30];

export const MOCK_TIME_MINUTES_OPTIONS = [10, 15, 20];

/**
 * 問題形式に応じた空の解答初期値を返す
 * @param {object} question
 */
export function createEmptyAnswer(question) {
  if (!question) return null;
  if (question.type === "multi_blank") return {};
  if (question.type === "multi_select") return [];
  if (question.type === "text_input") return "";
  return null;
}

/**
 * 模擬テストの出題範囲に一致する候補問題を抽出する
 * @param {object[]} questions
 * @param {"all" | "ch3" | "ch4"} scope
 * @returns {object[]}
 */
export function getMockCandidateQuestions(questions, scope = "all") {
  const list = Array.isArray(questions) ? questions : [];
  if (scope === "ch3") {
    return list.filter((q) => String(q.unitId || "").startsWith("ch3_"));
  }
  if (scope === "ch4") {
    return list.filter((q) => String(q.unitId || "").startsWith("ch4_"));
  }
  return [...list];
}

/**
 * 模擬テストセッションを生成する
 * @param {object[]} allQuestions
 * @param {{ scope?: "all" | "ch3" | "ch4", count?: number, timeMinutes?: number }} options
 */
export function createMockSession(
  allQuestions,
  { scope = "all", count = 20, timeMinutes = 15 } = {}
) {
  const candidates = getMockCandidateQuestions(allQuestions, scope);
  const shuffled = shuffleArray(candidates);
  const limit = Math.min(Number(count) || 20, shuffled.length);
  const selected = shuffled.slice(0, limit);
  const timeLimitSec = Math.max(60, Math.round((Number(timeMinutes) || 15) * 60));

  return {
    mode: "mock",
    scope,
    requestedCount: Number(count) || 20,
    timeMinutes: Number(timeMinutes) || 15,
    timeLimitSec,
    remainingSec: timeLimitSec,
    timedOut: false,
    questions: selected,
    answers: selected.map((q) => createEmptyAnswer(q)),
    currentIndex: 0,
    startedAt: Date.now(),
    finishedAt: null,
    records: [],
  };
}

/**
 * 正答率（0〜100）から模擬テスト評価ランク（S/A/B/C）を返す
 * @param {number} accuracy
 * @returns {"S" | "A" | "B" | "C"}
 */
export function calculateMockRank(accuracy) {
  if (accuracy >= 90) return "S";
  if (accuracy >= 80) return "A";
  if (accuracy >= 60) return "B";
  return "C";
}

/**
 * ユーザーの解答を表示用テキストに整形する（模擬テスト結果の振り返り用）
 * @param {object} question
 * @param {any} userAnswer
 * @param {boolean} skipped
 * @returns {string}
 */
export function formatUserAnswerDisplay(question, userAnswer, skipped = false) {
  if (skipped) return "未回答";
  if (!question) return "";

  switch (question.type) {
    case "choice": {
      const picked = (question.choices || []).find((c) => c.id === userAnswer);
      return picked ? `${picked.id.toUpperCase()}. ${picked.text}` : "未回答";
    }
    case "multi_blank": {
      const parts = (question.blanks || []).map((b) => {
        const val = String(userAnswer?.[b.index] ?? "").trim();
        return `${b.label || `空欄${b.index + 1}`}: ${val || "未入力"}`;
      });
      return parts.join(" ／ ");
    }
    case "true_false":
      if (userAnswer === true) return "○（正しい）";
      if (userAnswer === false) return "×（誤り）";
      return "未回答";
    case "text_input": {
      const val = String(userAnswer ?? "").trim();
      return val || "未回答";
    }
    case "multi_select": {
      const selectedSet = new Set(Array.isArray(userAnswer) ? userAnswer : []);
      if (selectedSet.size === 0) return "未回答";
      return (question.choices || [])
        .filter((c) => selectedSet.has(c.id))
        .map((c) => `${c.id.toUpperCase()}. ${c.text}`)
        .join(" ／ ");
    }
    default:
      return String(userAnswer ?? "");
  }
}

/**
 * 模擬テストセッションを一括採点し、総合スコア・単元別内訳・復習対象を返す
 * @param {object} session
 * @param {Map<string, object>} unitsMap
 * @param {{ timedOut?: boolean, nowMs?: number }} [options]
 */
export function gradeMockSession(session, unitsMap, { timedOut = false, nowMs = Date.now() } = {}) {
  const questions = session.questions || [];
  const answers = session.answers || [];
  const records = [];
  let answeredCount = 0;

  const unitMapAcc = new Map();

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    const ans = answers[i];
    const ready = isAnswerReady(q, ans);
    if (ready) answeredCount += 1;

    const result = gradeQuestion(q, ans, { skipped: !ready });
    const record = {
      question: q,
      result,
      confidence: result.isCorrect ? "confident" : "unsure",
      userDisplay: formatUserAnswerDisplay(q, ans, !ready),
    };
    records.push(record);

    const unitId = q.unitId || "unknown";
    if (!unitMapAcc.has(unitId)) {
      const unitObj = unitsMap?.get(unitId);
      unitMapAcc.set(unitId, {
        unitId,
        unitName: unitObj ? unitObj.name || unitObj.title || unitId : unitId,
        total: 0,
        correctCount: 0,
      });
    }
    const bucket = unitMapAcc.get(unitId);
    bucket.total += 1;
    if (result.isCorrect) bucket.correctCount += 1;
  }

  const total = questions.length;
  const correctCount = records.filter((r) => r.result.isCorrect).length;
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const rank = calculateMockRank(accuracy);

  const rawElapsedSec = Math.max(1, Math.round((nowMs - session.startedAt) / 1000));
  const elapsedSec = timedOut
    ? session.timeLimitSec
    : Math.min(session.timeLimitSec, rawElapsedSec);

  const unitBreakdown = [...unitMapAcc.values()].map((u) => ({
    ...u,
    accuracy: u.total > 0 ? Math.round((u.correctCount / u.total) * 100) : 0,
  }));

  const wrongQuestions = records.filter((r) => !r.result.isCorrect).map((r) => r.question);

  session.finishedAt = nowMs;
  session.timedOut = Boolean(timedOut);
  session.records = records;

  return {
    isMock: true,
    scope: session.scope,
    timeLimitSec: session.timeLimitSec,
    timedOut: Boolean(timedOut),
    total,
    answeredCount,
    correctCount,
    unsureCount: 0,
    accuracy,
    rank,
    elapsedSec,
    unitBreakdown,
    records,
    wrongQuestions,
    retryTargetQuestions: wrongQuestions,
  };
}

/**
 * 既存の questions データから赤シート暗記用の単元別重要ポイント一覧を自動生成する
 * @param {object} deckData
 * @param {Record<string, object>} progressMap
 * @param {{ unitId?: string, bookmarkedOnly?: boolean }} [options]
 */
export function buildRedSheetUnitData(
  deckData,
  progressMap = {},
  { unitId = "all", bookmarkedOnly = false } = {}
) {
  const units = deckData?.units || [];
  const questions = deckData?.questions || [];
  const unitsMap = new Map(units.map((u) => [u.id, u]));

  const filteredQuestions = questions.filter((q) => {
    if (unitId !== "all" && q.unitId !== unitId) return false;
    if (bookmarkedOnly && !progressMap?.[q.id]?.bookmarked) return false;
    return true;
  });

  const groupMap = new Map();

  for (const q of filteredQuestions) {
    const uid = q.unitId || "other";
    if (!groupMap.has(uid)) {
      const unitObj = unitsMap.get(uid);
      groupMap.set(uid, {
        unitId: uid,
        unitName: unitObj ? unitObj.name || unitObj.title || uid : uid,
        unitPages: unitObj?.pages || "",
        items: [],
        tables: [],
      });
    }
    const group = groupMap.get(uid);
    const progress = progressMap?.[q.id] || {};

    let answerItems = [];
    if (q.type === "choice") {
      const correctChoice = (q.choices || []).find((c) => c.id === q.answer);
      answerItems = [correctChoice ? correctChoice.text : String(q.answer ?? "")];
    } else if (q.type === "multi_select") {
      const correctSet = new Set(q.answer || []);
      answerItems = (q.choices || [])
        .filter((c) => correctSet.has(c.id))
        .map((c) => c.text);
    } else if (q.type === "true_false") {
      answerItems = [q.answer ? "○（正しい）" : "×（誤り）"];
    } else if (q.type === "text_input") {
      answerItems = [
        q.displayAnswer || (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers[0]) || "",
      ];
    } else if (q.type === "multi_blank") {
      answerItems = (q.blanks || []).map((b) => b.displayAnswer || "");
    }

    group.items.push({
      questionId: q.id,
      type: q.type,
      source: q.source || q.sourceRef || "",
      tags: Array.isArray(q.tags) ? q.tags : [],
      bookmarked: Boolean(progress.bookmarked),
      memo: progress.memo || "",
      prompt: q.prompt || "",
      blanks: q.blanks || [],
      answerItems,
      explanation: q.explanation || "",
      hasTable: Boolean(
        q.referenceTable &&
          Array.isArray(q.referenceTable.headers) &&
          Array.isArray(q.referenceTable.rows)
      ),
    });

    if (
      q.referenceTable &&
      Array.isArray(q.referenceTable.headers) &&
      Array.isArray(q.referenceTable.rows)
    ) {
      group.tables.push({
        questionId: q.id,
        source: q.source || q.sourceRef || "",
        caption: q.referenceTable.caption || "",
        headers: q.referenceTable.headers,
        rows: q.referenceTable.rows,
        bookmarked: Boolean(progress.bookmarked),
      });
    }
  }

  // deckData.units の定義順を保つ
  const orderedGroups = [];
  for (const unit of units) {
    if (groupMap.has(unit.id)) {
      orderedGroups.push(groupMap.get(unit.id));
      groupMap.delete(unit.id);
    }
  }
  for (const leftover of groupMap.values()) {
    orderedGroups.push(leftover);
  }

  return {
    groups: orderedGroups,
    totalItems: filteredQuestions.length,
    totalTables: orderedGroups.reduce((sum, g) => sum + g.tables.length, 0),
  };
}


