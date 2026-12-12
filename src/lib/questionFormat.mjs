import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ALLOWED_FRONTMATTER_KEYS = new Set([
  "id",
  "course",
  "unit",
  "dailyDate",
  "title",
  "difficulty",
  "tags",
  "maxAttempts",
  "answer",
]);

const ALLOWED_ANSWER_KEYS = {
  numeric: new Set(["type", "value", "unit", "tolerancePct", "toleranceAbs"]),
  mcq: new Set(["type", "correctId"]),
  "short-text": new Set(["type", "accepted", "placeholder"]),
};

const SECTION_CANONICAL = new Map([
  ["prompt", "prompt"],
  ["choices", "choices"],
  ["hints", "hints"],
  ["summary", "summary"],
  ["solution", "solution"],
  ["pitfalls", "pitfalls"],
]);

/**
 * Recursively check parsed YAML values for prototype-pollution keys and return
 * plain objects with safe own properties.
 */
function sanitizeYamlValue(value, pathLabel = "frontmatter") {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item, idx) => sanitizeYamlValue(item, `${pathLabel}[${idx}]`));
  }
  const out = {};
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new Error(`Disallowed key "${key}" in ${pathLabel}`);
    }
    out[key] = sanitizeYamlValue(value[key], `${pathLabel}.${key}`);
  }
  return out;
}

/**
 * Split a Markdown document body on top-level ATX headings of a specific depth
 * (`level === 2` for `## `, `level === 3` for `### `), ignoring headings inside
 * CommonMark fenced code blocks (backticks or tildes).
 */
function splitByHeadingLevel(body, level) {
  const lines = body.split("\n");
  const headingPrefix = "#".repeat(level);
  const headingRe = new RegExp(`^${headingPrefix}[ \\t]+(.+?)[ \\t]*#*[ \\t]*$`);

  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  const preambleLines = [];
  const sections = [];
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!inFence) {
      const openFence = line.match(/^[ ]{0,3}(`{3,}|~{3,})/);
      if (openFence) {
        inFence = true;
        fenceChar = openFence[1][0];
        fenceLen = openFence[1].length;
        if (current) current.lines.push(line);
        else preambleLines.push(line);
        continue;
      }

      const hMatch = line.match(headingRe);
      if (hMatch) {
        if (current) sections.push(current);
        current = {
          heading: hMatch[1].trim(),
          lineNumber: i + 1,
          lines: [],
        };
        continue;
      }
    } else {
      const closeFence = line.match(/^[ ]{0,3}(`{3,}|~{3,})[ \t]*$/);
      if (closeFence && closeFence[1][0] === fenceChar && closeFence[1].length >= fenceLen) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
    }

    if (current) current.lines.push(line);
    else preambleLines.push(line);
  }

  if (current) sections.push(current);

  return {
    preamble: preambleLines.join("\n").trim(),
    sections: sections.map((s) => ({
      heading: s.heading,
      lineNumber: s.lineNumber,
      content: s.lines.join("\n").trim(),
    })),
  };
}

/**
 * Extract YAML frontmatter and Markdown body from a `.mdx` question document.
 */
function extractFrontmatter(rawText) {
  if (typeof rawText !== "string") {
    throw new Error("Question source must be a string");
  }
  const normalized = rawText.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");

  if (lines.length === 0 || !/^---[ \t]*$/.test(lines[0])) {
    throw new Error('Question MDX must begin with YAML frontmatter delimited by "---"');
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^---[ \t]*$/.test(lines[i])) {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    throw new Error('Unterminated YAML frontmatter (missing closing "---" line)');
  }

  return {
    frontmatterRaw: lines.slice(1, endIdx).join("\n"),
    body: lines.slice(endIdx + 1).join("\n"),
  };
}

/**
 * Parse an EEEdle `.mdx` question file into the canonical `Question` object.
 *
 * @param {string} rawText
 * @param {{ fallbackId?: string, fallbackCourse?: string }} [options]
 */
export function parseQuestionMdx(rawText, options = {}) {
  const { frontmatterRaw, body } = extractFrontmatter(rawText);

  let parsedFm;
  try {
    parsedFm = parseYaml(frontmatterRaw, {
      schema: "core",
      maxAliasCount: 0,
      strict: true,
      uniqueKeys: true,
    });
  } catch (err) {
    throw new Error(`Invalid YAML frontmatter: ${err.message}`);
  }

  if (!parsedFm || typeof parsedFm !== "object" || Array.isArray(parsedFm)) {
    throw new Error("YAML frontmatter must be a mapping/object");
  }

  const fm = sanitizeYamlValue(parsedFm);

  if ("lesson" in fm) {
    throw new Error('"lesson" field is disallowed on EEEdle to keep practice isolated from notes');
  }

  for (const key of Object.keys(fm)) {
    if (!ALLOWED_FRONTMATTER_KEYS.has(key)) {
      throw new Error(
        `Unknown frontmatter key "${key}" (allowed: ${[...ALLOWED_FRONTMATTER_KEYS].join(", ")})`
      );
    }
  }

  const { preamble, sections: rawSections } = splitByHeadingLevel(body, 2);
  if (preamble.length > 0) {
    throw new Error(
      `Unexpected content before the first "## " section heading: "${preamble.slice(0, 60)}"`
    );
  }

  const sectionMap = new Map();
  for (const sec of rawSections) {
    const canonical = SECTION_CANONICAL.get(sec.heading.toLowerCase());
    if (!canonical) {
      throw new Error(
        `Unknown section "## ${sec.heading}" (allowed: ## Prompt, ## Choices, ## Hints, ## Summary, ## Solution, ## Pitfalls)`
      );
    }
    if (sectionMap.has(canonical)) {
      throw new Error(`Duplicate section "## ${sec.heading}"`);
    }
    sectionMap.set(canonical, sec.content);
  }

  // Build answer object
  if (!fm.answer || typeof fm.answer !== "object" || Array.isArray(fm.answer)) {
    throw new Error('Frontmatter "answer" mapping is required');
  }

  let answer;
  const answerType = fm.answer.type;
  if (answerType === "mcq") {
    if ("choices" in fm.answer) {
      throw new Error(
        'Do not place "choices" in YAML frontmatter; author MCQ options under a "## Choices" Markdown section with "### a", "### b", ... headings'
      );
    }
    for (const key of Object.keys(fm.answer)) {
      if (!ALLOWED_ANSWER_KEYS.mcq.has(key)) {
        throw new Error(
          `Unknown answer key "${key}" for mcq (allowed: ${[...ALLOWED_ANSWER_KEYS.mcq].join(", ")})`
        );
      }
    }
    if (!sectionMap.has("choices")) {
      throw new Error('MCQ questions require a "## Choices" section');
    }
    const choicesSplit = splitByHeadingLevel(sectionMap.get("choices"), 3);
    if (choicesSplit.preamble.length > 0) {
      throw new Error('Unexpected content inside "## Choices" before the first "### <id>" heading');
    }
    const choices = [];
    const seenIds = new Set();
    for (const sub of choicesSplit.sections) {
      if (!/^[A-Za-z0-9_-]+$/.test(sub.heading)) {
        throw new Error(
          `Invalid choice heading "### ${sub.heading}" — use a single alphanumeric ID such as "### a", "### b", "### c", "### d"`
        );
      }
      if (seenIds.has(sub.heading)) {
        throw new Error(`Duplicate choice ID "${sub.heading}" in "## Choices"`);
      }
      seenIds.add(sub.heading);
      choices.push({ id: sub.heading, label: sub.content });
    }
    answer = {
      type: "mcq",
      choices,
      correctId: fm.answer.correctId,
    };
  } else {
    if (sectionMap.has("choices")) {
      throw new Error(`"## Choices" section is only allowed when answer.type is "mcq"`);
    }
    if (answerType === "numeric") {
      for (const key of Object.keys(fm.answer)) {
        if (!ALLOWED_ANSWER_KEYS.numeric.has(key)) {
          throw new Error(
            `Unknown answer key "${key}" for numeric (allowed: ${[...ALLOWED_ANSWER_KEYS.numeric].join(", ")})`
          );
        }
      }
      answer = {
        type: "numeric",
        value: fm.answer.value,
        ...(fm.answer.unit !== undefined ? { unit: fm.answer.unit } : {}),
        ...(fm.answer.tolerancePct !== undefined ? { tolerancePct: fm.answer.tolerancePct } : {}),
        ...(fm.answer.toleranceAbs !== undefined ? { toleranceAbs: fm.answer.toleranceAbs } : {}),
      };
    } else if (answerType === "short-text") {
      for (const key of Object.keys(fm.answer)) {
        if (!ALLOWED_ANSWER_KEYS["short-text"].has(key)) {
          throw new Error(
            `Unknown answer key "${key}" for short-text (allowed: ${[...ALLOWED_ANSWER_KEYS["short-text"]].join(", ")})`
          );
        }
      }
      answer = {
        type: "short-text",
        accepted: fm.answer.accepted,
        ...(fm.answer.placeholder !== undefined ? { placeholder: fm.answer.placeholder } : {}),
      };
    } else {
      answer = fm.answer;
    }
  }

  // Parse hints from ## Hints (each ### subheading starts a new hint)
  const hints = [];
  if (sectionMap.has("hints")) {
    const hintsRaw = sectionMap.get("hints");
    if (hintsRaw.length > 0) {
      const hintsSplit = splitByHeadingLevel(hintsRaw, 3);
      if (hintsSplit.preamble.length > 0) {
        throw new Error(
          'Unexpected text inside "## Hints" before the first "### Hint 1" heading'
        );
      }
      for (const sub of hintsSplit.sections) {
        hints.push(sub.content);
      }
    }
  }

  const prompt = sectionMap.get("prompt") ?? "";
  const summary = sectionMap.get("summary") ?? "";
  const steps = sectionMap.get("solution") ?? "";
  const pitfalls = sectionMap.has("pitfalls") ? sectionMap.get("pitfalls") : undefined;

  const id = fm.id !== undefined ? fm.id : options.fallbackId;
  const course = fm.course !== undefined ? fm.course : options.fallbackCourse;

  const question = {
    id,
    course,
    unit: fm.unit,
    ...(fm.dailyDate !== undefined ? { dailyDate: fm.dailyDate } : {}),
    title: fm.title,
    difficulty: fm.difficulty,
    tags: fm.tags,
    maxAttempts: fm.maxAttempts,
    prompt,
    answer,
    hints,
    solution: {
      summary,
      steps,
      ...(pitfalls !== undefined ? { pitfalls } : {}),
    },
  };

  return question;
}

/**
 * Serialize a canonical `Question` object into a human-readable `.mdx` document.
 *
 * @param {Record<string, any>} question
 * @returns {string}
 */
export function serializeQuestionMdx(question) {
  let answerFm;
  if (question.answer?.type === "mcq") {
    answerFm = {
      type: "mcq",
      correctId: question.answer.correctId,
    };
  } else if (question.answer?.type === "numeric") {
    answerFm = {
      type: "numeric",
      value: question.answer.value,
      ...(question.answer.unit !== undefined ? { unit: question.answer.unit } : {}),
      ...(question.answer.tolerancePct !== undefined
        ? { tolerancePct: question.answer.tolerancePct }
        : {}),
      ...(question.answer.toleranceAbs !== undefined
        ? { toleranceAbs: question.answer.toleranceAbs }
        : {}),
    };
  } else if (question.answer?.type === "short-text") {
    answerFm = {
      type: "short-text",
      accepted: question.answer.accepted,
      ...(question.answer.placeholder !== undefined
        ? { placeholder: question.answer.placeholder }
        : {}),
    };
  } else {
    answerFm = question.answer;
  }

  const frontmatterObj = {
    id: question.id,
    course: question.course,
    unit: question.unit,
    ...(question.dailyDate !== undefined ? { dailyDate: question.dailyDate } : {}),
    title: question.title,
    difficulty: question.difficulty,
    tags: question.tags,
    maxAttempts: question.maxAttempts,
    answer: answerFm,
  };

  const yamlStr = stringifyYaml(frontmatterObj, {
    lineWidth: 0,
    singleQuote: false,
  }).trimEnd();

  const parts = [`---\n${yamlStr}\n---`];

  parts.push(`## Prompt\n\n${(question.prompt || "").trim()}`);

  if (question.answer?.type === "mcq" && Array.isArray(question.answer.choices)) {
    const choiceBlocks = question.answer.choices.map(
      (c) => `### ${c.id}\n${(c.label || "").trim()}`
    );
    parts.push(`## Choices\n\n${choiceBlocks.join("\n\n")}`);
  }

  const hintBlocks = (question.hints || []).map(
    (h, idx) => `### Hint ${idx + 1}\n${(h || "").trim()}`
  );
  parts.push(hintBlocks.length > 0 ? `## Hints\n\n${hintBlocks.join("\n\n")}` : "## Hints");

  parts.push(`## Summary\n\n${(question.solution?.summary || "").trim()}`);
  parts.push(`## Solution\n\n${(question.solution?.steps || "").trim()}`);

  if (question.solution?.pitfalls !== undefined) {
    parts.push(`## Pitfalls\n\n${question.solution.pitfalls.trim()}`);
  }

  return parts.join("\n\n") + "\n";
}
