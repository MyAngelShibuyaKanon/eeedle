# Custom MDX Components Documentation

This page documents all custom interactive components available for authoring MDX course notes in this project.

All these components are automatically registered and loaded via the shared [`MdxContent`](../packages/ui/src/mdx/MdxContent.tsx) component registry in `@quertzpage/ui`. You can use them directly in any EEEdle question JSON **without** adding explicit import statements.

---

## Table of Contents
1. [Callout](#1-callout)
2. [Plot (Unified Interactive 2D & 3D Component)](#2-plot-unified-interactive-2d--3d-component)
   - [Container Props](#container-props)
   - [Child Layer Components](#child-layer-components)
   - [Supported Color Palette](#supported-color-palette)
   - [Practical Examples (Calculus, Linear Algebra, Physics)](#practical-examples)
3. [Tree (Dependency & Chain-Rule Graph)](#3-tree)
4. [WaveInterference (Wave Mechanics)](#4-waveinterference)
5. [Circuit (CircuiTikZ Vector Schematics)](#5-circuit)
   - [Authoring Workflow](#authoring-workflow)
   - [Props & Options](#props--options)
   - [Example Usage](#circuit-mdx-example)
6. [Legacy Wrappers (Plot2D / Plot3D)](#6-legacy-wrappers-plot2d--plot3d)
7. [Critical MDX & Acorn Compilation Rules](#7-critical-mdx--acorn-compilation-rules)

---

## 1. Callout

The `<Callout>` component is used to highlight core definitions, theorems, recalls, warnings, worked examples, and summaries. It renders with a colored left accent border, soft background tint, and an uppercase badge.

### Props
| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `type` | `"tip" \| "theorem" \| "recall" \| "warning" \| "example" \| "summary" \| "info" \| "note"` | `"tip"` | Style and badge configuration for the callout. If omitted or invalid, defaults to `"tip"`. |
| `children` | `React.ReactNode` | *None* | Rich content (markdown text, LaTeX formulas, bullet lists, or tables) rendered inside. |

### Configuration Types & Color Styling

| Type | Badge Label | Border & Background Styling | Best Used For |
| :--- | :--- | :--- | :--- |
| **`tip`** | **TIP** | Emerald green (`border-emerald-600 bg-emerald-500/10`) | Engineering insights, problem-solving shortcuts, heuristics |
| **`theorem`** | **THEOREM** | Rose / Secondary (`border-secondary bg-rose-500/10`) | Formal mathematical theorems, laws, and governing equations |
| **`recall`** | **RECALL** | Sky blue (`border-sky-600 bg-sky-500/10`) | Prior prerequisite knowledge, background review, proofs |
| **`warning`** | **WARNING** | Amber / Orange (`border-amber-600 bg-amber-500/10`) | Common student pitfalls, sign errors, boundary edge cases |
| **`example`** | **EXAMPLE** | Indigo (`border-indigo-600 bg-indigo-500/10`) | Step-by-step worked engineering problems and exam scenarios |
| **`summary`** | **SUMMARY** | Violet (`border-violet-600 bg-violet-500/10`) | Topic wraps, formula cheat-sheets, and key takeaway lists |
| **`info`** | **INFO** | Cyan (`border-cyan-600 bg-cyan-500/10`) | Historical context, real-world industry background |
| **`note`** | **NOTE** | Slate gray (`border-slate-600 bg-slate-500/10`) | General remarks, notation conventions, pedagogical notes |

### MDX Usage Example

```mdx
<Callout type="theorem">
  **Gauss's Law in Integral Form:**
  The total outward electric flux through any closed surface $S$ equals the net free charge enclosed:
  $$\oint_S \vec{D} \cdot d\vec{S} = Q_{\text{encl}} = \iiint_V \rho_v \, dV$$
</Callout>

<Callout type="warning">
  **Sign Convention Pitfall:**
  Electric potential difference is defined as:
  $$V_{BA} = V_B - V_A = -\int_A^B \vec{E} \cdot d\vec{l}$$
  The negative sign is vital: moving against the electric field requires positive external work!
</Callout>

<Callout type="example">
  **Worked Problem: Point Charge Potential**
  Calculate the potential at $P(3, 4, 0)$ due to a $5\text{ nC}$ charge at the origin.
  
  **Step 1:** Distance $r = \sqrt{3^2 + 4^2} = 5\text{ m}$.
  
  **Step 2:** Evaluate $V = \frac{q}{4\pi\epsilon_0 r} = \frac{5 \times 10^{-9}}{4\pi(8.854 \times 10^{-12})(5)} \approx 8.99\text{ V}$.
</Callout>
```

---

## 2. Plot (Unified Interactive 2D & 3D Component)

The `<Plot>` component is a high-performance, composable visualization canvas. It renders 2D graphics via HTML5 Canvas and 3D scenes via WebGL (Three.js). It accepts modular child layer components to draw functions, vectors, geometric shapes, and physics fields.

### Container Props

| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `mode` | `"2d" \| "3d"` | *Required* | Renders either 2D HTML5 Canvas or 3D WebGL Three.js scene. |
| `label` | `string` | `""` | Title label displayed on the top overlay bar of the canvas. |
| `caption` | `string` | `""` | Detailed caption paragraph rendered below the controls explaining the graphic. |
| `xRange` | `[number, number]` | `[-3, 3]` | Domain bounds along the X-axis `[xMin, xMax]`. |
| `yRange` | `[number, number]` | `[-3, 3]` | Domain bounds along the Y-axis `[yMin, yMax]`. |
| `zRange` | `[number, number]` | `[-2, 2]` | Range bounds along the Z-axis (3D mode only) `[zMin, zMax]`. |
| `resolution` | `number` | `40` | Grid sampling density for 3D surfaces and 2D vector fields. |
| `targetPoint` | `[number, number]` | `[0, 0]` | Focal center coordinates for zoom scaling and tangent rotations. |
| `clipAxis` | `"none" \| "x" \| "y"` | `"none"` | Surface clipping plane mode (3D mode only). |

---

### Child Layer Components

All layer components must be declared directly inside `<Plot>...</Plot>`.

#### A. Curves & Functions
- **`<Function fn="..." color="..." width={2} dashed={false} />`**
  - Evaluates mathematical expressions using JavaScript syntax (e.g. `fn="Math.sin(x)"` in 2D or `fn="x*x + y*y"` in 3D).
  - Props: `fn` (string, required), `color` (string), `width` (number), `dashed` (boolean).
  - *Note:* `<Function>` does **not** accept `strokeDasharray` or `label`. Use `dashed={true}` for dashed curves, and use `<Point label="..." />` or `<Label text="..." at={[x, y]} />` to annotate curves.
- **`<Parametric x="..." y="..." z="..." tRange={[0, 6.28]} steps={100} color="..." />`**
  - Evaluates space curves parameterized by variable `t`.
  - Props: `x`, `y` (string, required), `z` (string, optional for 3D), `tRange` (array `[tMin, tMax]`), `steps` (number), `color`, `width`, `dashed`.
- **`<Polar fn="..." tRange={[0, 6.28]} color="..." />`**
  - Plots polar functions $r = f(\theta)$ where variable `t` represents angle $\theta$.
  - Props: `fn` (string, required), `tRange` (array), `color`, `width`, `dashed`.

#### E. Mathematical Function Formulation & Edge-Case Rules
Because users can interactively pan and zoom `<Plot>` canvases beyond the initial `xRange`, always write `<Function>` expressions that remain well-behaved across the entire real line:
1. **Guard Causal / Transient Exponentials at $x \lt 0$:**
   An unguarded decaying exponential `Math.exp(-a * x)` explodes to $+\infty$ for $x \lt 0$. Always clamp pre-switching values ($t \lt 0$) using a ternary guard:
   - Good: `fn="x < 0 ? 1 : Math.exp(-x)"` or `fn="x < 0 ? 0 : Math.exp(-0.12 * x) - Math.cos(x)"`
2. **Use Three-Branch Ternaries for Piecewise Pulse Responses:**
   Never write a two-branch ternary like `x >= 0 && x <= 4 ? f1(x) : f2(x)` where `f2(x)` is evaluated when `x < 0`. Explicitly guard `x < 0` first:
   - Good: `fn="x < 0 ? 0 : (x <= 4 ? 24 * (1 - Math.exp(-x / 2)) : 20.75 * Math.exp(-(x - 4) / 2))"`
3. **Safe Modulo Wrapping for Periodic Waveforms:**
   In JavaScript, `x % T` returns **negative** values when `x < 0` (e.g., `-0.5 % 1 === -0.5`), which causes `Math.exp(-k * (x % T))` to blow up for negative `x`. Always wrap modulo expressions as `(((x % T) + T) % T)` or guard `x < 0`:
   - Good: `fn="Math.exp(-10 * (((x % 1) + 1) % 1)) * ((((Math.floor(x) % 2) + 2) % 2) === 0 ? 1 : -1)"`
4. **Phase-Align Peak Rectifier / Envelope Decay to the Signal Peak:**
   For a half-wave peak rectifier driven by $\sin(x)$, capacitor discharge begins at the positive peak $x = \pi/2 \approx 1.570796$ (at amplitude $1.0$), **not** at $x = 0$:
   - Good: `fn="x < 0 ? 0 : (x < 1.570796 ? Math.sin(x) : Math.max(Math.sin(x), Math.exp(-(((x - 1.570796) % 6.283185) / 18))))"`

#### B. Geometric Primitives
- **`<Point at={[x, y]} color="..." size={6} label="..." />`**
  - Renders a prominent coordinate point with an optional text label.
  - Props: `at` (number array `[x, y]` or `[x, y, z]`), `color` (string), `size` (number), `label` (string).
- **`<Line from={[x1, y1]} to={[x2, y2]} color="..." width={2} dashed={false} label="..." />`**
  - Draws a straight line segment between two points.
  - Props: `from`, `to` (number arrays), `color`, `width`, `dashed`, `label`.
- **`<Ray origin={[x, y]} direction={[dx, dy]} length={10} color="..." />`**
  - Draws a directed infinite or truncated ray.
  - Props: `origin`, `direction` (number arrays), `length` (number), `color`, `width`, `dashed`.
- **`<Vector from={[x1, y1]} to={[x2, y2]} color="..." label="..." />`**
  - Draws an arrow vector from initial point to terminal point with a label.
  - Props: `from`, `to` (number arrays), `color`, `label`.
- **`<Plane normal={[a, b, c]} d={0} color="..." opacity={0.2} />`**
  - Renders a semi-transparent 3D plane obeying $ax + by + cz = d$ (3D mode only).
  - Props: `normal` (array `[a, b, c]`), `d` (number), `color`, `opacity`.
- **`<Circle center={[x, y]} radius={r} color="..." filled={false} opacity={0.3} dashed={false} width={2} />`**
  - Draws a 2D circle or disk.
  - Props: `center` (array `[x, y]`), `radius` (number), `color`, `filled` (boolean), `opacity` (number), `dashed` (boolean), `width` (number).
- **`<Polygon points={[[x1,y1], [x2,y2], ...]} color="..." filled={true} opacity={0.15} width={2} />`**
  - Draws a closed polygon with optional interior shading.
  - Props: `points` (array of coordinate pairs `[[x, y], ...]`), `color`, `filled` (boolean), `opacity` (number), `width` (number).

#### C. Physics & Vector Fields
- **`<Charges list={[{x, y, z, q}]} showField={true} gridSize={6} scale={1.2} />`**
  - Specifically designed for electromagnetics: plots point charges ($+q$ in red, $-q$ in blue) and dynamically calculates and renders their electrostatic vector field lines.
  - Props: `list` (array of charge objects `{ x, y, z, q }`), `showField` (boolean), `gridSize` (number), `scale` (number).
- **`<VectorField fn={["Fx", "Fy"]} gridSize={8} scale={0.8} color="..." />`**
  - Renders a 2D or 3D grid of directional vector arrows for arbitrary field functions.
  - Props: `fn` (array of strings, e.g. `["-y", "x"]` for 2D, or `["x", "y", "z"]` for 3D), `gridSize`, `scale`, `color`.
- **`<Region fn="x*x + y*y < 4" color="..." opacity={0.15} />`**
  - Shades a 2D area that satisfies a logical boolean inequality condition (2D mode only).
  - Props: `fn` (string, e.g. `"y >= 0 && x*x + y*y <= 9"`), `color`, `opacity`.
- **`<Asymptote x={val} y={val} color="..." width={1.5} />`**
  - Draws vertical ($x = \text{const}$) or horizontal ($y = \text{const}$) dashed asymptote reference lines.
  - Props: `x` (number) or `y` (number), `color`, `width`.
- **`<Label text="..." at={[x, y]} color="..." offset={[dx, dy]} />`**
  - Renders text annotations at arbitrary spatial coordinates.
  - Props: `text` (string), `at` (number array), `color`, `offset`.

#### D. Calculus Layers
- **`<Tangent fn="..." at={x0} color="..." width={2} />`**
  - Automatically differentiates 1D function `fn` and plots the tangent line at $x = x_0$ (2D mode only).
- **`<TangentPlane fn="..." at={[x0, y0]} color="..." opacity={0.3} />`**
  - Automatically calculates partial derivatives $\frac{\partial f}{\partial x}$ and $\frac{\partial f}{\partial y}$ and plots the tangent plane at $(x_0, y_0)$ (3D mode only).

---

### Supported Color Palette

The plot renderers support modern Tailwind-inspired semantic colors:
- `"emerald"` (Green — excellent for electric fields, resultant vectors, and safe regions)
- `"sky"` (Light Blue — ideal for negative charges, potential contours, and dielectric media)
- `"violet"` (Purple — great for mathematical curves, surfaces, and complex paths)
- `"orange"` (Orange — used for positive charges, source fields, and tangent lines)
- `"rose"` (Red/Pink — perfect for closed contours, critical boundaries, and warning markers)
- `"amber"` (Yellow/Gold — ideal for conductors, energy bands, and highlights)
- `"cyan"` (Cyan/Teal — used for Gaussian surfaces and flux volumes)
- `"indigo"` (Deep Blue — used for secondary vectors and reference geometry)
- `"slate"` / `"gray"` (Neutral — axis baselines, ground planes, and boundaries)
- `"white"` (Highlight points and coordinate targets)

---

### Practical Examples

#### 1. Electric Dipole with Field Calculation (Physics / Electromagnetics)
```mdx
<Plot mode="3d" label="3D Electric Dipole Field" xRange={[-2.5, 2.5]} yRange={[-2.5, 2.5]} zRange={[-2, 2]}>
  <Charges
    list={[
      { x: -0.8, y: 0, z: 0, q: 1.0 },
      { x: 0.8, y: 0, z: 0, q: -1.0 }
    ]}
    showField={true}
    gridSize={6}
    scale={1.2}
  />
</Plot>
```

#### 2. Method of Images Across Grounded Conducting Plane
```mdx
<Plot
  mode="2d"
  label="Method of Images for Line Charge and Ground Plane"
  xRange={[0, 9]}
  yRange={[-3, 5]}
  caption="Grounded plane at x = 4 (slate) reflecting line charge +ρL at (6, 3) (orange) into image −ρL at (2, 3) (sky)."
>
  <Region fn="x <= 4" color="amber" opacity={0.08} />
  <Line from={[4, -3]} to={[4, 5]} color="slate" width={2.5} label="Ground Plane (x = 4, V = 0)" />
  <Point at={[6, 3]} color="orange" size={8} label="+ρL (6, 3)" />
  <Point at={[2, 3]} color="sky" size={8} label="−ρL (2, 3) [Image]" />
  <Point at={[7, -1]} color="white" size={7} label="P(7, −1)" />
  <Line from={[6, 3]} to={[7, -1]} color="orange" dashed={true} label="ρ₁" />
  <Line from={[2, 3]} to={[7, -1]} color="sky" dashed={true} label="ρ₂" />
  <Vector from={[7, -1]} to={[6.4, -2.2]} color="emerald" label="EP" />
</Plot>
```

#### 3. Vector Addition in Linear Algebra (2D)
```mdx
<Plot mode="2d" label="Vector Addition: u + v" xRange={[-1, 5]} yRange={[-1, 5]}>
  <Vector from={[0, 0]} to={[3, 1]} color="violet" label="u" />
  <Vector from={[0, 0]} to={[1, 3]} color="sky" label="v" />
  <Vector from={[0, 0]} to={[4, 4]} color="emerald" label="u+v" />
  <Line from={[3, 1]} to={[4, 4]} color="sky" dashed={true} />
  <Line from={[1, 3]} to={[4, 4]} color="violet" dashed={true} />
  <Polygon points={[[0,0], [3,1], [4,4], [1,3]]} color="emerald" filled={true} opacity={0.06} />
</Plot>
```

---

## 3. Tree

The `<Tree>` component displays directed acyclic dependency trees using SVG graphics. It is particularly valuable for multivariable chain rule diagrams and hierarchical process modeling. Hovering over any node dynamically highlights all connected predecessor and successor paths.

### Props
| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `rows` | `string[][]` | *Required* | Array of rows from top to bottom. Each inner array lists string labels for that level. |
| `edges` | `[string, string, string][]` | *Required* | Array of directed edges: `[fromNode, toNode, edgeLabel]`. |
| `formula` | `string` | `undefined` | Monospace formula string rendered in a highlight box beneath the tree. |
| `caption` | `string` | `undefined` | Explanatory caption text displayed at the bottom. |

### Disambiguating Repeating Node Names
When intermediate variables appear on multiple branches (e.g., $s$ and $t$ under both $x$ and $y$), disambiguate them in `edges` using `"label:rowIndex:colIndex"` (0-indexed).

### MDX Example
```mdx
<Tree
  rows={[
    ["z"],
    ["x", "y"],
    ["s", "t", "s", "t"]
  ]}
  edges={[
    ["z", "x", "∂z/∂x"],
    ["z", "y", "∂z/∂y"],
    ["x", "s:2:0", "∂x/∂s"],
    ["x", "t:2:1", "∂x/∂t"],
    ["y", "s:2:2", "∂y/∂s"],
    ["y", "t:2:3", "∂y/∂t"]
  ]}
  formula="∂z/∂s = (∂z/∂x)(∂x/∂s) + (∂z/∂y)(∂y/∂s)"
  caption="Tree diagram for multivariable chain rule where z = f(x, y) and x, y depend on independent parameters s, t."
/>
```

---

## 4. WaveInterference

The `<WaveInterference>` component provides an interactive demonstration of wave superposition. It renders Wave 1, Wave 2, and the combined resultant wave with interactive controls for amplitudes ($A_1, A_2$) and relative phase shift ($\phi$).

### Props
| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `amplitude1` | `number` | `1` | Initial amplitude of Wave 1. |
| `amplitude2` | `number` | `1` | Initial amplitude of Wave 2. |
| `phaseShift` | `number` | `0` | Phase shift $\phi$ in radians. |
| `label` | `string` | `""` | Chart title header. |

### MDX Example
```mdx
<WaveInterference
  amplitude1={1.5}
  amplitude2={1.0}
  phaseShift={3.14159}
  label="Destructive Wave Superposition (π Phase Shift)"
/>
```

---

## 5. Inline Circuit (CircuiTikZ)

The `<Circuit>` integration allows writing high-fidelity, theme-aware **CircuiTikZ** schematics directly **inline** within your MDX notes using fenced code blocks (` ```circuitikz ` or ` ```circuit `). They are rendered as responsive vector graphics with interactive zoom, fullscreen modal inspection, SVG download, and LaTeX source view.

### Authoring Workflow

Write your CircuiTikZ code directly in the `.mdx` file inside a fenced ` ```circuitikz ` block:

````mdx
```circuitikz label="Figure 3.2: Inverting Amplifier" caption="Closed-loop inverting amplifier with feedback resistor $R_2$."
\begin{circuitikz}[american]
  \draw
    (0, 0) node[op amp] (opamp) {}
    (opamp.-) -- ++(-0.5, 0) coordinate (in_neg)
    to[R, l_=$R_1$, o-*] ++(-2, 0) node[left] {$v_i$}
    (in_neg) -- ++(0, 1.5) coordinate (fb_up)
    to[R, l=$R_2$] (fb_up -| opamp.out)
    -- (opamp.out)
    to[short, *-o] ++(1, 0) node[right] {$v_o$}
    (opamp.+) -- ++(-0.5, 0) node[ground] {};
\end{circuitikz}
```
````

You can write either:
- Full `\begin{circuitikz} ... \end{circuitikz}` with your preferred options (e.g. `[american]`, `[european]`).
- Raw `\draw ...` commands (automatically wrapped in standard `\begin{circuitikz}[american]`).

### Build & Watch Commands

While authoring notes, run the circuit watch compiler:
```bash
pnpm run circuits:watch      # Watches all .mdx files and compiles schematics live on save
pnpm run circuits:build      # One-off compilation of all modified schematics
```

The compiler uses `latex` and `dvisvgm --no-fonts` to produce vector SVGs in `assets/circuits/<hash>.svg`. It is fully cached and only compiles changed schematics.

When running `pnpm run sync`, circuits are compiled automatically before deployment.

### Fenced Block Metadata Attributes

Metadata options are placed after `circuitikz` on the fence line:

| Attribute | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `label` | `string` | `""` | Figure badge and title displayed in the top status bar (e.g. `label="Figure 3.1"`). |
| `caption` | `string` | `""` | Detailed pedagogical caption rendered beneath the schematic. |
| `scale` | `number` | `1.0` | Initial visual scaling multiplier (`scale=1.2`). |
| `zoomable` | `boolean` | `true` | Set `zoomable=false` to disable zoom controls. |

### Component Props (for `<Circuit />` JSX usage)

You can also use `<Circuit hash="..." />` or `<Circuit src="..." />` directly as a JSX tag if needed:

| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `hash` | `string` | *Optional* | Deterministic hash identifying the schematic SVG in `assets/circuits/<hash>.svg`. |
| `src` | `string` | *Optional* | Direct relative or absolute URL to an external SVG asset. |
| `code` | `string` | *Optional* | Raw CircuiTikZ source string (enables the interactive `"TeX"` source viewer/copy drawer in the UI). |
| `label` | `string` | `""` | Figure badge/title. |
| `caption` | `string` | `""` | Explanatory caption text. |
| `scale` | `number` | `1.0` | Initial zoom scale. |
| `zoomable` | `boolean` | `true` | Enables interactive zoom buttons and reset. |

### CircuiTikZ Syntax, Orientation & Layout Guidelines

Follow these rules to avoid LaTeX compilation errors and visual layout defects:

1. **Brace Labels Containing `=` or `()` & Use Spaceless Pole Specifiers:**
   - Inside TikZ option brackets `[...]`, an unbraced `=` is parsed as a key-value delimiter and crashes `latex` with `! Extra }, or forgotten $.`.
   - **Always wrap labels with `=` or parentheses in `{...}` braces:**
     - Crash ❌: `to[closing switch, l=$t=0$]` or `to[opening switch, l=$S_1\ (t=0)$]`
     - Clean ✅: `to[closing switch, l={$t=0$}]` or `to[opening switch, l={$S_1\ (t=0)$}]`
   - **Never put spaces in pole specifiers:** write `*-o`, `o-*`, `*-*`, `-o` (never `* -o`, which crashes PGF with `Unknown arrow tip kind`).

2. **Voltage Source Polarity, Horizontal Minus Signs & `V` vs. `sV`:**
   - **Upward `[american]` `to[V]` / `to[cV]` polarity:** Drawing `(0,0) to[V] (0,3)` upward places `−` on top and `+` on bottom! Always add `invert` (`(0,0) to[V, v={$V_s$}, invert] (0,3)`) or draw top-to-bottom `(0,3) to[V] (0,0)` for `+` on top.
   - **Horizontal `to[V]` / `to[cV]` minus sign:** CircuiTikZ rotates `−` into a vertical bar `|` on horizontal voltage sources unless `\ctikzset{sources/symbol/sign rotation=auto}` is placed inside `\begin{circuitikz}`.
   - **DC/Step vs. AC sources:** Use `V` (`+`/`−`), **never** `sV` (`~`), for DC, unit-step (`u(t)`), pulse, or exponential time-domain sources. Reserve `sV` strictly for AC sinusoidal / phasor sources.

3. **Spacing, Scale, Pin Anchoring & Label Placement (`l=` vs `l_=`) to Prevent Collisions:**
   - **Never shrink `scale` below `0.85` to fix crowding:** TikZ `scale` shrinks wire coordinates *without* shrinking text font sizes, making overlaps worse! Keep `scale` in `0.85–1.05` and widen coordinates instead (leave at least `2.8–3.2` units between adjacent labeled vertical branches).
   - On horizontal branches drawn left-to-right, `l=$R$` places the label **above** the component and `l_=$R$` places it **below**.
   - On vertical branches drawn top-to-bottom, `l=$R$` places the label on the **right** and `l_=$R$` places it on the **left**. Use `l_=$R$` when a parallel branch or node label sits to the right.
   - Put current arrows (`i={$I_{\text{in}}$}`) on dedicated `to[short, i={...}]` wire segments rather than crowding `R`/`L` labels.
   - **Pin-anchored rails (no hardcoded pin coordinates):** Wire to transistor (`Q.C`, `M.D`), op-amp (`opamp.out`), and transformer (`T.A1`, `T.B2`) pins using relative `++(dx, 0)` or perpendicular `(x, 0 |- T.A1)` coordinates so wires are dead-straight with zero stubs or overhangs.

4. **Component Orientations & Styling:**
   - **MOSFET arrows:** Always add `\ctikzset{tripoles/mos style/arrows, tripoles/pmos style/nocircle}` on MOSFET schematics so source/drain arrows are unambiguous.
   - **Vertical NPN BJT (`node[npn]`):** Collector at top (`Q.C`), Base on left (`Q.B`), Emitter at bottom (`Q.E`).
   - **Horizontal Series-Pass NPN BJT (`node[npn, rotate=90]`):** Collector on left (`Q.C`), Emitter on right (`Q.E`), Base pointing **down** (`Q.B`). Do **not** use `rotate=-90, yscale=-1` (which points the base upward through the transistor body).
   - **Op-Amp Input Polarity (`node[op amp]`):** By default, the inverting input `opamp.-` is on **top** and `opamp.+` is on **bottom**. To put `+` on top (e.g., for non-inverting buffers or series linear regulators), use `node[op amp, yscale=-1]` and reference `(opamp.+)` for the top input and `(opamp.-)` for the bottom input.
   - **Shunt Zener References (`zDo`) & Freewheeling Flyback Diodes (`D*`):** Always draw reverse-biased shunt diodes **from bottom (ground) to top (cathode node)** so the cathode bar points upward toward the positive rail:
     - Clean ✅: `(x, 0) to[zDo, l=$V_Z$, *-*] (x, 2.5)`

5. **Never Draw Duplicate Wire Paths Across Components:**
   - Do **not** draw `(a) -- (b)` and also `(a) to[R] (b)` between the same coordinates—the plain `--` draws a solid short-circuit line directly through the component body.

### Canonical CircuiTikZ Examples

#### Switched Second-Order RLC Circuit
````mdx
```circuitikz label="Figure 1.1: Switched Series RLC Circuit" caption="Series RLC circuit with a switch closing at $t=0$."
\begin{circuitikz}[american]
  \draw
    (0, 0) to[V, v=$V_s$, invert] (0, 2.8)
    to[closing switch, l={$t=0$}] (2.2, 2.8)
    to[R, l=$R$] (4.4, 2.8)
    to[L, l=$L$, i>^=$i(t)$] (6.8, 2.8)
    to[C, l=$C$, v=$v_C(t)$] (6.8, 0)
    -- (0, 0)
    (0, 0) node[ground] {};
\end{circuitikz}
```
````

#### BJT Inverter with Speed-Up Capacitor
````mdx
```circuitikz label="Figure 2.1: RTL BJT Inverter with Speed-Up Capacitor" caption="Parallel speed-up capacitor $C_1$ across base resistor $R_B$ for rapid charge extraction."
\begin{circuitikz}[american]
  \draw
    (0, 0) coordinate (in) node[left] {$v_I$}
    (in) -- (0.8, 0) coordinate (b_left)
    (b_left) -- ++(0, 0.7) to[C, l=$C_1$] ++(2.2, 0) -- (3.0, 0)
    (b_left) -- ++(0, -0.7) to[R, l_=$R_B$] ++(2.2, 0) -- (3.0, 0)
    (3.0, 0) coordinate (b_right)
    (4.2, 0) node[npn] (Q) {}
    (b_right) to[short, *-] (Q.B)
    (Q.E) -- (4.2, -1.5) node[ground] {}
    (4.2, 3.0) node[vcc] {$V_{CC}$}
    to[R, l=$R_C$] (Q.C)
    (Q.C) to[short, *-o] ++(1.4, 0) node[right] {$v_O$};
\end{circuitikz}
```
````

#### Synchronous Buck DC-DC Converter
````mdx
```circuitikz label="Figure 6.2: Buck Step-Down Converter" caption="Chopper switch $S_1$, freewheeling diode $D_1$, and second-order $LC$ low-pass output filter."
\begin{circuitikz}[american]
  \draw
    (0, 0) to[V, v=$V_{\text{in}}$, invert] (0, 2.8)
    to[closing switch, l=$S_1$] (2.5, 2.8) coordinate (sw)
    (2.5, 0) to[D*, l=$D_1$, *-*] (sw)
    (sw) to[L, l=$L$, i>^=$i_L(t)$] (5.5, 2.8) coordinate (vout)
    to[C, l_=$C$, *-*] (5.5, 0)
    (vout) -- (7.5, 2.8)
    to[R, l=$R_{\text{load}}$] (7.5, 0)
    (vout) to[short, *-o] (8.5, 2.8) node[right] {$V_{\text{out}}$}
    (0, 0) -- (7.5, 0)
    (2.5, 0) node[ground] {};
\end{circuitikz}
```
````

---

## 6. Legacy Wrappers (Plot2D / Plot3D)

The original monolithic `<Plot2D>` and `<Plot3D>` components remain available as backward-compatible wrappers for older lessons. For all new notes, prefer the unified composable `<Plot>` component described in Section 2.

```mdx
<Plot2D
  fn="Math.cos(x)"
  label="f(x) = cos(x)"
  xMin={-4}
  xMax={4}
  point={[0, 1]}
  showTangent={true}
  caption="Cosine wave with tangent at (0, 1)."
/>
```

---

## 7. Critical MDX & Acorn Compilation Rules

To ensure MDX files compile without syntax or runtime crashes in `@mdx-js/mdx` and Preact:

1. **Self-Closing Tags:** All leaf components (`Point`, `Line`, `Vector`, `Circle`, `Polygon`, `Region`, `Asymptote`, `Label`, `Function`, `Polar`, `Parametric`) **must be self-closed** with `/>`.
2. **Prop Value Delimiters:**
   - Numerical values, booleans, and arrays **must** be enclosed in curly braces `{}`: e.g., `xRange={[-3, 3]}`, `radius={1.5}`, `dashed={true}`, `opacity={0.2}`.
   - String literals use double quotes: e.g., `color="emerald"`, `mode="2d"`.
3. **Escape Inequalities in Math ($<$ and $>$):**
   - **Never** write raw `<`, `>`, `<=`, or `>=` inside LaTeX formulas or markdown text. The MDX parser interprets `<` as the start of an HTML/JSX tag and will crash with an Acorn syntax error.
   - **Always write:** `\lt` ($<$), `\gt` ($>$), `\le` ($\le$), and `\ge` ($\ge$).
4. **Escape Absolute Value / Magnitude Bars in Tables:**
   - In Markdown tables, the pipe character `|` is the cell delimiter. Writing `|x|` breaks table formatting and causes fatal Acorn parse errors.
   - **Always write:** `\lvert x \rvert`, `\left\lvert x \right\rvert`, or `\| x \|`.
5. **No `\begin{aligned}` with `&=` Inside `<Callout>`:**
   - The ampersand `&` inside JSX callout children triggers XML entity parsing errors. Use multiple separate `$$...$$` blocks or standard display math without `&=`.
6. **No Raw ASCII Code Blocks for Diagrams:**
   - Avoid creating text/ASCII diagrams inside ` ``` `. Instead, use ` ```circuitikz ` for circuit schematics or the composable `<Plot>` component with `<Line>`, `<Vector>`, `<Circle>`, and `<Polygon>`.
7. **JavaScript Math Syntax & Domain Guards in Plot Strings:**
   - Formula strings passed to `<Function>`, `<Parametric>`, and `<Polar>` are evaluated in JavaScript. Use the standard `Math` library: `Math.sin(x)`, `Math.cos(x)`, `Math.sqrt(x)`, `Math.exp(x)`, `Math.abs(x)`, `Math.PI`.
   - Always guard causal exponentials (`x < 0 ? 0 : ...`) so panning to $x \lt 0$ does not cause `Math.exp(-a * x)` to blow up, use 3-branch ternaries for finite pulses (`x < 0 ? 0 : (x <= tp ? f1(x) : f2(x))`), and use positive modulo `(((x % T) + T) % T)` for periodic waveforms.
8. **Supported `<Function>` Props Only:**
   - `<Function>` only accepts `fn`, `color`, `width`, and `dashed={true}`. Do **not** pass `strokeDasharray` or `label` to `<Function />`.
9. **Brace `=` Inside CircuiTikZ Labels:**
   - In ` ```circuitikz ` blocks, any label containing `=` or parentheses must be wrapped in `{...}` braces (e.g., `l={$t=0$}`) so TikZ does not parse `=` as an option key.
