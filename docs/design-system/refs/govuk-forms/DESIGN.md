---
name: "MoniBot Research — GOV.UK v6.6.0 × Low-Fatigue Likert"
description: "GOV.UK Frontend v6.6.0 verified tokens paired with Typeform-inspired low-fatigue Likert progression for MoniBot's Portuguese SUS/TAM research questionnaires."
---

## 1. Visual Theme & Atmosphere

This design system pairs the **civic clarity and zero-ambiguity ergonomics of GOV.UK Frontend v6.6.0** with **Typeform-inspired low-fatigue questionnaire pacing** for MoniBot's Portuguese SUS (System Usability Scale) and TAM (Technology Acceptance Model) research studies.

- **Calm, authoritative, zero-bias posture:** Pure white reading surfaces (`#ffffff`) and cool, low-glare template backdrops (`#f4f8fb`) eliminate visual noise, decorative gradients, and emotional priming so participants rate MoniBot solely on their experience rather than form friction.
- **High-craft minimalism & tactile precision:** Crisp `2px` input borders (`#0b0c0c`), generous `44×44px` hit targets, and unmistakable yellow-and-black focus rings (`#ffdd00` / `#0b0c0c`) make every selection feel deliberate, reversible, and effortless across mouse, touch, and keyboard navigation.
- **Low-fatigue chunked progression:** Rather than overwhelming participants with a dense 20-row matrix, questions flow in a focused single-column reading lane (`max-w-2xl` / `672px`) with subtle section progress and explicit Portuguese Likert anchors, keeping cognitive load flat from item 1 through completion.

---

## 2. Color Palette & Roles

Every color role is anchored to the verified **GOV.UK Frontend v6.6.0** palette (`--govuk-frontend-version: "6.6.0"`). Light mode is the sole canonical polarity for research neutrality.

- **Primary Foundation:** `#ffffff` body background for maximum legibility; `#f4f8fb` template and surface tint for subtle page framing; `#8eb8dc` surface border, `#cecece` structural/hover border, and `#0b0c0c` high-contrast input border.
- **Accent & Interactive:** `#1d70b8` GOV.UK brand blue (`>= 5.1:1` contrast with `#ffffff`), `#1a65a6` default link, `#0f385c` link hover, `#54319f` visited link, and `#ffdd00` high-visibility focus highlight paired with `#0b0c0c` outer ring.
- **Typography & Text Hierarchy:** `#0b0c0c` primary ink (`19.5:1` on `#ffffff`), `#484949` secondary/hint ink (`9.0:1` on `#ffffff`), and `#ffffff` inverse text on brand/success/error fills.
- **Functional States:** `#ca3535` error red (`5.4:1` on `#ffffff`, used for inline error messages, `5px` left form-group rules, and error summary borders) and `#0f7a52` success green (`5.3:1` on `#ffffff`, used for primary submit/continue actions and completion confirmations).

```yaml
colors:
  brand: "#1d70b8"
  link: "#1a65a6"
  link-hover: "#0f385c"
  link-visited: "#54319f"
  focus-highlight: "#ffdd00"
  error: "#ca3535"
  on-error: "#ffffff"
  success: "#0f7a52"
  on-success: "#ffffff"
  surface-border: "#8eb8dc"
  structural-border: "#cecece"
  input-border: "#0b0c0c"
  light:
    primary: "#1d70b8"
    on-primary: "#ffffff"
    background: "#ffffff"
    on-background: "#0b0c0c"
    surface: "#f4f8fb"
    on-surface: "#0b0c0c"
    secondary-text: "#484949"
```

---

## 3. Typography Rules

GOV.UK Frontend v6.6.0 uses **GDS Transport** (`"GDS Transport", arial, sans-serif`) with `-webkit-font-smoothing: antialiased` and `-moz-osx-font-smoothing: grayscale`. Because GDS Transport is a proprietary UK government typeface not hosted on Google Fonts, **Public Sans** (a neutral civic neo-grotesque) serves as the hosted Google Fonts webfont equivalent alongside `"GDS Transport", arial, sans-serif` in fallback stacks.

- **Desktop vs. Mobile Body:** `19px` (`1.1875rem`, line-height `25px` / `1.3158`) on desktop (`>= 641px`) and `16px` (`1rem`, line-height `20px` / `1.25`) on mobile (`< 641px`).
- **Fieldset Legends (`m` / `l` / `xl`):** Bold (`700`) question prompts sized by hierarchy—`24px` (`m`), `36px` (`l`, `27px` mobile), and `48px` (`xl`, `32px` mobile).
- **Hints, Labels & Scale Endpoints:** Hints use `19px` desktop / `16px` mobile in `#484949`; radio labels use `19px` desktop / `16px` mobile in `#0b0c0c`; Likert scale endpoints (`Discordo totalmente` to `Concordo totalmente`) use `14px`–`16px` medium/regular weight for scannability without crowding.
- **Numeric Scale Values (`1–5`):** Always apply `font-variant-numeric: tabular-nums` (`fontFeature: "tnum"`) so `1`, `2`, `3`, `4`, `5` align identically across stacked and horizontal Likert rows.

```yaml
typography:
  display-xl:
    fontFamily: "Public Sans"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 50px
    letterSpacing: -0.5px
  display-xl-mobile:
    fontFamily: "Public Sans"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 35px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Public Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Public Sans"
    fontSize: 27px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Public Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Public Sans"
    fontSize: 19px
    fontWeight: 700
    lineHeight: 25px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Public Sans"
    fontSize: 19px
    fontWeight: 400
    lineHeight: 25px
    letterSpacing: 0px
  body-lg-mobile:
    fontFamily: "Public Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Public Sans"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0px
  scale-num:
    fontFamily: "Public Sans"
    fontSize: 19px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
    fontFeature: "tnum"
  caption-sm:
    fontFamily: "Public Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
```

---

## 4. Component Stylings

All interactive controls preserve GOV.UK v6.6.0's flat, shadow-free, border-driven geometry—except for the deliberate `2px` bottom bevel on action buttons and the dual-ring focus highlight.

- **Radios (`>= 44×44px`):** Each `.govuk-radios__item` uses `display: flex; position: relative; flex-wrap: wrap; margin-bottom: 10px`. The `<input type="radio">` has `width: 44px; height: 44px; touch-action: manipulation; opacity: 0; z-index: 1`. The `::before` outer circle is `40×40px` (`top: 2px; left: 2px; border: 2px solid #0b0c0c; border-radius: 50%`). The `::after` checked dot is `20px` solid (`top: 12px; left: 12px; border: 10px solid #0b0c0c; border-radius: 50%`). Labels use `padding: 7px 15px; max-width: calc(100% - 74px)`; item hints indent with `padding-left: 59px; padding-right: 15px; margin-top: -5px`.
- **AccessibleLikertRow (`1–5`):** A five-option radio group (`role="radiogroup"`) displaying tabular numbers `1` through `5` with explicit Portuguese endpoint anchors: **`Discordo totalmente` (1)** on the left/top and **`Concordo totalmente` (5)** on the right/bottom. Every option preserves the `44×44px` minimum hit target and clear `2px` `#0b0c0c` radio ring without pre-selected defaults.
- **Error Message & Error Summary:** Invalid groups apply `.govuk-form-group--error` (`border-left: 5px solid #ca3535; padding-left: 15px`) with bold `#ca3535` inline error copy above the options. At the top of the page, `.govuk-error-summary` (`border: 5px solid #ca3535; padding: 20px` desktop / `15px` mobile) lists anchor links to each unanswered question.
- **Fieldset & Hint Text:** Bold `.govuk-fieldset__legend` (`m` / `l` / `xl`) pairs with `.govuk-hint` (`#484949`, `margin-bottom: 15px`) to clarify SUS/TAM item context without biasing responses.
- **Section Progress Bar & Navigation Buttons:** A subtle `4px`–`6px` horizontal progress bar (`#cecece` track, `#1d70b8` fill, crisp `0px`–`2px` radius) communicates section pacing (`Bloco 1 de 3 · Pergunta 3 de 10`). Primary navigation uses GOV.UK button styling (`#0f7a52` background, `#ffffff` text, `2px` bottom shadow `#002d18`, `44px` min-height); secondary "Voltar" actions use `#f3f3f3` with `#0b0c0c` text and `0 2px 0 #858686` shadow.
- **Focus Ring System:** Keyboard focus on radios applies `box-shadow: 0 0 0 4px #ffdd00, 0 0 0 8px #0b0c0c`, thickens the radio ring border from `2px` to `4px`, and includes `forced-colors` fallback (`outline: 3px solid transparent; outline-offset: 1px`). Text links and buttons receive `#ffdd00` background fill with a `3px` `#0b0c0c` bottom border.

```yaml
rounded:
  none: 0px
  sm: 2px
  DEFAULT: 4px
  full: 9999px
```

---

## 5. Layout Principles

The layout adapts GOV.UK's two-thirds reading column into a distraction-free, single-column questionnaire flow.

- **Container & Reading Width:** `.govuk-width-container` caps at `960px` with `15px` mobile / `30px` tablet+ side margins; question content sits inside `.govuk-grid-column-two-thirds` (`~640px` / `max-w-2xl` / `672px`) so line lengths stay between 55 and 75 characters.
- **4px / 8px Baseline Rhythm:** All vertical and horizontal spacing derives from `4px` and `8px` multiples (`10px` radio item gap, `15px` error indent and form-group padding, `20px`–`30px` section spacing, `40px`–`50px` page breathing room).
- **Typeform-Inspired Chunked Pacing:** Group SUS (10 items) and TAM (12 items) into calm, themed blocks (e.g., 3–5 questions per screen or 1 focused card per step) with a quiet progress indicator at the top—never flashy animations or countdown timers.
- **Interaction & Keyboard Safety:** Maintain `>= 44×44px` touch targets on all controls. Support `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight` within radiogroups, `Space` to select, and `Enter` only on explicit navigation buttons—**never auto-advance** on radio click so participants can review or correct ratings without accidental skips.
- **Responsive Breakpoints & Likert Collapse:** GOV.UK breakpoints are `320px` (`20rem`), `641px` (`40.0625rem`), and `769px` (`48.0625rem`). On desktop (`>= 641px`), `AccessibleLikertRow` renders horizontally (`1` to `5` evenly spaced under `Discordo totalmente` → `Concordo totalmente`); below `641px`, it collapses cleanly into stacked full-width `44px–56px` rows with inline numeric badges and full-text anchors so mobile SUS/TAM ratings remain completely unbiased.

```yaml
spacing:
  xs: 4px
  sm: 8px
  item-gap: 10px
  md: 16px
  lg: 24px
  xl: 32px
  section: 48px
  container-max: 960px
  reading-max: 672px
```

---

## 6. Design System Notes for Stitch Generation

- **Atmosphere Keywords:** `civic-clarity`, `zero-bias-research`, `govuk-v6-6-0`, `low-fatigue-likert`, `high-contrast-accessible`, `single-column-focus`.
- **Canonical Colors:** Body `#ffffff`, Surface `#f4f8fb`, Surface Border `#8eb8dc`, Structural Border `#cecece`, Input Border `#0b0c0c`, Brand `#1d70b8`, Link `#1a65a6`, Link Hover `#0f385c`, Link Visited `#54319f`, Focus `#ffdd00`, Primary Text `#0b0c0c`, Secondary Text `#484949`, Inverse Text `#ffffff`, Error `#ca3535`, Success `#0f7a52`.
- **Concrete Component Prompts for Likert / Questionnaire Screens:**
  1. **Portuguese SUS Likert Question Block:** *"Build a single-column GOV.UK v6.6.0 questionnaire section (`max-w-2xl`) on `#ffffff` over `#f4f8fb` with a subtle `#1d70b8` section progress bar at the top, a bold `#0b0c0c` fieldset legend in Portuguese, `#484949` hint text, and an `AccessibleLikertRow` (`1–5` in `tabular-nums`) anchored by `Discordo totalmente` (1) and `Concordo totalmente` (5) using `44×44px` hit targets, `40×40px` `#0b0c0c` radio rings, and dual-ring `#ffdd00`/`#0b0c0c` focus states."*
  2. **Validation Error Summary & Inline Error State:** *"Render a GOV.UK v6.6.0 validation state for an unanswered TAM question: a top `#ca3535` `5px`-bordered Error Summary box listing clickable `#1a65a6` anchor links to missing items, paired with a `.govuk-form-group--error` block (`5px` `#ca3535` left border, `15px` left padding) and bold `#ca3535` Portuguese error message directly above the `1–5` radio scale."*
  3. **Mobile Stacked Likert & Footer Navigation:** *"Adapt the `1–5` Portuguese Likert question for mobile (`< 641px`) by collapsing the horizontal scale into five full-width stacked `48px`-tall radio rows (`10px` gap) with `40×40px` radio circles, explicit `1 — Discordo totalmente` through `5 — Concordo totalmente` labels, and non-auto-advancing `Voltar` (`#f3f3f3`) and `Continuar` (`#0f7a52`) buttons."*
