import type { AttemptStatus, QuestionAnswer } from "./questions";

export interface CheckResult {
  valid: boolean;
  error?: string;
  status?: AttemptStatus;
  feedback?: string;
  displayInput?: string;
}

const SI_PREFIXES: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  "µ": 1e-6,
  "μ": 1e-6,
  m: 1e-3,
  c: 1e-2,
  k: 1e3,
  K: 1e3,
  M: 1e6,
  G: 1e9,
  T: 1e12,
};

/**
 * Extract SI prefix multiplier from a unit string like "mV", "kΩ", "µA", "MHz".
 * Returns { multiplier, baseUnit }.
 */
function splitUnitPrefix(unitRaw: string): { multiplier: number; baseUnit: string } {
  const unit = unitRaw.trim();
  if (!unit || unit === "%") return { multiplier: 1, baseUnit: unit };
  // Only treat first char as SI prefix if there is at least 1 base-unit char after it
  // and avoid mistaking standalone "m" (meters) or "s" or "Hz" as prefixed.
  if (unit.length >= 2 && Object.prototype.hasOwnProperty.call(SI_PREFIXES, unit[0])) {
    const rest = unit.slice(1);
    // Avoid mistaking "mol", "min", "ms" -> "s" is fine, "min" / "mol" / "deg" / "rad" are base words
    if (!["in", "ol", "eg", "ad"].includes(rest.toLowerCase())) {
      return { multiplier: SI_PREFIXES[unit[0]], baseUnit: rest };
    }
  }
  return { multiplier: 1, baseUnit: unit };
}

const MAX_INPUT_LENGTH = 200;
const MAX_EXPR_DEPTH = 16;
const MAX_EXPR_PARTS = 16;

function parseNumericExpression(expr: string, depth = 0): number | null {
  if (depth > MAX_EXPR_DEPTH || expr.length > MAX_INPUT_LENGTH) return null;
  const cleaned = expr
    .trim()
    .replace(/,/g, "")
    .replace(/×/g, "*")
    .replace(/\u2212/g, "-")
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/π/g, String(Math.PI));

  if (!cleaned) return null;

  // Handle "a * 10^b" or "a x 10^b"
  const sciTenMatch = cleaned.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*[*xX]\s*10\s*\^\s*\(?([+-]?\d{1,3})\)?$/
  );
  if (sciTenMatch) {
    const mantissa = Number(sciTenMatch[1]);
    const exp = Number(sciTenMatch[2]);
    if (Number.isFinite(mantissa) && Number.isFinite(exp)) {
      const val = mantissa * Math.pow(10, exp);
      return Number.isFinite(val) ? val : null;
    }
  }

  // Handle simple fraction "a / b"
  if (cleaned.includes("/")) {
    const parts = cleaned.split("/");
    if (parts.length === 2) {
      const num = parseNumericExpression(parts[0], depth + 1);
      const den = parseNumericExpression(parts[1], depth + 1);
      if (num !== null && den !== null && den !== 0) {
        const q = num / den;
        return Number.isFinite(q) ? q : null;
      }
    }
    return null;
  }

  // Handle simple product like "2*3.14159"
  if (cleaned.includes("*")) {
    const parts = cleaned.split("*");
    if (parts.length > MAX_EXPR_PARTS) return null;
    let acc = 1;
    for (const p of parts) {
      const v = parseNumericExpression(p, depth + 1);
      if (v === null) return null;
      acc *= v;
    }
    return Number.isFinite(acc) ? acc : null;
  }

  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Splits a numeric expression from an optional trailing unit without ambiguous
 * overlapping regex character classes (prevents ReDoS).
 */
function splitTrailingUnit(trimmed: string): { numStr: string; unitStr: string } | null {
  if (trimmed.length > MAX_INPUT_LENGTH) return null;
  // Scan backwards over valid trailing unit characters
  const UNIT_CHAR = /^[%µμa-zA-ZΩ°/]$/;
  let end = trimmed.length;
  let unitStart = end;
  while (unitStart > 0 && UNIT_CHAR.test(trimmed[unitStart - 1])) {
    unitStart--;
  }
  if (unitStart === end || unitStart === 0) return null;

  const numStr = trimmed.slice(0, unitStart).trim();
  const unitStr = trimmed.slice(unitStart).trim();
  if (!numStr || !unitStr) return null;
  return { numStr, unitStr };
}

/**
 * Parses user numeric input, optionally converting units if the user typed one
 * that shares the same base unit as the expected unit (e.g., typing "0.015 V" when unit is "mV").
 */
export function parseNumericInput(
  raw: string,
  expectedUnit?: string
): { value: number; display: string } | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_INPUT_LENGTH) return null;

  // Try direct numeric expression first (no trailing unit)
  const direct = parseNumericExpression(trimmed);
  if (direct !== null) {
    return { value: direct, display: expectedUnit ? `${trimmed} ${expectedUnit}` : trimmed };
  }

  // Try separating trailing unit (e.g. "12.5 mV", "0.0125V", "25%")
  const split = splitTrailingUnit(trimmed);
  if (!split) return null;

  const numPart = parseNumericExpression(split.numStr);
  if (numPart === null) return null;

  const userUnit = split.unitStr;

  if (expectedUnit) {
    const expSplit = splitUnitPrefix(expectedUnit);
    const usrSplit = splitUnitPrefix(userUnit);

    if (
      userUnit.toLowerCase() === expectedUnit.toLowerCase() ||
      (userUnit === "%" && expectedUnit === "%")
    ) {
      return { value: numPart, display: `${split.numStr} ${userUnit}` };
    }

    // Same base unit, different SI prefix (e.g., user typed "0.015 V", expected is "mV")
    if (
      expSplit.baseUnit &&
      usrSplit.baseUnit &&
      expSplit.baseUnit.toLowerCase() === usrSplit.baseUnit.toLowerCase()
    ) {
      const converted = (numPart * usrSplit.multiplier) / expSplit.multiplier;
      return { value: converted, display: `${split.numStr} ${userUnit}` };
    }
  }

  // Fallback: ignore unrecognized trailing unit text, keep number
  return { value: numPart, display: trimmed };
}

function isWithinTolerance(
  actual: number,
  target: number,
  tolerancePct: number,
  toleranceAbs: number
): boolean {
  const diff = Math.abs(actual - target);
  if (target === 0) {
    return diff <= Math.max(toleranceAbs, 1e-6);
  }
  const relLimit = Math.abs(target) * (tolerancePct / 100);
  return diff <= Math.max(relLimit, toleranceAbs);
}

function normalizeText(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[-–—_]+/g, " ")
    .replace(/[^a-z0-9\s.+]/g, "")
    .replace(/\s+/g, " ");
}

function levenshtein(a: string, b: string, maxDist: number): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

export function checkAnswer(answer: QuestionAnswer, rawInput: string): CheckResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: "Please enter an answer first." };
  }
  if (trimmed.length > MAX_INPUT_LENGTH) {
    return { valid: false, error: `Answer is too long (max ${MAX_INPUT_LENGTH} characters).` };
  }

  if (answer.type === "numeric") {
    const parsed = parseNumericInput(trimmed, answer.unit);
    if (!parsed) {
      return {
        valid: false,
        error: "Could not parse a number. Try formats like 12.5, -3/4, or 1.2e-3.",
      };
    }

    const val = parsed.value;
    const target = answer.value;
    const tolPct = answer.tolerancePct ?? 2;
    const tolAbs = answer.toleranceAbs ?? (target === 0 ? 1e-4 : 0);

    if (isWithinTolerance(val, target, tolPct, tolAbs)) {
      return {
        valid: true,
        status: "correct",
        feedback: "Spot on! Correct answer.",
        displayInput: parsed.display,
      };
    }

    // Check sign flip
    if (target !== 0 && isWithinTolerance(-val, target, tolPct, tolAbs)) {
      return {
        valid: true,
        status: "close",
        feedback: "Right magnitude, wrong sign! Check polarity, direction, or phase inversion.",
        displayInput: parsed.display,
      };
    }

    // Check order-of-magnitude / unit prefix error (10^k)
    if (target !== 0 && val !== 0) {
      const ratio = Math.abs(val / target);
      const log10 = Math.log10(ratio);
      const nearestPow = Math.round(log10);
      if (
        nearestPow !== 0 &&
        Math.abs(nearestPow) <= 9 &&
        Math.abs(ratio / Math.pow(10, nearestPow) - 1) <= Math.max(tolPct / 100, 0.03)
      ) {
        const direction = nearestPow > 0 ? "too large" : "too small";
        return {
          valid: true,
          status: "close",
          feedback: `Right significant digits, but off by 10^${Math.abs(nearestPow)} (${direction}). Double-check your units${answer.unit ? ` (${answer.unit})` : ""}!`,
          displayInput: parsed.display,
        };
      }
    }

    // Check within 15% proximity
    const direction = val > target ? "too high" : "too low";
    if (target !== 0 && Math.abs((val - target) / target) <= 0.15) {
      return {
        valid: true,
        status: "close",
        feedback: `Very close — slightly ${direction}. Check rounding or intermediate terms.`,
        displayInput: parsed.display,
      };
    }

    return {
      valid: true,
      status: "wrong",
      feedback: `Not quite — your value is ${direction}.`,
      displayInput: parsed.display,
    };
  }

  if (answer.type === "mcq") {
    const choice = answer.choices.find((c) => c.id === trimmed);
    if (!choice) {
      return { valid: false, error: "Please select one of the options." };
    }
    if (choice.id === answer.correctId) {
      return {
        valid: true,
        status: "correct",
        feedback: "Correct choice!",
        displayInput: choice.id.toUpperCase(),
      };
    }
    return {
      valid: true,
      status: "wrong",
      feedback: `Option ${choice.id.toUpperCase()} is incorrect. Try eliminating another option or check a hint.`,
      displayInput: choice.id.toUpperCase(),
    };
  }

  // Short-text answer
  const normInput = normalizeText(trimmed);
  for (const acc of answer.accepted) {
    if (normInput === normalizeText(acc)) {
      return {
        valid: true,
        status: "correct",
        feedback: "Correct!",
        displayInput: trimmed,
      };
    }
  }

  // Fuzzy near-match check
  for (const acc of answer.accepted) {
    const normAcc = normalizeText(acc);
    const maxDist = normAcc.length >= 7 ? 2 : normAcc.length >= 4 ? 1 : 0;
    if (maxDist > 0 && levenshtein(normInput, normAcc, maxDist) <= maxDist) {
      return {
        valid: true,
        status: "close",
        feedback: "Very close! Double-check spelling or exact phrasing.",
        displayInput: trimmed,
      };
    }
  }

  return {
    valid: true,
    status: "wrong",
    feedback: "Not quite right. Try a hint or think about the core concept.",
    displayInput: trimmed,
  };
}
