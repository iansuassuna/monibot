---
name: "Geist × Linear — Precision Telemetry Design System"
description: "A dual-polarity (Light & Dark) precision engineering design system fusing Vercel Geist's 1px hairline architecture and strict neutral scales with Linear's high-density obsidian chrome, compact 32px–40px data rows, and keyboard-first ergonomics."
---

# Geist × Linear — Design System

## 1. Visual Theme & Atmosphere

This design system unites **Vercel Geist's architectural clarity** (`screens/geist-intro.html`, `images/geist-intro.png`) with **Linear's high-density operational chrome** (`screens/linear-home.html`, `images/linear-home.png`). The result is a precision-engineered interface built for technical operators, observability dashboards, and keyboard-driven workflows.

- **Core Aesthetic:** Technical Minimalism & High-Density Swiss Grid. Content sits inside crisp `1px` hairline boundaries (`box-shadow: 0 0 0 1px`) rather than heavy drop shadows or blurred glass.
- **Dual-Polarity Parity:** Both **Light Mode** (clean alabaster paper `#ffffff` over `#fafafa` canvas) and **Dark Mode** (obsidian `#0a0a0a` elevated surfaces over true-black `#000000` canvas) are first-class citizens with mathematically paired contrast steps.
- **Tactile Restraint:** Color is reserved strictly for interactive focus (`#0072f5` / `#52a8ff`), active selection, and semantic telemetry states (Success Green, Warning Amber, Critical Red, Signal Teal, Accent Purple/Pink). Neutral surfaces carry 90%+ of the visual weight.
- **Operational Density:** Inspired by Linear's workspace, list rows compress to `32px–40px` heights with inline status/priority/assignee clusters, tabular-aligned monospace IDs, and pill-shaped view switchers (`Overview`, `Activity`, `Signals`, `Issues`).

---

## 2. Color Palette & Roles

Every color token is anchored directly to the live Geist CSS custom properties (`--ds-background-*`, `--ds-gray-*`, `--ds-gray-alpha-*`, and semantic `--ds-<hue>-*`) paired with Linear's obsidian chrome layering.

### Primary Foundation (Surfaces & Hairline Borders)

| Character Name | Token Role | Light Mode | Dark Mode | Functional Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Pure Alabaster / Deep Obsidian** | `--ds-background-100` | `#ffffff` | `#0a0a0a` | Primary elevated card, modal, and main content pane surface |
| **Paper Mist / True Void** | `--ds-background-200` | `#fafafa` | `#000000` | App shell canvas, sidebar rail background, recessed table header |
| **Subtle Wash / Charcoal Lift** | `--ds-gray-100` | `#f2f2f2` | `#1a1a1a` | Hover row fill, active sidebar pill, secondary input fill |
| **Soft Slate / Graphite Step** | `--ds-gray-200` | `#ebebeb` | `#1f1f1f` | Segmented control track, pressed surface, subtle tag fill |
| **Hairline Solid / Muted Rule** | `--ds-gray-300` | `#e6e6e6` | `#292929` | Solid structural dividers and non-alpha grid rules |
| **Control Rim / Steel Edge** | `--ds-gray-400` | `#ebebeb` | `#2e2e2e` | Default control borders, segmented active border |
| **Ghost Hairline (Alpha 100)** | `--ds-gray-alpha-100` | `#0000000d` | `#ffffff0f` | Ultra-subtle table row dividers and zebra/hover washes |
| **Crisp Hairline (Alpha 200)** | `--ds-gray-alpha-200` | `#00000014` | `#ffffff17` | Canonical `1px` card & input border (`--ds-shadow-border-base`) |
| **Active Rim (Alpha 300/400)** | `--ds-gray-alpha-300` / `400` | `#0000001a` / `#00000014` | `#ffffff21` / `#ffffff24` | Hovered card/button border, elevated modal outline |
| **Strong Rim (Alpha 500)** | `--ds-gray-alpha-500` | `#00000036` | `#ffffff3d` | Focused input border, active interactive control edge |

### Accent & Interactive

| Character Name | Token Role | Light Mode | Dark Mode | Functional Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Electric Cobalt** | `--ds-blue-700` / `900` | `#0072f5` (700) / `#0068d6` (900) | `#0072f5` (700) / `#52a8ff` (900) | Primary links, focus ring (`--ds-focus-color`), active filter indicator |
| **Cobalt Wash** | `--ds-blue-100` | `#f0f7ff` | `#101d2e` | Info banner background, selected row tint, active pill wash |
| **Inkwell Contrast** | `--geist-foreground` / `bg` | `#171717` fill / `#ffffff` text | `#ededed` fill / `#0a0a0a` text | High-contrast Primary CTA button (inverted solid fill) |

### Typography & Text Hierarchy

| Character Name | Token Role | Light Mode | Dark Mode | Functional Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Carbon Ink / Crisp Snow** | `--ds-gray-1000` | `#171717` (`#000000e8`) | `#ededed` (`#ffffffeb`) | Primary headings, active nav labels, primary table cell values |
| **Graphite / Silver Ash** | `--ds-gray-900` | `#4c4c4c` (`#000000b3`) | `#a1a1a1` (`#ffffff9c`) | Body copy, descriptions, secondary table metadata |
| **Muted Pewter** | `--ds-gray-800` | `#7d7d7d` (`#00000082`) | `#7d7d7d` (`#ffffff78`) | Timestamps, breadcrumb separators, inactive tab labels |
| **Subtle Lead** | `--ds-gray-700` | `#8f8f8f` (`#00000070`) | `#8f8f8f` (`#ffffff8a`) | Placeholders, keyboard shortcut hints (`Ctrl K`), section kickers |
| **Disabled Dust** | `--ds-gray-600` | `#a8a8a8` (`#00000057`) | `#878787` (`#ffffff82`) | Disabled control text and muted icons |

### Functional States (Semantic Accents)

| State | Character Name | Light Surface (`100`) | Light Border/Icon (`700`) | Light Text (`900`) | Dark Text/Icon (`900`) | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Success / Healthy** | **Signal Emerald** | `#effbef` | `#45a557` | `#297a3a` | `#62c073` | Online monitors, passing checks, `200 OK` |
| **Warning / Degraded** | **Telemetry Amber** | `#fff6e5` | `#ffb224` | `#a35200` | `#f2a20d` | Latency spikes, rate-limit warnings, `In Progress` |
| **Error / Critical** | **Alert Crimson** | `#fff0f0` | `#e5484d` | `#cb2a2f` | `#ff6166` | Outages, failed runs, destructive actions |
| **Info / Stream** | **Channel Teal** | `#eefcf9` | `#12a594` | `#067a6e` | `#0ac7b4` | Live telemetry streams, webhook events |
| **Automation / AI** | **Workbench Violet** | `#f9f0ff` | `#8e4ec6` | `#7936b8` | `#c48aff` | Autopilot/Agent badges, workflow triggers |
| **Highlight / Tag** | **Pulse Magenta** | `#fff0f7` | `#ea3e83` | `#cd1d66` | `#ff5c9d` | Experimental flags, priority annotations |

```yaml
colors:
  primary: "#0072f5"
  on-primary: "#ffffff"
  success: "#45a557"
  warning: "#ffb224"
  error: "#e5484d"
  teal: "#12a594"
  purple: "#8e4ec6"
  pink: "#ea3e83"
  light:
    background: "#fafafa"
    surface: "#ffffff"
    surface-hover: "#f2f2f2"
    surface-subtle: "#ebebeb"
    border: "#e6e6e6"
    on-background: "#171717"
    on-surface: "#171717"
    on-surface-muted: "#4c4c4c"
    on-surface-subtle: "#7d7d7d"
    primary-accent: "#0068d6"
    blue-surface: "#f0f7ff"
    green-text: "#297a3a"
    green-surface: "#effbef"
    amber-text: "#a35200"
    amber-surface: "#fff6e5"
    red-text: "#cb2a2f"
    red-surface: "#fff0f0"
  dark:
    background: "#000000"
    surface: "#0a0a0a"
    surface-hover: "#1a1a1a"
    surface-subtle: "#1f1f1f"
    border: "#292929"
    on-background: "#ededed"
    on-surface: "#ededed"
    on-surface-muted: "#a1a1a1"
    on-surface-subtle: "#7d7d7d"
    primary-accent: "#52a8ff"
    blue-surface: "#101d2e"
    green-text: "#62c073"
    green-surface: "#0b2212"
    amber-text: "#f2a20d"
    amber-surface: "#291800"
    red-text: "#ff6166"
    red-surface: "#2a1214"
```

---

## 3. Typography Rules

- **Primary Sans (`Geist` / `Geist Sans`):** Geometric grotesque with tight negative tracking on headings (`letter-spacing: -0.02em` to `-0.067rem`) and crisp legibility at `13px–14px` for dense UI controls. OpenType features: `font-feature-settings: "rlig" 1, "calt" 0, "ss11" 1`.
- **Monospace (`Geist Mono`):** Used for CLI snippets, API keys, monitor IDs (`MON-1042`), latency metrics, timestamps, and keyboard shortcut badges (`Ctrl K`).
- **Tabular Numerals (`tabular-nums`):** Mandatory (`font-variant-numeric: tabular-nums; font-feature-settings: "tnum";`) on all telemetry counters, timestamps, table columns, latency readouts, and shortcut badges to prevent horizontal jitter during live updates.

| Level | Font Family | Size (`rem` / `px`) | Weight | Line Height | Letter Spacing | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Display (`display-lg`)** | Geist Sans | `3.5rem` / `56px` | `700` | `1.07` (`60px`) | `-0.075rem` (`-1.2px`) | Hero marketing headlines (`linear-home.png`) |
| **H1 (`h1`)** | Geist Sans | `3rem` / `48px` | `700` | `1.10` (`52px`) | `-0.066875rem` (`-1.07px`) | Page hero titles (`Geist Design System`) |
| **H2 (`h2`)** | Geist Sans | `2.25rem` / `36px` | `600` | `1.15` (`42px`) | `-0.049375rem` (`-0.79px`) | Major section headers |
| **H3 (`h3`)** | Geist Sans | `1.5rem` / `24px` | `600` | `1.25` (`30px`) | `-0.029375rem` (`-0.47px`) | View titles, detail pane headers |
| **H4 (`h4`)** | Geist Sans | `1.25rem` / `20px` | `600` | `1.30` (`26px`) | `-0.020625rem` (`-0.33px`) | Card group titles, modal headers |
| **H5 (`h5`)** | Geist Sans | `1rem` / `16px` | `600` | `1.40` (`22px`) | `-0.01125rem` (`-0.18px`) | Sub-panel titles, bento card headings |
| **H6 (`h6`)** | Geist Sans | `0.875rem` / `14px` | `600` | `1.43` (`20px`) | `-0.005625rem` (`-0.09px`) | Sidebar group headers, table section titles |
| **Body Large (`body-lg`)** | Geist Sans | `1rem` / `16px` | `400` | `1.50` (`24px`) | `0px` | Lead descriptions, empty-state copy |
| **Body Default (`body-md`)** | Geist Sans | `0.875rem` / `14px` | `400` | `1.43` (`20px`) | `0px` | Standard UI copy, form labels, descriptions |
| **Body Compact (`body-sm`)** | Geist Sans | `0.8125rem` / `13px` | `400` | `1.38` (`18px`) | `0px` | Dense Linear-style table rows, sidebar items |
| **Label / UI (`label-sm`)** | Geist Sans | `0.75rem` / `12px` | `500` | `1.33` (`16px`) | `0.01em` | Status pills, metadata tags, table column headers |
| **Code / Telemetry (`code-sm`)** | Geist Mono | `0.8125rem` / `13px` | `400` | `1.45` (`19px`) | `0px` | Inline code, CLI commands, tabular metrics |
| **Shortcut Badge (`kbd-xs`)** | Geist Mono | `0.6875rem` / `11px` | `500` | `1.00` (`11px`) | `0.02em` | `Ctrl K`, `⌘K`, `G then I` keycaps |

```yaml
typography:
  display-lg:
    fontFamily: "Geist"
    fontSize: 56px
    fontWeight: 700
    lineHeight: 60px
    letterSpacing: -1.2px
  display-lg-mobile:
    fontFamily: "Geist"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.64px
  h1:
    fontFamily: "Geist"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 52px
    letterSpacing: -1.07px
  h1-mobile:
    fontFamily: "Geist"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.6px
  h2:
    fontFamily: "Geist"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.79px
  h2-mobile:
    fontFamily: "Geist"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.52px
  h3:
    fontFamily: "Geist"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.47px
  h4:
    fontFamily: "Geist"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.33px
  h5:
    fontFamily: "Geist"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.18px
  h6:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.09px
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
    letterSpacing: 0.1px
  code-sm:
    fontFamily: "Geist Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
    fontFeature: "tnum"
```

---

## 4. Component Stylings

All interactive controls share Geist's `6px` (`--geist-radius`) corner geometry, `1px` shadow-border elevation (`0 0 0 1px`), and dual-ring focus indicator:
- **Shadow Border Base:** `0 0 0 1px #00000014` (Light) / `0 0 0 1px #ffffff25` (Dark)
- **Shadow Border Inset:** `inset 0 0 0 1px #00000014` (Light) / `inset 0 0 0 1px #ffffff1a` (Dark)
- **Focus Ring:** `0 0 0 2px var(--ds-background-100), 0 0 0 4px #0072f5` (Light) / `0 0 0 4px #52a8ff` (Dark)

### 1. Button
- **Geometry:** `height: 32px` (small), `36px` (default), `40px` (large); `border-radius: 6px`; `padding: 0 12px` (sm) / `0 14px` (md); `font-size: 14px`; `font-weight: 500`; `gap: 8px`.
- **Variants:**
  - *Primary:* Solid `#171717` fill with `#ffffff` text (Light) / `#ededed` fill with `#0a0a0a` text (Dark). Hover shifts opacity/fill to `#333333` / `#d4d4d4`.
  - *Secondary / Outline:* `--ds-background-100` fill, `--ds-shadow-border-base` hairline, `--ds-gray-1000` text. Hover shifts background to `--ds-gray-100` and border to `--ds-gray-alpha-500`.
  - *Ghost:* Transparent fill, `--ds-gray-900` text. Hover fills `--ds-gray-alpha-100` and text becomes `--ds-gray-1000`.
  - *Destructive:* `#e5484d` fill with `#ffffff` text; hover `#cb2a2f`.
- **Disabled:** `--ds-gray-100` fill, `--ds-gray-600` text, `cursor: not-allowed`.

### 2. Card
- **Geist Grid Card:** `--ds-background-100` fill, `border-radius: 0px` inside flush bento grids (`1px` `--ds-gray-alpha-200` shared borders) or `border-radius: 8px` (`--geist-marketing-radius`) when standalone; `padding: 24px` (`--geist-space-6x`).
- **Linear Obsidian Panel:** Dark `#0a0a0a` surface with `inset 0 0 0 1px #ffffff1a`, `border-radius: 8px`, `padding: 16px–20px`. Hover state subtly lifts border to `#ffffff24`.

### 3. Navigation / Sidebar
- **Width:** `240px–260px` fixed left rail on `--ds-background-200` (`#fafafa` light / `#000000` dark) with `1px` right hairline (`--ds-gray-alpha-200`).
- **Section Headers:** `12px` `--ds-gray-700` (`font-weight: 500`), collapsible caret (`6px` padding).
- **Nav Item:** `height: 32px`, `padding: 0 10px`, `border-radius: 6px`, `font-size: 13px`–`14px`, `gap: 8px`.
  - *Default:* Transparent fill, `--ds-gray-900` text.
  - *Hover:* `--ds-gray-alpha-100` fill, `--ds-gray-1000` text.
  - *Active:* `--ds-gray-100` (`#f2f2f2` light / `#1a1a1a` dark) fill, `font-weight: 500`, `--ds-gray-1000` text.

### 4. Input / Search (`Ctrl+K`)
- **Geometry:** `height: 32px` (compact toolbar) or `36px` (form); `border-radius: 6px`; `padding: 0 10px`; `--ds-background-100` fill; `box-shadow: var(--ds-shadow-border-base)`.
- **Search Trigger (`Ctrl K`):** Left placeholder (`--ds-gray-700`, `14px`), right-aligned `<kbd>` badge (`height: 20px`, `padding: 0 6px`, `border-radius: 4px`, `--ds-background-200` fill, `1px` `--ds-gray-alpha-200` border, `11px` Geist Mono `tabular-nums`).
- **Focus State:** `box-shadow: 0 0 0 1px var(--ds-gray-alpha-500), 0 0 0 4px #00000014` (Light) / `#ffffff24` (Dark), or blue `--ds-focus-ring` on keyboard focus.

### 5. Badge / Status Pill
- **Geometry:** `height: 22px` (`padding: 0 8px`) or `20px` compact (`padding: 0 6px`), `border-radius: 9999px` (pill) or `6px` (rectangular tag), `font-size: 12px`, `font-weight: 500`, `gap: 6px`.
- **Styling:** Semantic `-100` surface fill + `-900` text + `1px` `-400` or alpha border, paired with a `6px` status dot or `12px` icon. Never rely on color alone.

### 6. Segmented Control
- **Track:** `height: 32px` or `36px`, `padding: 3px`, `border-radius: 6px`, `--ds-background-200` fill, `box-shadow: var(--ds-shadow-border-inset)`.
- **Segment Item:** `border-radius: 4px`, `padding: 0 10px`, `font-size: 13px`, `font-weight: 500`, `--ds-gray-800` text.
- **Active Segment:** `--ds-background-100` fill, `--ds-gray-1000` text, `box-shadow: 0 1px 2px #0000000a, 0 0 0 1px #00000014` (Light) / `0 0 0 1px #ffffff17` (Dark).

### 7. Theme Switcher
- **Pattern:** 3-way icon segmented pill (`System` monitor, `Light` sun, `Dark` moon) anchored in the top-right header (`images/geist-intro.png`).
- **Geometry:** `height: 32px`, `border-radius: 9999px`, `padding: 3px`, `--ds-background-100` fill, `box-shadow: var(--ds-shadow-border-base)`. Active icon sits inside a `26px × 26px` circular `--ds-gray-100` thumb with `--ds-gray-1000` stroke.

### 8. Linear Domain Component: High-Density Data Table / Row
- **Row Geometry:** `height: 36px` (compact `32px`, comfortable `40px`), `padding: 0 16px`, `border-bottom: 1px solid var(--ds-gray-alpha-100)`, flex/grid horizontal alignment with `gap: 12px`.
- **Cell Cluster:**
  - *Leading:* Status icon (`14px`) + Monospace ID (`12px` Geist Mono `tabular-nums`, `--ds-gray-700`, fixed width e.g. `72px`).
  - *Primary:* Title (`13px` Geist Sans `font-weight: 500`, `--ds-gray-1000`, `text-overflow: ellipsis`).
  - *Trailing Metadata Cluster:* Priority bars (`14px`), Semantic Label Pill (`20px` height), Assignee Avatar (`18px` circle), and Timestamp (`12px` Geist Mono `tabular-nums`, `--ds-gray-800`).
- **Interactive States:** Hover fills `--ds-gray-alpha-100`; keyboard-selected (`j`/`k`) adds `box-shadow: inset 2px 0 0 #0072f5` + `--ds-blue-100` (Light) / `#101d2e` (Dark) tint.

### 9. Linear Domain Component: Filter / Tab Toolbar
- **Breadcrumb Header (`44px` height):** Team icon + Parent Link (`--ds-gray-800`) + `/` or `›` + Current Entity (`--ds-gray-1000`, `font-weight: 500`) + Favorite star + `•••` action menu.
- **Pill Tab Bar (`40px` height):** Horizontal `gap: 6px`; tabs (`Overview`, `Activity`, `Signals`, `Issues`) use `height: 28px`, `padding: 0 12px`, `border-radius: 9999px`, `font-size: 13px`, `font-weight: 500`.
  - *Inactive:* Transparent fill, `--ds-gray-800` text; hover `--ds-gray-alpha-100`.
  - *Active:* `--ds-gray-200` (`#ebebeb` light / `#1f1f1f` dark) fill, `--ds-gray-1000` text, `1px` `--ds-gray-alpha-300` border.
- **Right Action Cluster:** Compact filter chip (`Filter` + shortcut `F`), `Autopilot On ▾` toggle pill (`--ds-gray-100` fill, `1px` hairline), and `Agent` action button.

```yaml
rounded:
  none: "0px"
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
```

---

## 5. Layout Principles

- **4px / 8px Baseline Spacing Scale:** Anchored directly to `--geist-space`: `4px` (`1x`), `8px` (`2x`), `12px` (`3x`), `16px` (`4x`), `24px` (`6x`), `32px` (`8x`), `40px` (`10x`), `64px` (`16x`).
- **Container Widths:** Marketing & documentation shells cap at `--geist-page-width: 1200px` centered with `24px` page margins; dense operational dashboards expand up to `--ds-page-width: 1400px` or fluid `100%` with a fixed sidebar.
- **Sidebar Rail + Main Pane Proportions:**
  - *Top Header:* `64px` height (`--header-height`), `1px` bottom hairline (`--header-border-bottom`), `backdrop-filter` or `92%` translucent surface.
  - *Sub-Toolbar:* `44px–46px` height (`--header-sub-menu-height`) for breadcrumbs and pill tab bars.
  - *Left Rail:* `240px` fixed width (`flex-shrink: 0`) on desktop, collapsible drawer below `960px`.
  - *Main Workspace:* `flex: 1; min-width: 0;` divided by `1px` hairline grid lines rather than wide gutters.
- **Light / Dark Parity Rules:** Never invert colors mechanically. Light mode uses `#ffffff` cards over `#fafafa` canvas with `rgba(0,0,0,0.08)` hairlines; Dark mode uses `#0a0a0a` cards over `#000000` canvas with `rgba(255,255,255,0.14)` hairlines (`--ds-shadow-border-base`).
- **Responsive Breakpoints:**
  - *Mobile (`<= 600px`):* Single column, `16px` horizontal padding, sidebar collapses to top-bar sheet, display headings scale to `<= 32px`.
  - *Tablet (`601px – 960px`):* Collapsible sidebar rail, 2-column bento grids.
  - *Desktop (`>= 961px`, target `1280px+`):* Persistent `240px` sidebar rail, multi-column telemetry grids, full inline table metadata clusters.
- **Keyboard-First Ergonomics:** Every primary search/command entry exposes `Ctrl K` / `⌘K`; list views support `j`/`k` row focus; all interactive elements preserve visible `--ds-focus-ring` outlines on `:focus-visible`.

```yaml
spacing:
  base: "4px"
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "16": "64px"
  page-margin: "24px"
  page-width: "1200px"
  workspace-width: "1400px"
  sidebar-width: "240px"
  header-height: "64px"
```

---

## 6. Design System Notes for Stitch Generation

### Atmosphere Keywords
`Precision Engineering` · `1px Hairline Grid` · `Obsidian & Alabaster Parity` · `High-Density Telemetry` · `Keyboard-First` · `Tabular Monospace` · `Zero-Fluff Chrome`

### Canonical Color Quick-Reference
- **Light Canvas / Surface:** Paper Mist `#fafafa` / Pure Alabaster `#ffffff` / Ink `#171717` / Hairline `#00000014`
- **Dark Canvas / Surface:** True Void `#000000` / Deep Obsidian `#0a0a0a` / Crisp Snow `#ededed` / Hairline `#ffffff25`
- **Interactive Cobalt:** `#0072f5` (Focus/Primary), `#0068d6` (Light Link), `#52a8ff` (Dark Link)
- **Telemetry Accents:** Signal Emerald `#45a557`, Telemetry Amber `#ffb224`, Alert Crimson `#e5484d`, Channel Teal `#12a594`, Workbench Violet `#8e4ec6`

### Concrete Component Prompts for MoniBot Screens

1. **MoniBot Overview Dashboard (KPI Grid + Live Activity Feed):**
   > Build a desktop MoniBot observability dashboard using the Geist × Linear design system in Dark Mode (`#000000` canvas, `#0a0a0a` elevated cards, `1px` `#ffffff25` shadow-borders). Include a `240px` left sidebar rail with collapsible Monitor Groups and a `Ctrl K` search trigger, a `44px` breadcrumb header with a pill tab bar (`Overview`, `Activity`, `Signals`, `Issues`), a flush 4-column bento KPI grid (`6px` radius, `Geist Mono` `tabular-nums` uptime/latency/error-rate readouts with Signal Emerald `#62c073` and Telemetry Amber `#f2a20d` delta pills), and a compact `36px`-row live incident stream below.

2. **MoniBot High-Density Monitors & Checks Table:**
   > Build a MoniBot Monitors list screen in Light Mode (`#fafafa` canvas, `#ffffff` table surface, `#171717` primary text, `1px` `#00000014` hairline dividers). Top toolbar features a `32px` segmented view switcher (`All`, `Degraded`, `Paused`), inline filter chips, and an `Autopilot On` toggle. Render a high-density data table with `36px` row height where each row displays a `14px` status icon, `Geist Mono` `tabular-nums` monitor ID (`MON-042`), endpoint title, inline region/protocol tags, `p95` latency in milliseconds, last-checked relative timestamp, and `j`/`k` keyboard-focus highlight with a `2px` `#0072f5` left accent bar.

3. **MoniBot Incident / Monitor Detail Inspector:**
   > Build a MoniBot Monitor Detail view with a split main pane and right metadata rail (`280px`) using Geist `6px` geometry and `1px` hairline dividers. Left pane includes a breadcrumb header (`Production › api-gateway-us-east`), pill tab bar (`Overview`, `Traces`, `Alerts`), a `24px`-padded latency/status timeline card, and a monospace payload/response log block (`Geist Mono` `13px`, `tabular-nums`). Right rail displays structured key-value properties (Status pill, Severity, Assignee avatar, Check Interval, Region, Webhook) with `32px` secondary outline action buttons and a `3`-way theme switcher in the header.
