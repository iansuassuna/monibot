---
name: "ObservaVoice"
description: "A developer-first AI observability and calm conversational voice design system uniting Langfuse's hairline technical precision, ElevenLabs' serene voice surfaces, and Perplexity/NotebookLM inline RAG citation patterns."
---

# ObservaVoice Design System

## 1. Visual theme and atmosphere

ObservaVoice bridges two distinct operational moods within one cohesive interface: **high-density AI observability** and **calm conversational voice interaction**.

From **Langfuse**, the system inherits a crisp, utilitarian developer workbench aesthetic—bright neutral paper canvases (`#FFFFFF`, `#F4F4F4`), `1px` hairline structural borders (`#DEDFE0`, `#D0D5D2`), razor-sharp charcoal ink (`#212121`), tabular monospace telemetry, keyboard keycap badges (`L`, `G`, `S`, `D`, `A`), optional `6px` crosshair corner ticks on hero and comparison frames, and electric highlighter yellow (`#FBFF7A`) reserved strictly for high-signal text emphasis and token diffs.

From **ElevenLabs Conversational AI** and **ChatGPT Voice**, the system adopts a serene, human-centric conversational layer: a generous `24px`-rounded floating voice card, a `rounded-full` `Chat` / `Voice` segmented toggle, and an organic textured blue-sage-gold orb that communicates agent state (`idle`, `listening`, `searching_rag`, `thinking`, `speaking`) through gentle luminance and breathing cadence rather than noisy chrome.

From **Perplexity** and **Google NotebookLM**, the system integrates compact, non-intrusive inline RAG citations (`[1]` chips and domain pills), cosine similarity tiers, lightweight hover preview popovers, and clean syntax-highlighted code excerpts—allowing engineers to inspect retrieval grounding without breaking reading flow.

---

## 2. Color palette and roles

The palette is anchored in neutral architectural grays and charcoal ink for 90% of the surface area, reserving saturated hues strictly for interactive focus, pipeline stage differentiation, RAG similarity confidence, and calm voice states.

- **Primary Foundation (Light Mode):** `#FFFFFF` primary canvas, `#F4F4F4` elevated left rail and code wells, `#EBEBEB` subtle interactive fills and keycaps, `#DEDFE0` hairline structural borders, and `#D0D5D2` stronger input borders and crosshair ticks.
- **Typography Hierarchy:** `#212121` primary charcoal ink, `#6B6B66` secondary muted labels, and `#858585` tertiary timestamps, placeholders, and line numbers.
- **Accent & Interactive:** `#1863DC` primary interactive blue, `#0056A7` deep hover/active blue, `#FBFF7A` electric highlighter yellow (decorative highlight and diff emphasis paired with `#212121` ink), `#B5AFEA` soft lavender (LLM span container), `#BBA0FF` bright lavender (TTS span accent), and `#4E4B66` deep slate-violet ink.
- **Dark Mode Parity:** Deliberate dark slate-charcoal surfaces (`#111214` canvas, `#181A1D` elevated rail, `#22252A` subtle fill, `#2C3036` hairline border) paired with `#F3F4F6` primary ink and softened interactive tones—never a naive color inversion.
- **Semantic Voice States & RAG Similarity Tiers:** Distinct, WCAG AA-compliant pairs for `idle`, `listening`, `searching_rag`, `thinking`, and `speaking`, plus `sim-high` (`>=0.85`), `sim-moderate` (`0.65–0.84`), and `sim-low` (`<0.65`).

```yaml
colors:
  highlighter: "#FBFF7A"
  on-highlighter: "#212121"
  light:
    canvas: "#FFFFFF"
    on-canvas: "#212121"
    surface: "#F4F4F4"
    on-surface: "#212121"
    surface-subtle: "#EBEBEB"
    on-surface-subtle: "#212121"
    border-hairline: "#DEDFE0"
    border-strong: "#D0D5D2"
    ink-primary: "#212121"
    ink-secondary: "#6B6B66"
    ink-tertiary: "#858585"
    primary: "#1863DC"
    on-primary: "#FFFFFF"
    primary-hover: "#0056A7"
    on-primary-hover: "#FFFFFF"
    lavender-soft: "#B5AFEA"
    on-lavender-soft: "#212121"
    lavender-bright: "#BBA0FF"
    on-lavender-bright: "#212121"
    slate-violet: "#4E4B66"
    on-slate-violet: "#FFFFFF"
    # Pipeline & RAG Similarity Tiers
    sim-high: "#0D7A5F"
    on-sim-high: "#FFFFFF"
    sim-high-bg: "#E6F5F0"
    on-sim-high-bg: "#084C3B"
    sim-moderate: "#9A5B00"
    on-sim-moderate: "#FFFFFF"
    sim-moderate-bg: "#FEF6E6"
    on-sim-moderate-bg: "#613800"
    sim-low: "#B42318"
    on-sim-low: "#FFFFFF"
    sim-low-bg: "#FEECEB"
    on-sim-low-bg: "#7A160E"
    # Calm Voice States
    voice-idle: "#EBEBEB"
    on-voice-idle: "#212121"
    voice-listening: "#E8F0FE"
    on-voice-listening: "#0056A7"
    voice-searching: "#E6F5F0"
    on-voice-searching: "#084C3B"
    voice-thinking: "#EEECFB"
    on-voice-thinking: "#4E4B66"
    voice-speaking: "#E3EEF9"
    on-voice-speaking: "#0056A7"
  dark:
    canvas: "#111214"
    on-canvas: "#F3F4F6"
    surface: "#181A1D"
    on-surface: "#F3F4F6"
    surface-subtle: "#22252A"
    on-surface-subtle: "#F3F4F6"
    border-hairline: "#2C3036"
    border-strong: "#3A3F47"
    ink-primary: "#F3F4F6"
    ink-secondary: "#A1A1AA"
    ink-tertiary: "#71717A"
    primary: "#6BA6FF"
    on-primary: "#0A192F"
    primary-hover: "#8AB9FF"
    on-primary-hover: "#0A192F"
    lavender-soft: "#9B93E0"
    on-lavender-soft: "#111214"
    lavender-bright: "#B69AFF"
    on-lavender-bright: "#111214"
    slate-violet: "#C7C3E8"
    on-slate-violet: "#1A1829"
    # Pipeline & RAG Similarity Tiers
    sim-high: "#4ADEAA"
    on-sim-high: "#06261C"
    sim-high-bg: "#102A22"
    on-sim-high-bg: "#6EE7B7"
    sim-moderate: "#FBBF24"
    on-sim-moderate: "#261A00"
    sim-moderate-bg: "#2A2110"
    on-sim-moderate-bg: "#FCD34D"
    sim-low: "#F87171"
    on-sim-low: "#2C0B0E"
    sim-low-bg: "#2C1414"
    on-sim-low-bg: "#FCA5A5"
    # Calm Voice States
    voice-idle: "#22252A"
    on-voice-idle: "#D4D4D8"
    voice-listening: "#132540"
    on-voice-listening: "#8AB9FF"
    voice-searching: "#102A22"
    on-voice-searching: "#6EE7B7"
    voice-thinking: "#232038"
    on-voice-thinking: "#C7C3E8"
    voice-speaking: "#13283C"
    on-voice-speaking: "#93C5FD"
```

---

## 3. Typography rules

ObservaVoice pairs a geometric display sans (**Mulish**) for crisp hero headlines and section headers with a clean neo-grotesque UI sans (**Instrument Sans**) for dense observability tables, navigation, and conversational transcripts. All quantitative telemetry—latencies (`142ms`), token counts (`1,248 tok`), cosine similarity scores (`0.91`), keyboard shortcut keycap badges (`L`, `G`, `S`, `D`, `A`), and inline/block code excerpts—uses **Spline Sans Mono** with `font-variant-numeric: tabular-nums` so columns align vertically without jitter during live trace streaming.

```yaml
typography:
  display-lg:
    fontFamily: "Mulish"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Mulish"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.4px
  headline-lg-mobile:
    fontFamily: "Mulish"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Mulish"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
    fontFeature: "\"tnum\" 1"
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
    fontFeature: "\"tnum\" 1"
```

---

## 4. Component stylings

Elevation is flat and structural: observability surfaces rely on `1px solid` hairline borders (`#DEDFE0`) rather than heavy drop shadows. Only floating popovers and the calm voice card use soft, diffused ambient shadows (`0 8px 24px rgba(33, 33, 33, 0.08)`).

### Core Primitives
- **Button:** Two structural dialects—sharp developer buttons (`6px` radius, `34px` height, `12px` horizontal padding) in the observability workbench, and calm pill buttons (`9999px` radius, `40px` height) in the conversational voice card. Primary uses `#212121` fill with `#FFFFFF` ink (light) or `#F3F4F6` with `#111214` ink (dark); Secondary uses `#FFFFFF` with `1px solid #DEDFE0`; Ghost uses transparent background with `#EBEBEB` hover.
- **Card:** Observability cards use `8px` radius, `1px solid #DEDFE0`, and `16px` internal padding. Calm floating voice cards use `24px` radius, `1px solid #DEDFE0`, and `20px`–`24px` padding.
- **Navigation:** Persistent `240px` left rail on `#F4F4F4` with `1px solid #DEDFE0` right divider, grouped into compact vertical sections (`Community Stats`, `Traces`, `Evals`, `Prompts`) with muted `12px` headers and tabular counts right-aligned in `#6B6B66`.
- **Input:** Observability ask/search bar (`36px`–`40px` height, `6px` radius, `1px solid #D0D5D2`) featuring an inline right-aligned keycap hint (`A`) and square submit button; voice/chat composer uses a `9999px` pill input paired with a circular mic/phone trigger.
- **Keycap Badge:** `20px × 20px` square `4px`-radius badge in `#EBEBEB` with `1px solid #D0D5D2`, `1px` bottom lip, and `11px` uppercase `Spline Sans Mono` (`L`, `G`, `S`, `D`, `A`).

### (a) AI Observability Latency Waterfall & Prompt/RAG Playground Comparison Cards
- **Latency Waterfall & Tabular Trace Rows (`STT -> RAG -> LLM -> TTS -> E2E`):**
  - Each trace row is `36px` tall with `1px solid #DEDFE0` bottom hairline and `12px` horizontal padding.
  - Pipeline stages render as `8px`-tall horizontal bars (`4px` radius) positioned proportionally along a shared time axis: **STT** (`#1863DC`), **RAG** (`#0D7A5F`), **LLM** (`#B5AFEA` with `#4E4B66` border/label), **TTS** (`#BBA0FF`), and **E2E** summary bar (`#212121`).
  - Right-aligned `Spline Sans Mono` columns display exact stage duration (`142ms`), token count (`412 tok`), and cost (`$0.0014`) using `tabular-nums`.
- **Side-by-Side Prompt / RAG Playground Comparison Cards:**
  - Two-column `1px solid #DEDFE0` grid with optional `6px` crosshair corner ticks (`#D0D5D2`) at the four outer vertices of the comparison frame.
  - Header bar includes model selector pill, `Diff` toggle switch, and primary `Run All` button with keycap shortcut.
  - When `Diff` is active, changed prompt variables or divergent RAG-grounded output spans receive an inline `#FBFF7A` highlighter wash with `#212121` ink.

### (b) Inline RAG Source Citations, Similarity Badges, Hover Popovers & Code Excerpts
- **Inline Citation Chips:** Numeric `[1]` pill (`18px` height, `4px` radius, `#EBEBEB` fill, `11px` `Spline Sans Mono` `#212121`) placed inline at sentence boundaries without disrupting line height, optionally paired with a compact domain pill (`docs.langfuse.com`, `12px` favicon + `#6B6B66` label).
- **Cosine Similarity Score Badges:** `20px`-tall pill (`4px` radius) pairing a status dot/icon with a `tabular-nums` score:
  - **High (`>= 0.85`):** `#E6F5F0` fill, `#084C3B` ink (e.g., `● 0.91 High`).
  - **Moderate (`0.65–0.84`):** `#FEF6E6` fill, `#613800` ink (e.g., `◐ 0.74 Med`).
  - **Low / Warning (`< 0.65`):** `#FEECEB` fill, `#7A160E` ink (e.g., `▲ 0.58 Low`).
- **Hover Preview Popover:** `320px` max-width floating card (`8px` radius, `1px solid #DEDFE0`, `0 8px 24px rgba(33,33,33,0.08)` shadow) showing document title, domain, highlighted chunk excerpt, similarity badge, and a `Jump to trace span →` action.
- **Syntax-Highlighted Code Excerpts:** `#F4F4F4` (light) / `#181A1D` (dark) well with `1px solid #DEDFE0`, `6px` radius, `Spline Sans Mono` `13px`, `#858585` line numbers, and a top-right copy button.

### (c) Calm Voice-Agent State Pills & Orb/Waveform Indicators
- **Chat / Voice Segmented Toggle:** `rounded-full` (`9999px`) capsule (`#EBEBEB` track or frosted translucent surface over textured blue-sage-gold backdrop) with `#FFFFFF` active pill, `#212121` ink, and `150ms` smooth slide.
- **Organic Textured Orb & Waveform:** `56px`–`88px` circular orb with soft radial blue-sage-gold mesh and subtle grain texture, paired with a minimal 4-bar / sine waveform (`2px` stroke) that stays still when `idle` and breathes gently when active.
- **Five Calm Semantic States:**
  - `idle`: Neutral stone pill (`#EBEBEB` / `#212121`), static orb.
  - `listening`: Calm cerulean (`#E8F0FE` / `#0056A7`), slow `2400ms` orb scale breath (`1.0 -> 1.04`).
  - `searching_rag`: Serene teal-emerald (`#E6F5F0` / `#084C3B`), subtle horizontal shimmer across waveform.
  - `thinking`: Soft lavender (`#EEECFB` / `#4E4B66`), gentle opacity pulse (`0.75 -> 1.0`).
  - `speaking`: Warm cerulean-slate (`#E3EEF9` / `#0056A7`), responsive 4-bar audio cadence.
- **Accessibility & Motion Restraint:** Status pill container uses `role="status"` and `aria-live="polite"` so screen readers announce state transitions without interrupting speech. All continuous animations disable under `@media (prefers-reduced-motion: reduce)`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  popover-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  orb-breathe:
    duration: 2400ms
    delay: 0ms
    timingFunction: ease-in-out
  drawer-slide:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

---

## 5. Layout principles

ObservaVoice uses a **4px / 8px base spacing scale** to balance dense telemetry tables with generous breathing room around the conversational voice card.

- **Max Widths & Dual-Mode Topology:**
  - **Observability Workbench:** Full-bleed `1440px` max-width shell with a persistent `240px` left rail and a fluid main canvas (`1200px` max-width for centered hero/playground frames).
  - **Calm Floating Voice Card:** `380px`–`420px` width floating card (`24px` radius) docked bottom-right or centered over a textured ambient backdrop, keeping at least `24px` viewport margin.
- **Vertical Rhythm:** `4px` micro-gaps inside keycaps and citation chips, `8px` between inline badges, `12px`–`16px` inside observability cards, `24px` between major workbench panels, and `48px` section breaks.
- **Responsive Breakpoints:**
  - `sm` (`640px`): Single-column stacked trace cards; left rail collapses into a top drawer trigger; floating voice card spans `calc(100% - 32px)`.
  - `md` (`768px`): Two-column prompt comparison collapses to tabbed view; waterfall keeps `STT -> E2E` summary bar visible.
  - `lg` (`1024px`): Persistent `240px` left rail locks open beside the main observability canvas.
  - `xl` (`1280px`): Full side-by-side Prompt/RAG Playground comparison + docked `400px` voice-agent inspector.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  section: 48px
  rail: 240px
  voice-card: 400px

rounded:
  xs: 4px
  DEFAULT: 6px
  md: 8px
  lg: 16px
  xl: 24px
  full: 9999px
```

---

## 6. Stitch generation notes

- **Atmosphere Keywords:** `hairline-precision`, `developer-workbench`, `calm-conversational`, `tabular-telemetry`, `editorial-citations`, `paper-and-charcoal`, `organic-orb`, `high-signal-minimalism`.
- **Canonical Color Names & Hex Codes:**
  - Canvas White `#FFFFFF`, Rail Stone `#F4F4F4`, Subtle Fill `#EBEBEB`, Hairline Border `#DEDFE0`, Strong Hairline `#D0D5D2`
  - Charcoal Ink `#212121`, Muted Ink `#6B6B66`, Tertiary Ink `#858585`
  - Electric Highlighter `#FBFF7A`, Interactive Blue `#1863DC`, Deep Blue `#0056A7`
  - Soft Lavender `#B5AFEA`, Bright Lavender `#BBA0FF`, Slate Violet `#4E4B66`
  - Similarity High `#0D7A5F` (`#E6F5F0`), Similarity Moderate `#9A5B00` (`#FEF6E6`), Similarity Low `#B42318` (`#FEECEB`)
- **Three Plain-Language Component Prompts:**
  1. **Latency Waterfall & Trace Workbench:** *"Create a desktop AI observability trace inspector on a white `#FFFFFF` canvas with a `240px` `#F4F4F4` left rail and `1px solid #DEDFE0` borders. Show a tabular latency waterfall breaking down `STT`, `RAG`, `LLM`, `TTS`, and `E2E` spans with color-coded `8px` horizontal bars, `Spline Sans Mono` tabular millisecond timings, token counts, and a side-by-side Prompt/RAG Playground comparison card with `6px` crosshair corner ticks, a `Run All` button, and `#FBFF7A` diff highlights."*
  2. **RAG Citation & Grounding Card:** *"Create a clean RAG answer and source verification card on `#FFFFFF` with `1px solid #DEDFE0` borders. Include a concise answer paragraph with inline `[1]` citation chips and `docs.langfuse.com` domain pills, a `320px` hover preview popover showing the retrieved chunk, cosine similarity score badges (`0.91` green, `0.74` amber, `0.58` red), and a `#F4F4F4` syntax-highlighted code excerpt block with line numbers."*
  3. **Calm Voice-Agent State Bar & Floating Card:** *"Create a calm `400px` floating conversational AI card (`24px` radius) over a soft blue-sage-gold textured backdrop. Place a `rounded-full` `Chat` / `Voice` segmented toggle at the top, an organic textured circular orb inside the card, five compact state pills (`idle`, `listening`, `searching_rag`, `thinking`, `speaking`) with subtle 4-bar waveform indicators, and a bottom pill composer with a circular phone/mic button."*
