---
name: "shadcn/ui v4 (base-nova)"
description: "Authoritative design system for shadcn/ui v4 (shadcn@4.24.1, flagship base-nova style, Neutral base color) with OKLCH semantic tokens, shadcn/typeset typography, Base UI primitives, and Tailwind CSS v4 architecture."
---

# shadcn/ui v4 (`base-nova` · Neutral) — Design System

---

## 1. Visual Theme and Atmosphere

**shadcn/ui v4 (`shadcn@4.24.1`, `base-nova`, Neutral)** is a **zero-chroma, ultra-crisp minimalist** interface system built for developer tools, design-system documentation, SaaS dashboards, and AI-native applications. Grounded in `assets/shadcn-home.png` and `assets/shadcn-theming.png`, the visual character balances **pure white (`#FFFFFF`)** surfaces in light mode with **deep obsidian (`#0A0A0A`)** surfaces in dark mode, relying on **subtle `ring-1` hairline framing (`ring-foreground/10` / `1px` borders)** rather than heavy drop shadows to separate cards, inputs, and bento showcases.

- **Theme Polarity & Temperature:** Pure achromatic neutral (`chroma = 0` across all surface, text, border, and primary roles). Light root is `#FFFFFF` (`oklch(1 0 0)`) with `#0A0A0A` (`oklch(0.145 0 0)`) ink; dark mode flips to `#0A0A0A` (`oklch(0.145 0 0)`) root with `#171717` (`oklch(0.205 0 0)`) elevated cards and `#FAFAFA` (`oklch(0.985 0 0)`) ink.
- **Density & Surface Framing:** Balanced, crisp density (`h-8` / `32px` compact controls in `base-nova`). Cards use `rounded-xl` (`14px`) with `ring-1 ring-foreground/10` hairline edges and zero ambient shadow clutter—visible in the 3-column bento showcase on `shadcn-home.png` and the callout/code panels on `shadcn-theming.png`.
- **Interactive Tactility:** Buttons use **`cursor: default`** (native desktop-app feel rather than `pointer`), `rounded-lg` (`10px`) or pill accents, and sharp `focus-visible:ring-3 focus-visible:ring-ring/50` focus halos.
- **CSS & Animation Architecture:** Built for **Tailwind CSS v4** using `@theme inline` to map CSS variables directly to utility classes, `@import "shadcn/tailwind.css"` for v4 theme defaults, and **`tw-animate-css`** (replacing legacy `tailwindcss-animate`) for enter/exit transitions.

---

## 2. Color Palette and Roles

Every semantic color in `base-nova` (Neutral) is defined in **OKLCH** for perceptual uniformity across light (`:root`) and dark (`.dark`) modes. Chromaticity is reserved strictly for `destructive` states and the 5-stop `chart-1..5` data visualization palette.

### Official Semantic Token Pairs (`:root` & `.dark`)

| Semantic Token | Character Name | Light (`:root`) OKLCH & Hex | Dark (`.dark`) OKLCH & Hex | Functional Role |
| :--- | :--- | :--- | :--- | :--- |
| `background` | Pure Paper / Obsidian Root | `oklch(1 0 0)` (`#FFFFFF`) | `oklch(0.145 0 0)` (`#0A0A0A`) | Page canvas and root viewport background |
| `foreground` | Carbon Ink / Snow Ink | `oklch(0.145 0 0)` (`#0A0A0A`) | `oklch(0.985 0 0)` (`#FAFAFA`) | Primary body copy, headings, and high-emphasis icons |
| `card` | Elevated Paper / Charcoal Surface | `oklch(1 0 0)` (`#FFFFFF`) | `oklch(0.205 0 0)` (`#171717`) | Bento cards, panels, and grouped containers |
| `card-foreground` | Carbon Ink / Snow Ink | `oklch(0.145 0 0)` (`#0A0A0A`) | `oklch(0.985 0 0)` (`#FAFAFA`) | Text and icons placed inside `card` surfaces |
| `popover` | Floating Sheet / Charcoal Overlay | `oklch(1 0 0)` (`#FFFFFF`) | `oklch(0.205 0 0)` (`#171717`) | Dropdown menus, tooltips, selects, and popovers |
| `popover-foreground` | Carbon Ink / Snow Ink | `oklch(0.145 0 0)` (`#0A0A0A`) | `oklch(0.985 0 0)` (`#FAFAFA`) | Text and interactive items inside popovers |
| `primary` | Graphite Solid / Silver Mist | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.922 0 0)` (`#E5E5E5`) | Primary CTA buttons, active toggles, key actions |
| `primary-foreground` | Snow Ink / Graphite Ink | `oklch(0.985 0 0)` (`#FAFAFA`) | `oklch(0.205 0 0)` (`#171717`) | Text and icons on `primary` backgrounds |
| `secondary` | Whisper Gray / Slate Charcoal | `oklch(0.97 0 0)` (`#F5F5F5`) | `oklch(0.269 0 0)` (`#262626`) | Secondary buttons, stat tiles, subtle pill badges |
| `secondary-foreground` | Graphite Ink / Snow Ink | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.985 0 0)` (`#FAFAFA`) | Text and icons on `secondary` surfaces |
| `muted` | Whisper Gray / Slate Charcoal | `oklch(0.97 0 0)` (`#F5F5F5`) | `oklch(0.269 0 0)` (`#262626`) | Code blocks, callout banners, active sidebar items |
| `muted-foreground` | Neutral Ash / Silver Ash | `oklch(0.556 0 0)` (`#737373`) | `oklch(0.708 0 0)` (`#A1A1A1`) | Subtitles, placeholders, metadata, axis labels |
| `accent` | Whisper Gray / Slate Charcoal | `oklch(0.97 0 0)` (`#F5F5F5`) | `oklch(0.269 0 0)` (`#262626`) | Hover/focus surface highlights on menu & list items |
| `accent-foreground` | Graphite Ink / Snow Ink | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.985 0 0)` (`#FAFAFA`) | Text and icons on `accent` hover/active states |
| `destructive` | Signal Crimson / Coral Alert | `oklch(0.577 0.245 27.325)` (`#E7000B`) | `oklch(0.704 0.191 22.216)` (`#FF6467`) | Destructive buttons, error rings, validation copy |
| `border` | Hairline Gray / Translucent White 10% | `oklch(0.922 0 0)` (`#E5E5E5`) | `oklch(1 0 0 / 10%)` | Default `1px` dividers, card borders, table rules |
| `input` | Hairline Gray / Translucent White 15% | `oklch(0.922 0 0)` (`#E5E5E5`) | `oklch(1 0 0 / 15%)` | Form control borders (`Input`, `Textarea`, `Select`) |
| `ring` | Focus Ash / Focus Slate | `oklch(0.708 0 0)` (`#A1A1A1`) | `oklch(0.556 0 0)` (`#737373`) | Keyboard `focus-visible` ring (`ring-ring/50`) |

### Data Visualization (`chart-1` .. `chart-5`)

| Token | Light (`:root`) OKLCH & Hex | Dark (`.dark`) OKLCH & Hex |
| :--- | :--- | :--- |
| `chart-1` | `oklch(0.646 0.222 41.116)` (`#F54900` — Ember Orange) | `oklch(0.488 0.243 264.376)` (`#1447E6` — Cobalt Blue) |
| `chart-2` | `oklch(0.6 0.118 184.704)` (`#009689` — Deep Teal) | `oklch(0.696 0.17 162.48)` (`#00BC7D` — Emerald Mint) |
| `chart-3` | `oklch(0.398 0.07 227.392)` (`#104E64` — Abyssal Cyan) | `oklch(0.769 0.188 70.08)` (`#FE9A00` — Amber Gold) |
| `chart-4` | `oklch(0.828 0.189 84.429)` (`#FFB900` — Solar Gold) | `oklch(0.627 0.265 303.9)` (`#AD46FF` — Electric Violet) |
| `chart-5` | `oklch(0.769 0.188 70.08)` (`#FE9A00` — Amber Gold) | `oklch(0.645 0.246 16.439)` (`#FF2056` — Crimson Rose) |

### Sidebar Tokens

| Token | Light (`:root`) OKLCH & Hex | Dark (`.dark`) OKLCH & Hex |
| :--- | :--- | :--- |
| `sidebar` | `oklch(0.985 0 0)` (`#FAFAFA`) | `oklch(0.205 0 0)` (`#171717`) |
| `sidebar-foreground` | `oklch(0.145 0 0)` (`#0A0A0A`) | `oklch(0.985 0 0)` (`#FAFAFA`) |
| `sidebar-primary` | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.488 0.243 264.376)` (`#1447E6`) |
| `sidebar-primary-foreground` | `oklch(0.985 0 0)` (`#FAFAFA`) | `oklch(0.985 0 0)` (`#FAFAFA`) |
| `sidebar-accent` | `oklch(0.97 0 0)` (`#F5F5F5`) | `oklch(0.269 0 0)` (`#262626`) |
| `sidebar-accent-foreground` | `oklch(0.205 0 0)` (`#171717`) | `oklch(0.985 0 0)` (`#FAFAFA`) |
| `sidebar-border` | `oklch(0.922 0 0)` (`#E5E5E5`) | `oklch(1 0 0 / 10%)` |
| `sidebar-ring` | `oklch(0.708 0 0)` (`#A1A1A1`) | `oklch(0.556 0 0)` (`#737373`) |

### Official Base Colors (`shadcn/ui v4`)

`shadcn@4.24.1` ships **7 official base colors**: **Neutral** (flagship default), **Stone**, **Zinc**, **Mauve**, **Olive**, **Mist**, and **Taupe**.

```yaml
colors:
  destructive-light: "#E7000B"
  destructive-dark: "#FF6467"
  chart-1-light: "#F54900"
  chart-2-light: "#009689"
  chart-3-light: "#104E64"
  chart-4-light: "#FFB900"
  chart-5-light: "#FE9A00"
  chart-1-dark: "#1447E6"
  chart-2-dark: "#00BC7D"
  chart-3-dark: "#FE9A00"
  chart-4-dark: "#AD46FF"
  chart-5-dark: "#FF2056"
  light:
    background: "#FFFFFF"
    on-background: "#0A0A0A"
    card: "#FFFFFF"
    on-card: "#0A0A0A"
    popover: "#FFFFFF"
    on-popover: "#0A0A0A"
    primary: "#171717"
    on-primary: "#FAFAFA"
    secondary: "#F5F5F5"
    on-secondary: "#171717"
    muted: "#F5F5F5"
    on-muted: "#707070"
    accent: "#F5F5F5"
    on-accent: "#171717"
    border: "#E5E5E5"
    ring: "#A1A1A1"
    sidebar: "#FAFAFA"
    on-sidebar: "#0A0A0A"
    sidebar-primary: "#171717"
    on-sidebar-primary: "#FAFAFA"
  dark:
    background: "#0A0A0A"
    on-background: "#FAFAFA"
    card: "#171717"
    on-card: "#FAFAFA"
    popover: "#171717"
    on-popover: "#FAFAFA"
    primary: "#E5E5E5"
    on-primary: "#171717"
    secondary: "#262626"
    on-secondary: "#FAFAFA"
    muted: "#262626"
    on-muted: "#A1A1A1"
    accent: "#262626"
    on-accent: "#FAFAFA"
    ring: "#737373"
    sidebar: "#171717"
    on-sidebar: "#FAFAFA"
    sidebar-primary: "#1447E6"
    on-sidebar-primary: "#FAFAFA"
```

---

## 3. Typography Rules & `shadcn/typeset`

Typography pairs **Geist** (`--font-geist`) for UI, display headings, and prose with **Geist Mono** (`--font-geist-mono`) for inline code chips, `components.json` blocks, keyboard shortcuts (`Kbd`), and line numbers. Display headings use tight negative tracking (`-0.025em` to `-0.03em`) as seen in *"The Foundation for your Design System"* (`shadcn-home.png`), while documentation prose prioritizes open vertical rhythm (`shadcn-theming.png`).

Icons: lucide

### Type Hierarchy Scale

| Role | Family | Size | Weight | Line Height | Letter Spacing | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `display-lg` | `Geist` | `48px` | `600` | `52px` | `-0.03em` | Hero headline (`shadcn-home.png`) |
| `display-lg-mobile` | `Geist` | `32px` | `600` | `36px` | `-0.025em` | Hero headline on mobile viewports |
| `headline-lg` | `Geist` | `30px` | `600` | `36px` | `-0.025em` | Page titles (`Theming` in `shadcn-theming.png`) |
| `headline-md` | `Geist` | `20px` | `600` | `28px` | `-0.015em` | Card & section headings (`Contribution History`) |
| `body-lg` | `Geist` | `16px` | `400` | `26px` | `0px` | Hero subheads and lead paragraphs |
| `body-md` | `Geist` | `14px` | `400` | `22px` | `0px` | Default UI copy, inputs, sidebar links |
| `label-sm` | `Geist` | `12px` | `500` | `16px` | `0.02em` | Uppercase stat eyebrows (`UPCOMING`), badges, chart axes |
| `code-sm` | `Geist Mono` | `13px` | `400` | `20px` | `0px` | Inline code tokens, JSON snippets, `Kbd` caps |

```yaml
typography:
  display-lg:
    fontFamily: "Geist"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 52px
    letterSpacing: -1.44px
  display-lg-mobile:
    fontFamily: "Geist"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.8px
  headline-lg:
    fontFamily: "Geist"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.75px
  headline-md:
    fontFamily: "Geist"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.3px
  body-lg:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.24px
  code-sm:
    fontFamily: "Geist Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
```

### Official `shadcn/typeset` Specification

`shadcn/typeset` is an owned, single-file prose styling layer (`typeset.css`) engineered for documentation, markdown, and streaming AI chat responses without `@tailwindcss/typography` bloat:

- **Zero-Specificity & Layering:** All rules live inside `@layer components` using `:where()` selectors so any Tailwind utility class on a child element overrides `typeset` cleanly without `!important`.
- **Escape Hatch & Scroll Wrapper:**
  - `not-typeset` / `data-not-typeset`: Opts any nested component subtree (e.g., embedded interactive demos or cards inside docs) out of `typeset` prose rules.
  - `typeset-scroll`: Responsive horizontal scroll wrapper for wide `<table>` and `<pre>` blocks.
- **Streaming Append-Stability Contract:**
  - **No `:last-child`, `:has()`, or `:empty` in layout rules** — appending streamed tokens or blocks never triggers retroactive layout shifts on preceding nodes.
  - **Unidirectional `margin-block-start` only** — vertical rhythm flows downward only, never `margin-bottom`.
  - **Cell-level table separators** — borders live on `th` / `td` cells rather than `tr` or `tbody` wrappers.
- **Three Rhythm Controls (+ Font Overrides):**
  - `--typeset-size` (base font size)
  - `--typeset-leading` (line-height ratio)
  - `--typeset-flow` (vertical block spacing unit)
  - Font overrides: `--typeset-font-body`, `--typeset-font-heading`, `--typeset-font-mono`
- **Official Presets:**
  - Default `.typeset`: `--typeset-size: 1em; --typeset-leading: 1.75; --typeset-flow: 1.25em;`
  - `.typeset-chat` (AI chat streams): `--typeset-flow: 1em; --typeset-leading: 1.6;`
  - `.typeset-doc` (Documentation pages): `--typeset-size: 15px; --typeset-leading: 1.75; --typeset-flow: 1.5em;`

---

## 4. Component Stylings, Anatomy & Key v4 Primitives

### React 19 & Base UI (`@base-ui/react/*`) Architecture

- **Zero `forwardRef`:** Every component is a plain named function accepting `React.ComponentProps<...>` directly (`ref` is a standard prop in React 19).
- **`cn` Utility:** Standardized `import { cn } from "cn"` (or `@/lib/utils`) combining `clsx` + `tailwind-merge`.
- **`data-slot` Attributes:** Every primitive and sub-part stamps a semantic `data-slot="..."` attribute for predictable parent-child styling (`has-[[data-slot=...]]`, `group-data-[slot=...]:`).
- **`render`-Prop Polymorphism:** In `base-*` styles (`base-nova`), Base UI primitives (`@base-ui/react/*`) replace legacy Radix `asChild` with `render` prop polymorphism powered by `useRender` + `mergeProps`.

### Radius Scale (`--radius: 0.625rem` / `10px`)

| Token | Multiplier | Computed Value | Primary Usage |
| :--- | :--- | :--- | :--- |
| `rounded-sm` | `× 0.6` | `6px` | Checkboxes, small badges, `Kbd` caps |
| `rounded-md` | `× 0.8` | `8px` | Compact menu items, sidebar links, inner tiles |
| `rounded-lg` | `× 1.0` | `10px` | Default `Button`, `Input`, `Select`, `Textarea` |
| `rounded-xl` | `× 1.4` | `14px` | `Card`, `AlertDialog`, `Popover`, code blocks |
| `rounded-2xl` | `× 1.8` | `18px` | Large feature panels, modal sheets |
| `rounded-3xl` | `× 2.2` | `22px` | Hero bento containers |
| `rounded-4xl` | `× 2.6` | `26px` | Oversized showcase frames |

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 8px
  lg: 10px
  xl: 14px
  2xl: 18px
  3xl: 22px
  4xl: 26px
  full: 9999px
```

### Core Primitive Styling (`base-nova`)

- **`Button`:** `h-8` (`32px`) default height, CVA (`class-variance-authority`) variants (`default`, `outline`, `secondary`, `ghost`, `destructive`, `link`), `rounded-lg`, `cursor-default`, `focus-visible:ring-3 focus-visible:ring-ring/50`, `aria-invalid:ring-destructive/20`.
- **`Card`:** `rounded-xl`, `bg-card text-card-foreground`, `ring-1 ring-foreground/10` hairline border (no drop shadow), internal padding driven by `--card-spacing` (`16px` / `24px`), `@container/card-header` on header slot.
- **`Input`:** `h-8` (`32px`), `rounded-lg`, `border border-input bg-transparent`, `focus-visible:ring-3 focus-visible:ring-ring/50`, `aria-invalid:ring-destructive/20 aria-invalid:border-destructive`.
- **`Navigation` / `Sidebar`:** Desktop width `16rem` (`256px`), mobile sheet width `18rem` (`288px`), collapsed icon rail `3rem` (`48px`), state persisted via `sidebar_state` cookie, toggled via keyboard shortcut `b` (`Cmd/Ctrl + B`).

### Key v4 Primitives, `data-slot` Sub-Parts & Base UI Backing

| Primitive | Key `data-slot` Sub-Parts | Backing / Notes |
| :--- | :--- | :--- |
| `Field` | `field`, `field-set`, `field-legend`, `field-group`, `field-label`, `field-content`, `field-title`, `field-description`, `field-separator`, `field-error` | Composable form-field layout supporting vertical, horizontal, and responsive orientations |
| `ButtonGroup` | `button-group`, `button-group-text`, `button-group-separator` | Joins adjacent buttons/inputs with shared border collapse (`shadcn-home.png` split button) |
| `ToggleGroup` | `toggle-group`, `toggle-group-item` | `@base-ui/react/toggle-group` + `toggle`; supports `variant` (`default`, `outline`) and `spacing` |
| `InputGroup` | `input-group`, `input-group-addon`, `input-group-button`, `input-group-text`, `input-group-input`, `input-group-textarea` | Wraps `Input`/`Textarea` with inline-start/end icons, text, or action buttons |
| `Sidebar` | `sidebar`, `sidebar-provider`, `sidebar-header`, `sidebar-content`, `sidebar-footer`, `sidebar-group`, `sidebar-menu`, `sidebar-menu-item`, `sidebar-menu-button`, `sidebar-rail`, `sidebar-trigger` | `16rem` / `18rem` / `3rem` widths, `sidebar_state` cookie, `b` shortcut |
| `Item` | `item`, `item-group`, `item-separator`, `item-media`, `item-content`, `item-title`, `item-description`, `item-actions`, `item-header`, `item-footer` | Flexible media-object list row (`Planning` / `Support` cards in `shadcn-home.png`) |
| `Empty` | `empty`, `empty-header`, `empty-media`, `empty-title`, `empty-description`, `empty-content` | Standardized zero-state container with icon/avatar media slot |
| `Kbd` | `kbd`, `kbd-group` | Inline `<kbd>` keycap badges (`Geist Mono`, `rounded-sm`, `bg-muted`) |
| `Spinner` | `spinner` | Accessible `role="status"` animated loading indicator (`Loader2Icon` + `animate-spin`) |
| `AlertDialog` | `alert-dialog`, `alert-dialog-trigger`, `alert-dialog-content`, `alert-dialog-header`, `alert-dialog-footer`, `alert-dialog-title`, `alert-dialog-description`, `alert-dialog-action`, `alert-dialog-cancel` | `@base-ui/react/alert-dialog` modal confirmation dialog |
| `Chart` | `chart` (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, `ChartLegend`, `ChartLegendContent`) | Recharts wrapper with CSS-variable `--color-*` injection (`chart-1..5`) |
| `Sonner` | `sonner` (`Toaster`) | Opinionated toast stack wired to `--normal-bg`, `--normal-text`, `--normal-border` |
| `RadioGroup` | `radio-group`, `radio-group-item` | `@base-ui/react/radio-group` + `radio` |
| `Collapsible` | `collapsible`, `collapsible-trigger`, `collapsible-content` | `@base-ui/react/collapsible` |
| `ScrollArea` | `scroll-area`, `scroll-bar` | `@base-ui/react/scroll-area` custom thin scrollbar |
| `Breadcrumb` | `breadcrumb`, `breadcrumb-list`, `breadcrumb-item`, `breadcrumb-link`, `breadcrumb-page`, `breadcrumb-separator`, `breadcrumb-ellipsis` | Semantic `<nav aria-label="breadcrumb">` trail |

---

## 5. Layout Principles, `components.json` Schema & CLI Workflow

### Spacing, Container Queries & RTL

- **Base Unit:** `4px` (`--spacing(4)` = `16px`). Component internals use `4px`–`16px` steps; page sections and bento grids use `24px`–`48px`.
- **CSS Container Queries:** Cards and adaptive headers use `@container/card-header` so action buttons and metadata reflow based on parent container width rather than viewport width alone.
- **Sidebar & Docs Grid:** Application shells use `16rem` (`256px`) desktop sidebar / `18rem` (`288px`) mobile drawer / `3rem` (`48px`) collapsed icon rail. Documentation layouts (`shadcn-theming.png`) use a 3-column grid: `240px` left nav, fluid `typeset-doc` center column, `200px` right TOC.
- **Breakpoints:** Standard Tailwind v4 mobile-first breakpoints (`sm: 40rem`, `md: 48rem`, `lg: 64rem`, `xl: 80rem`, `2xl: 96rem`).
- **RTL Support:** Logical CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`) via `rtl: true` or `npx shadcn migrate rtl`.

```yaml
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  section: 48px
  sidebar-desktop: 256px
  sidebar-mobile: 288px
  sidebar-icon: 48px
```

### Official `components.json` Schema (`base-nova`)

```json
{
  "$schema": "https://ui.shadcn.com/schema.json",
  "style": "base-nova",
  "rsc": true,
  "tsx": true,
  "tailwind": {
    "config": "",
    "css": "src/app/globals.css",
    "baseColor": "neutral",
    "cssVariables": true,
    "prefix": ""
  },
  "iconLibrary": "lucide",
  "menuColor": "default",
  "menuAccent": "subtle",
  "rtl": false,
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  },
  "registries": {}
}
```

- **Official Style Prefixes:** `<base>-<preset>` where `<base>` is `radix-*`, `base-*`, `aria-*`, or `ui-sdk-*`, and `<preset>` is one of `vega | nova | maia | lyra | mira | luma | sera | rhea`.
- **Optional Keys:** `menuColor` (`default` | `inverted`), `menuAccent` (`subtle` | `bold`), `rtl` (`boolean`), `registries` (custom/private registry URLs).

### Official CLI Workflow (`shadcn@4.24.1`)

- **Initialize:** `npx shadcn@4.24.1 init -t next -b base -p nova`
- **Add Components:** `npx shadcn@4.24.1 add <component> [--dry-run] [--diff] [--view]`
- **Apply Presets:** `npx shadcn@4.24.1 apply <preset> [--only theme|font]`
- **Preset Utilities:** `npx shadcn@4.24.1 preset decode|resolve|info|url|open <preset>`
- **Inspect & Discover:** `npx shadcn@4.24.1 info --json` · `search` / `list` · `view <item>` · `docs <component>`
- **Build Registry:** `npx shadcn@4.24.1 build`
- **Migrations & Eject:** `npx shadcn@4.24.1 migrate cn|icons|base-color|radix|rtl` · `npx shadcn@4.24.1 eject`

---

## 6. Stitch Generation Notes

- **Atmosphere Keywords:** Zero-chroma neutral, crisp hairline `ring-1`, pure white `#FFFFFF` / deep obsidian `#0A0A0A`, Base UI `base-nova`, compact `h-8` controls, `Geist` + `Geist Mono`, shadow-free bento surfaces, `typeset-doc` editorial rhythm.
- **Canonical Color Names (OKLCH + Hex):**
  - **Pure Paper** (`background` light): `oklch(1 0 0)` / `#FFFFFF`
  - **Obsidian Root** (`background` dark): `oklch(0.145 0 0)` / `#0A0A0A`
  - **Graphite Solid** (`primary` light): `oklch(0.205 0 0)` / `#171717`
  - **Silver Mist** (`primary` dark): `oklch(0.922 0 0)` / `#E5E5E5`
  - **Whisper Gray** (`secondary` / `muted` light): `oklch(0.97 0 0)` / `#F5F5F5`
  - **Slate Charcoal** (`secondary` / `muted` dark): `oklch(0.269 0 0)` / `#262626`
  - **Hairline Gray** (`border` / `input` light): `oklch(0.922 0 0)` / `#E5E5E5`
  - **Signal Crimson** (`destructive` light): `oklch(0.577 0.245 27.325)` / `#E7000B`
- **Ready-to-Use Stitch Prompts:**
  1. **Bento Component Showcase (`shadcn-home.png` style):** *"Create a desktop landing page in shadcn/ui v4 base-nova Neutral light mode (#FFFFFF background, #171717 primary, #E5E5E5 hairline borders). Include a top navbar with search input and `+ New` button, centered Geist hero with `Get Started` and `View Components` buttons, and a 3-column shadow-free bento grid featuring interactive controls (Button, Input, Textarea, Badge, Switch, ButtonGroup), a monochromatic Contribution History bar chart with two muted stat tiles, and a QR device-link card."*
  2. **3-Column Documentation & `typeset-doc` Screen (`shadcn-theming.png` style):** *"Design a 3-column documentation screen using shadcn/ui v4 base-nova Neutral tokens. Left 240px sidebar with grouped navigation and #F5F5F5 active pill; center column using typeset-doc rhythm (15px Geist body, 1.75 leading, inline Geist Mono code chips, muted callout banner, and syntax-highlighted `components.json` viewer with copy button); right 200px `On This Page` anchor list."*
  3. **Obsidian Dark Mode AI Chat & Sidebar App:** *"Build a full-height application shell in shadcn/ui v4 base-nova dark mode (#0A0A0A background, #171717 sidebar and cards, oklch(1 0 0 / 10%) hairline borders, #E5E5E5 primary CTA). Include a collapsible 16rem sidebar (`b` shortcut), a streaming AI chat thread styled with `.typeset-chat` (1.6 leading, 1em flow) and `not-typeset` embedded code/chart cards, and a bottom `InputGroup` composer with `Kbd` send hint."*
