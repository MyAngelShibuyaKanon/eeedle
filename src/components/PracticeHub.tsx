import { useState, useEffect, useMemo } from "preact/hooks";
import {
  formatDifficultyLabel,
  getLocalDateString,
  selectDailyQuestion,
  type Difficulty,
  type QuestionManifestEntry,
  type QuestionProgress,
} from "../lib/questions";
import {
  computeCourseStats,
  loadCourseProgressMap,
  type CourseStats,
} from "../lib/questionStorage";

interface Props {
  course: string;
  courseTitle: string;
  entries: QuestionManifestEntry[];
  currentUnit?: number;
}

function difficultyColor(diff: Difficulty): string {
  switch (diff) {
    case "easy":
      return "text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10";
    case "medium":
      return "text-amber-700 dark:text-amber-300 border-amber-500/30 bg-amber-500/10";
    case "hard":
      return "text-rose-700 dark:text-rose-300 border-rose-500/30 bg-rose-500/10";
  }
}

function miniTileClass(status: string): string {
  if (status === "correct") return "bg-emerald-500";
  if (status === "close") return "bg-amber-400";
  return "bg-rose-500";
}

export default function PracticeHub({ course, courseTitle, entries, currentUnit }: Props) {
  const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>({});
  const [stats, setStats] = useState<CourseStats>({
    solvedCount: 0,
    attemptedCount: 0,
    currentStreak: 0,
    bestStreak: 0,
  });
  const [todayStr, setTodayStr] = useState<string>(() => getLocalDateString());
  const [unitFilter, setUnitFilter] = useState<string>("all");
  const [diffFilter, setDiffFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "unsolved" | "solved">("all");

  useEffect(() => {
    setTodayStr(getLocalDateString());
    setProgressMap(loadCourseProgressMap(course));
    setStats(computeCourseStats(course));
  }, [course]);

  const daily = useMemo(
    () => selectDailyQuestion(course, entries, todayStr),
    [course, entries, todayStr]
  );

  const units = useMemo(() => {
    const s = new Set<number>();
    for (const e of entries) s.add(e.unit);
    return Array.from(s).sort((a, b) => a - b);
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (unitFilter !== "all" && String(e.unit) !== unitFilter) return false;
      if (diffFilter !== "all" && e.difficulty !== diffFilter) return false;
      const p = progressMap[e.id];
      const isSolved = p?.status === "solved";
      if (statusFilter === "solved" && !isSolved) return false;
      if (statusFilter === "unsolved" && isSolved) return false;
      return true;
    });
  }, [entries, unitFilter, diffFilter, statusFilter, progressMap]);

  function handleRandomUnsolved() {
    const unsolved = filteredEntries.filter((e) => progressMap[e.id]?.status !== "solved");
    const pool = unsolved.length > 0 ? unsolved : filteredEntries;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    window.location.href = `/${encodeURIComponent(course)}/${encodeURIComponent(pick.id)}`;
  }

  if (entries.length === 0) {
    return (
      <div className="p-8 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] text-center space-y-3">
        <p className="font-serif text-xl text-text dark:text-white">No practice questions yet</p>
        <p className="text-sm text-text/65 dark:text-white/65 max-w-md mx-auto">
          Daily problems for {courseTitle} ({currentUnit ? `Unit ${currentUnit}` : "current unit"}) will appear here automatically.
        </p>
        <div className="pt-2">
          <a
            href="/"
            className="font-mono text-xs text-secondary-dark dark:text-secondary hover:underline"
          >
            ← Back to Daily Hub
          </a>
        </div>
      </div>
    );
  }

  const dailyProgress = daily ? progressMap[daily.entry.id] : undefined;
  const pctSolved = entries.length > 0 ? Math.round((stats.solvedCount / entries.length) * 100) : 0;

  return (
    <div className="space-y-8">
      {/* Stats Ribbon */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
          <p className="font-mono text-[10px] uppercase tracking-wider text-text/55 dark:text-white/55">
            Daily Streak
          </p>
          <p className="font-mono text-2xl font-medium text-text dark:text-white mt-1">
            {stats.currentStreak > 0 ? `🔥 ${stats.currentStreak}` : "0"}
          </p>
          <p className="font-mono text-[10px] text-text/45 dark:text-white/45 mt-0.5">
            Best: {stats.bestStreak}d
          </p>
        </div>

        <div className="p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
          <p className="font-mono text-[10px] uppercase tracking-wider text-text/55 dark:text-white/55">
            Solved
          </p>
          <p className="font-mono text-2xl font-medium text-text dark:text-white mt-1">
            {stats.solvedCount}
            <span className="text-sm text-text/45 dark:text-white/45">/{entries.length}</span>
          </p>
          <div className="w-full h-1 rounded-full bg-black/10 dark:bg-white/10 mt-2 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${pctSolved}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
          <p className="font-mono text-[10px] uppercase tracking-wider text-text/55 dark:text-white/55">
            Current Unit
          </p>
          <p className="font-mono text-2xl font-medium text-secondary-dark dark:text-secondary mt-1">
            Unit {currentUnit ?? daily?.entry.unit ?? 3}
          </p>
          <p className="font-mono text-[10px] text-text/45 dark:text-white/45 mt-0.5">
            Daily focus
          </p>
        </div>
      </div>

      {/* Today's Daily Hero Card */}
      {daily && (
        <section className="p-6 rounded-xl border-2 border-secondary-dark/35 dark:border-secondary/35 bg-secondary-dark/[0.03] dark:bg-secondary/[0.05] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] uppercase tracking-widest text-secondary-dark dark:text-secondary font-semibold">
                {daily.isExactDaily ? `★ Today's Daily · ${daily.dateStr}` : `★ Daily Pick · ${daily.dateStr}`}
              </span>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-text/75 dark:text-white/75">
                Unit {daily.entry.unit}
              </span>
              <span
                className={`font-mono text-[11px] px-2 py-0.5 rounded border ${difficultyColor(daily.entry.difficulty)}`}
              >
                {formatDifficultyLabel(daily.entry.difficulty)}
              </span>
            </div>

            {dailyProgress?.status === "solved" ? (
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                ✓ Solved ({dailyProgress.attempts.length} {dailyProgress.attempts.length === 1 ? "try" : "tries"})
              </span>
            ) : dailyProgress?.status === "in_progress" ? (
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                In Progress ({dailyProgress.attempts.length} used)
              </span>
            ) : dailyProgress?.status === "failed" || dailyProgress?.status === "revealed" ? (
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-black/10 dark:bg-white/10 text-text/70 dark:text-white/70">
                Completed
              </span>
            ) : (
              <span className="font-mono text-xs text-text/55 dark:text-white/55">New</span>
            )}
          </div>

          <h2 className="font-serif text-2xl text-text dark:text-white font-normal">
            {daily.entry.title}
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-1.5">
              {daily.entry.tags.slice(0, 4).map((t) => (
                <span
                  key={t}
                  className="font-mono text-[10px] px-2 py-0.5 rounded bg-black/5 dark:bg-white/10 text-text/65 dark:text-white/65"
                >
                  {t}
                </span>
              ))}
            </div>

            <a
              href={`/${course}/${daily.entry.id}`}
              className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider px-4 py-2.5 rounded-lg bg-secondary-dark dark:bg-secondary text-white font-medium hover:opacity-90 transition-opacity"
            >
              {dailyProgress?.status === "solved" ||
              dailyProgress?.status === "failed" ||
              dailyProgress?.status === "revealed"
                ? "Review Solution →"
                : dailyProgress?.status === "in_progress"
                  ? "Continue Daily →"
                  : "Solve Today's Daily →"}
            </a>
          </div>
        </section>
      )}

      {/* Filter & Random Bar */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-normal text-text dark:text-white">
            Question Bank
          </h2>
          <button
            type="button"
            onClick={handleRandomUnsolved}
            className="font-mono text-xs px-3.5 py-2 rounded-lg border border-black/15 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.03] text-text/80 dark:text-white/80 hover:border-secondary-dark dark:hover:border-secondary hover:text-secondary-dark dark:hover:text-secondary transition-colors cursor-pointer"
          >
            🎲 Random Unsolved
          </button>
        </div>

        <div className="flex flex-wrap gap-2 items-center font-mono text-xs">
          {units.length > 1 && (
            <select
              value={unitFilter}
              onChange={(e) => setUnitFilter((e.target as HTMLSelectElement).value)}
              className="px-2.5 py-1.5 rounded-md border border-black/15 dark:border-white/15 bg-white/70 dark:bg-black/25 text-text dark:text-white"
            >
              <option value="all">All Units</option>
              {units.map((u) => (
                <option key={u} value={String(u)}>
                  Unit {u}
                </option>
              ))}
            </select>
          )}

          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter((e.target as HTMLSelectElement).value)}
            className="px-2.5 py-1.5 rounded-md border border-black/15 dark:border-white/15 bg-white/70 dark:bg-black/25 text-text dark:text-white"
          >
            <option value="all">All Difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          <div className="inline-flex rounded-md border border-black/15 dark:border-white/15 overflow-hidden">
            {(["all", "unsolved", "solved"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 capitalize transition-colors cursor-pointer ${
                  statusFilter === st
                    ? "bg-secondary-dark dark:bg-secondary text-white"
                    : "bg-white/60 dark:bg-black/20 text-text/70 dark:text-white/70 hover:text-text dark:hover:text-white"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <p className="font-mono text-xs text-text/55 dark:text-white/55 py-6 text-center border border-dashed border-black/15 dark:border-white/15 rounded-lg">
            No questions match those filters.
          </p>
        ) : (
          <ul className="space-y-3">
            {filteredEntries.map((entry) => {
              const p = progressMap[entry.id];
              const isSolved = p?.status === "solved";
              return (
                <li key={entry.id}>
                  <a
                    href={`/${course}/${entry.id}`}
                    className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-black/10 dark:border-white/10 rounded-lg hover:border-secondary-dark/50 dark:hover:border-secondary/50 bg-black/[0.02] dark:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="text-secondary-dark dark:text-secondary font-medium">
                          Unit {entry.unit}
                        </span>
                        <span
                          className={`px-1.5 py-0.25 rounded border text-[10px] ${difficultyColor(entry.difficulty)}`}
                        >
                          {entry.difficulty}
                        </span>
                        <span className="text-text/45 dark:text-white/45 uppercase text-[10px]">
                          {entry.answerType}
                        </span>
                        {entry.dailyDate && (
                          <span className="text-text/45 dark:text-white/45">
                            · {entry.dailyDate}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-text dark:text-white group-hover:text-secondary-dark dark:group-hover:text-secondary transition-colors">
                        {entry.title}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {p && p.attempts.length > 0 && (
                        <div className="flex items-center gap-1" title={`Status: ${p.status}`}>
                          {p.attempts.map((a, i) => (
                            <span
                              key={i}
                              className={`w-2.5 h-2.5 rounded-xs ${miniTileClass(a.status)}`}
                            />
                          ))}
                        </div>
                      )}
                      {isSolved ? (
                        <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                          ✓ Solved
                        </span>
                      ) : p?.status === "failed" || p?.status === "revealed" ? (
                        <span className="font-mono text-[11px] text-text/50 dark:text-white/50">
                          Reviewed
                        </span>
                      ) : (
                        <span className="font-mono text-xs text-text/40 dark:text-white/40 group-hover:text-secondary-dark dark:group-hover:text-secondary transition-colors">
                          →
                        </span>
                      )}
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
