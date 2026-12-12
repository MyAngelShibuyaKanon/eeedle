import { isSafeSlug, type OgIndex } from "@quertzpage/ui";
import type { PracticeCoursesCatalog, Question, QuestionManifest } from "./questions";
import { parseQuestionMdx } from "./questionFormat.mjs";

export interface R2ObjectLike {
  key: string;
  size: number;
  httpEtag: string;
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
  };
}

export interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream;
  text(): Promise<string>;
  json<T = unknown>(): Promise<T>;
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectLike | null>;
}

interface PracticeWorkerEnv {
  PUBLIC_PRACTICE_URL?: string;
  eeedle_content?: R2BucketLike;
}

const FETCH_TIMEOUT_MS = 8000;
const ISOLATE_CACHE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 64;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const _jsonCache = new Map<string, CacheEntry<unknown>>();

function readIsolateCache<T>(key: string): T | undefined {
  const hit = _jsonCache.get(key);
  if (!hit) return undefined;
  if (Date.now() > hit.expiresAt) {
    _jsonCache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function writeIsolateCache<T>(key: string, value: T): void {
  if (_jsonCache.size >= MAX_CACHE_ENTRIES && !_jsonCache.has(key)) {
    const oldest = _jsonCache.keys().next().value;
    if (oldest !== undefined) _jsonCache.delete(oldest);
  }
  _jsonCache.set(key, { value, expiresAt: Date.now() + ISOLATE_CACHE_TTL_MS });
}

function normalizeHttpsOriginUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    return parsed.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

let workerEnv: PracticeWorkerEnv | null = null;
if (!import.meta.env.DEV) {
  const mod = await import("cloudflare:workers");
  workerEnv = (mod.env ?? null) as unknown as PracticeWorkerEnv | null;
}

export function getPracticeBucket(): R2BucketLike | null {
  return workerEnv?.eeedle_content ?? null;
}

/**
 * Returns the client-facing base URL for EEEdle media assets (circuit SVGs, OG PNGs).
 * - In dev: loopback dev content server (`http://localhost:4001`)
 * - In prod: explicit HTTPS `PUBLIC_PRACTICE_URL` if configured (e.g. custom CDN domain),
 *   otherwise same-origin read-only Worker proxy `"/media"` backed by the R2 binding.
 */
export function getContentBase(): string {
  if (import.meta.env.DEV) {
    return "http://localhost:4001";
  }
  const customHttpsBase = normalizeHttpsOriginUrl(workerEnv?.PUBLIC_PRACTICE_URL);
  if (customHttpsBase) return customHttpsBase;
  return "/media";
}

async function fetchJson<T>(r2Key: string, useCache: boolean): Promise<T | null> {
  const cleanKey = r2Key.replace(/^\/+/, "");
  if (useCache && !import.meta.env.DEV) {
    const cached = readIsolateCache<T>(cleanKey);
    if (cached !== undefined) return cached;
  }

  let parsed: T | null = null;

  // Prefer direct Cloudflare R2 binding in production (no public r2.dev required)
  const bucket = getPracticeBucket();
  if (!import.meta.env.DEV && bucket) {
    try {
      const obj = await bucket.get(cleanKey);
      if (!obj) return null;
      parsed = await obj.json<T>();
    } catch {
      return null;
    }
  } else {
    const base = import.meta.env.DEV
      ? "http://localhost:4001"
      : normalizeHttpsOriginUrl(workerEnv?.PUBLIC_PRACTICE_URL);
    if (!base) return null;
    try {
      const res = await fetch(`${base}/${cleanKey}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      parsed = (await res.json()) as T;
    } catch {
      return null;
    }
  }

  if (parsed !== null && useCache && !import.meta.env.DEV) {
    writeIsolateCache(cleanKey, parsed);
  }
  return parsed;
}

async function fetchText(r2Key: string, useCache: boolean): Promise<string | null> {
  const cleanKey = r2Key.replace(/^\/+/, "");
  if (useCache && !import.meta.env.DEV) {
    const cached = readIsolateCache<string>(cleanKey);
    if (cached !== undefined) return cached;
  }

  let text: string | null = null;

  const bucket = getPracticeBucket();
  if (!import.meta.env.DEV && bucket) {
    try {
      const obj = await bucket.get(cleanKey);
      if (!obj) return null;
      text = await obj.text();
    } catch {
      return null;
    }
  } else {
    const base = import.meta.env.DEV
      ? "http://localhost:4001"
      : normalizeHttpsOriginUrl(workerEnv?.PUBLIC_PRACTICE_URL);
    if (!base) return null;
    try {
      const res = await fetch(`${base}/${cleanKey}`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      text = await res.text();
    } catch {
      return null;
    }
  }

  if (text !== null && useCache && !import.meta.env.DEV) {
    writeIsolateCache(cleanKey, text);
  }
  return text;
}

export async function getCoursesCatalog(): Promise<PracticeCoursesCatalog> {
  const parsed = await fetchJson<PracticeCoursesCatalog>("_courses.json", true);
  if (!parsed || !Array.isArray(parsed.courses)) {
    return { courses: [] };
  }
  return parsed;
}

export async function getQuestionManifest(course: string): Promise<QuestionManifest> {
  const cleanCourse = course.replace(/^\/+/, "");
  if (!isSafeSlug(cleanCourse)) return { course: "", questions: [] };
  const parsed = await fetchJson<QuestionManifest>(
    `${encodeURIComponent(cleanCourse)}/questions/_manifest.json`,
    true
  );
  if (!parsed || !Array.isArray(parsed.questions)) {
    return { course: cleanCourse, questions: [] };
  }
  return parsed;
}

function isValidQuestionShape(value: unknown): value is Question {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const q = value as Partial<Question>;
  return (
    typeof q.id === "string" &&
    typeof q.course === "string" &&
    typeof q.title === "string" &&
    typeof q.prompt === "string" &&
    typeof q.maxAttempts === "number" &&
    Array.isArray(q.hints) &&
    Boolean(q.answer && typeof q.answer === "object") &&
    Boolean(q.solution && typeof q.solution === "object" && typeof q.solution.steps === "string")
  );
}

export async function getQuestion(course: string, id: string): Promise<Question | null> {
  const cleanCourse = course.replace(/^\/+/, "");
  const cleanId = id.replace(/^\/+/, "");
  if (!isSafeSlug(cleanCourse) || !isSafeSlug(cleanId)) return null;

  const keyPrefix = `${encodeURIComponent(cleanCourse)}/questions/${encodeURIComponent(cleanId)}`;
  const rawMdx = await fetchText(`${keyPrefix}.mdx`, false);
  if (rawMdx !== null) {
    try {
      const parsed = parseQuestionMdx(rawMdx, {
        fallbackId: cleanId,
        fallbackCourse: cleanCourse,
      });
      return isValidQuestionShape(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  // Fallback to legacy .json during zero-downtime R2 cutover
  const parsed = await fetchJson<unknown>(`${keyPrefix}.json`, false);
  return isValidQuestionShape(parsed) ? parsed : null;
}

export async function getOgIndex(course: string): Promise<OgIndex> {
  const cleanCourse = course.replace(/^\/+|\/+$/g, "");
  if (!isSafeSlug(cleanCourse)) return {};
  const parsed = await fetchJson<unknown>(
    `${encodeURIComponent(cleanCourse)}/assets/og/_index.json`,
    true
  );
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return parsed as OgIndex;
}
