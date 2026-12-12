#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { compile } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkCircuit from "../packages/ui/src/lib/remarkCircuit.ts";
import remarkMdxSecurity from "../packages/ui/src/lib/mdxSecurity.ts";
import { hashCircuit } from "../packages/ui/src/lib/circuitHash.ts";
import { parseQuestionMdx } from "../src/lib/questionFormat.mjs";

const ROOT_DIR = process.cwd();
const PRACTICE_DIR = path.join(ROOT_DIR, "content", "practice");
const COURSES_CATALOG_PATH = path.join(PRACTICE_DIR, "_courses.json");

const VALID_DIFFICULTIES = new Set(["easy", "medium", "hard"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Privacy Leak-Guard:
 * Practice questions are published to a standalone public website (EEEdle).
 * Generic rules block lecture/slide citations and local paths; optional custom
 * site/institution patterns can be placed in a gitignored `.leak-guard.local.json`.
 */
const BASE_LEAK_PATTERNS = [
  { name: "Lecture/slide citation", re: /\b(?:lecture\s+\d+\s+slide|from\s+lecture\s+\d+|slide\s+\d+)\b/i },
  { name: "Local file URI", re: /file:\/\//i },
  { name: "Local filesystem path", re: /(?:^|[\s"'`(])\/(?:home|Users)\/[A-Za-z0-9._-]+/i },
  { name: "Internal notes route (/courses/)", re: /\/courses\/[a-z0-9_-]+/i },
];

function loadLeakPatterns() {
  const patterns = [...BASE_LEAK_PATTERNS];
  const localPath = path.join(ROOT_DIR, ".leak-guard.local.json");
  if (!fs.existsSync(localPath)) return patterns;
  try {
    const parsed = JSON.parse(fs.readFileSync(localPath, "utf8"));
    if (Array.isArray(parsed?.patterns)) {
      for (const item of parsed.patterns) {
        if (typeof item?.name === "string" && typeof item?.pattern === "string") {
          const flags = typeof item.flags === "string" ? item.flags : "i";
          patterns.push({ name: item.name, re: new RegExp(item.pattern, flags) });
        }
      }
    }
  } catch (err) {
    console.warn(`Warning: Could not load ${localPath}: ${err.message}`);
  }
  return patterns;
}

const LEAK_PATTERNS = loadLeakPatterns();

function normalizeMath(body) {
  return body.replace(
    /^([ \t]*)\$\$([^\n$]+?)\$\$[ \t]*$/gm,
    (_m, indent, math) => `${indent}$$\n${indent}${math}\n${indent}$$`
  );
}

function extractCircuitBlocks(source) {
  if (typeof source !== "string" || !source.includes("circuit")) return [];
  const lines = source.split(/\r?\n/);
  const blocks = [];
  let inBlock = false;
  let fenceChar = "";
  let fenceLength = 0;
  let currentLines = [];

  for (const line of lines) {
    if (!inBlock) {
      const m = line.match(/^(`{3,}|~{3,})(circuitikz|circuit)(\s.*)?$/i);
      if (m) {
        inBlock = true;
        fenceChar = m[1][0];
        fenceLength = m[1].length;
        currentLines = [];
      }
    } else {
      const closeMatch = line.match(/^(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLength) {
        inBlock = false;
        blocks.push(currentLines.join("\n"));
      } else {
        currentLines.push(line);
      }
    }
  }
  return blocks;
}

/**
 * Split a bracket option list `[...]` on top-level commas (respecting `{...}` nesting).
 */
function splitTopLevelOptions(optStr) {
  const parts = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < optStr.length; i++) {
    const ch = optStr[i];
    if (ch === "{") depth++;
    else if (ch === "}" && depth > 0) depth--;
    else if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) parts.push(cur.trim());
  return parts;
}

/**
 * Extract all `to[...]` occurrences with balanced `[...]` / `{...}` matching.
 */
function findToSegments(codeNoComments) {
  const results = [];
  const re = /\bto\s*\[/g;
  let m;
  while ((m = re.exec(codeNoComments)) !== null) {
    const startIdx = m.index;
    const bracketStart = m.index + m[0].length - 1;
    let bracketDepth = 0;
    let braceDepth = 0;
    let endIdx = -1;
    for (let i = bracketStart; i < codeNoComments.length; i++) {
      const ch = codeNoComments[i];
      if (ch === "{") braceDepth++;
      else if (ch === "}" && braceDepth > 0) braceDepth--;
      else if (braceDepth === 0) {
        if (ch === "[") bracketDepth++;
        else if (ch === "]") {
          bracketDepth--;
          if (bracketDepth === 0) {
            endIdx = i;
            break;
          }
        }
      }
    }
    if (endIdx !== -1) {
      results.push({
        startIdx,
        endIdx,
        optStr: codeNoComments.slice(bracketStart + 1, endIdx),
      });
    }
  }
  return results;
}

/**
 * Parse a coordinate token like `(1.5, -2)`, `++(0, 3)`, or `(nodeName)` using known named coordinates.
 */
function resolveCoord(token, prevCoord, namedCoords) {
  const trimmed = token.trim();
  const relMatch = trimmed.match(/^(\+\+?)\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*\)$/);
  if (relMatch) {
    if (!prevCoord) return null;
    const dx = Number(relMatch[2]);
    const dy = Number(relMatch[3]);
    return { x: prevCoord.x + dx, y: prevCoord.y + dy, advance: relMatch[1] === "++" };
  }
  const absMatch = trimmed.match(/^\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*\)$/);
  if (absMatch) {
    return { x: Number(absMatch[1]), y: Number(absMatch[2]), advance: true };
  }
  const nameMatch = trimmed.match(/^\(([A-Za-z0-9_.:-]+)\)$/);
  if (nameMatch && namedCoords.has(nameMatch[1])) {
    const pt = namedCoords.get(nameMatch[1]);
    return { x: pt.x, y: pt.y, advance: true };
  }
  return null;
}

/**
 * Static CircuiTikZ quality & correctness lint checks.
 * Catches missing compiled SVGs, spaced pole specifiers, unbraced `=` in labels,
 * upward [american] V/cV polarity traps, horizontal V/cV vertical-minus glitches,
 * missing MOSFET arrow styles, `sV` used on step sources, and overly small `scale`.
 */
function lintCircuitBlock(courseSlug, code, label) {
  const errors = [];
  const hash = hashCircuit(code);
  const svgPath = path.join(PRACTICE_DIR, courseSlug, "assets", "circuits", `${hash}.svg`);
  if (!fs.existsSync(svgPath)) {
    errors.push(
      `${label}: missing compiled CircuiTikZ SVG (${path.relative(ROOT_DIR, svgPath)}) — run \`pnpm circuits:build\` first`
    );
  }

  const hasIntentionalPolarity = /%\s*intentional-polarity\b/i.test(code);
  const hasIntentionalScale = /%\s*intentional-scale\b/i.test(code);
  const isEuropean = /\\begin\{circuitikz\}\s*\[[^\]]*\beuropean\b/i.test(code);
  const hasSignRotationAuto = /sources\/symbol\/sign rotation\s*=\s*auto/.test(code);
  const hasMosArrows = /tripoles\/mos style\/arrows/.test(code);

  // Strip TeX line comments (preserving escaped `\%`)
  const codeNoComments = code.replace(/(^|[^\\])%[^\n]*/g, "$1");

  // 1. Scale check (TikZ scale shrinks coordinates without shrinking font size)
  const envOptMatch = codeNoComments.match(/\\begin\{circuitikz\}\s*\[([^\]]*)\]/);
  if (envOptMatch && !hasIntentionalScale) {
    const scaleMatch = envOptMatch[1].match(/\bscale\s*=\s*([0-9]*\.?[0-9]+)/);
    if (scaleMatch) {
      const scaleVal = Number(scaleMatch[1]);
      if (Number.isFinite(scaleVal) && scaleVal < 0.8) {
        errors.push(
          `${label}: CircuiTikZ scale=${scaleVal} is < 0.80 (TikZ scale shrinks wires without shrinking text labels, causing collisions — widen coordinates and keep scale >= 0.85, or add "% intentional-scale")`
        );
      }
    }
  }

  // 2. MOSFET arrow style check
  if (/\b(?:nmos|pmos)\b/.test(codeNoComments) && !hasMosArrows) {
    errors.push(
      `${label}: MOSFET schematic must set "\\ctikzset{tripoles/mos style/arrows, tripoles/pmos style/nocircle}"`
    );
  }

  // 3. Inspect every `to[...]` option list
  const toSegments = findToSegments(codeNoComments);
  for (const seg of toSegments) {
    const tokens = splitTopLevelOptions(seg.optStr);
    const bipole = tokens[0] || "";

    for (const tok of tokens) {
      // Spaced pole specifiers (e.g., `* -o`, `o -*`, `- o`, `*- o`)
      if (/^(?:\*\s+-[o*]?|o\s+-[o*]?|-\s+[*o]|\*-\s+[o*]|o-\s+[o*])$/.test(tok)) {
        errors.push(
          `${label}: invalid spaced pole specifier "${tok}" in CircuiTikZ (write "*-o", "o-*", "*-*", "-o" with no spaces)`
        );
      }
      // Unbraced `=` inside label/voltage/current values (e.g., `l=$t=0$`)
      const lvMatch = tok.match(/^(?:l|v|i)(?:[_^<>]*)?\s*=\s*(.+)$/);
      if (lvMatch) {
        const val = lvMatch[1].trim();
        if (!(val.startsWith("{") && val.endsWith("}")) && val.includes("=")) {
          errors.push(
            `${label}: unbraced "=" inside CircuiTikZ option "${tok}" — wrap value in braces, e.g. l={$t=0$}`
          );
        }
      }
    }

    // Sinusoidal source `sV` used on unit-step DC source `u(t)`
    if (bipole === "sV" && /u\s*\(\s*t\s*\)/.test(seg.optStr)) {
      errors.push(
        `${label}: sinusoidal source "sV" (~) used for a step/time-domain source containing "u(t)" — use "V" (+/-) with proper polarity instead`
      );
    }
  }

  // 4. Track coordinates across `\draw` statements to lint upward & horizontal `V`/`cV` sources
  if (!isEuropean) {
    const namedCoords = new Map();
    const coordDefRe =
      /\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*\)\s*coordinate\s*\(\s*([A-Za-z0-9_.:-]+)\s*\)/g;
    let cm;
    while ((cm = coordDefRe.exec(codeNoComments)) !== null) {
      namedCoords.set(cm[3], { x: Number(cm[1]), y: Number(cm[2]) });
    }

    // Walk each `to[...]` and find the immediately preceding and following coordinates
    const tokenRe =
      /(?:\+\+?\(\s*[+-]?\d*\.?\d+\s*,\s*[+-]?\d*\.?\d+\s*\)|\(\s*[+-]?\d*\.?\d+\s*,\s*[+-]?\d*\.?\d+\s*\)|coordinate\s*\(\s*[A-Za-z0-9_.:-]+\s*\)|node\s*(?:\[[^\]]*\])?\s*\(\s*[A-Za-z0-9_.:-]+\s*\)|\([A-Za-z0-9_.:-]+\)|;)/g;

    for (const seg of toSegments) {
      const tokens = splitTopLevelOptions(seg.optStr);
      const bipole = tokens[0] || "";
      if (!["V", "cV", "vsource", "american voltage source"].includes(bipole)) continue;

      // Scan from start of code up to seg.startIdx to resolve current cursor position
      const prefix = codeNoComments.slice(0, seg.startIdx);
      let cur = null;
      const localCoords = new Map(namedCoords);
      tokenRe.lastIndex = 0;
      let tm;
      while ((tm = tokenRe.exec(prefix)) !== null) {
        const raw = tm[0];
        if (raw === ";") {
          cur = null;
          continue;
        }
        const cDef = raw.match(/^coordinate\s*\(\s*([A-Za-z0-9_.:-]+)\s*\)$/);
        if (cDef) {
          if (cur) localCoords.set(cDef[1], { ...cur });
          continue;
        }
        const nDef = raw.match(/^node\s*(?:\[[^\]]*\])?\s*\(\s*([A-Za-z0-9_.:-]+)\s*\)$/);
        if (nDef) {
          if (cur) localCoords.set(nDef[1], { ...cur });
          continue;
        }
        const resolved = resolveCoord(raw, cur, localCoords);
        if (resolved && resolved.advance) {
          cur = { x: resolved.x, y: resolved.y };
        }
      }

      // Find the target coordinate immediately after `to[...]`
      const after = codeNoComments.slice(seg.endIdx + 1);
      const nextMatch = after.match(
        /^\s*(?:node\s*(?:\[[^\]]*\])?\s*(?:\([^)]*\))?\s*\{[^{}]*\}\s*)*(\+\+?\(\s*[+-]?\d*\.?\d+\s*,\s*[+-]?\d*\.?\d+\s*\)|\(\s*[+-]?\d*\.?\d+\s*,\s*[+-]?\d*\.?\d+\s*\)|\([A-Za-z0-9_.:-]+\))/
      );
      if (!cur || !nextMatch) continue;
      const dest = resolveCoord(nextMatch[1], cur, localCoords);
      if (!dest) continue;

      const dx = dest.x - cur.x;
      const dy = dest.y - cur.y;
      const hasInvert = tokens.some((t) => t === "invert");

      // Upward vertical V/cV without `invert`
      if (Math.abs(dx) < 0.05 && dy > 0.05 && !hasInvert && !hasIntentionalPolarity) {
        errors.push(
          `${label}: upward [american] to[${bipole}] from (${cur.x},${cur.y}) to (${dest.x},${dest.y}) draws minus (−) on top unless "invert" is added (add "invert", draw top-to-bottom, or add "% intentional-polarity" if − on top is intended)`
        );
      }

      // Horizontal V/cV without sign rotation=auto
      if (Math.abs(dy) < 0.05 && Math.abs(dx) > 0.05 && !hasSignRotationAuto) {
        errors.push(
          `${label}: horizontal to[${bipole}] from (${cur.x},${cur.y}) to (${dest.x},${dest.y}) rotates its minus (−) into a vertical bar "|" unless "\\ctikzset{sources/symbol/sign rotation=auto}" is set`
        );
      }
    }
  }

  return errors;
}

function validateCircuitsInSnippet(courseSlug, source, label) {
  const blocks = extractCircuitBlocks(source);
  const errors = [];
  blocks.forEach((code, idx) => {
    const blockLabel = blocks.length > 1 ? `${label} [circuit #${idx + 1}]` : `${label} [circuit]`;
    errors.push(...lintCircuitBlock(courseSlug, code, blockLabel));
  });
  return errors;
}

async function validateMdxSnippet(source, label, courseSlug = null) {
  if (typeof source !== "string" || source.trim().length === 0) {
    return [`${label}: must be a non-empty string`];
  }
  const errors = [];
  if (courseSlug) {
    errors.push(...validateCircuitsInSnippet(courseSlug, source, label));
  }
  try {
    await compile(normalizeMath(source), {
      remarkPlugins: [remarkGfm, remarkMath, remarkCircuit, remarkMdxSecurity],
      rehypePlugins: [[rehypeKatex, { strict: "error", throwOnError: true }]],
    });
  } catch (err) {
    errors.push(`${label}: MDX/KaTeX compile error — ${err.message}`);
  }
  return errors;
}

function checkPrivacyLeaks(rawText, label) {
  const hits = [];
  for (const rule of LEAK_PATTERNS) {
    const m = rawText.match(rule.re);
    if (m) {
      hits.push(`${label}: privacy leak-guard triggered [${rule.name}] near "${m[0]}"`);
    }
  }
  return hits;
}

async function validateQuestionFile(courseSlug, filePath) {
  const errors = [];
  const fileName = path.basename(filePath);
  const expectedId = path.basename(fileName, ".mdx");
  const rawText = fs.readFileSync(filePath, "utf8");

  errors.push(...checkPrivacyLeaks(rawText, fileName));

  let q;
  try {
    q = parseQuestionMdx(rawText, {
      fallbackId: expectedId,
      fallbackCourse: courseSlug,
    });
  } catch (err) {
    return { errors: [...errors, `Invalid question MDX: ${err.message}`], question: null };
  }

  if (typeof q.id !== "string" || q.id !== expectedId) {
    errors.push(`id "${q.id}" must match filename "${expectedId}"`);
  }
  if (q.course !== courseSlug) {
    errors.push(`course "${q.course}" must match directory "${courseSlug}"`);
  }
  if ("lesson" in q) {
    errors.push(`"lesson" field is disallowed on EEEdle to keep practice isolated from notes`);
  }
  if (typeof q.unit !== "number" || !Number.isInteger(q.unit) || q.unit < 1) {
    errors.push(`unit must be a positive integer`);
  }
  if (q.dailyDate !== undefined && (typeof q.dailyDate !== "string" || !DATE_RE.test(q.dailyDate))) {
    errors.push(`dailyDate "${q.dailyDate}" must be YYYY-MM-DD`);
  }
  if (typeof q.title !== "string" || q.title.trim().length < 3) {
    errors.push(`title must be a non-empty string`);
  }
  if (!VALID_DIFFICULTIES.has(q.difficulty)) {
    errors.push(`difficulty must be one of easy | medium | hard`);
  }
  if (!Array.isArray(q.tags) || q.tags.some((t) => typeof t !== "string")) {
    errors.push(`tags must be an array of strings`);
  }
  if (typeof q.maxAttempts !== "number" || !Number.isInteger(q.maxAttempts) || q.maxAttempts < 1 || q.maxAttempts > 10) {
    errors.push(`maxAttempts must be an integer between 1 and 10`);
  }

  if (!q.answer || typeof q.answer !== "object") {
    errors.push(`answer is required`);
  } else if (q.answer.type === "numeric") {
    if (typeof q.answer.value !== "number" || !Number.isFinite(q.answer.value)) {
      errors.push(`answer.value must be a finite number`);
    }
    if (q.answer.tolerancePct !== undefined && (typeof q.answer.tolerancePct !== "number" || q.answer.tolerancePct < 0)) {
      errors.push(`answer.tolerancePct must be a non-negative number`);
    }
  } else if (q.answer.type === "mcq") {
    if (!Array.isArray(q.answer.choices) || q.answer.choices.length < 2) {
      errors.push(`answer.choices must have at least 2 options`);
    } else {
      const ids = new Set();
      for (let i = 0; i < q.answer.choices.length; i++) {
        const c = q.answer.choices[i];
        if (!c || typeof c.id !== "string" || typeof c.label !== "string") {
          errors.push(`answer.choices[${i}] must have string id and label`);
        } else {
          ids.add(c.id);
          errors.push(...(await validateMdxSnippet(c.label, `answer.choices[${c.id}]`, courseSlug)));
        }
      }
      if (!ids.has(q.answer.correctId)) {
        errors.push(`answer.correctId "${q.answer.correctId}" is not in choices`);
      }
    }
  } else if (q.answer.type === "short-text") {
    if (!Array.isArray(q.answer.accepted) || q.answer.accepted.length === 0 || q.answer.accepted.some((a) => typeof a !== "string" || !a.trim())) {
      errors.push(`answer.accepted must be a non-empty array of strings`);
    }
  } else {
    errors.push(`answer.type must be numeric | mcq | short-text`);
  }

  if (!Array.isArray(q.hints)) {
    errors.push(`hints must be an array of strings`);
  } else {
    for (let i = 0; i < q.hints.length; i++) {
      errors.push(...(await validateMdxSnippet(q.hints[i], `hints[${i}]`, courseSlug)));
    }
  }

  errors.push(...(await validateMdxSnippet(q.prompt, "prompt", courseSlug)));

  if (!q.solution || typeof q.solution !== "object") {
    errors.push(`solution object is required`);
  } else {
    errors.push(...(await validateMdxSnippet(q.solution.summary, "solution.summary", courseSlug)));
    errors.push(...(await validateMdxSnippet(q.solution.steps, "solution.steps", courseSlug)));
    if (q.solution.pitfalls !== undefined) {
      errors.push(...(await validateMdxSnippet(q.solution.pitfalls, "solution.pitfalls", courseSlug)));
    }
  }

  return { errors, question: q };
}

async function main() {
  let totalChecked = 0;
  let totalErrors = 0;

  if (!fs.existsSync(COURSES_CATALOG_PATH)) {
    console.error(`✗ Missing ${COURSES_CATALOG_PATH}`);
    process.exit(1);
  }

  const catalogRaw = fs.readFileSync(COURSES_CATALOG_PATH, "utf8");
  const catalogLeaks = checkPrivacyLeaks(catalogRaw, "_courses.json");
  if (catalogLeaks.length > 0) {
    for (const e of catalogLeaks) console.error(`✗ ${e}`);
    totalErrors += catalogLeaks.length;
  }

  let catalog;
  try {
    catalog = JSON.parse(catalogRaw);
    if (!Array.isArray(catalog.courses)) {
      console.error(`✗ _courses.json must contain a "courses" array`);
      totalErrors++;
    }
  } catch (err) {
    console.error(`✗ Invalid _courses.json: ${err.message}`);
    process.exit(1);
  }

  for (const entry of fs.readdirSync(PRACTICE_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const courseSlug = entry.name;
    const qDir = path.join(PRACTICE_DIR, courseSlug, "questions");
    if (!fs.existsSync(qDir)) continue;

    const seenDailyDates = new Map();

    for (const file of fs.readdirSync(qDir).sort()) {
      if (file === "_manifest.json") continue;
      if (file.endsWith(".json")) {
        totalErrors++;
        console.error(`✗ content/practice/${courseSlug}/questions/${file}:`);
        console.error(
          `    - Legacy JSON question files are deprecated — author questions as .mdx (see docs/QUESTION_WRITING_GUIDE.md)`
        );
        continue;
      }
      if (!file.endsWith(".mdx")) continue;
      totalChecked++;
      const fullPath = path.join(qDir, file);
      const { errors, question } = await validateQuestionFile(courseSlug, fullPath);

      if (question?.dailyDate) {
        if (seenDailyDates.has(question.dailyDate)) {
          errors.push(
            `Duplicate dailyDate "${question.dailyDate}" (already used by ${seenDailyDates.get(question.dailyDate)})`
          );
        } else {
          seenDailyDates.set(question.dailyDate, file);
        }
      }

      if (errors.length > 0) {
        totalErrors += errors.length;
        console.error(`✗ content/practice/${courseSlug}/questions/${file}:`);
        for (const e of errors) console.error(`    - ${e}`);
      }
    }
  }

  if (totalErrors > 0) {
    console.error(`\n✗ Validation failed with ${totalErrors} error(s) across ${totalChecked} question(s).`);
    process.exit(1);
  }

  console.log(
    `✓ Validated EEEdle catalog + ${totalChecked} question file(s) (schema, MDX/KaTeX, CircuiTikZ lint + SVGs, privacy leak-guard) — 0 errors.`
  );
}

export { lintCircuitBlock, extractCircuitBlocks };

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error("Validation error:", err);
    process.exit(1);
  });
}
