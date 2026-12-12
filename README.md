# EEEdle

## WARNING: This is absolute vibecoded slop, no EEEI student is realistically gonna be maintaining this

(I did ensure that the process on making questions and stuff be human readable and writable and the design itself is not completely vibecoded, made it Ikuyo Kita coloured myself lmao)

(The custom components like circuits, plots are though because i am absolutely not gonna be able to write nor maintain those sonion)

A Wordle-inspired daily Electrical & Electronics Engineering practice platform built with **Astro**, **Preact**, **Tailwind CSS**, **Cloudflare Workers + R2**, and [`@quertzpage/ui`](./packages/ui).

Each active course publishes a daily problem with instant numeric/MCQ/short-text checking, SI-prefix unit conversion, progressive hints, inline CircuiTikZ schematics, interactive 2D/3D plots, and step-by-step KaTeX derivations.

## Architecture

- **Frontend / SSR (`src/`):** Astro 7 running on Cloudflare Workers (`@astrojs/cloudflare`). Progress and streaks live in browser `localStorage`.
- **Shared UI (`packages/ui`):** `@quertzpage/ui` Git submodule providing the hardened MDX + KaTeX engine, safe math parser, `<Plot>`, `<Circuit>`, `<Callout>`, `<Tree>`, and `<WaveInterference>`.
- **Private-by-Default R2 Storage:** In production, SSR reads manifests and `.mdx` question files directly via the Cloudflare `eeedle_content` R2 binding, and serves static media (compiled circuit SVGs and OG cards) strictly read-only through `/media/[...key]` with edge caching (`caches.default`), `ETag`/`304`, and SVG sandbox CSP. Public `*.r2.dev` access can remain completely disabled.
- **Content Pipeline (`scripts/`):**
  - `pnpm circuits:build` — compiles inline ```` ```circuitikz ```` blocks into theme-aware SVGs using sandboxed `latex -no-shell-escape` + `dvisvgm`.
  - `pnpm validate` — validates `.mdx` question schemas, MDX/KaTeX compilation, CircuiTikZ static lint rules, compiled SVG presence, and privacy leak-guard patterns.
  - `pnpm og:build` — renders 1200×630 OG preview cards via `rsvg-convert` inside an isolated temporary directory.
  - `pnpm sync` — compiles circuits, validates questions, builds manifests & OG cards, and syncs changes to the `eeedle` R2 bucket via Wrangler.

## Local Development

Clone **with submodules** so `packages/ui` is initialized:

```bash
git clone --recursive https://github.com/MyAngelShibuyaKanon/eeedle.git
cd eeedle
pnpm install
pnpm dev
```

This starts:

- Astro dev server at `http://localhost:4322`
- Loopback-only local content server (`content/practice/`) at `http://127.0.0.1:4001`

### Prerequisites for Content Authoring

- **Node.js** `>= 22.12.0` and **pnpm**
- Optional (only needed when compiling new CircuiTikZ schematics or OG cards): `texlive` (`latex` + `circuitikz` + `dvisvgm`) and `librsvg` (`rsvg-convert`)

## Commands

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run Astro dev server + local content server |
| `pnpm build` | Build production Cloudflare Worker bundle |
| `pnpm deploy` | Build and deploy Worker via Wrangler |
| `pnpm validate` | Validate all `.mdx` questions, MDX/KaTeX, CircuiTikZ lint, and leak-guard |
| `pnpm circuits:build` | Compile inline CircuiTikZ schematics to SVGs |
| `pnpm og:build` | Generate OG preview PNG cards locally |
| `pnpm sync` | Validate, build manifests/OG cards, and upload to Cloudflare R2 (`--dry-run`, `--prune`, `--force`) |

## Deploying to Cloudflare Workers + R2

1. Create an R2 bucket named `eeedle` (keep public `r2.dev` access **disabled**).
2. Authenticate Wrangler (`pnpm exec wrangler login`) and upload practice content:

   ```bash
   pnpm sync -- --prune
   ```

3. Deploy the Worker:

   ```bash
   pnpm deploy
   ```

4. *(Optional)* When attaching a custom domain later, set `"workers_dev": false` in [wrangler.jsonc](./wrangler.jsonc) so traffic flows exclusively through your Cloudflare zone's WAF and rate-limiting rules.

## Contributing & Documentation

Contributions (new practice problems, solution fixes, schematic improvements, and platform bug fixes) are welcome!

- [CONTRIBUTING.md](./CONTRIBUTING.md) — Contributor setup, step-by-step problem authoring workflow, and PR checklist
- [docs/QUESTION_WRITING_GUIDE.md](./docs/QUESTION_WRITING_GUIDE.md) — Complete `.mdx` question specification, CircuiTikZ standards, and worked templates
- [docs/MDX_COMPONENTS.md](./docs/MDX_COMPONENTS.md) — Custom interactive MDX component reference

## License

Licensed under the [GNU General Public License v3.0 or later](./LICENSE) (`GPL-3.0-or-later`).
