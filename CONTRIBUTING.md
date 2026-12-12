# Contributing to EEEdle

Thank you for helping grow **EEEdle**! Contributions of all kinds are welcome — from brand-new engineering practice problems and clearer step-by-step solutions to schematic fixes, accessibility improvements, and bug fixes.

All contributions to this repository are licensed under the [GNU General Public License v3.0 or later](./LICENSE) (`GPL-3.0-or-later`).

---

## Ways to Contribute

1. **Write a new practice problem** (`.mdx`) for any active course (`dvc-ckt-1`, `ckt-2`, `emag-1`, `engg-stat`).
2. **Fix or improve an existing problem** — catch math typos, clarify derivation steps, tighten tolerances, add alternative `short-text` synonyms, or improve CircuiTikZ schematics.
3. **Improve the platform** — bug fixes, UI/UX enhancements, or answer-checker improvements in `src/` (shared MDX/plot components live in the [`@quertzpage/ui`](https://github.com/MyAngelShibuyaKanon/quertzpage-ui) submodule).

---

## Local Setup

Clone the repository **with submodules** so `packages/ui` is initialized:

```bash
git clone --recursive https://github.com/MyAngelShibuyaKanon/eeedle.git
cd eeedle
pnpm install
pnpm dev
```

This runs:
- **EEEdle web app:** `http://localhost:4322`
- **Local content server (`content/practice/`):** `http://127.0.0.1:4001`

> **Prerequisites:** Node.js `>= 22.12.0` and `pnpm`.
> If you add or edit ```` ```circuitikz ```` schematics, you also need TeX Live (`latex`, `circuitikz`, `dvisvgm`) installed locally to compile SVGs. Problems without new schematics only need Node.js + pnpm.

---

## Contributing a Practice Problem (Step by Step)

Every question is a single human-readable **`.mdx`** file (YAML frontmatter + Markdown sections with native single-backslash LaTeX).

### 1. Pick a course & filename

Place your new file under `content/practice/<course>/questions/`:

| Course Slug | Subject |
| :--- | :--- |
| `dvc-ckt-1` | Electronic Devices and Circuits I |
| `ckt-2` | Circuits and Electronics II |
| `emag-1` | Electromagnetics I |
| `engg-stat` | Probability, Statistics, and Random Processes |

- **Archive / practice problem (recommended for PRs):** `<unit>-<short-kebab-slug>.mdx` (e.g., `3-bjt-cascode-rout.mdx`) — omit `dailyDate` so it won't conflict with scheduled daily problems, or let a maintainer assign a `dailyDate`.
- **Daily problem:** `YYYY-MM-DD-<short-kebab-slug>.mdx` with a unique `dailyDate: YYYY-MM-DD` (no two questions in the same course may share a `dailyDate`).
- Keep `id` matching the filename without `.mdx` (or omit `id` and `course` in frontmatter — they default to the filename and course directory).

### 2. Author the `.mdx` file

Use the standard structure below (see [`docs/QUESTION_WRITING_GUIDE.md`](./docs/QUESTION_WRITING_GUIDE.md) for full rules, pedagogy tips, MCQ & short-text templates, and CircuiTikZ guidelines):

````mdx
---
id: 3-rc-lpf-cutoff
course: ckt-2
unit: 3
title: Cutoff Frequency of a First-Order RC Low-Pass Filter
difficulty: easy
tags:
  - Frequency Response
  - Low-Pass Filter
maxAttempts: 4
answer:
  type: numeric
  value: 1
  unit: kHz
  tolerancePct: 1.5
---

## Prompt

Consider a first-order passive RC low-pass filter with $R = 10\text{ k}\Omega$ and $C = 15.915\text{ nF}$.

Compute the **$-3\text{ dB}$ corner frequency** $f_c$ in **$\text{kHz}$**.

## Hints

### Hint 1
In the $s$-domain, $H(s) = \dfrac{1}{1 + sRC}$. Find the frequency where $|H(j\omega_c)| = 1/\sqrt{2}$.

### Hint 2
Solve $\omega_c = \dfrac{1}{RC}$ in $\text{rad/s}$, then divide by $2\pi$ to convert to $\text{Hz}$.

## Summary

$f_c = \mathbf{1.0\text{ kHz}}$ ($\omega_c \approx 6283\text{ rad/s}$)

## Solution

1. **Derive the transfer function:**
   $$H(s) = \frac{1}{1 + sRC}$$
2. **Compute $\omega_c$ and convert to $f_c$:**
   $$\omega_c = \frac{1}{(10\times 10^3\,\Omega)(15.915\times 10^{-9}\text{ F})} \approx 6283.38\text{ rad/s}$$
   $$f_c = \frac{\omega_c}{2\pi} \approx 1000.0\text{ Hz} = 1.0\text{ kHz}$$

## Pitfalls

Watch the factor of $2\pi$: reporting angular frequency $\omega_c = 6.283\text{ krad/s}$ instead of cyclic frequency $f_c = 1.0\text{ kHz}$ is the #1 mistake.
````

**Format rules at a glance:**
- **No LaTeX/MDX in YAML frontmatter** — keep math, prose, plots, and schematics inside Markdown sections.
- **Allowed `##` sections:** `## Prompt` (required), `## Choices` (required for `mcq` only, using `### a`, `### b`, ...), `## Hints` (using `### Hint 1`, `### Hint 2`, ...), `## Summary` (required), `## Solution` (required), `## Pitfalls` (optional).
- **Math & MDX:** Write normal single-backslash LaTeX (`\frac`, `\Omega`, `\%`). Never leave a raw `<` followed by a letter/digit outside math/code (use `$x < 5$`).

### 3. Originality & Academic Integrity (Required)

EEEdle is a public, open educational resource:
- **100% original problems only.** Do not copy homework problems, exam questions, lecture slides, or copyrighted textbook exercises verbatim.
- **No institutional identifiers.** Do not reference specific universities, instructors, university course codes, or lecture/slide numbers (`Lecture 4`, `Slide 12`, etc.). An automated **privacy leak-guard** runs during `pnpm validate`.

### 4. Compile circuits, validate, and preview locally

```bash
# 1. If you added or edited any ```circuitikz blocks:
pnpm circuits:build

# 2. Validate schema, strict MDX/KaTeX, CircuiTikZ lint + SVGs, and leak-guard:
pnpm validate

# 3. Preview live in your browser at http://localhost:4322:
pnpm dev
```

*(If you added a new question and want it to appear on the course index page locally, also verify you can open `http://localhost:4322/<course>/<id>` directly, or let a maintainer regenerate `_manifest.json` and OG cards during sync.)*

---

## Pull Request Checklist

Before opening a PR, please verify:

- [ ] Every numerical value and intermediate step has been independently verified with a script/calculator.
- [ ] The problem is 100% original and contains no lecture/slide/institution references.
- [ ] If you added or modified any ```` ```circuitikz ```` schematic, you ran `pnpm circuits:build` and visually checked the rendered schematic in `pnpm dev` (no overlapping labels, correct source polarities, straight wires).
- [ ] `pnpm validate` passes with **0 errors**.
- [ ] For code changes in `src/`, `pnpm build` completes cleanly.

---

## Further Reading

- [docs/QUESTION_WRITING_GUIDE.md](./docs/QUESTION_WRITING_GUIDE.md) — Complete schema, pedagogy guide, CircuiTikZ rules, and full templates (`numeric`, `mcq`, `short-text`)
- [docs/MDX_COMPONENTS.md](./docs/MDX_COMPONENTS.md) — Reference for `<Plot>`, `<Callout>`, `<Tree>`, `<WaveInterference>`, and other interactive components
