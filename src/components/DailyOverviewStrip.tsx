import { useState, useEffect } from "preact/hooks";
import {
  getLocalDateString,
  selectDailyQuestion,
  type QuestionManifestEntry,
} from "../lib/questions";
import { computeCourseStats, loadQuestionProgress } from "../lib/questionStorage";

export interface CourseDailySummary {
  slug: string;
  title: string;
  entries: QuestionManifestEntry[];
}

interface Props {
  courses: CourseDailySummary[];
}

export default function DailyOverviewStrip({ courses }: Props) {
  const [todayStr, setTodayStr] = useState<string>(() => getLocalDateString());
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [overallStreak, setOverallStreak] = useState(0);

  const active = courses.filter((c) => c.entries.length > 0);

  useEffect(() => {
    const t = getLocalDateString();
    setTodayStr(t);
    const next: Record<string, string> = {};
    for (const c of active) {
      const daily = selectDailyQuestion(c.slug, c.entries, t);
      if (daily) {
        const p = loadQuestionProgress(c.slug, daily.entry.id);
        next[c.slug] = p?.status ?? "unsolved";
      }
    }
    setStatuses(next);
    setOverallStreak(computeCourseStats().currentStreak);
  }, []);

  if (active.length === 0) {
    return (
      <section className="mb-10 p-6 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs uppercase tracking-widest text-secondary-dark dark:text-secondary font-semibold">
            Today&apos;s Dailies
          </span>
          <span className="font-mono text-[11px] text-text/50 dark:text-white/50">
            {todayStr}
          </span>
        </div>
        <p className="text-sm text-text/65 dark:text-white/65">
          Fresh daily engineering challenges are queued up and will appear here as soon as the first batch drops.
        </p>
      </section>
    );
  }

  const solvedTodayCount = active.filter((c) => statuses[c.slug] === "solved").length;

  return (
    <section className="mb-10 p-5 rounded-xl border border-secondary-dark/25 dark:border-secondary/25 bg-secondary-dark/[0.025] dark:bg-secondary/[0.04] space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs uppercase tracking-widest text-secondary-dark dark:text-secondary font-semibold">
            Today&apos;s Dailies
          </span>
          <span className="font-mono text-[11px] text-text/50 dark:text-white/50">
            {todayStr}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="text-text/65 dark:text-white/65">
            {solvedTodayCount}/{active.length} done
          </span>
          {overallStreak > 0 && (
            <span className="text-amber-600 dark:text-amber-400">🔥 {overallStreak}d</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {active.map((c) => {
          const daily = selectDailyQuestion(c.slug, c.entries, todayStr);
          if (!daily) return null;
          const st = statuses[c.slug] ?? "unsolved";
          const dotClass =
            st === "solved"
              ? "bg-emerald-500"
              : st === "in_progress"
                ? "bg-amber-400"
                : "bg-black/20 dark:bg-white/25";

          return (
            <a
              key={c.slug}
              href={`/${c.slug}/${daily.entry.id}`}
              className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-secondary-dark/50 dark:hover:border-secondary/50 bg-white/50 dark:bg-white/[0.02] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-secondary-dark dark:text-secondary">
                    {c.slug} · Unit {daily.entry.unit}
                  </p>
                  <p className="text-xs text-text dark:text-white truncate group-hover:text-secondary-dark dark:group-hover:text-secondary transition-colors">
                    {daily.entry.title}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] text-text/45 dark:text-white/45 shrink-0">
                {st === "solved" ? "✓" : "→"}
              </span>
            </a>
          );
        })}
      </div>
    </section>
  );
}
