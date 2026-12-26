---
name: "Element Compound & Element Call"
description: "Canonical 6-section design system for Element Compound Design Tokens and the Element Call media shell, tailored for seamless iframe embedding in MoniBot /room/[sessionId]."
---

## 1. Visual Theme & Atmosphere

Element Compound paired with the Element Call shell is a **technical, precision-engineered dark-first media interface** built for low-latency audio/video communication. Its primary `.cpd-theme-dark` surface (`#101317`) establishes a quiet, near-black obsidian canvas that eliminates visual glare around live video feeds, while `.cpd-theme-light` (`#ffffff`) provides a crisp, high-clarity daytime counterpart for host environments that follow system appearance.

Rather than relying on heavy drop shadows or decorative glassmorphism, depth is constructed through **stepped neutral tonal layers** (`gray-100` through `gray-400`), **1px hairline structural borders**, and **container-aware geometry**. Video tiles sit inside a 16px rounded frame (or flush 0px in edge-to-edge mode) with a subtle 4px hover margin, while active speaker and hand-raised states communicate priority through luminous gradient ring indicators (`#0d5cbd` to `#0dbda8` for speaking; `#efbb0b` to `#bc7a00` for hand-raised) separated from the media by a crisp 1px–2px canvas gap. The floating pill `CallFooter` control bar anchors the bottom of the shell with soft ambient elevation (`0px 0px 24px 0px #1b1d221a`) and responsive container-query adaptation so an embedded Element Call iframe inside MoniBot's `/room/[sessionId]` route feels native to the host page rather than boxed in.

---

## 2. Color Palette & Roles

All color tokens below are sourced verbatim from `@vector-im/compound-design-tokens` and `element-hq/element-call`. Color roles are organized into **Primary Foundation**, **Accent & Interactive**, **Typography & Text Hierarchy**, and **Functional States** across both `.cpd-theme-dark` (primary call-shell surface) and `.cpd-theme-light`.

### Primary Foundation (Call Container Surfaces & Borders)

- **Canvas & Shell Background:** Dark mode anchors on `--cpd-color-theme-bg` / `--cpd-color-bg-canvas-default` (`#101317`), stepping up through `--cpd-color-bg-subtle-tertiary` (`#14171b`, `gray-100`), `--cpd-color-bg-canvas-disabled` (`#181a1f`, `gray-200`), `--cpd-color-bg-subtle-secondary` / `--video-tile-background` / `--cpd-color-bg-canvas-default-level-1` (`#1d1f24`, `gray-300`), and `--cpd-color-bg-subtle-primary` / dark `CallFooter` solid pill bar (`#26282d`, `gray-400`). Light mode reverses cleanly from `#ffffff` (`canvas-default` / `level-1`) through `#fbfcfd` (`gray-100`), `#f7f9fa` (`gray-200`), `#f0f2f5` (`gray-300`, `--video-tile-background`), and `#e1e6ec` (`gray-400`).
- **Separators & Subtle Borders:** Structural hairlines use `--cpd-color-separator-primary` (`#26282d` dark / `#e1e6ec` light) and `--cpd-color-separator-secondary` (`#1d1f24` dark). Interactive outlines step from `--cpd-color-border-disabled` (`#323539` dark / `#cdd3da` light), `--cpd-color-border-interactive-secondary` (`#3c3f44` dark / `#bdc4cc` light — default video tile outline), and `--cpd-color-border-interactive-primary` (`#656c76` dark / `#818a95` light) to `--cpd-color-border-interactive-hovered` (`#a3aab4` dark / `#4c5158` light — hovered tile outline).
- **Dark Alpha Wave Overlays:** Concentric speaking audio waves behind tile avatars use translucent lavender-gray tints: `gray-200` `hsla(286, 31%, 82%, 0.04)`, `gray-300` `hsla(280, 41%, 90%, 0.06)`, and `gray-400` `hsla(270, 37%, 93%, 0.10)`.

### Accent & Interactive

- **Primary Accent (Compound Green):** `--cpd-color-bg-accent-rest` (`#129a78` dark / `#007a61` light), hover (`#17ac84` dark / `#006b52` light), pressed (`#1fc090` dark / `#005c45` light), and subtle container (`#001f0e` dark / `#f1fbf6` light).
- **Focus Ring:** `--cpd-color-border-focused` (`#4187eb` dark `blue-900` / `#0467dd` light `blue-900`).

### Typography & Text Hierarchy

- **Primary Text (`gray-1400`):** `--cpd-color-text-primary` (`#ebeef2` dark / `#1b1d22` light) for participant names, headings, and active control labels.
- **Secondary Text (`gray-900`):** `--cpd-color-text-secondary` (`#808994` dark / `#656d77` light) for device status, subtitles, and metadata.
- **Disabled Text (`gray-800`):** `--cpd-color-text-disabled` (`#656c76` dark / `#818a95` light) for muted/unavailable controls.

### Functional States

- **Critical / Hangup (`red-900`):** `--cpd-color-bg-critical-primary` (`#fd3e3c` dark / `#d51928` light), hover (`#ff665d` dark / `#bc0f22` light), subtle (`#3e0000` dark / `#fff7f6` light), and border-subtle (`#710000` dark / `#ffc5bc` light).
- **Warning (`orange-900`):** `--cpd-color-text-warning-primary` (`#da670d` dark / `#bc4500` light).
- **Info (`blue-1100`):** `--cpd-color-text-info-primary` (`#7aacf4` dark / `#064ab1` light).
- **Hand-Raised (`yellow-1200` / `yellow-900`):** `#efbb0b` to `#bc7a00` gradient indicator.

```yaml
colors:
  hand-raised-start: "#efbb0b"
  hand-raised-end: "#bc7a00"
  speaking-start: "#0d5cbd"
  speaking-end: "#0dbda8"
  dark:
    primary: "#129a78"
    on-primary: "#101317"
    surface: "#101317"
    on-surface: "#ebeef2"
    subtle-tertiary: "#14171b"
    canvas-disabled: "#181a1f"
    video-tile-bg: "#1d1f24"
    call-footer-bg: "#26282d"
    separator-primary: "#26282d"
    separator-secondary: "#1d1f24"
    border-disabled: "#323539"
    border-interactive-secondary: "#3c3f44"
    border-interactive-primary: "#656c76"
    border-interactive-hovered: "#a3aab4"
    border-focused: "#4187eb"
    text-primary: "#ebeef2"
    text-secondary: "#808994"
    text-disabled: "#656c76"
    accent-rest: "#129a78"
    accent-hover: "#17ac84"
    accent-pressed: "#1fc090"
    accent-subtle: "#001f0e"
    critical-primary: "#fd3e3c"
    critical-hover: "#ff665d"
    critical-subtle: "#3e0000"
    critical-border-subtle: "#710000"
    warning-primary: "#da670d"
    info-primary: "#7aacf4"
  light:
    primary: "#007a61"
    on-primary: "#ffffff"
    surface: "#ffffff"
    on-surface: "#1b1d22"
    subtle-tertiary: "#fbfcfd"
    canvas-disabled: "#f7f9fa"
    video-tile-bg: "#f0f2f5"
    call-footer-bg: "#ffffff"
    separator-primary: "#e1e6ec"
    border-disabled: "#cdd3da"
    border-interactive-secondary: "#bdc4cc"
    border-interactive-primary: "#818a95"
    border-interactive-hovered: "#4c5158"
    border-focused: "#0467dd"
    text-primary: "#1b1d22"
    text-secondary: "#656d77"
    text-disabled: "#818a95"
    accent-rest: "#007a61"
    accent-hover: "#006b52"
    accent-pressed: "#005c45"
    accent-subtle: "#f1fbf6"
    critical-primary: "#d51928"
    critical-hover: "#bc0f22"
    critical-subtle: "#fff7f6"
    critical-border-subtle: "#ffc5bc"
    warning-primary: "#bc4500"
    info-primary: "#064ab1"
```

---

## 3. Typography Rules

Compound uses **Inter** (`400` Regular, `500` Medium, `600` SemiBold) for all UI chrome, participant name tags, and call headings, paired with **Inconsolata** (`400` Regular, `700` Bold) for room IDs, session diagnostics, and technical metadata.

- **Scale & Optical Tracking:** Body sizes step from `body-xs` (`12px` / `0.6875rem`, `+0.0048em`) through `body-sm` (`13px` / `0.8125rem`, `-0.0031em`), `body-md` (`15px` / `0.9375rem`, `-0.0088em`), and `body-lg` (`17px` / `1.0625rem`, `-0.0128em`). Heading sizes step from `heading-sm` (`20px` / `1.25rem`, `-0.0166em`) through `heading-md` (`24px` / `1.5rem`, `-0.0195em`), `heading-lg` (`28px` / `1.75rem`, `-0.0209em`), and `heading-xl` (`32px` / `2rem`, `-0.0216em`).
- **Line Heights:** `1` (`minimum`) for compact icon-adjacent badges and single-line counters, `1.25` (`tight`) for all `heading-*` levels, and `1.5` (`regular`) for all `body-*` levels.

```yaml
typography:
  heading-xl:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.0216em
  heading-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.0209em
  heading-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.0195em
  heading-sm:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.0166em
  body-lg:
    fontFamily: "Inter"
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.0128em
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: -0.0088em
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: -0.0031em
  body-xs:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: 0.0048em
  mono-sm:
    fontFamily: "Inconsolata"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0em
```

---

## 4. Component Stylings

### Core Primitives & Elevation

- **Border Widths:** `0.5px` (ultra-thin dividers), `1px` (default tile outlines and separators), `2px` (hovered tiles, focus rings, hand-raised gap), and `4px` (indicator ring inset).
- **Elevation Tokens:** Subtle surface shadow `0px 1px 2px 0px rgba(16, 24, 40, 0.05)`; small chip shadow `--small-drop-shadow: 0px 1.2px 2.4px 0px rgba(0, 0, 0, 0.15)`; floating bar shadow `--big-drop-shadow: 0px 0px 24px 0px #1b1d221a`.

### Video Tile (`GridTile` / `MediaView`)

- **Framing & Surface:** Uses `--media-view-border-radius: 16px` (`0px` when `edgeToEdge` is active) and `--hover-space-margin: 4px`. Background is solid `--video-tile-background` (`#1d1f24` dark / `#f0f2f5` light) with a `1px` outline (`#3c3f44` dark / `#bdc4cc` light).
- **Hover State:** Outline thickens to `2px` in `--cpd-color-border-interactive-hovered` (`#a3aab4` dark / `#4c5158` light).
- **Tile Avatar & Audio Waves:** Centered avatar scales to `50cqmin` at rest and `38cqmin` when speaking waves are active, surrounded by concentric pill-shaped (`9999px`) alpha waves expanding at `+20px`, `+60px`, `+100px`, and `+140px`.

### Speaking & Hand-Raised Indicators

- **Speaking Border:** Rendered via a gradient pseudo-element at `inset: -4px` with `border-radius: 20px`, layering `linear-gradient(119deg, rgba(13, 92, 189, 0.7), rgba(13, 189, 168, 0.7))` over `linear-gradient(119deg, rgba(13, 92, 189, 0.9), rgba(13, 189, 168, 0.9))`, separated from the tile by a `1px` canvas-colored gap outline (`#101317` dark / `#ffffff` light).
- **Hand-Raised Border:** Rendered at `inset: -4px` with `border-radius: 20px` using the yellow gradient `#efbb0b` to `#bc7a00`, separated from the tile by a `2px` canvas-colored gap outline.

### Floating Call Control Bar (`CallFooter`) & Name Tag

- **CallFooter Geometry:** A 3-column grid (`1fr auto 1fr`) with `padding-inline: 24px` (plus `env(safe-area-inset-*)`) and `padding-block: 40px` (`32px` at `<=800px` height, `16px` at `<=400px` height). The central solid pill container (`border-radius: 9999px`) uses `#26282d` in dark mode and `#ffffff` in light mode with `--big-drop-shadow`.
- **Button Groups:** `md` size uses `gap: 8px` and `padding: 12px`; `lg` size uses `gap: 16px` and `padding: 16px`. Hangup button uses `--cpd-color-bg-critical-primary` (`#fd3e3c` dark / `#d51928` light).
- **Name Tag Chip:** Pill radius (`9999px`), `padding: 4px` (with `padding-inline: 8px` for the label), solid `canvas-default` background (`#101317` dark / `#ffffff` light), and `--small-drop-shadow`.
- **Header Overlay:** Sticky top bar with a fade gradient from `transparent` to `canvas-default` and a `24px` filler height.

```yaml
rounded:
  none: 0px
  sm: 4px
  DEFAULT: 8px
  md: 12px
  tile: 16px
  tile-ring: 20px
  full: 9999px
motion:
  overlay-fade:
    duration: 180ms
    delay: 0ms
    timingFunction: ease-out
  tile-hover:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
```

---

## 5. Layout Principles

### Spacing Scale

All layout rhythm derives from a **4px base spacing unit** (`--cpd-space-scale`): `1x = 4px`, `2x = 8px`, `3x = 12px`, `4x = 16px`, `5x = 20px`, `6x = 24px`, `8x = 32px`, `10x = 40px`, `12x = 48px`, `16x = 64px`, and `24x = 96px`.

### iframe Embedding Rules (`/room/[sessionId]`) & Container Breakpoints

Element Call evaluates **CSS container queries against the iframe root** (`container-type: size`), not the outer browser viewport. To blend seamlessly inside MoniBot's `/room/[sessionId]` route:

1. **Match Host Theme Polarity:** Pass `?theme=dark` (`.cpd-theme-dark`, `#101317`) or `?theme=light` (`.cpd-theme-light`, `#ffffff`) to align the iframe root with MoniBot's outer room chrome, or wrap the iframe in `#101317` / `#ffffff` with zero outer border so the sticky top gradient and `CallFooter` appear native.
2. **Fluid Content Inset:** Horizontal content inset clamps between `16px` and `96px` via `clamp(16px, calc((100cqw - 900px) / 3), 96px)`.
3. **Container Width Breakpoints:**
   - `<= 750px`: Hide the brand logo in the sticky header.
   - `<= 500px`: Center footer control buttons and hide the layout switcher.
   - `<= 370px`: Hide the screen-share button (except in PiP mode when container height is `<= 400px`).
   - `<= 320px`: Hide raise-hand and invite actions.
4. **Container Height Breakpoints:** `CallFooter` block padding tightens from `40px` to `32px` at `<= 800px` height and `16px` at `<= 400px` height.

```yaml
spacing:
  space-1x: 4px
  space-2x: 8px
  space-3x: 12px
  space-4x: 16px
  space-5x: 20px
  space-6x: 24px
  space-8x: 32px
  space-10x: 40px
  space-12x: 48px
  space-16x: 64px
  space-24x: 96px
```

---

## 6. Design System Notes for Stitch Generation

- **Atmosphere Keywords:** `obsidian-technical`, `low-glare-media`, `hairline-precision`, `container-responsive`, `pill-anchored`, `calm-telepresence`.
- **Canonical Color Names & Hexes:**
  - Dark Shell Canvas: `#101317` | Dark Video Tile: `#1d1f24` | Dark Pill Footer: `#26282d` | Dark Hairline Border: `#3c3f44` | Dark Hover Border: `#a3aab4` | Dark Primary Text: `#ebeef2` | Dark Secondary Text: `#808994`
  - Light Shell Canvas: `#ffffff` | Light Video Tile: `#f0f2f5` | Light Hairline Border: `#bdc4cc` | Light Hover Border: `#4c5158` | Light Primary Text: `#1b1d22` | Light Secondary Text: `#656d77`
  - Compound Green Accent: `#129a78` (dark) / `#007a61` (light) | Hangup Critical Red: `#fd3e3c` (dark) / `#d51928` (light) | Focus Blue: `#4187eb` (dark) / `#0467dd` (light) | Hand-Raised Gold: `#efbb0b` -> `#bc7a00`

### Prompts for MoniBot `/room/[sessionId]` Embedding

1. **Full-Bleed Dark Room Shell (`/room/[sessionId]`):**
   > Design a desktop `/room/[sessionId]` live call workspace for MoniBot in dark mode (`#101317` canvas) that seamlessly embeds an Element Call iframe. Surround the `#101317` call stage with a subtle `1px` `#26282d` top header bar showing the session ID in Inconsolata `13px` and a collapsible right-hand MoniBot transcript drawer on `#14171b`. Inside the call stage, render a 2x2 grid of `16px`-rounded video tiles (`#1d1f24` fill, `1px` `#3c3f44` outline) with a luminous blue-to-teal speaking gradient ring (`inset -4px`, `20px` radius) on the active speaker, pill-shaped `#101317` name tag chips, and a centered floating `#26282d` pill `CallFooter` control bar with `#fd3e3c` hangup action.

2. **Compact Side-by-Side Embedded Call Pane (`<= 500px` Container Width):**
   > Design a responsive `/room/[sessionId]` split view where the Element Call iframe sits inside a `420px`-wide right-hand pane on `#101317` next to MoniBot's main canvas. Apply Element Call's container-query rules for `<= 500px`: hide the call header logo and layout switcher, center the floating `#26282d` pill control bar with `16px` block padding, stack two `16px`-rounded `#1d1f24` participant tiles with `4px` hover margins, and highlight a raised hand with the `#efbb0b` to `#bc7a00` gradient ring and `2px` `#101317` gap outline.

3. **Light-Mode Daytime Room Shell (`.cpd-theme-light`):**
   > Design a light-mode `/room/[sessionId]` view for MoniBot (`#ffffff` canvas) embedding Element Call with `.cpd-theme-light` tokens. Use `#f0f2f5` video tiles with `1px` `#bdc4cc` outlines (`2px` `#4c5158` on hover), `#1b1d22` primary Inter typography, `#656d77` secondary labels, `#007a61` Compound green accent indicators, and a floating `#ffffff` pill `CallFooter` with `0px 0px 24px 0px #1b1d221a` shadow and a `#d51928` hangup button.
