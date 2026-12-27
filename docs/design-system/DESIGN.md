---
name: "MoniBot Design System (v2.1 — shadcn/ui v4 + Hybrid Motion)"
description: "Unified v2.1 design system for MoniBot built on shadcn/ui v4 (shadcn@4.24.1) with hybrid motion (selective @animate-ui/cli v2.5+ + native CSS @starting-style, 60fps ref audio meters, and View Transitions), cool OKLCH indigo tokens, CVD-validated 2×2 chart-1..4/series-1..4 palette, sidebar-* & popover-* contract, shadcn/typeset, Element Compound call shell, calm voice-agent states, and GOV.UK/Typeform accessible Likert forms."
---

# Design System: MoniBot (v2.1 · `shadcn/ui v4` + Hybrid Motion)

## 1. Visual Theme & Atmosphere

MoniBot is an intelligent voice tutoring platform and experimental research workbench for *Fundamentos de Programação* (pt-BR). Version **2.1** anchors Layer 1 (tokens) and Layer 2 (UI primitives) firmly on **`shadcn/ui v4` (`shadcn@4.24.1`, React 19, Tailwind CSS v4 `@theme inline`)** enhanced by a **Hybrid Motion architecture** (**selective `@animate-ui/cli` v2.5+** for interactive chrome/overlays + **native CSS `@starting-style`, `requestAnimationFrame` DOM refs, and View Transitions** for real-time streaming/WebRTC/evaluation), while layering domain UX patterns from Geist × Linear, Element Compound, Langfuse/NotebookLM/ElevenLabs, and GOV.UK/Typeform across **three contextual density modes**:

- **Cool Technical Precision (Laboratory & Analytics):** Built on `shadcn/ui v4` semantic anatomy customized with MoniBot's cool blue-slate OKLCH neutrals (hue `250–260`), crisp `1px` structural hairlines (`ring-1` / `border`), flat shadow-free surfaces, and **`Geist` + `Geist Mono`**. Saturated color is reserved strictly for MoniBot's indigo brand action (`#325ac2` L / `#6a94f4` D), live voice states, and the four CVD-validated experimental cell swatches (`RAG × Avatar`).
- **Low-Glare Telepresence (Tutoring Room):** An immersive `100dvh` workspace whose embedded Element Call shell aligns natively to `.cpd-theme-dark` (`#101317`) and `.cpd-theme-light` (`#ffffff`), paired with calm voice-agent state indicators, `.typeset-chat` streaming transcript ergonomics, and compact inline RAG source cards.
- **Zero-Bias Research Clarity (Post-Session Evaluation):** A quiet single-column (`max-w-2xl`) reading lane composed from `Field` + `RadioGroup` with `>=44×44px` hit targets, dual-ring high-contrast keyboard focus (`#ffdd00` / `#0b0c0c`), and explicit Portuguese Likert anchors (`Discordo totalmente` → `Concordo totalmente`) so SUS and TAM measurements remain unbiased by form friction.

Both **Light Mode** (`#fbfcfd` canvas, `#ffffff` cards) and **Dark Mode** (`#0c1016` canvas, `#14181f` cards) have full token parity via `.dark` class and `:root:not(.light)` inside `@media (prefers-color-scheme: dark)`.

---

## 2. Color Palette & Roles (`shadcn/ui v4` Semantic Contract)

### Primary Foundation (Cool OKLCH Hue 250–260)
- **Canvas Mist (`#fbfcfd` / `oklch(0.99 0.002 250)`) | Obsidian Void (`#0c1016` / `oklch(0.17 0.015 260)`)**: Root page background (`--background`).
- **Pure Surface (`#ffffff` / `oklch(1 0 0)`) | Elevated Slate (`#14181f` / `oklch(0.21 0.015 260)`)**: Cards, tables, and elevated containers (`--card`).
- **Floating Sheet (`#ffffff` L · `#14181f` D)**: Menus, dropdowns, tooltips, `AlertDialog`, and popovers (`--popover`, `--popover-foreground`).
- **Muted Wash (`#eff2f5` / `oklch(0.96 0.005 250)`) | Charcoal Well (`#20242b` / `oklch(0.26 0.015 260)`)**: Agent transcript bubbles, code wells, `Kbd` caps, skeletons, and tracks (`--muted`).
- **Hairline Border (`#dde2e6` L · `#292e36` D)**: Canonical `1px` structural divider (`--border`).
- **Control Rim (`#d0d5db` L · `#2e333b` D)**: Form control borders (`--input`).

### Accent, Brand & Sidebar Tokens
- **MoniBot Indigo (`#325ac2` / `oklch(0.50 0.17 265)` L · `#6a94f4` / `oklch(0.68 0.15 265)` D)**: Primary CTAs, active tabs, links, student transcript bubble, and default focus ring (`--primary`, `--ring`). Brand mark SVG uses `#3b5bdb`.
- **Indigo Wash (`#e1ebff` L · `#212d47` D)**: Subtle hover and selected row/option fill (`--accent`) paired with `#1a2b56` L / `#dbe5f9` D (`--accent-foreground`).
- **Sidebar Shell (`--sidebar-*`)**: Cool tinted rail (`#f5f7fa` L · `#11151c` D), `--sidebar-foreground` (`#11161f` L · `#eceff2` D), `--sidebar-primary` (`var(--primary)`), `--sidebar-primary-foreground` (`var(--primary-foreground)`), `--sidebar-accent` (`var(--accent)`), `--sidebar-accent-foreground` (`var(--accent-foreground)`), `--sidebar-border` (`var(--border)`), `--sidebar-ring` (`var(--ring)`).
- **High-Contrast Focus Duo (`#ffdd00` + `#0b0c0c`)**: Dual-ring keyboard focus indicator reserved for the calm accessible evaluation flow (`--focus-high-contrast`).

### Typography & Text Hierarchy
- **Deep Slate Ink (`#11161f` L · `#eceff2` D)**: Primary text (`--foreground`, `17.65:1` L / `16.52:1` D).
- **Muted Slate (`#5d646f` L · `#999fa8` D)**: Secondary labels, hints, axis ticks, timestamps (`--muted-foreground`, `5.81:1` L / `7.15:1` D).

### Functional States, `chart-1..5` (2×2 CVD-Validated), Voice Agent & Call Shell
- **Semantic Statuses**: Destructive `#df2225` L / `#f14d4c` D (`--destructive`); Success graphic `#009956` L / `#47b777` D (`--success`) with WCAG AA text ink `#006630` L / `#76d699` D (`--success-ink`, `7.14:1` L); Warning graphic `#e49e22` L / `#f2af48` D (`--warning`) with WCAG AA text ink `#8e4a00` L / `#f6c46d` D (`--warning-ink`, `6.71:1` L).
- **Data Visualization (`chart-1..5` + `--series-1..4` aliases — PRESERVED CVD-validated 2×2 palette; swatches/bars only, never text on white)**:
  - `--chart-1` / `--series-1` (**`RAG + Avatar`**): `#2a78d6` (L) / `#3987e5` (D)
  - `--chart-2` / `--series-2` (**`RAG + Só áudio`**): `#eb6834` (L) / `#d95926` (D)
  - `--chart-3` / `--series-3` (**`Sem RAG + Avatar`**): `#1baf7a` (L) / `#199e70` (D)
  - `--chart-4` / `--series-4` (**`Sem RAG + Só áudio`**): `#eda100` (L) / `#c98500` (D)
  - `--chart-5` (auxiliary 5th slot): `var(--primary)` (`#325ac2` L / `#6a94f4` D)
- **Calm Voice-Agent States (`>= 7.29:1` WCAG AA)**:
  - `idle` (`Aguardando`): `#eceff2` / `#3e434b` (L) · `#21242a` / `#c9ced4` (D)
  - `listening` (`Ouvindo`): `#deecff` / `#1a469d` (L) · `#172641` / `#91b7fe` (D)
  - `searching_rag` (`Consultando o material`): `#daf6e9` / `#005333` (L) · `#072e20` / `#69d6aa` (D)
  - `thinking` (`Pensando`): `#e8e8ff` / `#433c80` (L) · `#242240` / `#b7b5fc` (D)
  - `speaking` (`Falando`): `#d2f0ff` / `#004d85` (L) · `#052a3e` / `#75c8fc` (D)
- **Element Call Shell Alignment**: `--call-surface` (`#ffffff` L / `#101317` D), `--call-tile` (`#f0f2f5` L / `#1d1f24` D), `--call-control` (`#ffffff` L / `#26282d` D), `--call-border` (`#bdc4cc` L / `#3c3f44` D).
- **RAG Cosine Similarity Tiers & Diff**: High `>= 0.45` (`#e6f5f0` / `#084c3b` L · `#102a22` / `#6ee7b7` D), Moderate `0.35–0.44` (`#fef6e6` / `#613800` L · `#2a2110` / `#fcd34d` D), Low `< 0.35` (`#feeceb` / `#7a160e` L · `#2c1414` / `#fca5a5` D). Diff highlight `#fbff7a` / `#212121` (L) · `#4d4b0f` / `#fef9c3` (D) reserved strictly for Playground `Diff`.

```yaml
colors:
  primary: "#325ac2"
  on-primary: "#fcfcfc"
  chart-1: "#2a78d6"
  chart-2: "#eb6834"
  chart-3: "#1baf7a"
  chart-4: "#eda100"
  chart-5: "#325ac2"
  focus-high-contrast: "#ffdd00"
  light:
    background: "#fbfcfd"
    on-background: "#11161f"
    card: "#ffffff"
    on-card: "#11161f"
    popover: "#ffffff"
    on-popover: "#11161f"
    muted: "#eff2f5"
    on-muted: "#5d646f"
    border: "#dde2e6"
    input: "#d0d5db"
    ring: "#325ac2"
    primary: "#325ac2"
    on-primary: "#fcfcfc"
    secondary: "#ebeff5"
    on-secondary: "#1c222b"
    accent: "#e1ebff"
    on-accent: "#1a2b56"
    success: "#009956"
    success-ink: "#006630"
    warning: "#e49e22"
    warning-ink: "#8e4a00"
    destructive: "#df2225"
    sidebar: "#f5f7fa"
    on-sidebar: "#11161f"
    call-surface: "#ffffff"
    call-tile: "#f0f2f5"
    call-border: "#bdc4cc"
  dark:
    background: "#0c1016"
    on-background: "#eceff2"
    card: "#14181f"
    on-card: "#eceff2"
    popover: "#14181f"
    on-popover: "#eceff2"
    muted: "#20242b"
    on-muted: "#999fa8"
    border: "#292e36"
    input: "#2e333b"
    ring: "#6a94f4"
    primary: "#6a94f4"
    on-primary: "#070b14"
    secondary: "#22272e"
    on-secondary: "#eceff2"
    accent: "#212d47"
    on-accent: "#dbe5f9"
    success: "#47b777"
    warning: "#f2af48"
    destructive: "#f14d4c"
    sidebar: "#11151c"
    on-sidebar: "#eceff2"
    call-surface: "#101317"
    call-tile: "#1d1f24"
    call-border: "#3c3f44"
```

---

## 3. Typography Rules & `shadcn/typeset`

Icons: lucide

- **Geist Sans** (`next/font/google`, `--font-geist-sans`): Geometric grotesque for all UI chrome, headings, tutoring transcripts, and questionnaire statements. Tight negative tracking on headings (`-0.02em` to `-0.03em`); crisp legibility down to `13px` in dense laboratory rows.
- **Geist Mono** (`next/font/google`, `--font-geist-mono`): Matrix room IDs, RAG code excerpts, cosine scores, latency metrics (`ms`), `Kbd` shortcut caps, token counts, and numeric inputs.
- **Mandatory `tabular-nums`**: All latency KPIs, table metrics, dates, timestamps, chunk counts, similarity scores, and Likert scale points (`1–5`) enforce `font-variant-numeric: tabular-nums` to eliminate layout jitter.
- **`shadcn/typeset` Prose & Streaming Contract**: Adopt `typeset.css` (zero-specificity `@layer components` with `:where()`, `margin-block-start` unidirectional flow, no `:last-child`/`:has()`/`:empty` in layout rules so streaming tokens never shift preceding nodes):
  - **`.typeset-chat`** (`--typeset-leading: 1.6; --typeset-flow: 1em`): Live MoniBot transcript & RAG Playground LLM answers (pair with `not-typeset` around embedded `RagSourceCard` / code blocks).
  - **`.typeset-doc`** (`--typeset-size: 15px; --typeset-leading: 1.75; --typeset-flow: 1.5em`): Knowledge base markdown previews and study guides, wrapping wide tables/code in `.typeset-scroll`.

```yaml
typography:
  h1:
    fontFamily: "Geist"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.45px
  h2:
    fontFamily: "Geist"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  h3:
    fontFamily: "Geist"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  kpi-lg:
    fontFamily: "Geist"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.3px
    fontFeature: "tnum"
  body-lg:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Geist"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.05px
  code-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
    fontFeature: "tnum"
```

---

## 4. Component Stylings (`shadcn/ui v4` CLI-First & Domain Composites)

> **Mandatory 2-Step CLI Pipeline (`shadcn` CLI + Selective `@animate-ui/cli` v2.5+):**
> 1. **Install/update primitives exclusively via official `shadcn` CLI:** Never hand-author or copy primitives into `apps/web/src/components/ui/`. Run `bunx shadcn@latest add <component> -c apps/web` (using the style in `apps/web/components.json` — `radix-nova` in the app, React 19 zero-`forwardRef`, semantic `data-slot`). Audit first with `info --json -c apps/web`, `search @shadcn -q`, `view`, `docs`, `--dry-run`, and `--diff`.
> 2. **Apply selective motion via `@animate-ui/cli` (NEVER `animate all`):** Enhance only interactive controls and overlays using `@animate-ui/react` + `motion` (supports both `radix-ui` and `@base-ui/react` automatically via `apps/web/components.json`):
>    `bunx --cwd apps/web @animate-ui/cli@latest animate toggle-group tabs collapsible alert-dialog dialog sheet popover dropdown-menu tooltip select switch progress`
>    Always inspect with `--dry-run` first and **re-run after any `shadcn add --overwrite`**. Optionally swap the laboratory shell provider to `@animate-ui/react/primitives/sidebar` for gliding active highlights and single-curve rail collapse.

### Motion Tokens & Reduced-Motion Contract (`:root` & `@theme inline`)
- **Duration Tokens**: `--duration-instant: 100ms`, `--duration-fast: 150ms`, `--duration-normal: 220ms`, `--duration-slow: 320ms`.
- **Easing Curves**: `--ease-out-ui: cubic-bezier(0.22, 1, 0.36, 1)` (entrances, popovers, sliding pills), `--ease-in-out-ui: cubic-bezier(0.65, 0, 0.35, 1)` (layout/rail collapse, switches).
- **Case-by-Case `prefers-reduced-motion`**: Never apply a global `* { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }` reset (which breaks color/focus transitions and `motion`'s native reduced-motion cross-fade). Gate spatial movement (`translate`, `active:scale-[0.98]`, `@starting-style` `translate`, voice bar `scale`) behind `@media (prefers-reduced-motion: no-preference)` and disable View Transitions (`::view-transition-group(*)`, `::view-transition-old(*)`, `::view-transition-new(*) { animation: none !important; }`) inside `@media (prefers-reduced-motion: reduce)`.

### Radius Scale (`--radius: 0.625rem` / `10px` base, `base-nova` derived)
- `rounded-sm` (`6px`): `Kbd`, compact badges, checkboxes
- `rounded-md` (`8px`): sidebar items, dense table controls
- `rounded-lg` (`10px`): `Button`, `Input`, `Textarea`, `Select`
- `rounded-xl` (`14px`): `Card`, `AlertDialog`, `Popover`, code wells
- `rounded-full` (`9999px`): `AgentStatePill`, `ConditionBadge` swatch dot

### Core v4 Primitives (Installed via `shadcn` CLI)
- **Buttons & Groups (`button`, `button-group`, `toggle-group`)**: `base-nova` `h-8` (`32px`, `default`) to `h-10` (`40px`, `lg` / student CTAs), `rounded-lg`, `focus-visible:ring-3 focus-visible:ring-ring/50`. `ToggleGroup` replaces raw `<fieldset>` stat toggles in `/dashboard/analytics`.
- **Forms & Feedback (`field`, `radio-group`, `input-group`, `alert-dialog`, `sonner`, `empty`, `spinner`, `kbd`)**: `AlertDialog` replaces `window.confirm`; `Field` + `RadioGroup` powers accessible Likert items; `Sonner` handles non-blocking toasts; `Empty` + `Spinner` standardize zero/loading states; `Kbd` displays shortcuts (`Ctrl K`, `B`).
- **Cards, Data & Shell (`card`, `table`, `chart`, `sidebar`, `breadcrumb`, `collapsible`, `scroll-area`, `item`)**: `Card` uses `ring-1 ring-foreground/10` hairline framing with `@container/card-header`; `Chart` wraps Recharts injecting `--chart-1..5`; `Sidebar` uses `16rem` desktop / `18rem` mobile sheet / `3rem` icon rail (`Cmd/Ctrl + B`); `Collapsible` keeps `CreateSessionForm` compact above `SessionsTable`.

### 4 Domain Composite Components (`src/components/domain/*` — Composed over CLI Primitives)
- **`AgentStatePill`**: Composes `Badge` (`rounded-full`) + Lucide icon + `Spinner`/waveform for `Aguardando`, `Ouvindo`, `Consultando o material`, `Pensando`, `Falando`. `role="status"` + `aria-live="polite"`; animations stop under `prefers-reduced-motion`.
- **`RagSourceCard`**: Composes `Card`/`Item` + `Badge` + `ScrollArea` + `Button` (copy) for both `SidePanel` (`compact`, 2 decimals) and `RagPlayground` (`detailed`, 3 decimals + section metadata). Features `[1]` index chip, cosine similarity tier (`● Alta` / `◐ Média` / `▲ Baixa`), and Geist Mono code well.
- **`ConditionBadge`**: Researcher-only composite over `Badge` mapping `(ragEnabled, avatarEnabled)` to the four CVD-validated `--chart-1..4` (`--series-1..4`) `8px` swatch dots with high-contrast `--foreground` labels (`RAG + Avatar`, `RAG + Só áudio`, `Sem RAG + Avatar`, `Sem RAG + Só áudio`). Never shown to students.
- **`AccessibleLikertRow`**: Composes `Field` (`data-slot="field-set"`) + `RadioGroup` (`>=44×44px` hit targets, `tabular-nums`, explicit `Discordo totalmente` → `Concordo totalmente` anchors). Horizontal 5-col layout on `>=640px`, stacked `48px` full-label rows below `640px`. Invalid state applies `5px` left `--destructive` border; focus uses `#ffdd00`/`#0b0c0c` dual ring. Never auto-advances.

```yaml
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "9999px"
```

---

## 5. Layout Principles

All layouts share a `4px / 8px` spacing baseline across **three contextual density modes**, each with an explicit **motion & pace budget**:

1. **Densa / Laboratório (`max-w-7xl px-4 lg:px-6 py-6`)** — `/dashboard/sessions`, `/dashboard/knowledge`, `/dashboard/analytics`: `Sidebar` + `Breadcrumb` shell (`16rem` rail, collapsible to `3rem`), compact `36px–40px` `Table` rows, flush `1px`-bordered KPI cards (`sm:grid-cols-2 xl:grid-cols-4`), `Collapsible` session form, and side-by-side `Sem RAG` vs `Com RAG` Playground (`lg:grid-cols-2`). **Motion budget:** wrap `/dashboard/*` in `<AnimateUIProvider tempo={0.8}>` for crisp `100–160ms` feedback and gliding `ToggleGroup`/`Tabs`/`Sidebar` active highlights; enforce **zero load stagger** on tables and KPI grids; ensure any hover-revealed row actions remain visible on `:focus-within` and `@media (hover: none)`.
2. **Imersiva / Sala (`h-dvh`)** — `/room/[sessionId]`: one `56px` call header (no site header during the call), then an edge-to-edge grid (side by side in the `room-wide` variant, stacked otherwise; panel up to `24rem`) splitting the seamless Element Call iframe (`--call-surface`, `--call-border`, container-query responsive at `750/500/370/320px`) from the collapsible `SidePanel` (`ScrollArea` + `.typeset-chat` transcript + compact `RagSourceCard` items). **Motion budget:** strictly compositor-only (`opacity`, `translate`, `scale`); use native CSS `@starting-style` for streaming `.typeset-chat` turns and `RagSourceCard` arrivals (**zero `motion` wrappers** on SSE turns); drive 60fps mic/voice bars via a DOM `ref` updating `--audio-level` inside `requestAnimationFrame` (**zero React re-renders**, zero WebRTC contention with Element Call); keep `AgentStatePill` pulse calm at `< 2 Hz`.
3. **Calma / Avaliação (`max-w-2xl px-4 py-10`)** — `/evaluation/[sessionId]`: Single-column `672px` reading lane with semantic `Progress`, chunked SUS/TAM/Avatar/Comments `Field` steps, top Error Summary with anchor links, and explicit `Voltar` / `Continuar` / `Enviar avaliação` actions. **Motion budget:** default `tempo={1.0}` (`Progress`, `Switch`); keep `AccessibleLikertRow` conservative (skip Animate UI's sliding `Questionnaire` carousel, **zero auto-advance**, **zero spring bounce** to prevent SUS/TAM response bias); use progressive-enhanced `document.startViewTransition()` (`flushSync`) for step changes paired with mandatory programmatic focus routing (`headingRef.current?.focus()` on the step heading with `tabIndex={-1}`).

```yaml
motion:
  duration-instant: "100ms"
  duration-fast: "150ms"
  duration-normal: "220ms"
  duration-slow: "320ms"
  ease-out-ui: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-in-out-ui: "cubic-bezier(0.65, 0, 0.35, 1)"
  tempo-lab: 0.8
  tempo-default: 1.0
spacing:
  base: "4px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  lab-max: "1280px"
  eval-max: "672px"
  sidebar-desktop: "256px"
  sidebar-icon: "48px"
  header-height: "56px"
```

---

## 6. Design System Notes for Stitch Generation

- **Atmosphere keywords**: `shadcn-v4-base-nova`, `hybrid-motion-v21`, `animate-ui-selective`, `cool-oklch-indigo`, `ring-1-hairline`, `tabular-telemetry`, `cvd-safe-chart-1-4`, `typeset-chat-doc`, `seamless-call-shell`, `calm-voice-states`, `zero-bias-accessible-forms`.
- **Canonical colors**: Canvas `#fbfcfd` (L) / `#0c1016` (D), Card/Popover `#ffffff` (L) / `#14181f` (D), Border `#dde2e6` (L) / `#292e36` (D), Sidebar `#f5f7fa` (L) / `#11151c` (D), MoniBot Indigo `#325ac2` (L) / `#6a94f4` (D), `chart-1..4` `#2a78d6` / `#eb6834` / `#1baf7a` / `#eda100` (L), Element Call Dark `#101317` / `#1d1f24` / `#3c3f44`, High-Contrast Focus `#ffdd00` + `#0b0c0c`.
- **Component prompts (pt-BR UI)**:
  1. **Painel Científico (`/dashboard/analytics`, Densa)**: *"Desktop research analytics screen in shadcn/ui v4 base-nova (pt-BR) on `#fbfcfd` (L) or `#0c1016` (D) with `max-w-7xl`, collapsible `Sidebar` (`Sessões`, `Base de conhecimento`, `Métricas`), `Breadcrumb`, `Geist` + `Geist Mono` `tabular-nums`, `ToggleGroup` (`Média | Mediana (p50) | p95`), 4 KPI cards with `8px` CVD swatch dots (`chart-1..4`), Recharts `ChartContainer` grouped bar charts (`STT`, `RAG`, `LLM (TTFT)`, `LLM (total)`, `TTS`, `Total E2E`, `SUS`, `TAM`), and a compact `36px`-row summary table."*
  2. **Sala de Monitoria (`/room/[sessionId]`, Imersiva)**: *"Full-height `100dvh` tutoring room in dark mode (`#101317` call stage matching Element Call `.cpd-theme-dark`, `#1d1f24` avatar tile with blue-teal speaking ring, `#26282d` pill `CallFooter` with `#fd3e3c` hangup), slim header with session title and `AgentStatePill` (`Consultando o material`), and a `24rem` `SidePanel` using `ScrollArea`, `.typeset-chat` bubbles, and compact `RagSourceCard` items (`● 0.91 Alta`) with Geist Mono code blocks."*
  3. **Avaliação Pós-Sessão (`/evaluation/[sessionId]`, Calma)**: *"Calm single-column `max-w-2xl` questionnaire screen in pt-BR (`Como foi a monitoria?`) on `#fbfcfd` with `#ffffff` `ring-1` card, semantic progress bar (`Etapa 1 de 4`), `Field` + `RadioGroup` `AccessibleLikertRow` (`1–5` `tabular-nums`, `>=44×44px` hit targets, `Discordo totalmente` to `Concordo totalmente`), dual-ring `#ffdd00`/`#0b0c0c` keyboard focus, and `Voltar` / `Continuar` buttons with no auto-advance."*
