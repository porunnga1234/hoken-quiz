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
  const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
  const endMs = session.finishedAt || Date.now();
  const elapsedSec = Math.max(1, Math.round((endMs - session.startedAt) / 1000));

  return {
    total,
    correctCount,
    accuracy,
    elapsedSec,
    records: session.records,
  };
}
