import {
  getLocalDateString,
  type AttemptStatus,
  type Question,
  type QuestionProgress,
} from "./questions";

const STORAGE_KEY = "eeedle:progress:v1";

interface StoredState {
  version: 1;
  progress: Record<string, QuestionProgress>; // key: `${course}/${questionId}`
}

function makeKey(course: string, questionId: string): string {
  return `${course}/${questionId}`;
}

const DATE_STR_RE = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function readStore(): StoredState {
  if (typeof window === "undefined") {
    return { version: 1, progress: {} };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { version: 1, progress: {} };
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.version === 1 &&
      parsed.progress &&
      typeof parsed.progress === "object" &&
      !Array.isArray(parsed.progress)
    ) {
      const cleanProgress: Record<string, QuestionProgress> = Object.create(null);
      for (const [k, v] of Object.entries(parsed.progress)) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        if (!v || typeof v !== "object" || Array.isArray(v)) continue;
        const entry = v as Partial<QuestionProgress>;
        if (
          typeof entry.questionId !== "string" ||
          typeof entry.course !== "string" ||
          FORBIDDEN_KEYS.has(entry.questionId) ||
          FORBIDDEN_KEYS.has(entry.course)
        ) {
          continue;
        }
        if (!Array.isArray(entry.attempts)) continue;
        if (typeof entry.hintsUsed !== "number" || !Number.isFinite(entry.hintsUsed) || entry.hintsUsed < 0) {
          entry.hintsUsed = 0;
        }
        cleanProgress[k] = entry as QuestionProgress;
      }
      return { version: 1, progress: cleanProgress };
    }
  } catch {
    // Ignore storage read errors
  }
  return { version: 1, progress: {} };
}

function writeStore(state: StoredState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / privacy errors
  }
}

export function loadQuestionProgress(course: string, questionId: string): QuestionProgress | null {
  const store = readStore();
  return store.progress[makeKey(course, questionId)] ?? null;
}

export function saveQuestionProgress(progress: QuestionProgress): void {
  const store = readStore();
  store.progress[makeKey(progress.course, progress.questionId)] = progress;
  writeStore(store);
}

export function clearQuestionProgress(course: string, questionId: string): void {
  const store = readStore();
  delete store.progress[makeKey(course, questionId)];
  writeStore(store);
}

export function loadCourseProgressMap(course: string): Record<string, QuestionProgress> {
  const store = readStore();
  const prefix = `${course}/`;
  const result: Record<string, QuestionProgress> = Object.create(null);
  for (const [k, v] of Object.entries(store.progress)) {
    if (k.startsWith(prefix) && !FORBIDDEN_KEYS.has(v.questionId)) {
      result[v.questionId] = v;
    }
  }
  return result;
}

function addDays(dateStr: string, delta: number): string {
  if (!DATE_STR_RE.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + delta);
  if (Number.isNaN(dt.getTime())) return "";
  return getLocalDateString(dt);
}

export interface CourseStats {
  solvedCount: number;
  attemptedCount: number;
  currentStreak: number;
  bestStreak: number;
}

/**
 * Computes solved count and consecutive-day streak for a course (or all courses if course is omitted).
 */
export function computeCourseStats(course?: string): CourseStats {
  const store = readStore();
  const items = Object.values(store.progress).filter((p) => !course || p.course === course);

  const solvedItems = items.filter((p) => p.status === "solved");
  const attemptedItems = items.filter((p) => p.status !== "unsolved");

  // Collect unique local YYYY-MM-DD dates on which at least one question was solved
  const solvedDatesSet = new Set<string>();
  for (const p of solvedItems) {
    if (typeof p.completedDate === "string" && DATE_STR_RE.test(p.completedDate)) {
      solvedDatesSet.add(p.completedDate);
    } else if (typeof p.updatedAt === "string") {
      const dt = new Date(p.updatedAt);
      if (!Number.isNaN(dt.getTime())) {
        solvedDatesSet.add(getLocalDateString(dt));
      }
    }
  }

  const solvedDates = Array.from(solvedDatesSet).sort();
  if (solvedDates.length === 0) {
    return {
      solvedCount: solvedItems.length,
      attemptedCount: attemptedItems.length,
      currentStreak: 0,
      bestStreak: 0,
    };
  }

  // Best streak
  let bestStreak = 1;
  let running = 1;
  for (let i = 1; i < solvedDates.length; i++) {
    if (addDays(solvedDates[i - 1], 1) === solvedDates[i]) {
      running++;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 1;
    }
  }

  // Current streak (counts up to today or yesterday)
  const today = getLocalDateString();
  const yesterday = addDays(today, -1);
  let currentStreak = 0;
  let cursor = solvedDatesSet.has(today) ? today : solvedDatesSet.has(yesterday) ? yesterday : null;
  let guard = 0;
  while (cursor && solvedDatesSet.has(cursor) && guard < solvedDatesSet.size) {
    currentStreak++;
    guard++;
    cursor = addDays(cursor, -1);
  }

  return {
    solvedCount: solvedItems.length,
    attemptedCount: attemptedItems.length,
    currentStreak,
    bestStreak,
  };
}

function statusToEmoji(status: AttemptStatus): string {
  if (status === "correct") return "🟩";
  if (status === "close") return "🟨";
  return "🟥";
}

export function buildShareText(
  question: Question,
  progress: QuestionProgress,
  streak: number,
  shareUrl?: string
): string {
  const tiles: string[] = progress.attempts.map((a) => statusToEmoji(a.status));
  while (tiles.length < question.maxAttempts) {
    tiles.push("⬛");
  }

  const datePart = question.dailyDate ? ` · ${question.dailyDate}` : "";
  const scorePart =
    progress.status === "solved"
      ? `${progress.attempts.length}/${question.maxAttempts}`
      : progress.status === "revealed"
        ? "Revealed"
        : `X/${question.maxAttempts}`;

  const hintPart = progress.hintsUsed > 0 ? ` · 💡${progress.hintsUsed}` : "";
  const streakPart = streak > 0 ? ` · 🔥${streak}` : "";

  const lines = [
    `EEEdle · ${question.course}${datePart} (Unit ${question.unit})`,
    `${question.title}`,
    `${tiles.join("")}  ${scorePart}${hintPart}${streakPart}`,
  ];
  if (shareUrl) {
    lines.push(shareUrl);
  }
  return lines.join("\n");
}
