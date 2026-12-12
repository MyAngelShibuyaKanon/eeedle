#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { hashCircuit } from "../packages/ui/src/lib/circuitHash.ts";
import { extractExcerpt } from "../packages/ui/src/lib/meta.ts";
import { isForbiddenKey, isSafeSlug } from "../packages/ui/src/lib/mdxSecurity.ts";
import { sanitizeSvgMarkup } from "../packages/ui/src/lib/sanitizeSvg.ts";
import { parseQuestionMdx } from "../src/lib/questionFormat.mjs";

const ROOT_DIR = process.cwd();
const PRACTICE_DIR = path.join(ROOT_DIR, "content", "practice");
const CACHE_FILE = path.join(ROOT_DIR, ".cache", "og-cache.json");

const TEMPLATE_VERSION = "v1";
const WIDTH = 1200;
const HEIGHT = 630;

const FONT_SERIF = "Georgia, Noto Serif, DejaVu Serif, serif";
const FONT_SANS = "Noto Sans, Liberation Sans, DejaVu Sans, sans-serif";
const FONT_MONO = "Source Code Pro, Adwaita Mono, DejaVu Sans Mono, monospace";

const COLOR_BG = "#101828";
const COLOR_STAGE = "#0a101d";
const COLOR_STAGE_BORDER = "#1e293b";
const COLOR_DEFAULT_ACCENT = "#f55757";
const COLOR_TEXT = "#f8fafc";
const COLOR_MUTED = "#cbd5e1";
const COLOR_SUBTLE = "#94a3b8";

const DIFFICULTY_STYLES = {
  easy: { accent: "#10b981", bg: "#064e3b", stroke: "#10b981", text: "#6ee7b7", label: "Easy" },
  medium: { accent: "#f59e0b", bg: "#451a03", stroke: "#f59e0b", text: "#fcd34d", label: "Medium" },
  hard: { accent: "#f43f5e", bg: "#4c0519", stroke: "#f43f5e", text: "#fda4af", label: "Hard" },
};

function parseArgs(argv) {
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force") {
      force = true;
    } else if (arg === "--scope") {
      i++; // Accepted for compatibility
    } else if (arg === "-h" || arg === "--help") {
      console.log(`Usage: node scripts/generate-og.mjs [options]

Options:
  --force            Ignore cache and regenerate all OG PNG cards
  -h, --help         Show help`);
      process.exit(0);
    }
  }
  return { force };
}

function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    // Ignore corrupt cache
  }
  return {};
}

function saveCache(cache) {
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch (err) {
    console.error("Warning: Could not write OG cache:", err.message);
  }
}

function writeJsonIfChanged(filePath, data) {
  const formatted = JSON.stringify(data, null, 2) + "\n";
  if (fs.existsSync(filePath)) {
    try {
      if (fs.readFileSync(filePath, "utf8") === formatted) return false;
    } catch {
      // Ignore read error
    }
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, formatted, "utf8");
  return true;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseFenceMeta(meta = "") {
  const result = Object.create(null);
  if (!meta) return result;
  const regex = /([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;
  let match;
  while ((match = regex.exec(meta)) !== null) {
    if (isForbiddenKey(match[1])) continue;
    result[match[1]] = match[2] ?? match[3] ?? match[4] ?? "true";
  }
  return result;
}

function extractFirstCircuitFromMarkdown(markdown, circuitsDir) {
  if (typeof markdown !== "string" || !markdown.includes("circuit")) return null;
  const lines = markdown.split(/\r?\n/);
  let inBlock = false;
  let fenceChar = "";
  let fenceLength = 0;
  let currentMeta = "";
  let currentLines = [];

  for (const line of lines) {
    if (!inBlock) {
      const match = line.match(/^(`{3,}|~{3,})(circuitikz|circuit)(\s.*)?$/i);
      if (match) {
        inBlock = true;
        fenceChar = match[1][0];
        fenceLength = match[1].length;
        currentMeta = (match[3] || "").trim();
        currentLines = [];
      }
    } else {
      const closeMatch = line.match(/^(`{3,}|~{3,})\s*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLength) {
        inBlock = false;
        const code = currentLines.join("\n");
        const hash = hashCircuit(code);
        const svgPath = path.join(circuitsDir, `${hash}.svg`);
        if (fs.existsSync(svgPath)) {
          const meta = parseFenceMeta(currentMeta);
          return {
            hash,
            svgPath,
            label: meta.label || undefined,
          };
        }
      } else {
        currentLines.push(line);
      }
    }
  }

  return null;
}

function charWidthUnits(ch) {
  if ("ijlI1.,:'|![]()".includes(ch)) return 0.34;
  if ("mwMW@—".includes(ch)) return 0.78;
  if (" ".includes(ch)) return 0.28;
  if (ch >= "A" && ch <= "Z") return 0.68;
  if ("0123456789".includes(ch)) return 0.56;
  return 0.54;
}

function estimateTextWidth(text, fontSize, isMono = false) {
  if (!text) return 0;
  if (isMono) {
    return text.length * fontSize * 0.61;
  }
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    units += charWidthUnits(text[i]);
  }
  return units * fontSize * 1.04;
}

function wrapText(text, maxWidth, fontSize, maxLines, isMono = false) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const words = clean.split(" ");
  const lines = [];
  let current = "";

  const truncateLineToFit = (str) => {
    let candidate = str.trim();
    while (candidate.length > 1 && estimateTextWidth(`${candidate}…`, fontSize, isMono) > maxWidth) {
      candidate = candidate.slice(0, -1).trimEnd();
    }
    return `${candidate}…`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (estimateTextWidth(next, fontSize, isMono) <= maxWidth) {
      current = next;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          const remaining = [word, ...words.slice(i + 1)].join(" ");
          const last = lines[maxLines - 1];
          lines[maxLines - 1] = truncateLineToFit(
            estimateTextWidth(`${last} ${remaining}`, fontSize, isMono) <= maxWidth
              ? `${last} ${remaining}`
              : last
          );
          return lines;
        }
        current = word;
      } else {
        if (lines.length === maxLines - 1) {
          lines.push(truncateLineToFit(word));
          return lines;
        }
        let chunk = word;
        while (chunk.length > 1 && estimateTextWidth(chunk, fontSize, isMono) > maxWidth) {
          chunk = chunk.slice(0, -1);
        }
        lines.push(chunk);
        current = word.slice(chunk.length);
      }
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = truncateLineToFit(lines[maxLines - 1]);
    } else if (estimateTextWidth(current, fontSize, isMono) > maxWidth) {
      lines.push(truncateLineToFit(current));
    } else {
      lines.push(current);
    }
  }

  return lines.slice(0, maxLines);
}

function renderPills(
  pills,
  startX,
  startY,
  maxWidth,
  fontSize = 14,
  pillHeight = 30,
  gapX = 10,
  gapY = 8,
  maxRows = Infinity
) {
  let x = startX;
  let y = startY;
  let row = 1;
  const parts = [];

  for (const pill of pills) {
    if (!pill || !pill.text) continue;
    const text = String(pill.text);
    const padX = pill.padX ?? 12;
    const w = Math.ceil(estimateTextWidth(text, fontSize, true) + padX * 2);

    if (x > startX && x - startX + w > maxWidth) {
      if (row >= maxRows) continue;
      row++;
      x = startX;
      y += pillHeight + gapY;
    }

    if (row === 1 && x === startX && w > maxWidth && maxRows === 1) {
      continue;
    }

    const fill = pill.bg || "rgba(255, 255, 255, 0.06)";
    const stroke = pill.stroke || "rgba(255, 255, 255, 0.14)";
    const color = pill.color || COLOR_MUTED;
    const textY = y + Math.round(pillHeight * 0.67);

    parts.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${pillHeight}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="1"/>` +
        `<text x="${x + padX}" y="${textY}" font-family="${FONT_MONO}" font-size="${fontSize}" font-weight="600" fill="${color}">${escapeXml(text)}</text>`
    );
    x += w + gapX;
  }

  const bottomY = parts.length > 0 ? y + pillHeight : startY;
  return { svg: parts.join("\n    "), bottomY };
}

function prepareInnerCircuitSvg(rawSvg, boxX, boxY, boxW, boxH) {
  const sanitized = sanitizeSvgMarkup(rawSvg);
  if (!sanitized) {
    return { svg: "", aspectRatio: 1.6 };
  }
  let svg = sanitized.trim();

  svg = svg
    .replace(/currentColor/g, "#f3f4f6")
    .replace(/stroke=(["'])#000(?:000)?\1/gi, 'stroke="#f3f4f6"')
    .replace(/fill=(["'])#000(?:000)?\1/gi, 'fill="#f3f4f6"')
    .replace(/var\(--background-color,\s*#fff(?:fff)?\)/gi, COLOR_STAGE)
    .replace(/fill=(["'])#fff(?:fff)?\1/gi, `fill="${COLOR_STAGE}"`);

  const openTagMatch = svg.match(/<svg\b[^>]*>/i);
  if (!openTagMatch) {
    return { svg: "", aspectRatio: 1.6 };
  }

  const openTag = openTagMatch[0];
  const vbMatch = openTag.match(/viewBox=(["'])([^"']+)\1/i);
  let aspectRatio = 1.6;
  if (vbMatch) {
    const nums = vbMatch[2].trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && Number.isFinite(nums[2]) && Number.isFinite(nums[3]) && nums[3] > 0) {
      aspectRatio = nums[2] / nums[3];
    }
  }

  let cleanedTag = openTag
    .replace(/\s+(?:x|y|width|height|preserveAspectRatio)=(["'])[^"']*\1/gi, "")
    .replace(
      /^<svg\b/i,
      `<svg x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" preserveAspectRatio="xMidYMid meet"`
    );

  const styledSvg = svg.replace(openTag, cleanedTag);
  return { svg: styledSvg, aspectRatio };
}

function renderAttemptTiles(maxAttempts, startX, y, accentColor) {
  const count = Math.max(1, Math.min(Number(maxAttempts) || 4, 8));
  const size = 20;
  const gap = 6;
  const parts = [];
  for (let i = 0; i < count; i++) {
    const x = startX + i * (size + gap);
    parts.push(
      `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="4" fill="rgba(255,255,255,0.04)" stroke="${i === 0 ? accentColor : "rgba(255,255,255,0.2)"}" stroke-width="1.5"/>`
    );
  }
  return {
    svg: parts.join(""),
    width: count * size + (count - 1) * gap,
  };
}

function renderCardSvg(cardSpec, rawCircuitSvg) {
  const accent = cardSpec.accentColor || COLOR_DEFAULT_ACCENT;

  let aspectRatio = 1.6;
  if (rawCircuitSvg) {
    const openMatch = rawCircuitSvg.match(/<svg\b[^>]*viewBox=(["'])([^"']+)\1/i);
    if (openMatch) {
      const nums = openMatch[2].trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums[3] > 0) aspectRatio = nums[2] / nums[3];
    }
  }

  const hasCircuit = Boolean(rawCircuitSvg);
  const useStacked = hasCircuit && aspectRatio >= 1.45;
  const useSplit = hasCircuit && aspectRatio < 1.45;

  const baseHead = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <radialGradient id="og-glow" cx="85%" cy="12%" r="70%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.16"/>
      <stop offset="55%" stop-color="${accent}" stop-opacity="0.03"/>
      <stop offset="100%" stop-color="${COLOR_BG}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="og-dots" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.1" fill="#94a3b8" fill-opacity="0.1"/>
    </pattern>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="${COLOR_BG}"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#og-dots)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#og-glow)"/>
  <rect x="0" y="0" width="8" height="${HEIGHT}" fill="${accent}"/>`;

  if (useStacked) {
    const pillsRes = renderPills(cardSpec.topPills, 56, 36, 860, 14, 30, 10, 8);
    const titleStartY = pillsRes.bottomY + 42;
    const titleLines = wrapText(cardSpec.title, 1088, 34, 2, false);
    const titleSvg = titleLines
      .map(
        (line, idx) =>
          `<text x="56" y="${titleStartY + idx * 42}" font-family="${FONT_SERIF}" font-size="34" fill="${COLOR_TEXT}">${escapeXml(line)}</text>`
      )
      .join("\n  ");

    const stageY = titleStartY + Math.max(1, titleLines.length - 1) * 42 + 24;
    const stageBottom = 556;
    const stageH = stageBottom - stageY;
    const innerPadX = 28;
    const innerPadY = 20;
    const { svg: nestedCircuit } = prepareInnerCircuitSvg(
      rawCircuitSvg,
      56 + innerPadX,
      stageY + innerPadY,
      1088 - innerPadX * 2,
      stageH - innerPadY * 2
    );

    const footerPills = [];
    if (cardSpec.circuitLabel) {
      footerPills.push({
        text: cardSpec.circuitLabel,
        bg: "rgba(245, 87, 87, 0.14)",
        stroke: "rgba(245, 87, 87, 0.35)",
        color: "#fca5a5",
      });
    }
    for (const tag of (cardSpec.tags || []).slice(0, cardSpec.circuitLabel ? 2 : 3)) {
      footerPills.push({ text: tag });
    }
    const bottomPills = renderPills(footerPills, 56, 576, 700, 13, 28, 8, 6, 1);

    let rightFooter = "";
    if (cardSpec.maxAttempts) {
      const tiles = renderAttemptTiles(cardSpec.maxAttempts, 0, 0, accent);
      const labelText = `${cardSpec.brand} · ${cardSpec.footerMeta || ""}`.replace(/\s·\s$/, "");
      const labelW = estimateTextWidth(labelText, 14, true);
      const tilesX = 1144 - tiles.width;
      const textX = tilesX - 16 - labelW;
      rightFooter = `
  <text x="${textX}" y="595" font-family="${FONT_MONO}" font-size="14" fill="${COLOR_SUBTLE}">${escapeXml(labelText)}</text>
  <g transform="translate(${tilesX}, 580)">${tiles.svg}</g>`;
    } else {
      rightFooter = `<text x="1144" y="595" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="${COLOR_SUBTLE}">${escapeXml(cardSpec.footerRight || cardSpec.brand)}</text>`;
    }

    const topRight = cardSpec.topRight
      ? `<text x="1144" y="57" text-anchor="end" font-family="${FONT_MONO}" font-size="14" fill="${COLOR_SUBTLE}">${escapeXml(cardSpec.topRight)}</text>`
      : "";

    return `${baseHead}
  ${pillsRes.svg}
  ${topRight}
  ${titleSvg}
  <rect x="56" y="${stageY}" width="1088" height="${stageH}" rx="16" fill="${COLOR_STAGE}" stroke="${COLOR_STAGE_BORDER}" stroke-width="2"/>
  ${nestedCircuit}
  ${bottomPills.svg}
  ${rightFooter}
</svg>`;
  }

  if (useSplit) {
    const leftW = 504;
    const pillsRes = renderPills(cardSpec.topPills, 56, 44, leftW, 14, 30, 8, 8);
    const titleStartY = pillsRes.bottomY + 48;
    const titleLines = wrapText(cardSpec.title, leftW, 34, 4, false);
    const titleSvg = titleLines
      .map(
        (line, idx) =>
          `<text x="56" y="${titleStartY + idx * 44}" font-family="${FONT_SERIF}" font-size="34" fill="${COLOR_TEXT}">${escapeXml(line)}</text>`
      )
      .join("\n  ");

    const afterTitleY = titleStartY + (Math.max(1, titleLines.length) - 1) * 44 + 28;
    let subtitleSvg = "";
    if (cardSpec.subtitle && afterTitleY < 420) {
      const subLines = wrapText(cardSpec.subtitle, leftW, 17, 2, false);
      subtitleSvg = subLines
        .map(
          (line, idx) =>
            `<text x="56" y="${afterTitleY + idx * 25}" font-family="${FONT_SANS}" font-size="17" fill="${COLOR_MUTED}">${escapeXml(line)}</text>`
        )
        .join("\n  ");
    }

    const tagPills = [];
    if (cardSpec.circuitLabel) {
      tagPills.push({
        text: cardSpec.circuitLabel,
        bg: "rgba(245, 87, 87, 0.14)",
        stroke: "rgba(245, 87, 87, 0.35)",
        color: "#fca5a5",
      });
    }
    for (const tag of (cardSpec.tags || []).slice(0, cardSpec.circuitLabel ? 2 : 3)) {
      tagPills.push({ text: tag });
    }
    const bottomTags = renderPills(tagPills, 56, 444, leftW, 13, 28, 8, 8);

    let leftFooter = `<text x="56" y="578" font-family="${FONT_MONO}" font-size="14" fill="${COLOR_SUBTLE}">${escapeXml(cardSpec.footerRight || cardSpec.brand)}</text>`;
    if (cardSpec.maxAttempts) {
      const tiles = renderAttemptTiles(cardSpec.maxAttempts, 0, 0, accent);
      const tilesX = 56 + leftW - tiles.width;
      const metaStr = cardSpec.topRight ? `${cardSpec.brand} · ${cardSpec.topRight}` : cardSpec.brand;
      leftFooter = `
  <text x="56" y="578" font-family="${FONT_MONO}" font-size="14" fill="${COLOR_SUBTLE}">${escapeXml(metaStr)}</text>
  <g transform="translate(${tilesX}, 563)">${tiles.svg}</g>`;
    }

    const { svg: nestedCircuit } = prepareInnerCircuitSvg(rawCircuitSvg, 620, 72, 496, 486);

    return `${baseHead}
  ${pillsRes.svg}
  ${titleSvg}
  ${subtitleSvg}
  ${bottomTags.svg}
  ${leftFooter}
  <rect x="592" y="44" width="552" height="542" rx="16" fill="${COLOR_STAGE}" stroke="${COLOR_STAGE_BORDER}" stroke-width="2"/>
  ${nestedCircuit}
</svg>`;
  }

  const pillsRes = renderPills(cardSpec.topPills, 56, 48, 840, 15, 32, 10, 8);
  const topRight = cardSpec.topRight
    ? `<text x="1144" y="70" text-anchor="end" font-family="${FONT_MONO}" font-size="15" fill="${COLOR_SUBTLE}">${escapeXml(cardSpec.topRight)}</text>`
    : "";

  const titleStartY = pillsRes.bottomY + 62;
  const titleLines = wrapText(cardSpec.title, 1068, 44, 3, false);
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="56" y="${titleStartY + idx * 54}" font-family="${FONT_SERIF}" font-size="44" fill="${COLOR_TEXT}">${escapeXml(line)}</text>`
    )
    .join("\n  ");

  const descStartY = titleStartY + (Math.max(1, titleLines.length) - 1) * 54 + 44;
  const descLines = cardSpec.description ? wrapText(cardSpec.description, 1020, 22, 3, false) : [];
  const descSvg = descLines
    .map(
      (line, idx) =>
        `<text x="56" y="${descStartY + idx * 33}" font-family="${FONT_SANS}" font-size="22" fill="${COLOR_MUTED}">${escapeXml(line)}</text>`
    )
    .join("\n  ");

  const tagPills = (cardSpec.tags || []).slice(0, 4).map((t) => ({ text: t }));
  const bottomTags = renderPills(tagPills, 56, 542, 720, 14, 30, 8, 6, 1);

  let rightFooter = `<text x="1144" y="563" text-anchor="end" font-family="${FONT_MONO}" font-size="15" fill="${COLOR_SUBTLE}">${escapeXml(cardSpec.footerRight || cardSpec.brand)}</text>`;
  if (cardSpec.maxAttempts) {
    const tiles = renderAttemptTiles(cardSpec.maxAttempts, 0, 0, accent);
    const labelText = `${cardSpec.brand} · ${cardSpec.footerMeta || ""}`.replace(/\s·\s$/, "");
    const labelW = estimateTextWidth(labelText, 15, true);
    const tilesX = 1144 - tiles.width;
    const textX = tilesX - 16 - labelW;
    rightFooter = `
  <text x="${textX}" y="563" font-family="${FONT_MONO}" font-size="15" fill="${COLOR_SUBTLE}">${escapeXml(labelText)}</text>
  <g transform="translate(${tilesX}, 548)">${tiles.svg}</g>`;
  }

  const motif = `<g opacity="0.07" stroke="${accent}" fill="none" stroke-width="2.5">
    <path d="M 860 475 C 905 405, 945 405, 990 475 C 1035 545, 1075 545, 1120 475"/>
    <path d="M 860 475 L 820 475 M 1120 475 L 1160 475"/>
    <circle cx="820" cy="475" r="5"/>
    <circle cx="1160" cy="475" r="5"/>
  </g>`;

  return `${baseHead}
  ${motif}
  ${pillsRes.svg}
  ${topRight}
  ${titleSvg}
  ${descSvg}
  <line x1="56" y1="514" x2="1144" y2="514" stroke="${COLOR_STAGE_BORDER}" stroke-width="1.5"/>
  ${bottomTags.svg}
  ${rightFooter}
</svg>`;
}

function buildCardPng({ outPath, cardSpec, circuitPath, cache, force }) {
  const rawCircuitSvg = circuitPath && fs.existsSync(circuitPath) ? fs.readFileSync(circuitPath, "utf8") : "";
  const relPath = path.relative(ROOT_DIR, outPath);
  const sig = crypto
    .createHash("sha256")
    .update(JSON.stringify({ TEMPLATE_VERSION, cardSpec, rawCircuitSvg }))
    .digest("hex");

  let pngBuffer;
  let status = "cached";

  if (!force && cache[relPath] === sig && fs.existsSync(outPath)) {
    pngBuffer = fs.readFileSync(outPath);
  } else {
    const svgDoc = renderCardSvg(cardSpec, rawCircuitSvg);
    const isolatedCwd = fs.mkdtempSync(path.join(os.tmpdir(), "og-rsvg-"));
    try {
      pngBuffer = execFileSync("rsvg-convert", ["-w", String(WIDTH), "-h", String(HEIGHT), "-f", "png"], {
        input: svgDoc,
        cwd: isolatedCwd,
        timeout: 15000,
        maxBuffer: 15 * 1024 * 1024,
      });
    } finally {
      try {
        fs.rmSync(isolatedCwd, { recursive: true, force: true });
      } catch {
        // Ignore temp dir cleanup error
      }
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pngBuffer);
    cache[relPath] = sig;
    status = "generated";
  }

  const v = crypto.createHash("sha256").update(pngBuffer).digest("hex").slice(0, 8);
  return {
    status,
    v,
    bytes: pngBuffer.length,
    hasCircuit: Boolean(rawCircuitSvg),
  };
}

function pruneOrphanOgPngs(ogDir, expectedFiles) {
  let removed = 0;
  if (!fs.existsSync(ogDir)) return removed;
  for (const entry of fs.readdirSync(ogDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".png")) continue;
    if (!expectedFiles.has(entry.name)) {
      fs.unlinkSync(path.join(ogDir, entry.name));
      removed++;
    }
  }
  return removed;
}

function formatAnswerType(type) {
  if (type === "numeric") return "Numeric";
  if (type === "mcq") return "Multiple Choice";
  if (type === "short-text") return "Short Answer";
  return "Practice";
}

function processPractice(cache, force, stats) {
  if (!fs.existsSync(PRACTICE_DIR)) return;

  const coursesBySlug = Object.create(null);
  const catalogPath = path.join(PRACTICE_DIR, "_courses.json");
  if (fs.existsSync(catalogPath)) {
    try {
      const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
      for (const c of catalog.courses || []) {
        if (c?.slug && !isForbiddenKey(c.slug)) {
          coursesBySlug[c.slug] = c;
        }
      }
    } catch {
      // Ignore malformed catalog
    }
  }

  for (const entry of fs.readdirSync(PRACTICE_DIR, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    const courseSlug = entry.name;
    if (!isSafeSlug(courseSlug)) continue;
    const courseDir = path.join(PRACTICE_DIR, courseSlug);
    const qDir = path.join(courseDir, "questions");
    if (!fs.existsSync(qDir)) continue;

    const circuitsDir = path.join(courseDir, "assets", "circuits");
    const ogDir = path.join(courseDir, "assets", "og");
    const courseInfo = coursesBySlug[courseSlug] || {
      slug: courseSlug,
      title: courseSlug,
      description: "",
      currentUnit: 1,
    };

    const qFiles = fs
      .readdirSync(qDir)
      .filter((f) => f.endsWith(".mdx"))
      .sort();

    const index = {};
    const expectedFiles = new Set();
    let firstCourseCircuit = null;

    for (const file of qFiles) {
      const fallbackId = path.basename(file, ".mdx");
      let q;
      try {
        q = parseQuestionMdx(fs.readFileSync(path.join(qDir, file), "utf8"), {
          fallbackId,
          fallbackCourse: courseSlug,
        });
      } catch {
        continue;
      }

      const id = q.id || fallbackId;
      if (!isSafeSlug(id)) {
        console.warn(`Skipping unsafe question id "${id}" in ${file}`);
        continue;
      }
      const diffKey = String(q.difficulty || "medium").toLowerCase();
      const diff = DIFFICULTY_STYLES[diffKey] || DIFFICULTY_STYLES.medium;

      // Privacy & spoiler guard: extract circuits strictly from question.prompt ONLY
      const circuit = extractFirstCircuitFromMarkdown(q.prompt || "", circuitsDir);
      if (!firstCourseCircuit && circuit) {
        firstCourseCircuit = circuit;
      }

      const topPills = [
        { text: "EEEdle", bg: "rgba(245, 87, 87, 0.16)", stroke: "rgba(245, 87, 87, 0.4)", color: "#fda4af" },
        { text: courseSlug },
        { text: `Unit ${q.unit ?? courseInfo.currentUnit ?? 1}` },
        { text: diff.label, bg: diff.bg, stroke: diff.stroke, color: diff.text },
      ];

      const answerTypeLabel = formatAnswerType(q.answer?.type);
      const maxAttempts = Number(q.maxAttempts) || 4;
      const topRight = q.dailyDate ? `Daily · ${q.dailyDate}` : `${answerTypeLabel} · ${maxAttempts} tries`;
      const promptExcerpt = extractExcerpt(q.prompt || "", 230);

      const pngName = `${id}.png`;
      expectedFiles.add(pngName);
      const res = buildCardPng({
        outPath: path.join(ogDir, pngName),
        cardSpec: {
          brand: "EEEdle",
          accentColor: diff.accent,
          topPills,
          topRight,
          title: q.title || id,
          subtitle: courseInfo.title,
          description: promptExcerpt || `${courseInfo.title} · Unit ${q.unit ?? 1}`,
          tags: Array.isArray(q.tags) ? q.tags : [],
          circuitLabel: circuit?.label,
          maxAttempts,
          footerMeta: `${answerTypeLabel} · ${maxAttempts} tries`,
        },
        circuitPath: circuit?.svgPath,
        cache,
        force,
      });

      stats.total++;
      if (res.status === "generated") stats.generated++;
      else stats.cached++;

      index[id] = {
        file: pngName,
        v: res.v,
        hasCircuit: res.hasCircuit,
        ...(circuit?.label ? { circuitLabel: circuit.label } : {}),
      };
    }

    const coursePngName = "_course.png";
    expectedFiles.add(coursePngName);
    const qCountLabel = `${qFiles.length} ${qFiles.length === 1 ? "question" : "questions"}`;
    const courseRes = buildCardPng({
      outPath: path.join(ogDir, coursePngName),
      cardSpec: {
        brand: "EEEdle",
        accentColor: COLOR_DEFAULT_ACCENT,
        topPills: [
          { text: "EEEdle", bg: "rgba(245, 87, 87, 0.16)", stroke: "rgba(245, 87, 87, 0.4)", color: "#fda4af" },
          { text: courseSlug },
          { text: `Unit ${courseInfo.currentUnit ?? 1}` },
        ],
        topRight: qCountLabel,
        title: courseInfo.title,
        subtitle: courseInfo.description || "",
        description: courseInfo.description || "Daily Electrical & Electronics Engineering practice problems.",
        tags: [],
        circuitLabel: firstCourseCircuit?.label,
        footerRight: `EEEdle · ${qCountLabel}`,
      },
      circuitPath: firstCourseCircuit?.svgPath,
      cache,
      force,
    });

    stats.total++;
    if (courseRes.status === "generated") stats.generated++;
    else stats.cached++;

    index._course = {
      file: coursePngName,
      v: courseRes.v,
      hasCircuit: courseRes.hasCircuit,
      ...(firstCourseCircuit?.label ? { circuitLabel: firstCourseCircuit.label } : {}),
    };

    stats.pruned += pruneOrphanOgPngs(ogDir, expectedFiles);
    writeJsonIfChanged(path.join(ogDir, "_index.json"), index);
  }
}

function main() {
  const { force } = parseArgs(process.argv.slice(2));
  const cache = loadCache();
  const stats = { total: 0, generated: 0, cached: 0, pruned: 0 };

  processPractice(cache, force, stats);
  saveCache(cache);

  console.log(
    `✓ OG cards ready (EEEdle): ${stats.total} card(s) (${stats.generated} generated, ${stats.cached} cached, ${stats.pruned} pruned)`
  );
}

try {
  main();
} catch (err) {
  console.error("OG generation failed:", err.message || err);
  process.exit(1);
}
