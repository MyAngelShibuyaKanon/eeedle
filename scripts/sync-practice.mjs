#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseQuestionMdx } from "../src/lib/questionFormat.mjs";

const execFileAsync = promisify(execFile);

const ROOT_DIR = process.cwd();
const PRACTICE_DIR = path.join(ROOT_DIR, "content", "practice");
const CACHE_DIR = path.join(ROOT_DIR, ".cache");
const STATE_FILE = path.join(CACHE_DIR, "sync-practice-state.json");
const REMOTE_STATE_KEY = "_sync-practice-state.json";
const WRANGLER_BIN = path.join(ROOT_DIR, "node_modules", ".bin", "wrangler");

// Files strictly excluded from public R2 uploads (local-only generator config!)
const NEVER_SYNC_BASENAMES = new Set(["_generator-config.json"]);

function loadEnv() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf8").split("\n");
    for (const line of lines) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || "";
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}
loadEnv();

// Read PRACTICE_R2_BUCKET after loadEnv() so .env overrides take effect
const BUCKET = process.env.PRACTICE_R2_BUCKET || "eeedle";

function parseArgs() {
  const rawArgs = process.argv.slice(2);
  let dryRun = false;
  let force = false;
  let prune = false;
  let concurrency = 6;

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--force") force = true;
    else if (arg === "--prune") prune = true;
    else if (arg === "--concurrency" || arg === "-c") {
      const val = parseInt(rawArgs[++i], 10);
      if (!isNaN(val) && val > 0) concurrency = val;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`
Usage: node scripts/sync-practice.mjs [options]

Syncs ONLY content/practice/ (EEEdle questions, manifests, and question circuit SVGs)
to the standalone EEEdle R2 bucket (${BUCKET}). Never uploads _generator-config.json or notes.

Options:
  --dry-run        Check changes without uploading or deleting anything
  --force          Ignore cache and re-upload all files
  --prune          Delete remote files that no longer exist locally
  -c, --concurrency <number> Number of concurrent uploads (default: 6)
  -h, --help       Show this help message
`);
      process.exit(0);
    }
  }

  return { dryRun, force, prune, concurrency };
}

function computeFileHash(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".json":
      return "application/json";
    case ".mdx":
    case ".md":
      return "text/markdown; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

function getCacheControl(key) {
  if (key.includes("assets/circuits/")) {
    return "public, max-age=31536000, immutable";
  }
  if (key.endsWith("assets/og/_index.json")) {
    return "public, max-age=60, stale-while-revalidate=300";
  }
  if (key.includes("assets/og/") && key.endsWith(".png")) {
    return "public, max-age=604800, stale-while-revalidate=2592000";
  }
  if (key.includes("/assets/")) {
    return "public, max-age=86400, stale-while-revalidate=604800";
  }
  if (key.endsWith("_manifest.json") || key === "_courses.json") {
    return "public, max-age=60, stale-while-revalidate=300";
  }
  if (key.endsWith(".mdx") || key.endsWith(".json")) {
    return "public, max-age=300, stale-while-revalidate=86400";
  }
  return "public, max-age=3600";
}

function writeJsonIfChanged(filePath, data) {
  const formatted = JSON.stringify(data, null, 2) + "\n";
  if (fs.existsSync(filePath)) {
    try {
      if (fs.readFileSync(filePath, "utf8") === formatted) return false;
    } catch {}
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, formatted, "utf8");
  return true;
}

async function runPool(items, concurrency, fn) {
  let index = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

async function withRetry(fn, maxRetries = 2, delayMs = 600) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, delayMs * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

function isSafeR2Key(key) {
  if (typeof key !== "string" || !key || key.length > 512) return false;
  if (key.startsWith("/") || key.startsWith("-") || key.includes("\\") || /[\u0000-\u001F\u007F]/.test(key)) {
    return false;
  }
  const segments = key.split("/");
  return segments.every((s) => s.length > 0 && s !== "." && s !== "..");
}

async function fetchRemoteStateWrangler() {
  const { stdout } = await execFileAsync(
    WRANGLER_BIN,
    ["r2", "object", "get", `${BUCKET}/${REMOTE_STATE_KEY}`, "--remote", "--pipe"],
    { maxBuffer: 10 * 1024 * 1024 }
  );
  return JSON.parse(stdout);
}

async function loadState() {
  if (fs.existsSync(STATE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      if (parsed && typeof parsed.files === "object") return parsed;
    } catch {}
  }

  // Prefer authenticated Wrangler R2 fetch so public r2.dev access can stay disabled
  try {
    const remoteState = await fetchRemoteStateWrangler();
    if (remoteState && typeof remoteState.files === "object") {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(remoteState, null, 2), "utf8");
      return remoteState;
    }
  } catch {}

  const publicUrl = process.env.PUBLIC_PRACTICE_URL;
  if (publicUrl && /^https:\/\//i.test(publicUrl)) {
    try {
      const res = await fetch(`${publicUrl.replace(/\/$/, "")}/${REMOTE_STATE_KEY}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const remoteState = await res.json();
        if (remoteState && typeof remoteState.files === "object") {
          fs.mkdirSync(CACHE_DIR, { recursive: true });
          fs.writeFileSync(STATE_FILE, JSON.stringify(remoteState, null, 2), "utf8");
          return remoteState;
        }
      }
    } catch {}
  }

  return { version: 1, files: {} };
}

function saveStateLocal(state) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    state.updatedAt = new Date().toISOString();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.error("Warning: Failed to save local state:", err.message);
  }
}

function updateQuestionManifest(courseSlug) {
  const qDir = path.join(PRACTICE_DIR, courseSlug, "questions");
  if (!fs.existsSync(qDir)) return false;

  const questions = [];
  for (const entry of fs.readdirSync(qDir)) {
    if (!entry.endsWith(".mdx")) continue;
    const fullPath = path.join(qDir, entry);
    const fallbackId = path.basename(entry, ".mdx");
    try {
      const q = parseQuestionMdx(fs.readFileSync(fullPath, "utf8"), {
        fallbackId,
        fallbackCourse: courseSlug,
      });
      questions.push({
        id: q.id || fallbackId,
        title: q.title || q.id || fallbackId,
        unit: typeof q.unit === "number" ? q.unit : 1,
        ...(q.dailyDate ? { dailyDate: q.dailyDate } : {}),
        difficulty: q.difficulty || "medium",
        answerType: q.answer?.type || "numeric",
        tags: Array.isArray(q.tags) ? q.tags : [],
      });
    } catch (err) {
      console.error(`Warning: Could not parse question file ${fullPath}:`, err.message);
    }
  }

  questions.sort((a, b) => {
    const da = a.dailyDate || "";
    const db = b.dailyDate || "";
    if (da !== db) return db.localeCompare(da);
    return b.id.localeCompare(a.id);
  });

  const manifestPath = path.join(qDir, "_manifest.json");
  return writeJsonIfChanged(manifestPath, { course: courseSlug, questions });
}

function generatePracticeManifests() {
  let updated = 0;
  if (!fs.existsSync(PRACTICE_DIR)) return updated;
  for (const entry of fs.readdirSync(PRACTICE_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (updateQuestionManifest(entry.name)) updated++;
  }
  return updated;
}

function collectPracticeFiles() {
  const files = [];

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(PRACTICE_DIR, full);

      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        walk(full);
      } else if (entry.isFile()) {
        if (entry.name.startsWith(".") || NEVER_SYNC_BASENAMES.has(entry.name)) continue;

        const isCatalog = rel === "_courses.json";
        const isQuestionFile =
          rel.includes(path.sep + "questions" + path.sep) &&
          (entry.name.endsWith(".mdx") || entry.name === "_manifest.json");
        const isAsset = rel.includes(path.sep + "assets" + path.sep);

        if (isCatalog || isQuestionFile || isAsset) {
          const key = rel.split(path.sep).join("/");
          if (key.includes("..")) continue;
          files.push({ key, filePath: full });
        }
      }
    }
  }

  walk(PRACTICE_DIR);
  return files;
}

async function uploadFileWrangler(key, filePath) {
  const contentType = getContentType(filePath);
  const cacheControl = getCacheControl(key);
  const args = [
    "r2",
    "object",
    "put",
    `${BUCKET}/${key}`,
    "--file",
    filePath,
    "--remote",
    "--content-type",
    contentType,
    "--cache-control",
    cacheControl,
  ];
  await withRetry(async () => {
    await execFileAsync(WRANGLER_BIN, args);
  });
}

async function deleteFileWrangler(key) {
  if (!isSafeR2Key(key)) {
    throw new Error(`Refusing to delete unsafe R2 key: "${key}"`);
  }
  const args = ["r2", "object", "delete", `${BUCKET}/${key}`, "--remote"];
  await withRetry(async () => {
    await execFileAsync(WRANGLER_BIN, args);
  });
}

async function main() {
  const startTime = Date.now();
  const { dryRun, force, prune, concurrency } = parseArgs();

  console.log(`\n🚀 EEEdle Practice R2 Sync`);
  console.log(`   Bucket:      ${BUCKET}`);
  console.log(`   Concurrency: ${concurrency}`);
  if (dryRun) console.log(`   Mode:        DRY RUN (no changes will be made)`);
  if (force) console.log(`   Force:       YES`);
  if (prune) console.log(`   Prune:       YES`);
  console.log("");

  // Step 1: Compile CircuiTikZ schematics inside content/practice/
  const circuitsScript = path.join(ROOT_DIR, "scripts", "compile-circuits.mjs");
  if (fs.existsSync(circuitsScript)) {
    const { stdout } = await execFileAsync("node", [circuitsScript, "--scope", "practice"]);
    if (stdout.trim()) console.log(stdout.trim());
  }

  // Step 2: Validate schema, MDX/KaTeX, and privacy leak-guard before uploading
  const validateScript = path.join(ROOT_DIR, "scripts", "validate-practice.mjs");
  if (fs.existsSync(validateScript)) {
    const { stdout } = await execFileAsync("node", [validateScript]);
    if (stdout.trim()) console.log(stdout.trim());
  }

  // Step 3: Update practice manifests
  const manifestsUpdated = generatePracticeManifests();
  if (manifestsUpdated > 0) {
    console.log(`✓ Updated ${manifestsUpdated} practice manifest(s) on disk`);
  }

  // Step 3.5: Generate practice OG preview cards
  const ogScript = path.join(ROOT_DIR, "scripts", "generate-og.mjs");
  if (fs.existsSync(ogScript)) {
    try {
      const { stdout } = await execFileAsync("node", [ogScript, "--scope", "practice"]);
      if (stdout.trim()) console.log(stdout.trim());
    } catch (err) {
      console.warn("Warning: Practice OG card generation skipped:", err.message);
    }
  }

  // Step 4: Diff against cache
  const state = await loadState();
  const localFiles = collectPracticeFiles();

  const toUpload = [];
  let unchangedCount = 0;

  for (const { key, filePath } of localFiles) {
    const stat = fs.statSync(filePath);
    const cached = state.files[key];

    if (!force && cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
      unchangedCount++;
      continue;
    }

    const hash = computeFileHash(filePath);
    if (!force && cached && cached.hash === hash) {
      cached.mtimeMs = stat.mtimeMs;
      unchangedCount++;
      continue;
    }

    toUpload.push({ key, filePath, hash, size: stat.size, mtimeMs: stat.mtimeMs });
  }

  const toDelete = [];
  if (prune) {
    const localKeySet = new Set(localFiles.map((f) => f.key));
    for (const key of Object.keys(state.files)) {
      if (key === REMOTE_STATE_KEY) continue;
      if (!localKeySet.has(key)) toDelete.push(key);
    }
  }

  console.log(`\nScan summary:`);
  console.log(`  • Found:     ${localFiles.length} local file(s)`);
  console.log(`  • Unchanged: ${unchangedCount} file(s)`);
  console.log(`  • To upload: ${toUpload.length} file(s)`);
  if (prune) console.log(`  • To delete: ${toDelete.length} file(s)`);
  console.log("");

  if (toUpload.length === 0 && toDelete.length === 0) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`✓ EEEdle content is up to date! [${elapsed}s]\n`);
    saveStateLocal(state);
    return;
  }

  let uploadedCount = 0;
  let failedCount = 0;

  if (toUpload.length > 0) {
    console.log(`Uploading ${toUpload.length} file(s)...`);
    await runPool(toUpload, concurrency, async (item) => {
      const { key, filePath, hash, size, mtimeMs } = item;
      if (dryRun) {
        console.log(`  [dry-run] ↑ ${key}`);
        uploadedCount++;
        return;
      }
      try {
        await uploadFileWrangler(key, filePath);
        console.log(`  ↑ ${key}`);
        state.files[key] = { hash, size, mtimeMs };
        uploadedCount++;
      } catch (err) {
        console.error(`  ✗ Failed to upload ${key}:`, err.message);
        failedCount++;
      }
    });
  }

  let deletedCount = 0;
  if (toDelete.length > 0) {
    console.log(`\nPruning ${toDelete.length} remote file(s)...`);
    await runPool(toDelete, concurrency, async (key) => {
      if (dryRun) {
        console.log(`  [dry-run] ✕ ${key}`);
        deletedCount++;
        return;
      }
      try {
        await deleteFileWrangler(key);
        console.log(`  ✕ ${key}`);
        delete state.files[key];
        deletedCount++;
      } catch (err) {
        console.error(`  ✗ Failed to delete ${key}:`, err.message);
      }
    });
  }

  if (!dryRun) {
    saveStateLocal(state);
    if (uploadedCount > 0 || deletedCount > 0) {
      try {
        await uploadFileWrangler(REMOTE_STATE_KEY, STATE_FILE);
      } catch (err) {
        console.error("Warning: Could not sync remote state file:", err.message);
      }
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(`\n✓ Sync complete in ${elapsed}s`);
  console.log(`  ${uploadedCount} uploaded, ${unchangedCount} unchanged, ${deletedCount} deleted, ${failedCount} errors\n`);

  if (failedCount > 0) process.exit(1);
}

main().catch((err) => {
  console.error("\nPractice sync error:", err);
  process.exit(1);
});
