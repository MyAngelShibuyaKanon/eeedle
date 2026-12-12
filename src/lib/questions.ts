export type Difficulty = "easy" | "medium" | "hard";

export interface NumericAnswer {
  type: "numeric";
  value: number;
  unit?: string;
  tolerancePct?: number;
  toleranceAbs?: number;
}

export interface McqChoice {
  id: string;
  label: string;
}

export interface McqAnswer {
  type: "mcq";
  choices: McqChoice[];
  correctId: string;
}

export interface ShortTextAnswer {
  type: "short-text";
  accepted: string[];
  placeholder?: string;
}

export type QuestionAnswer = NumericAnswer | McqAnswer | ShortTextAnswer;

export interface QuestionSolution {
  summary: string;
  steps: string;
  pitfalls?: string;
}

export interface Question {
  id: string;
  course: string;
  unit: number;
  dailyDate?: string;
  title: string;
  difficulty: Difficulty;
  tags: string[];
  maxAttempts: number;
  prompt: string;
  answer: QuestionAnswer;
  hints: string[];
  solution: QuestionSolution;
}

export interface QuestionManifestEntry {
  id: string;
  title: string;
  unit: number;
  dailyDate?: string;
  difficulty: Difficulty;
  answerType: QuestionAnswer["type"];
  tags: string[];
}

export interface QuestionManifest {
  course: string;
  questions: QuestionManifestEntry[];
}

export interface PracticeCourseInfo {
  slug: string;
  title: string;
  description: string;
  currentUnit: number;
  active: boolean;
}

export interface PracticeCoursesCatalog {
  courses: PracticeCourseInfo[];
}

export type AttemptStatus = "correct" | "close" | "wrong";

export interface AttemptRecord {
  rawInput: string;
  displayInput?: string;
  status: AttemptStatus;
  feedback: string;
  timestamp: string;
}

export type ProgressStatus = "unsolved" | "in_progress" | "solved" | "failed" | "revealed";

export interface QuestionProgress {
  questionId: string;
  course: string;
  status: ProgressStatus;
  attempts: AttemptRecord[];
  hintsUsed: number;
  dailyDate?: string;
  completedDate?: string;
  updatedAt: string;
}

export interface DailySelection {
  entry: QuestionManifestEntry;
  isExactDaily: boolean;
  dateStr: string;
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function selectDailyQuestion(
  course: string,
  entries: QuestionManifestEntry[],
  todayStr: string = getLocalDateString()
): DailySelection | null {
  if (!entries || entries.length === 0) return null;

  const exact = entries.find((e) => e.dailyDate === todayStr);
  if (exact) {
    return { entry: exact, isExactDaily: true, dateStr: todayStr };
  }

  const eligible = entries.filter((e) => !e.dailyDate || e.dailyDate <= todayStr);
  const pool = eligible.length > 0 ? eligible : entries;

  const idx = hashString(`${course}:${todayStr}`) % pool.length;
  return { entry: pool[idx], isExactDaily: false, dateStr: todayStr };
}

export function formatDifficultyLabel(diff: Difficulty): string {
  return diff.charAt(0).toUpperCase() + diff.slice(1);
}
