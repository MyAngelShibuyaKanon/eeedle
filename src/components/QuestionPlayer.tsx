import { useState, useEffect, useMemo } from "preact/hooks";
import { MdxContent } from "@quertzpage/ui";
import { checkAnswer } from "../lib/answerChecker";
import {
  getLocalDateString,
  formatDifficultyLabel,
  type AttemptRecord,
  type AttemptStatus,
  type Difficulty,
  type Question,
  type QuestionManifestEntry,
  type QuestionProgress,
} from "../lib/questions";
import {
  buildShareText,
  clearQuestionProgress,
  computeCourseStats,
  loadCourseProgressMap,
  loadQuestionProgress,
  saveQuestionProgress,
} from "../lib/questionStorage";

interface Props {
  question: Question;
  allEntries: QuestionManifestEntry[];
  courseTitle: string;
  contentBase?: string;
}

function difficultyBadgeClass(diff: Difficulty): string {
  switch (diff) {
    case "easy":
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
    case "medium":
      return "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30";
    case "hard":
      return "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30";
  }
}

function tileClasses(status?: AttemptStatus): string {
  if (status === "correct") {
    return "bg-emerald-500/20 border-emerald-500/70 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "close") {
    return "bg-amber-500/20 border-amber-500/70 text-amber-700 dark:text-amber-300";
  }
  if (status === "wrong") {
    return "bg-rose-500/18 border-rose-500/60 text-rose-700 dark:text-rose-300";
  }
  return "bg-black/[0.03] dark:bg-white/[0.04] border-black/15 dark:border-white/15 text-text/30 dark:text-white/30";
}

function tileSymbol(status?: AttemptStatus): string {
  if (status === "correct") return "✓";
  if (status === "close") return "~";
  if (status === "wrong") return "✕";
  return "";
}

function createEmptyProgress(question: Question): QuestionProgress {
  return {
    questionId: question.id,
    course: question.course,
    status: "unsolved",
    attempts: [],
    hintsUsed: 0,
    dailyDate: question.dailyDate,
    updatedAt: new Date().toISOString(),
  };
}

export default function QuestionPlayer({
  question,
  allEntries,
  courseTitle,
  contentBase = "http://localhost:4001",
}: Props) {
  const [progress, setProgress] = useState<QuestionProgress>(() => createEmptyProgress(question));
  const [hydrated, setHydrated] = useState(false);
  const [inputVal, setInputVal] = useState("");
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [streak, setStreak] = useState(0);
  const [nextUnsolvedId, setNextUnsolvedId] = useState<string | null>(null);

  useEffect(() => {
    const saved = loadQuestionProgress(question.course, question.id);
    if (saved) {
      setProgress(saved);
    } else {
      setProgress(createEmptyProgress(question));
    }
    const stats = computeCourseStats(question.course);
    setStreak(stats.currentStreak);

    const progressMap = loadCourseProgressMap(question.course);
    const otherUnsolved = allEntries.filter(
      (e) => e.id !== question.id && progressMap[e.id]?.status !== "solved"
    );
    setNextUnsolvedId(otherUnsolved.length > 0 ? otherUnsolved[0].id : null);

    setInputVal("");
    setSelectedChoice(null);
    setValidationError(null);
    setConfirmGiveUp(false);
    setHydrated(true);
  }, [question.course, question.id, allEntries]);

  const isFinished =
    progress.status === "solved" ||
    progress.status === "failed" ||
    progress.status === "revealed";

  const remainingAttempts = Math.max(0, question.maxAttempts - progress.attempts.length);
  const eliminatedMcqIds = useMemo(() => {
    if (question.answer.type !== "mcq") return new Set<string>();
    return new Set(
      progress.attempts
        .filter((a) => a.status !== "correct")
        .map((a) => a.rawInput)
    );
  }, [question.answer.type, progress.attempts]);

  const { prevEntry, nextEntry } = useMemo(() => {
    const idx = allEntries.findIndex((e) => e.id === question.id);
    return {
      prevEntry: idx > 0 ? allEntries[idx - 1] : null,
      nextEntry: idx >= 0 && idx < allEntries.length - 1 ? allEntries[idx + 1] : null,
    };
  }, [allEntries, question.id]);

  function commitProgress(next: QuestionProgress) {
    setProgress(next);
    saveQuestionProgress(next);
    const stats = computeCourseStats(question.course);
    setStreak(stats.currentStreak);
  }

  function handleSubmit(e: Event) {
    e.preventDefault();
    if (isFinished) return;

    const raw = question.answer.type === "mcq" ? (selectedChoice ?? "") : inputVal;
    const result = checkAnswer(question.answer, raw);

    if (!result.valid || !result.status) {
      setValidationError(result.error ?? "Invalid input.");
      return;
    }

    setValidationError(null);
    setConfirmGiveUp(false);

    const attempt: AttemptRecord = {
      rawInput: raw.trim(),
      displayInput: result.displayInput ?? raw.trim(),
      status: result.status,
      feedback: result.feedback ?? "",
      timestamp: new Date().toISOString(),
    };

    const nextAttempts = [...progress.attempts, attempt];
    let nextStatus = progress.status;
    let completedDate = progress.completedDate;
    let nextHintsUsed = progress.hintsUsed;

    if (result.status === "correct") {
      nextStatus = "solved";
      completedDate = getLocalDateString();
    } else if (nextAttempts.length >= question.maxAttempts) {
      nextStatus = "failed";
    } else {
      nextStatus = "in_progress";
      if (nextHintsUsed < question.hints.length) {
        nextHintsUsed += 1;
      }
    }

    commitProgress({
      ...progress,
      status: nextStatus,
      attempts: nextAttempts,
      hintsUsed: nextHintsUsed,
      completedDate,
      updatedAt: new Date().toISOString(),
    });

    if (question.answer.type === "mcq") {
      setSelectedChoice(null);
    } else if (result.status !== "correct") {
      setInputVal("");
    }
  }

  function handleRevealHint() {
    if (progress.hintsUsed >= question.hints.length) return;
    commitProgress({
      ...progress,
      status: progress.status === "unsolved" ? "in_progress" : progress.status,
      hintsUsed: progress.hintsUsed + 1,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleGiveUp() {
    if (!confirmGiveUp) {
      setConfirmGiveUp(true);
      return;
    }
    setConfirmGiveUp(false);
    commitProgress({
      ...progress,
      status: "revealed",
      updatedAt: new Date().toISOString(),
    });
  }

  function handleReset() {
    clearQuestionProgress(question.course, question.id);
    setProgress(createEmptyProgress(question));
    setInputVal("");
    setSelectedChoice(null);
    setValidationError(null);
    setConfirmGiveUp(false);
    const stats = computeCourseStats(question.course);
    setStreak(stats.currentStreak);
  }

  async function handleCopyShare() {
    const shareUrl = typeof window !== "undefined" ? window.location.href : undefined;
    const text = buildShareText(question, progress, streak, shareUrl);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }

  const today = getLocalDateString();
  const isTodayDaily = question.dailyDate === today;

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="pb-6 border-b border-black/10 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="font-mono text-[11px] uppercase tracking-wider px-2 py-0.5 rounded bg-secondary-dark/10 dark:bg-secondary/15 text-secondary-dark dark:text-secondary border border-secondary-dark/25 dark:border-secondary/25 font-medium">
            Unit {question.unit}
          </span>
          <span
            className={`font-mono text-[11px] px-2 py-0.5 rounded border ${difficultyBadgeClass(question.difficulty)}`}
          >
            {formatDifficultyLabel(question.difficulty)}
          </span>
          {question.dailyDate && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-text/70 dark:text-white/70 border border-black/10 dark:border-white/10">
              {isTodayDaily ? `★ Today's Daily · ${question.dailyDate}` : `Daily · ${question.dailyDate}`}
            </span>
          )}
        </div>

        <h1 className="font-serif text-3xl font-normal text-text dark:text-white leading-tight">
          {question.title}
        </h1>

        {question.tags && question.tags.length > 0 && (
          <div className="flex gap-1.5 flex-wrap mt-3">
            {question.tags.map((tag) => (
              <span
                key={tag}
                className="font-mono text-[10px] px-2 py-0.5 bg-black/[0.04] dark:bg-white/[0.06] border border-black/10 dark:border-white/10 rounded text-text/65 dark:text-white/65"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Wordle-style Attempt Tile Row */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5" aria-label="Attempt history tiles">
              {Array.from({ length: question.maxAttempts }).map((_, i) => {
                const attempt = progress.attempts[i];
                return (
                  <div
                    key={i}
                    className={`w-8 h-8 rounded-md border flex items-center justify-center font-mono text-xs font-semibold transition-all ${tileClasses(attempt?.status)}`}
                    title={attempt ? `${attempt.displayInput}: ${attempt.feedback}` : `Attempt ${i + 1}`}
                  >
                    {tileSymbol(attempt?.status)}
                  </div>
                );
              })}
            </div>
            <span className="font-mono text-xs text-text/60 dark:text-white/60 ml-1">
              {!hydrated
                ? ""
                : progress.status === "solved"
                  ? `Solved in ${progress.attempts.length}/${question.maxAttempts}`
                  : progress.status === "revealed"
                    ? "Solution revealed"
                    : progress.status === "failed"
                      ? "Out of attempts"
                      : `${remainingAttempts} ${remainingAttempts === 1 ? "try" : "tries"} left`}
            </span>
          </div>

          {hydrated && streak > 0 && (
            <span className="font-mono text-xs text-amber-600 dark:text-amber-400">
              🔥 {streak}-day streak ({courseTitle})
            </span>
          )}
        </div>
      </header>

      {/* Problem Statement */}
      <section className="p-6 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
        <p className="font-mono text-[11px] uppercase tracking-widest text-secondary-dark dark:text-secondary mb-3 font-medium">
          Problem
        </p>
        <MdxContent
          body={question.prompt}
          contentBase={contentBase}
          course={question.course}
          circuitAssetPrefix=""
          showSkeleton
        />
      </section>

      {/* Answer Input Area (while active) */}
      {!isFinished && (
        <section className="p-6 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.025] space-y-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            {question.answer.type === "numeric" && (
              <div>
                <label className="block font-mono text-xs text-text/70 dark:text-white/70 mb-2">
                  Your Answer
                  {question.answer.unit && (
                    <span className="text-text/50 dark:text-white/50">
                      {" "}
                      (in {question.answer.unit})
                    </span>
                  )}
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={inputVal}
                      onInput={(e) => {
                        setInputVal((e.target as HTMLInputElement).value);
                        setValidationError(null);
                      }}
                      placeholder={
                        question.answer.unit
                          ? `e.g. 12.5 or 1.25e-2 (${question.answer.unit})`
                          : "e.g. 12.5, 3/4, or 1.25e-3"
                      }
                      className="w-full font-mono text-sm px-3.5 py-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white/80 dark:bg-black/25 text-text dark:text-white placeholder:text-text/35 dark:placeholder:text-white/30 focus:outline-none focus:border-secondary-dark dark:focus:border-secondary transition-colors"
                    />
                    {question.answer.unit && (
                      <span className="absolute right-3 font-mono text-xs px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-text/70 dark:text-white/70 pointer-events-none">
                        {question.answer.unit}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="shrink-0 font-mono text-xs uppercase tracking-wider px-5 py-2.5 rounded-lg bg-secondary-dark dark:bg-secondary text-white font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Check Answer
                  </button>
                </div>
                <p className="font-mono text-[11px] text-text/50 dark:text-white/45 mt-2">
                  Accepts decimals, fractions (e.g. <code>3/4</code>), scientific notation (e.g.{" "}
                  <code>2.5e-3</code>), or SI-prefixed units. ±{question.answer.tolerancePct ?? 2}% tolerance.
                </p>
              </div>
            )}

            {question.answer.type === "mcq" && (
              <div className="space-y-2.5">
                <p className="font-mono text-xs text-text/70 dark:text-white/70">
                  Select the best answer:
                </p>
                <div className="space-y-2">
                  {question.answer.choices.map((choice) => {
                    const isEliminated = eliminatedMcqIds.has(choice.id);
                    const isSelected = selectedChoice === choice.id;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={isEliminated}
                        onClick={() => {
                          setSelectedChoice(choice.id);
                          setValidationError(null);
                        }}
                        className={`w-full text-left flex items-start gap-3 p-3.5 rounded-lg border transition-colors ${
                          isEliminated
                            ? "opacity-45 line-through cursor-not-allowed border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.01]"
                            : isSelected
                              ? "border-secondary-dark dark:border-secondary bg-secondary-dark/[0.07] dark:bg-secondary/10 cursor-pointer"
                              : "border-black/10 dark:border-white/10 hover:border-secondary-dark/50 dark:hover:border-secondary/50 bg-white/60 dark:bg-white/[0.02] cursor-pointer"
                        }`}
                      >
                        <span
                          className={`shrink-0 w-6 h-6 rounded font-mono text-xs flex items-center justify-center border mt-0.5 ${
                            isSelected
                              ? "bg-secondary-dark dark:bg-secondary text-white border-transparent"
                              : "border-black/15 dark:border-white/15 text-text/70 dark:text-white/70"
                          }`}
                        >
                          {choice.id.toUpperCase()}
                        </span>
                        <div className="flex-1 text-sm text-text dark:text-white">
                          <MdxContent
                            body={choice.label}
                            contentBase={contentBase}
                            course={question.course}
                            circuitAssetPrefix=""
                            compact
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={!selectedChoice}
                    className="font-mono text-xs uppercase tracking-wider px-5 py-2.5 rounded-lg bg-secondary-dark dark:bg-secondary text-white font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                  >
                    Submit Choice
                  </button>
                </div>
              </div>
            )}

            {question.answer.type === "short-text" && (
              <div>
                <label className="block font-mono text-xs text-text/70 dark:text-white/70 mb-2">
                  Your Answer
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={inputVal}
                    onInput={(e) => {
                      setInputVal((e.target as HTMLInputElement).value);
                      setValidationError(null);
                    }}
                    placeholder={question.answer.placeholder ?? "Type your answer..."}
                    className="flex-1 font-mono text-sm px-3.5 py-2.5 rounded-lg border border-black/15 dark:border-white/15 bg-white/80 dark:bg-black/25 text-text dark:text-white placeholder:text-text/35 dark:placeholder:text-white/30 focus:outline-none focus:border-secondary-dark dark:focus:border-secondary transition-colors"
                  />
                  <button
                    type="submit"
                    className="shrink-0 font-mono text-xs uppercase tracking-wider px-5 py-2.5 rounded-lg bg-secondary-dark dark:bg-secondary text-white font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    Check Answer
                  </button>
                </div>
              </div>
            )}

            {validationError && (
              <p className="font-mono text-xs text-rose-600 dark:text-rose-400">
                {validationError}
              </p>
            )}
          </form>

          {/* Secondary Actions: Hint & Give Up */}
          <div className="pt-3 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              {question.hints.length > 0 && progress.hintsUsed < question.hints.length && (
                <button
                  type="button"
                  onClick={handleRevealHint}
                  className="font-mono text-xs px-3 py-1.5 rounded-md border border-black/15 dark:border-white/15 text-text/75 dark:text-white/75 hover:border-secondary-dark/50 dark:hover:border-secondary/50 hover:text-secondary-dark dark:hover:text-secondary transition-colors cursor-pointer"
                >
                  💡 Reveal Hint ({progress.hintsUsed}/{question.hints.length})
                </button>
              )}
              {question.hints.length > 0 && progress.hintsUsed >= question.hints.length && (
                <span className="font-mono text-xs text-text/45 dark:text-white/45">
                  All {question.hints.length} hints revealed
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleGiveUp}
              className="font-mono text-xs px-3 py-1.5 rounded-md text-text/55 dark:text-white/55 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              {confirmGiveUp ? "Click again to reveal solution" : "Give up & show solution"}
            </button>
          </div>
        </section>
      )}

      {/* Attempt History Log */}
      {progress.attempts.length > 0 && (
        <section className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-widest text-text/55 dark:text-white/55">
            Attempts
          </p>
          <div className="space-y-2">
            {progress.attempts.map((attempt, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 px-3.5 py-2.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02]"
              >
                <span
                  className={`shrink-0 w-6 h-6 rounded border flex items-center justify-center font-mono text-xs font-semibold ${tileClasses(attempt.status)}`}
                >
                  {tileSymbol(attempt.status)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-sm font-medium text-text dark:text-white">
                      {attempt.displayInput ?? attempt.rawInput}
                    </span>
                    <span className="text-xs text-text/65 dark:text-white/65">
                      {attempt.feedback}
                    </span>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-text/40 dark:text-white/40 shrink-0">
                  #{idx + 1}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Unlocked Progressive Hints */}
      {progress.hintsUsed > 0 && question.hints.length > 0 && (
        <section className="space-y-2.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-amber-700 dark:text-amber-400">
            Hints ({progress.hintsUsed}/{question.hints.length})
          </p>
          {question.hints.slice(0, progress.hintsUsed).map((hint, idx) => (
            <div
              key={idx}
              className="p-4 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] dark:bg-amber-500/[0.08]"
            >
              <span className="font-mono text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-300 block mb-1">
                Hint {idx + 1}
              </span>
              <div className="text-sm">
                <MdxContent
                  body={hint}
                  contentBase={contentBase}
                  course={question.course}
                  circuitAssetPrefix=""
                  compact
                />
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Outcome Banner + Comprehensible Solution */}
      {isFinished && (
        <section className="space-y-6 pt-2">
          <div
            className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              progress.status === "solved"
                ? "border-emerald-500/40 bg-emerald-500/[0.08]"
                : "border-black/15 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.04]"
            }`}
          >
            <div>
              <p
                className={`font-serif text-xl ${
                  progress.status === "solved"
                    ? "text-emerald-800 dark:text-emerald-300"
                    : "text-text dark:text-white"
                }`}
              >
                {progress.status === "solved"
                  ? `Solved in ${progress.attempts.length} ${progress.attempts.length === 1 ? "attempt" : "attempts"}!`
                  : progress.status === "revealed"
                    ? "Solution Revealed"
                    : "Out of Attempts"}
              </p>
              <p className="font-mono text-xs text-text/65 dark:text-white/65 mt-1">
                {progress.status === "solved"
                  ? streak > 0
                    ? `Keep it up — 🔥 ${streak}-day streak in ${question.course}.`
                    : "Review the full derivation below to lock in the method."
                  : "Walk through the step-by-step derivation below, then try another problem."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyShare}
                className="font-mono text-xs px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 bg-white/70 dark:bg-black/25 hover:border-secondary-dark dark:hover:border-secondary text-text dark:text-white transition-colors cursor-pointer"
              >
                {copiedShare ? "✓ Copied!" : "Share Result"}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="font-mono text-xs px-3 py-2 rounded-lg text-text/55 dark:text-white/55 hover:text-secondary-dark dark:hover:text-secondary transition-colors cursor-pointer"
              >
                Try Again
              </button>
            </div>
          </div>

          <div className="p-6 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02] space-y-6">
            <div className="pb-4 border-b border-black/10 dark:border-white/10">
              <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-700 dark:text-emerald-400 mb-2 font-medium">
                Final Answer
              </p>
              <div className="pl-3.5 border-l-2 border-emerald-500 text-base font-medium text-text dark:text-white">
                <MdxContent
                  body={question.solution.summary}
                  contentBase={contentBase}
                  course={question.course}
                  circuitAssetPrefix=""
                  compact
                />
              </div>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-secondary-dark dark:text-secondary mb-3 font-medium">
                Step-by-Step Solution
              </p>
              <MdxContent
                body={question.solution.steps}
                contentBase={contentBase}
                course={question.course}
                circuitAssetPrefix=""
              />
            </div>

            {question.solution.pitfalls && (
              <div className="p-4 rounded-lg border border-secondary-dark/25 dark:border-secondary/25 bg-secondary-dark/[0.04] dark:bg-secondary/[0.06]">
                <p className="font-mono text-[11px] uppercase tracking-wider text-secondary-dark dark:text-secondary mb-1.5 font-medium">
                  Common Pitfalls & Sanity Check
                </p>
                <div className="text-sm">
                  <MdxContent
                    body={question.solution.pitfalls}
                    contentBase={contentBase}
                    course={question.course}
                    circuitAssetPrefix=""
                    compact
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Footer Navigation */}
      <nav className="pt-6 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        <a
          href={`/${question.course}`}
          className="text-text/65 dark:text-white/65 hover:text-secondary-dark dark:hover:text-secondary transition-colors"
        >
          ← All {question.course} Questions
        </a>

        <div className="flex items-center gap-3">
          {prevEntry && (
            <a
              href={`/${question.course}/${prevEntry.id}`}
              className="px-3 py-1.5 rounded-md border border-black/10 dark:border-white/10 text-text/75 dark:text-white/75 hover:border-secondary-dark/50 dark:hover:border-secondary/50 transition-colors"
            >
              ← Prev
            </a>
          )}
          {nextUnsolvedId ? (
            <a
              href={`/${question.course}/${nextUnsolvedId}`}
              className="px-3.5 py-1.5 rounded-md bg-secondary-dark dark:bg-secondary text-white hover:opacity-90 transition-opacity"
            >
              Next Unsolved →
            </a>
          ) : nextEntry ? (
            <a
              href={`/${question.course}/${nextEntry.id}`}
              className="px-3 py-1.5 rounded-md border border-black/10 dark:border-white/10 text-text/75 dark:text-white/75 hover:border-secondary-dark/50 dark:hover:border-secondary/50 transition-colors"
            >
              Next →
            </a>
          ) : null}
        </div>
      </nav>
    </div>
  );
}
