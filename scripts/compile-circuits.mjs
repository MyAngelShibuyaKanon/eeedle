#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { hashCircuit } from "../packages/ui/src/lib/circuitHash.ts";
import { parseQuestionMdx } from "../src/lib/questionFormat.mjs";

// Disallow TeX primitives capable of shell execution, macro smuggling, or arbitrary file I/O
const DANGEROUS_TEX_RE =
  /\\(?:write18|write|immediate|openin|openout|input|include|includegraphics|pgfimage|catcode|csname|endcsname|scantokens|usepackage|RequirePackage|verbatiminput|lstinputlisting|documentclass|readline|read|newwrite|newread|directlua|luaexec|special|pdftex|pdffiledump|pdfmdfivesum)\b/i;

const ROOT_DIR = process.cwd();
const PRACTICE_DIR = path.join(ROOT_DIR, "content", "practice");
const CACHE_FILE = path.join(ROOT_DIR, ".cache", "circuit-cache.json");

fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });

function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    }
  } catch {
    // Ignore corrupt cache
  }
  return {};
}

function saveCache(cache) {
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch (err) {
    console.error("Warning: Could not write cache:", err.message);
  }
}

function postProcessSvg(svgContent, hash = "") {
  let svg = svgContent;

  if (hash) {
    const prefix = `c${hash}-`;
    const ids = new Set();
    const idRegex = /\bid=(["'])([^"']+)\1/g;
    let m;
    while ((m = idRegex.exec(svg)) !== null) {
      ids.add(m[2]);
    }
    if (ids.size > 0) {
      svg = svg.replace(/\bid=(["'])([^"']+)\1/g, (_all, q, id) =>
        ids.has(id) ? `id=${q}${prefix}${id}${q}` : _all
      );
      svg = svg.replace(/\b(xlink:href|href)=(["'])#([^"']+)\2/g, (_all, attr, q, id) =>
        ids.has(id) ? `${attr}=${q}#${prefix}${id}${q}` : _all
      );
      svg = svg.replace(/url\(#([^)]+)\)/g, (_all, id) =>
        ids.has(id) ? `url(#${prefix}${id})` : _all
      );
    }
  }

  svg = svg.replace(/stroke="#000"/g, 'stroke="currentColor"');
  svg = svg.replace(/stroke=\x27#000\x27/g, 'stroke="currentColor"');
  svg = svg.replace(/fill="#000"/g, 'fill="currentColor"');
  svg = svg.replace(/fill=\x27#000\x27/g, 'fill="currentColor"');
  svg = svg.replace(/fill="#fff"/g, 'fill="var(--background-color, #fff)"');
  svg = svg.replace(/fill=\x27#fff\x27/g, 'fill="var(--background-color, #fff)"');
  svg = svg.replace(/<g id=(["'])([^"']*page1)\1>/, '<g id=$1$2$1 fill="currentColor">');
  svg = svg.replace(/(<svg\s[^>]*?)(?:width=\x27[^\x27]*?\x27|width="[^"]*?")/, "$1");
  svg = svg.replace(/(<svg\s[^>]*?)(?:height=\x27[^\x27]*?\x27|height="[^"]*?")/, "$1");

  if (!svg.includes("preserveAspectRatio=")) {
    svg = svg.replace(/<svg\s/, '<svg preserveAspectRatio="xMidYMid meet" ');
  }

  return svg;
}

function wrapCircuitSnippet(rawContent) {
  const trimmed = rawContent.trim();
  if (DANGEROUS_TEX_RE.test(trimmed)) {
    const hit = trimmed.match(DANGEROUS_TEX_RE);
    throw new Error(`Disallowed TeX primitive in circuit block: ${hit?.[0] || "unknown"}`);
  }

  let body = trimmed;
  if (!body.includes("\\begin{circuitikz}")) {
    body = `\\begin{circuitikz}[american]\n${body}\n\\end{circuitikz}`;
  }

  return `\\documentclass[tikz,border=4pt]{standalone}
\\usepackage[american]{circuitikz}
\\usepackage{amsmath,amssymb}
\\begin{document}
${body}
\\end{document}
`;
}

function findPracticeQuestionFiles() {
  const results = [];
  if (!fs.existsSync(PRACTICE_DIR)) return results;

  for (const entry of fs.readdirSync(PRACTICE_DIR, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    const qDir = path.join(PRACTICE_DIR, entry.name, "questions");
    if (!fs.existsSync(qDir)) continue;
    for (const fileEntry of fs.readdirSync(qDir, { withFileTypes: true })) {
      if (fileEntry.isSymbolicLink() || !fileEntry.isFile()) continue;
      const file = fileEntry.name;
      if (!file.endsWith(".mdx")) continue;
      results.push({ course: entry.name, filePath: path.join(qDir, file) });
    }
  }
  return results;
}

function extractCircuitBlocks(content, filePath, labelPrefix = "") {
  if (typeof content !== "string" || !content.includes("circuit")) return [];
  const lines = content.split(/\r?\n/);
  const blocks = [];
  let inBlock = false;
  let fenceChar = "";
  let fenceLength = 0;
  let currentMeta = "";
  let currentLines = [];
  let startLine = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inBlock) {
      const match = line.match(/^(`{3,}|~{3,})(circuitikz|circuit)(\s.*)?$/i);
      if (match) {
        inBlock = true;
        fenceChar = match[1][0];
        fenceLength = match[1].length;
        currentMeta = (match[3] || "").trim();
        currentLines = [];
        startLine = i + 1;
      }
    } else {
      const closeMatch = line.match(/^(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLength) {
        inBlock = false;
        blocks.push({
          code: currentLines.join("\n"),
          meta: currentMeta,
          line: labelPrefix ? `${labelPrefix}:${startLine}` : startLine,
          file: filePath,
        });
      } else {
        currentLines.push(line);
      }
    }
  }
  return blocks;
}

function extractPracticeQuestionBlocks(filePath, courseSlug) {
  let q;
  try {
    q = parseQuestionMdx(fs.readFileSync(filePath, "utf8"), {
      fallbackId: path.basename(filePath, ".mdx"),
      fallbackCourse: courseSlug,
    });
  } catch (err) {
    console.warn(`  ⚠ Skipping unparseable question ${path.relative(ROOT_DIR, filePath)}: ${err.message}`);
    return [];
  }

  const blocks = [];
  blocks.push(...extractCircuitBlocks(q.prompt, filePath, "prompt"));
  if (Array.isArray(q.hints)) {
    q.hints.forEach((h, i) => {
      blocks.push(...extractCircuitBlocks(h, filePath, `hints[${i}]`));
    });
  }
  if (q.answer?.type === "mcq" && Array.isArray(q.answer.choices)) {
    for (const c of q.answer.choices) {
      blocks.push(...extractCircuitBlocks(c?.label, filePath, `choice[${c?.id}]`));
    }
  }
  if (q.solution && typeof q.solution === "object") {
    blocks.push(...extractCircuitBlocks(q.solution.summary, filePath, "solution.summary"));
    blocks.push(...extractCircuitBlocks(q.solution.steps, filePath, "solution.steps"));
    blocks.push(...extractCircuitBlocks(q.solution.pitfalls, filePath, "solution.pitfalls"));
  }
  return blocks;
}

function compileCircuitSnippet(code, outputFile, blockInfo, cache) {
  const fullDocument = wrapCircuitSnippet(code);
  const hash = hashCircuit(code);
  const relOutput = path.relative(ROOT_DIR, outputFile);
  const relSource = `${path.relative(ROOT_DIR, blockInfo.file)}:${blockInfo.line}`;

  if (cache[hash] && fs.existsSync(outputFile)) {
    return { status: "cached", source: relSource, output: relOutput, hash };
  }

  fs.mkdirSync(path.dirname(outputFile), { recursive: true });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "circuitikz-"));
  const tempTex = path.join(tempDir, "circuit.tex");
  const tempDvi = path.join(tempDir, "circuit.dvi");
  const tempSvg = path.join(tempDir, "circuit.svg");

  try {
    fs.writeFileSync(tempTex, fullDocument, "utf8");

    try {
      execFileSync(
        "latex",
        [
          "-no-shell-escape",
          "-halt-on-error",
          "-interaction=nonstopmode",
          `-output-directory=${tempDir}`,
          tempTex,
        ],
        {
          cwd: tempDir,
          env: {
            ...process.env,
            openin_any: "p",
            openout_any: "p",
            shell_escape: "f",
          },
          stdio: "pipe",
          timeout: 15000,
        }
      );
    } catch (execErr) {
      const logPath = path.join(tempDir, "circuit.log");
      let logSnippet = "";
      if (fs.existsSync(logPath)) {
        const logContent = fs.readFileSync(logPath, "utf8");
        const errorLines = logContent
          .split("\n")
          .filter((l) => l.startsWith("!") || l.includes("Error"));
        logSnippet = errorLines.slice(0, 5).join("\n");
      }
      throw new Error(`LaTeX compilation failed at ${relSource}:\n${logSnippet || execErr.message}`);
    }

    execFileSync("dvisvgm", [tempDvi, "-o", tempSvg, "--no-fonts", "--exact-bbox"], {
      cwd: tempDir,
      stdio: "pipe",
      timeout: 10000,
    });

    if (!fs.existsSync(tempSvg)) {
      throw new Error(`dvisvgm failed to generate SVG for ${relSource}`);
    }

    const rawSvg = fs.readFileSync(tempSvg, "utf8");
    const processedSvg = postProcessSvg(rawSvg, hash);

    fs.writeFileSync(outputFile, processedSvg, "utf8");
    cache[hash] = true;

    return { status: "compiled", source: relSource, output: relOutput, hash };
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  }
}

function cleanOrphansInRoot(rootDir, activeFiles) {
  let deletedCount = 0;

  function walk(current) {
    if (!fs.existsSync(current)) return;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (
        entry.isFile() &&
        /^[0-9a-f]{14}\.svg$/i.test(entry.name) &&
        fullPath.includes(`${path.sep}assets${path.sep}circuits`)
      ) {
        if (!activeFiles.has(fullPath)) {
          try {
            fs.unlinkSync(fullPath);
            deletedCount++;
          } catch {
            // Ignore deletion error
          }
        }
      }
    }
  }

  walk(rootDir);
  if (deletedCount > 0) {
    console.log(`  🧹 Cleaned up ${deletedCount} orphaned circuit SVG(s)`);
  }
}

function buildPracticeCircuits() {
  console.log("⚡ Compiling inline CircuiTikZ schematics (EEEdle)...");
  const cache = loadCache();
  const qFiles = findPracticeQuestionFiles();
  const activePracticeFiles = new Set();

  let totalBlocks = 0;
  let compiledCount = 0;
  let cachedCount = 0;
  let errorCount = 0;

  for (const { course, filePath } of qFiles) {
    const blocks = extractPracticeQuestionBlocks(filePath, course);
    if (blocks.length === 0) continue;

    const targetDir = path.join(PRACTICE_DIR, course, "assets", "circuits");
    for (const block of blocks) {
      totalBlocks++;
      const hash = hashCircuit(block.code);
      const outputFile = path.join(targetDir, `${hash}.svg`);
      activePracticeFiles.add(outputFile);

      try {
        const res = compileCircuitSnippet(block.code, outputFile, block, cache);
        if (res.status === "compiled") {
          console.log(`  ✓ Compiled: ${res.source} → ${res.output}`);
          compiledCount++;
        } else {
          cachedCount++;
        }
      } catch (err) {
        console.error(`  ✗ ${err.message}`);
        errorCount++;
      }
    }
  }

  cleanOrphansInRoot(PRACTICE_DIR, activePracticeFiles);
  saveCache(cache);

  if (totalBlocks === 0) {
    console.log("  No ```circuitikz or ```circuit blocks found.");
  } else {
    console.log(
      `✓ CircuiTikZ build finished: ${totalBlocks} schematic(s) (${compiledCount} compiled, ${cachedCount} cached, ${errorCount} errors)\n`
    );
  }

  if (errorCount > 0) {
    process.exit(1);
  }
}

function watchMode() {
  buildPracticeCircuits();
  console.log("👀 Watching content/practice/ for circuit changes... (Press Ctrl+C to stop)");

  if (fs.existsSync(PRACTICE_DIR)) {
    fs.watch(PRACTICE_DIR, { recursive: true }, (_eventType, filename) => {
      if (!filename) return;
      if (filename.includes("questions") && filename.endsWith(".mdx")) {
        console.log(`\n↻ Change detected in ${filename}, checking schematics...`);
        buildPracticeCircuits();
      }
    });
  }
}

const args = process.argv.slice(2);
if (args.includes("--watch")) {
  watchMode();
} else {
  buildPracticeCircuits();
}
