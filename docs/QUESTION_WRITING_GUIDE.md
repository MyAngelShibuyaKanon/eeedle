# Authoring Practice Questions for EEEdle

This guide defines the authoring format, mathematical quality bar, CircuiTikZ layout standards, and validation workflow for **EEEdle** — a Wordle-inspired daily Electrical & Electronics Engineering problem-solving platform.

Whether you are a human contributor writing a new problem or running automated daily generation, every question under `content/practice/<course>/questions/` follows the exact same human-readable **`.mdx`** specification below.

---

## 0. Originality & Privacy Firewall (CRITICAL)

**EEEdle is a standalone public platform, completely separate from private notes or university lecture slides.** Every question file is checked by an automated **privacy leak-guard** (`pnpm validate`) before publishing:

1. **100% Original Problems:** If reference notes or textbooks are consulted to verify topic scope, use them **only** to determine which concepts belong to a unit, standard notation, and appropriate difficulty. **Never** copy problem statements, numbers, wording, figures, or worked examples from lecture slides, exams, or copyrighted problem sets. Invent fresh physical scenarios, fresh circuit topologies/component values, and original derivations.
2. **Forbidden References:** Never mention or include:
   - Private notes site names, domains, or internal notes routes (`/courses/...`)
   - Specific university names, departments, or institutional identifiers
   - University-specific course numbers (e.g., `EE 101`, `ECE 202`)
   - Lecture, slide, or exam citations (`Lecture 9`, `Slide 5`, `Exam 3`, `file://...`)
   - A `lesson` field in YAML frontmatter (explicitly rejected by the parser and validator)
   *(Maintainers can also place custom blocklist regex patterns in a gitignored `.leak-guard.local.json` file loaded automatically by `validate-practice.mjs`.)*
3. **Neutral Course Slugs Only:**
   - `dvc-ckt-1` — Electronic Devices and Circuits I
   - `ckt-2` — Circuits and Electronics II
   - `emag-1` — Electromagnetics I
   - `engg-stat` — Probability, Statistics, and Random Processes

### Mathematical Verification Contract
- **Never do engineering arithmetic in your head.** Before saving any `numeric` question, compute and cross-check every intermediate step and final value in Python or Node.
- Double-check units, SI prefixes (`mA`, `kΩ`, `µF`, `mH`, `V/m`), signs (phase inversion in CE/CS amplifiers, Lenz's Law polarity), and alternative approximations (e.g., exact $\beta/(\beta+1)$ vs. $g_m$ shortcut — verify both lie within `tolerancePct`, or state the exact model assumption clearly in `## Prompt`).

---

## 1. Pedagogical Standard: The "Daily Engineering Challenge"

A great EEEdle question feels like a satisfying 3-to-8 minute engineering puzzle—approachable enough to attempt immediately, deep enough to expose real misconceptions, and rewarding to read even if you miss it.

1. **Concrete Engineering Context:** Ground problems in realistic hardware values (standard resistor/capacitor ranges, realistic bias currents $0.5\text{–}5\text{ mA}$, realistic $V_T = 25\text{ mV}$, realistic radar/RF/power/sensor noise scenarios).
2. **One Crisp Final Deliverable:** Ask for a single unambiguous target value (with explicit units and sign convention if applicable), a clear multiple-choice selection, or a concise technical term. Avoid multi-part questions that cannot be checked in one input field.
3. **Meaningful Progressive Hints (1–2 hints under `## Hints`):**
   - **`### Hint 1` (Conceptual Anchor):** Point toward the governing law, equivalent model, or key transformation without giving away the algebra.
   - **`### Hint 2` (Setup / Formula):** Give the simplified formula or critical intermediate relationship that unblocks the final computation.
4. **Comprehensible, Textbook-Grade Solutions:**
   - **`## Summary`:** One concise, bolded final answer line with units and exact/rounded values.
   - **`## Solution`:** Numbered, logical derivation from first principles — show every equation, substitution, intermediate number with units, and why each step holds. Never write *"by simple algebra, we get..."* while skipping the key step.
   - **`## Pitfalls`:** Explicitly call out the #1 mistake students make (sign inversion, $2\pi$ factor, series vs. parallel $Q$, Fisher Info vs. CRLB, loading effects) and include a quick physical **sanity check** (limiting case, dimensional check, or power conservation check).

### Difficulty Calibration
| Difficulty | Target Solve Time | Characteristics |
| :--- | :--- | :--- |
| **`easy`** | 1–3 min | Direct application of one core law/formula or clean conceptual check; minimal algebra. |
| **`medium`** | 3–6 min | 2–3 chained steps (e.g., DC Q-point → small-signal parameters → loaded gain; log-likelihood → Fisher info → CRLB). |
| **`hard`** | 6–10 min | Multi-concept synthesis, non-obvious simplification, tricky boundary/loading condition, or subtle conceptual trap. |

---

## 2. File Naming & `.mdx` Question Specification

### File Path
```text
content/practice/<course>/questions/<id>.mdx
```
- **Daily question ID format:** `YYYY-MM-DD-<short-kebab-slug>.mdx` (e.g., `2026-11-23-ce-degeneration-rin.mdx`)
- **Archive / contributor question ID format:** `<unit>-<short-kebab-slug>.mdx` (omit `dailyDate` if archive-only)
- If `id` and `course` are included in frontmatter, they **must** match the filename (without `.mdx`) and parent course directory. (If omitted, the parser infers them from the path.)
- No two questions in the same course may share the same `dailyDate`.

### Core Design Rule: Zero LaTeX or MDX in YAML Frontmatter
YAML frontmatter holds **only** structured metadata and grading parameters. Every field that can contain Markdown, KaTeX, `<Plot>`, `<Callout>`, or ```` ```circuitikz ```` lives in a top-level `## ` Markdown section.

### YAML Frontmatter Schema

| Field | Required | Type / Values | Notes |
| :--- | :--- | :--- | :--- |
| `id` | Recommended | `string` | Must match filename without `.mdx` (inferred from filename if omitted) |
| `course` | Recommended | `dvc-ckt-1` \| `ckt-2` \| `emag-1` \| `engg-stat` | Must match directory name (inferred from directory if omitted) |
| `unit` | Yes | Positive integer | Unit number (e.g., `3`) |
| `dailyDate` | No | `YYYY-MM-DD` | Asia/Manila (UTC+8) date for daily challenges; omit for archive-only |
| `title` | Yes | `string` | Clear, descriptive title (do not spoil the answer!) |
| `difficulty` | Yes | `easy` \| `medium` \| `hard` | Calibrated per Section 1 |
| `tags` | Yes | `string[]` | 2–4 concise topic tags (no university course codes) |
| `maxAttempts` | Yes | Integer `1..10` | Standard: `4` for `numeric`/`short-text`, `2` for `mcq` |
| `answer` | Yes | Mapping | See Answer Types below |

#### `answer` Frontmatter Shapes
- **`numeric`** (~75% of dailies):
  ```yaml
  answer:
    type: numeric
    value: -30.65        # Canonical numerical answer in `unit`
    unit: V/V            # Displayed beside input (e.g. "V", "mA", "kΩ", "kHz", "V/V")
    tolerancePct: 1.5    # Default 2 (±2%). Use 0.5–1.5 for exact integers/clean decimals
    toleranceAbs: 0.01   # Optional absolute tolerance (helpful when value is near 0)
  ```
  - The checker automatically parses decimals, fractions (`3/4`), scientific notation (`1.5e-3`), and SI-prefix conversions (`0.0125 V` when `unit` is `mV`), and gives Wordle-style `🟨` warnings for sign flips, $10^k$ unit-prefix mistakes, and values within 15%.
  - If an integer is required (e.g., minimum sample size $n$), use `tolerancePct: 0.5`.
- **`mcq`** (~20% of dailies):
  ```yaml
  answer:
    type: mcq
    correctId: b         # Must match one of the `### <id>` headings in `## Choices`
  ```
  - Always provide 4 plausible choices (`### a` through `### d`) in `## Choices` where every distractor represents a realistic engineering misconception. Keep `maxAttempts: 2`.
  - **Do not** put `choices` in YAML frontmatter — author them under `## Choices`.
- **`short-text`** (~5% of dailies):
  ```yaml
  answer:
    type: short-text
    accepted:
      - overdamped
      - over-damped
      - over damped
    placeholder: "e.g., underdamped / critically damped / overdamped"
  ```
  - Use only for crisp, canonical 1–3 word answers and include common abbreviations/synonyms in `accepted`.

### Markdown Body Sections

Only top-level `## ` headings (outside fenced code blocks) split sections. Unknown or duplicate `## ` headings fail validation immediately. Inside `## Prompt`, `## Summary`, `## Solution`, and `## Pitfalls`, you may freely use `### ` or `#### ` subheadings if needed.

| Section Heading | Required | Maps To | Format Rules |
| :--- | :--- | :--- | :--- |
| `## Prompt` | Yes | `prompt` | Full problem statement (MDX + KaTeX + `circuitikz` + `<Plot>`) |
| `## Choices` | Only for `mcq` | `answer.choices` | One `### <id>` subsection per option (`### a`, `### b`, `### c`, `### d`). Supports full MDX/KaTeX/circuits. |
| `## Hints` | Yes | `hints[]` | One `### Hint 1`, `### Hint 2`, ... subsection per hint (any `### ` heading starts a new hint). |
| `## Summary` | Yes | `solution.summary` | Single bolded final-answer highlight line (MDX + KaTeX). |
| `## Solution` | Yes | `solution.steps` | Full numbered derivation (MDX + KaTeX + `circuitikz` + `<Plot>` + `<Callout>`). |
| `## Pitfalls` | Optional (strongly recommended) | `solution.pitfalls` | Common student traps + dimensional/limiting-case sanity check. |

---

## 3. Custom Components & 100% Feature Parity

EEEdle uses the `@quertzpage/ui` MDX engine. Every custom component works inside `## Prompt`, `## Choices`, `## Hints`, `## Summary`, `## Solution`, and `## Pitfalls` — **do NOT write `import` statements**.

See [`docs/MDX_COMPONENTS.md`](./MDX_COMPONENTS.md) for the complete prop reference. Highlights for questions:

### 3.1 CircuiTikZ Vector Schematics (```` ```circuitikz ````)
Inline CircuiTikZ schematics are fully supported for `dvc-ckt-1`, `ckt-2`, and `emag-1`:
- Write a fenced ```` ```circuitikz label="..." ```` (or ```` ```circuit ````) block directly inside `## Prompt` or `## Solution` using **normal single-backslash LaTeX**!
- Running `pnpm circuits:build` compiles every snippet via sandboxed `latex -no-shell-escape` + `dvisvgm` into `content/practice/<course>/assets/circuits/<hash>.svg` and serves theme-adaptive, zoomable vector schematics.
- **Never draw ASCII art circuits.** Use ```` ```circuitikz ```` instead.

#### Mandatory CircuiTikZ Layout, Polarity & Anti-Collision Rules (Enforced by `pnpm validate`)
1. **Explicit `[american]` environment & safe scale (`>= 0.85`):**
   - Always wrap schematics in `\begin{circuitikz}[american, scale=0.92] ... \end{circuitikz}` (keep `scale` in `0.85–1.05`; **never `< 0.80`**).
   - TikZ `scale` shrinks wire coordinates **without** shrinking LaTeX text font sizes—shrinking `scale` to squeeze a wide circuit causes severe label collisions! Widen coordinates instead.
2. **Voltage source polarity (`V` / `cV`) in `[american]` style:**
   - Drawing `to[V]` **upward** `(0,0) -> (0,3)` places `−` on top and `+` on bottom! Always add `invert` for `+` on top when drawing upward (`(0,0) to[V, v={$V_s$}, invert] (0,3)`), or draw top-to-bottom `(0,3) to[V] (0,0)`. (Only if `−` on top is genuinely intended, add `% intentional-polarity` as a TeX comment.)
3. **Horizontal voltage sources (`V` / `cV`) require `sign rotation=auto`:**
   - CircuiTikZ rotates the minus sign of a horizontal `to[V]` into a vertical bar `|` unless you add `\ctikzset{sources/symbol/sign rotation=auto}` inside `\begin{circuitikz}`!
4. **Source symbol matching (`V` vs. `sV`):**
   - Use `V` (`+`/`−`), **never** `sV` (`~`), for DC, unit-step (`u(t)`), pulse, or exponential time-domain sources. Reserve `sV` (`~`) strictly for AC sinusoidal / phasor sources.
5. **Syntax traps (braced `=` and spaceless poles):**
   - Wrap any label containing `=` or `()` in braces: `l={$R_C = 4.7\text{ k}\Omega$}`, `l={$t=0$}`.
   - Write pole specifiers with **no spaces**: `*-o`, `o-*`, `*-*`, `-o` (never `* -o`).
6. **Pin-anchored wiring (zero slanted wires or transformer overhangs):**
   - Never hardcode numeric y-coordinates to meet transistor (`Q.C`, `Q.B`, `Q.E`, `M.D`, `M.G`, `M.S`), op-amp (`op.out`, `op.+`, `op.-`), or transformer (`T.A1`, `T.A2`, `T.B1`, `T.B2`) pins.
   - Use relative offsets `++(dx, 0)` and perpendicular coordinates `(x, 0 |- T.A1)` or `(out |- 0, 0)` so every horizontal and vertical rail is dead-straight and flush with its pin.
7. **MOSFET arrow styling:**
   - Always add `\ctikzset{tripoles/mos style/arrows, tripoles/pmos style/nocircle}` on any schematic containing `nmos` or `pmos` transistors.
8. **Spacing, label sides, and current arrows:**
   - Leave at least **2.8–3.2 units** between adjacent labeled vertical branches.
   - On top-to-bottom vertical elements, `l=` puts text on the **right** and `l_=` puts text on the **left**—pick the unobstructed side so labels never cross neighboring wires, source symbols, or dashed boxes.
   - Put current arrows (`i={$I_{\text{in}}$}`) on dedicated `to[short, i={...}]` wire segments rather than crowding a resistor/inductor label.
   - Keep dashed stage/two-port enclosures padded at least `0.5–0.8` units beyond all interior labels.

### 3.2 Interactive Plots (`<Plot>`, `<Function>`, `<Point>`, `<Vector>`, `<VectorField>`, `<Tangent>`, etc.)
- Great for illustrating transfer curves, small-signal linearization, PDF/CDF shaded areas (`<Region>`), Bode responses, or vector fields in `## Prompt` or `## Solution`.
- Every `<Plot>` must specify valid `xRange` / `yRange` (and `zRange` for 3D) containing all plotted points, plus a clear `label` and `caption`.

### 3.3 Callouts (`<Callout type="...">`)
- Supported types: `theorem`, `recall`, `warning`, `tip`, `example`, `summary`, `info`, `note`.
- Use sparingly inside `## Solution` (e.g., `<Callout type="theorem">` to highlight a key theorem or approximation) — avoid wrapping the whole solution in a callout.

### 3.4 Other Available Components
- `<Tree>` (probability trees, state transitions, dependency diagrams)
- `<WaveInterference>`, `<Plot2D>`, `<Plot3D>`

---

## 4. MDX & KaTeX Syntax Rules

Because questions are native `.mdx` files, you write **normal single-backslash LaTeX** (no JSON escaping!):

1. **Inline & display math:**
   - Inline: `$\frac{V_A}{V_T}$`, `$12.5\text{ mA}$`, `$4.7\text{ k}\Omega$`.
   - Display: put `$$...$$` on its own line (`validate-practice.mjs` and the renderer automatically normalize single-line `$$...$$` blocks for `remark-math` v6).
   - Matrix / aligned line breaks use standard LaTeX `\\`.
2. **MDX Acorn Pitfalls (No Raw `<` or `{` Outside Math/Code):**
   - Never write raw `<` followed by a letter/number in prose (write `$x < 5$` instead of `x < 5`).
   - Keep curly braces `{...}` inside `$...$` math or valid JSX expressions.
3. **Strict KaTeX Compliance:**
   - `pnpm validate` compiles every field with `rehype-katex` in `strict: "error"` mode — avoid unsupported LaTeX macros and escape literal percent signs inside math as `\%` (e.g., `$0.4\%$`).
4. **YAML Frontmatter Gotchas:**
   - Quote YAML strings if they contain `: ` or start with special characters (`%`, `&`, `*`, `{`, `[`). Plain numbers, dates (`2026-11-23`), and normal titles do not need quotes.
   - Never put LaTeX or multi-line MDX in frontmatter.

---

## 5. Complete Worked `.mdx` Templates

### Template A: Numeric Question with Inline CircuiTikZ Schematic

````mdx
---
id: 2026-11-23-rc-lpf-cutoff
course: ckt-2
unit: 3
dailyDate: 2026-11-23
title: Cutoff Frequency of a First-Order RC Low-Pass Filter
difficulty: easy
tags:
  - Frequency Response
  - Low-Pass Filter
  - Bode Plots
maxAttempts: 4
answer:
  type: numeric
  value: 1
  unit: kHz
  tolerancePct: 1.5
---

## Prompt

Consider the first-order passive RC low-pass filter shown below with $R = 10\text{ k}\Omega$ and $C = 15.915\text{ nF}$:

```circuitikz label="First-Order RC Low-Pass Filter"
\begin{circuitikz}[american]
  \draw (0,0) node[ground]{} to[sV, l={$v_{\text{in}}$}] (0,2.5)
    to[R, l={$R = 10\text{ k}\Omega$}] (3.5,2.5) coordinate (out)
    to[C, l={$C = 15.915\text{ nF}$}] (3.5,0) node[ground]{};
  \draw (out) to[short, -o] (4.8,2.5) node[right]{$v_{\text{out}}$};
\end{circuitikz}
```

Compute the **$-3\text{ dB}$ corner frequency** $f_c$ in **kilohertz ($\text{kHz}$)**.

## Hints

### Hint 1
In the $s$-domain, the voltage divider gives $H(s) = \dfrac{1}{1 + sRC}$. The $-3\text{ dB}$ corner occurs when $|H(j\omega_c)| = 1/\sqrt{2}$.

### Hint 2
Solve $\omega_c = \dfrac{1}{RC}$ first, then divide by $2\pi$ to convert from $\text{rad/s}$ to $\text{Hz}$.

## Summary

$f_c = \mathbf{1.0\text{ kHz}}$ ($\omega_c \approx 6283\text{ rad/s}$)

## Solution

1. **Derive the transfer function in the $s$-domain:**
   $$H(s) = \frac{V_{\text{out}}(s)}{V_{\text{in}}(s)} = \frac{1/(sC)}{R + 1/(sC)} = \frac{1}{1 + sRC}$$

2. **Find the $-3\text{ dB}$ angular cutoff frequency $\omega_c$:**
   Setting $|H(j\omega_c)| = \frac{1}{\sqrt{1 + (\omega_c RC)^2}} = \frac{1}{\sqrt{2}}$ gives $\omega_c RC = 1$:
   $$\omega_c = \frac{1}{RC} = \frac{1}{(10\times 10^3\,\Omega)(15.915\times 10^{-9}\text{ F})} \approx 6283.38\text{ rad/s}$$

3. **Convert to cyclic frequency $f_c$:**
   $$f_c = \frac{\omega_c}{2\pi} = \frac{6283.38}{2\pi} \approx 1000.0\text{ Hz} = 1.0\text{ kHz}$$

## Pitfalls

Watch the factor of $2\pi$: reporting $\omega_c = 6.283\text{ krad/s}$ instead of $f_c = 1.0\text{ kHz}$ is a classic Bode-plot error. Beyond $f_c$, magnitude rolls off at $-20\text{ dB/decade}$.
````

---

### Template B: Conceptual MCQ Question

```mdx
---
id: 2026-11-23-bias-variance-mse
course: engg-stat
unit: 3
dailyDate: 2026-11-23
title: Bias–Variance Decomposition of Mean Square Error
difficulty: medium
tags:
  - Point Estimation
  - Bias and Variance
  - MSE
maxAttempts: 2
answer:
  type: mcq
  correctId: b
---

## Prompt

Which statement about an estimator $\hat{\Theta}$ of an unknown parameter $\theta$ is **always true**?

## Choices

### a
Every unbiased estimator has lower MSE than any biased estimator.

### b
Mean Square Error satisfies $\operatorname{MSE}(\hat{\Theta}) = \operatorname{Var}(\hat{\Theta}) + \bigl(\operatorname{Bias}(\hat{\Theta})\bigr)^2$.

### c
A biased estimator for finite $n$ can never be consistent as $n \to \infty$.

### d
Dividing sample squared deviations by $n$ yields an unbiased variance estimator.

## Hints

### Hint 1
Expand $E[(\hat{\Theta} - \theta)^2]$ by adding and subtracting $E[\hat{\Theta}]$ inside the parentheses.

## Summary

**Option B** — $\operatorname{MSE}(\hat{\Theta}) = \operatorname{Var}(\hat{\Theta}) + \bigl(\operatorname{Bias}(\hat{\Theta})\bigr)^2$.

## Solution

1. **Expand the definition of MSE around $\mu_{\hat{\Theta}} = E[\hat{\Theta}]$:**
   $$\operatorname{MSE}(\hat{\Theta}) = E\bigl[((\hat{\Theta} - \mu_{\hat{\Theta}}) + (\mu_{\hat{\Theta}} - \theta))^2\bigr]$$
   Because $E[\hat{\Theta} - \mu_{\hat{\Theta}}] = 0$, the cross term vanishes, leaving $\operatorname{Var}(\hat{\Theta}) + (\operatorname{Bias}(\hat{\Theta}))^2$.

2. **Eliminate the distractors:**
   - **A:** Biased shrinkage estimators can achieve lower MSE when variance drops more than squared bias rises.
   - **C:** Many MLEs (e.g., $\hat{\sigma}^2_{\text{MLE}}$) are biased for finite $n$ yet consistent as $n \to \infty$.
   - **D:** Dividing by $n$ underestimates $\sigma^2$ by $\frac{n-1}{n}$; Bessel's correction ($n-1$) removes the bias.

## Pitfalls

Unbiasedness is a finite-$n$ property of expectation, whereas consistency is an asymptotic property as $n \to \infty$.
```

---

### Template C: Short-Text Question

```mdx
---
id: 3-parallel-rlc-damping-regime
course: ckt-2
unit: 3
title: Natural Damping Regime of a Parallel RLC Network
difficulty: easy
tags:
  - Parallel RLC
  - Damping Regime
  - Natural Response
maxAttempts: 4
answer:
  type: short-text
  accepted:
    - overdamped
    - over-damped
    - over damped
  placeholder: "e.g., underdamped / critically damped / overdamped"
---

## Prompt

A source-free parallel $RLC$ circuit has $R = 40\,\Omega$, $L = 100\text{ mH}$, and $C = 10\,\mu\text{F}$.

Classify the **natural damping regime** of this circuit (`underdamped`, `critically damped`, or `overdamped`).

## Hints

### Hint 1
For a **parallel** $RLC$ circuit, compare $\alpha = \dfrac{1}{2RC}$ against $\omega_0 = \dfrac{1}{\sqrt{LC}}$.

## Summary

**Overdamped** ($\alpha = 1250\text{ s}^{-1} \gt \omega_0 = 1000\text{ rad/s}$)

## Solution

1. **Compute the Neper frequency $\alpha$ and natural frequency $\omega_0$:**
   $$\alpha = \frac{1}{2RC} = \frac{1}{2(40\,\Omega)(10\times 10^{-6}\text{ F})} = 1250\text{ s}^{-1}$$
   $$\omega_0 = \frac{1}{\sqrt{LC}} = \frac{1}{\sqrt{(0.10\text{ H})(10\times 10^{-6}\text{ F})}} = 1000\text{ rad/s}$$
2. **Compare $\alpha$ and $\omega_0$:**
   Since $\alpha \gt \omega_0$, the natural poles $s_{1,2} = -500, -2000\text{ s}^{-1}$ are real and distinct, so the response is **overdamped**.

## Pitfalls

Don't mix up the series formula $\alpha = R/(2L)$ with the parallel formula $\alpha = 1/(2RC)$ — in a parallel $RLC$ circuit, *smaller* $R$ increases damping.
```

---

## 6. Validation, Visual Audit & Publishing Workflow

After authoring or editing any `.mdx` question file under `content/practice/<course>/questions/`:

1. **Missed-day check (for scheduled daily generation runs):**
   - Compute today's `YYYY-MM-DD` date in `Asia/Manila` (UTC+8).
   - For each active course in `content/practice/_generator-config.json`, scan `content/practice/<course>/questions/*.mdx` (or `questions/_manifest.json`) and check for **all missing dates** from the course's latest `dailyDate + 1 day` through today—backfill every missed day sequentially.
2. **Compile all inline CircuiTikZ schematics:**
   ```bash
   pnpm circuits:build
   ```
3. **Visually inspect every newly created or edited schematic PNG (MANDATORY):**
   - Compiled SVGs use `currentColor` and `var(--background-color, #fff)` for theme adaptation, which `rsvg-convert` renders blank unless substituted first. Convert each new/modified SVG to a crisp white-background PNG and inspect the image directly:
     ```bash
     python3 -c '
     import sys, subprocess
     svg = open(sys.argv[1]).read().replace("currentColor", "#111111").replace("var(--background-color, #fff)", "#ffffff")
     subprocess.run(["rsvg-convert", "-b", "white", "-z", "2.5", "-o", sys.argv[2]], input=svg.encode(), check=True)
     ' content/practice/<course>/assets/circuits/<hash>.svg /tmp/inspect-circuit.png
     ```
   - Verify **zero** overlapping labels/wires, **correct `+`/`−` polarity** on every source, **horizontal minus signs** (no `|`), **dead-straight pin-anchored rails**, and **clean clipping margins**. Fix and re-inspect before proceeding.
4. **Validate schema, MDX/KaTeX compilation, CircuiTikZ static lint + SVG presence, and privacy leak-guard:**
   ```bash
   pnpm validate
   ```
5. **Preview locally on EEEdle (`http://localhost:4322`):**
   ```bash
   pnpm dev
   ```
6. **Sync to Cloudflare R2 (maintainers only):**
   ```bash
   pnpm sync -- --prune
   ```
   *(Automatically compiles circuits, runs `validate-practice.mjs`, regenerates `questions/_manifest.json`, builds OG cards, excludes `_generator-config.json`, uploads changed `.mdx` / asset files, and prunes replaced/orphaned files from R2.)*
