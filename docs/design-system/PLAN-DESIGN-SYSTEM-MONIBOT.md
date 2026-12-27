# Plano de Implementação do Design System — MoniBot (v2.1 · `shadcn/ui v4 base-nova` + Motion Híbrido)

**Versão:** 2.1 · **Escopo:** `@monibot/web` (`apps/web/src/**`) · **Fundação:** **`shadcn/ui v4` (`shadcn@4.24.1`, style `base-nova`, `baseColor: "neutral"`, React 19 + Base UI)** + **Motion Híbrido (`@animate-ui/cli` v2.5+ seletivo + CSS Nativo)** · **Stack:** Next.js 16.4.5, React 19.3.1, Tailwind CSS v4.3.3 (`@theme inline`), `@animate-ui/react` + `motion`, `lucide-react`, Recharts, Zustand, `shadcn/typeset`.

Esta versão **2.1** evolui a fundação **`shadcn/ui v4` (`base-nova`)** introduzindo uma **arquitetura de Motion Híbrido**: um pipeline CLI em **2 etapas** (`shadcn` CLI oficial seguido de `@animate-ui/cli` v2.5+ seletivo para controles interativos e overlays) combinado com **CSS nativo de custo zero** (`@starting-style`, `--audio-level` 60fps via DOM `ref` em `requestAnimationFrame` e `document.startViewTransition` com roteamento programático de foco) para streaming SSE, telepresença WebRTC e avaliação científica sem viés. **Geist × Linear**, **Element Compound / Element Call**, **Langfuse / NotebookLM / ElevenLabs**, **Animate UI** e **GOV.UK / Typeform** compõem as especificações de ergonomia, telemetria, motion e densidade. A identidade visual do MoniBot permanece integralmente preservada: neutros frios OKLCH matiz `250–260`, primária índigo (`#325ac2` L / `#6a94f4` D) e as 4 cores categóricas CVD-validadas do experimento fatorial `2×2` (`RAG × Avatar`).

---

## 0. Regra Obrigatória — Pipeline CLI em 2 Etapas (`shadcn` CLI + `@animate-ui/cli` Seletivo)

Alinhada literalmente a `/home/iansuassuna/Projects/monibot/.claude/rules/04-frontend-nextjs.md` e à página durável `_rules/shadcn-cli-components.md`:

- **Instalação exclusiva via CLI (`shadcn@latest` v4):** É **proibido** criar, copiar ou escrever manualmente primitivos em `apps/web/src/components/ui/`. Todo primitivo de UI DEVE ser instalado ou atualizado via CLI oficial apontando para o workspace web (`-c apps/web`):
  - **Inicialização (uma vez):**
    ```bash
    bunx shadcn@latest init -t next -b base -p nova -c apps/web
    ```
    *(Alternativa de 1 flag caso o projeto opte por unificar com o `radix-ui` já instalado em `package.json`: `-b radix` → `style: "radix-nova"`, preservando `asChild` em vez de `render` prop.)*
  - **Instalação / atualização:**
    ```bash
    bunx shadcn@latest add <component> -c apps/web
    ```
    *(Equivalente com `npx shadcn@latest ... -c apps/web`.)*
  - **Aplicação de preset (quando aplicável):**
    ```bash
    bunx shadcn@latest apply <preset> --only theme -c apps/web
    ```
- **Descoberta e auditoria obrigatória antes de instalar/editar:**
  ```bash
  bunx shadcn@latest info --json -c apps/web          # estilo, aliases e config ativos
  bunx shadcn@latest search @shadcn -q <termo>        # buscar primitivos (alias: list)
  bunx shadcn@latest view <component>                 # inspecionar código-fonte oficial
  bunx shadcn@latest docs <component> -c apps/web     # consultar API/uso
  bunx shadcn@latest add <component> -c apps/web --dry-run
  bunx shadcn@latest add <component> -c apps/web --diff
  ```
- **Convenções React 19 + `shadcn/ui v4`:**
  - `data-slot="..."` semântico em todo primitivo e sub-parte (ex.: `data-slot="field"`, `data-slot="card-header"`).
  - **Zero `forwardRef`** — funções nomeadas aceitando `React.ComponentProps<...>` (`ref` é prop direta no React 19).
  - **Polimorfismo:** `render` prop via `@base-ui/react/*` (`useRender` + `mergeProps`) em **`base-nova`**; ou `asChild` em `radix-nova`.
  - **Composição sobre reescrita:** os 4 compostos de domínio (`AgentStatePill`, `RagSourceCard`, `ConditionBadge`, `AccessibleLikertRow`) vivem em `src/components/domain/` (ou `src/components/<feature>/`) e **compõem** primitivos instalados pelo CLI.

### `apps/web/components.json` Canônico (`base-nova`)

Arquivo de referência validado contra `https://ui.shadcn.com/schema.json`: `components.json` (raiz de `scratch/monibot-design-system/`).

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
    "cssVariables": true
  },
  "iconLibrary": "lucide",
  "aliases": {
    "components": "@/components",
    "utils": "@/lib/utils",
    "ui": "@/components/ui",
    "lib": "@/lib",
    "hooks": "@/hooks"
  }
}
```

### Comandos CLI Exatos por Rota do MoniBot

```bash
# Base compartilhada (todas as rotas)
bunx shadcn@latest add button badge card input textarea label select switch table skeleton alert kbd spinner empty sonner -c apps/web

# Laboratório (/dashboard/sessions, /dashboard/knowledge, /dashboard/analytics)
bunx shadcn@latest add sidebar breadcrumb collapsible button-group toggle-group chart alert-dialog scroll-area item tooltip -c apps/web

# Sala de monitoria (/room/[sessionId])
bunx shadcn@latest add scroll-area separator tooltip input-group -c apps/web

# Avaliação SUS/TAM (/evaluation/[sessionId])
bunx shadcn@latest add field radio-group progress separator -c apps/web

# Camada de tipografia editorial & streaming (shadcn/typeset)
bunx shadcn@latest add typeset -c apps/web

# Etapa 2 — Motion seletivo via @animate-ui/cli v2.5+ (NUNCA usar `animate all`)
# 1) Sempre inspecionar antes com --dry-run:
bunx --cwd apps/web @animate-ui/cli@latest animate toggle-group tabs collapsible alert-dialog dialog sheet popover dropdown-menu tooltip select switch progress --dry-run

# 2) Aplicar motion seletivo (@animate-ui/react + motion, nativo para @base-ui/react em base-nova):
bunx --cwd apps/web @animate-ui/cli@latest animate toggle-group tabs collapsible alert-dialog dialog sheet popover dropdown-menu tooltip select switch progress
```

> **Regras críticas do Pipeline em 2 Etapas (`shadcn` → `@animate-ui/cli`):**
> - **Proibido `animate all`:** nunca animar `table`, `card`, `badge`, `field`, `radio-group` ou containers de streaming SSE.
> - **Reexecução pós-overwrite:** sempre reexecutar `bunx --cwd apps/web @animate-ui/cli@latest animate <component>` após qualquer `bunx shadcn@latest add <component> --overwrite -c apps/web`.
> - **Sidebar deslizante opcional:** no shell `/dashboard/*`, pode-se adotar o swap opcional do provider para `@animate-ui/react/primitives/sidebar` para obter highlight ativo deslizante e colapso do rail (`16rem` ↔ `3rem`) em curva única.
> - **Nota sobre `AlertDialog`, `ToggleGroup`, `Field`, `Chart`, `Sonner`:** substituem integralmente `window.confirm` (`documents-table.tsx`), `<fieldset>` manual de estatísticas (`analytics-dashboard.tsx`), marcação Likert ad-hoc (`likert-scale.tsx`), wrapper manual de Recharts e alertas transientes legados (`Toast`).

---

## 1. Matriz de Síntese de Referências (v2.1)

| Camada / Papel | Referência | Projeto Stitch (ID & URL) | Arquivo Local | O que Adotar | O que **NÃO** Adotar |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Fundação (Camadas 1 & 2)** | **shadcn/ui v4 (`4.24.1`, `base-nova`)** | `17157585184464649101` · [Abrir no Stitch](https://stitch.google.com/projects/17157585184464649101) | `refs/shadcn-ui-v4/DESIGN.md` | Contrato oficial de tokens (`background`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `chart-1..5`, `sidebar-*`), `data-slot`, zero `forwardRef`, `render` prop, 16 primitivos v4 (`Field`, `ButtonGroup`, `ToggleGroup`, `InputGroup`, `Sidebar`, `Item`, `Empty`, `Kbd`, `Spinner`, `AlertDialog`, `Chart`, `Sonner`, `RadioGroup`, `Collapsible`, `ScrollArea`, `Breadcrumb`), `shadcn/typeset` e CLI oficial | Não usar cinzas acromáticos puros nem `primary` preto/branco invertido — preservamos OKLCH frio `250–260`, índigo MoniBot e `--chart-1..4` CVD-validados |
| **Refinamento Visual & Densidade** | **Vercel Geist & Linear** | `1336843940058706614` · [Abrir no Stitch](https://stitch.google.com/projects/1336843940058706614) | `refs/vercel-geist-linear/DESIGN.md` | `Geist` + `Geist Mono`, `tabular-nums` obrigatório, hairlines `1px` (`ring-1`), linhas densas `36px–40px`, seletor de tema 3 vias (`Sistema / Claro / Escuro`) e foco de teclado em tabela (`2px` barra esquerda) | Não substituir `--primary` índigo nem usar paleta dark-only |
| **Shell de Chamada (`/room`)** | **Element Compound / Element Call** | `4368976363662586217` · [Abrir no Stitch](https://stitch.google.com/projects/4368976363662586217) | `refs/element-compound/DESIGN.md` | Tokens `--call-*` (`#101317` dark / `#ffffff` light), tiles `16px`, anel de fala azul→teal, `CallFooter` flutuante pill e container queries (`750/500/370/320px`) | Não trocar `Geist` por `Inter`/`Inconsolata` fora do iframe nem adotar verde Compound como primária global |
| **Observabilidade, RAG & Voz** | **Langfuse, Perplexity/NotebookLM & ElevenLabs/ChatGPT Voice** | `5349307265875772903` · [Abrir no Stitch](https://stitch.google.com/projects/5349307265875772903) | `refs/langfuse-rag-voice/DESIGN.md` | Waterfall `STT → RAG → LLM → TTS → E2E`, cards comparativos no Playground com toggle `Diff` (`#FBFF7A`), tiers de similaridade cosseno (`≥0.85`/`0.65–0.84`/`<0.65`), código monoespaçado copiável e 5 estados calmos do agente (`role="status"` + `aria-live="polite"`) | Não substituir `--chart-1..4` pelas cores de span do Langfuse nos gráficos 2×2 nem colocar orbes grandes sobre o vídeo do avatar |
| **Formulários Acessíveis (`/evaluation`)** | **GOV.UK v6.6.0 & Typeform** | `12530498381943195213` · [Abrir no Stitch](https://stitch.google.com/projects/12530498381943195213) | `refs/govuk-forms/DESIGN.md` | Coluna única `max-w-2xl`, alvos `≥44×44px`, duplo anel de foco (`#ffdd00`/`#0b0c0c`), borda esquerda `5px` + resumo de erros no topo, âncoras explícitas em pt-BR (`Discordo totalmente` → `Concordo totalmente`) e **zero avanço automático** | Não substituir `Geist` por Public Sans/GDS Transport nem aplicar foco amarelo/preto nas telas de laboratório |
| **Motion Híbrido & Micro-interações (Camada 2b)** | **Animate UI v2.5+ (`@animate-ui/cli`) + CSS Nativo** | [animate-ui.com](https://animate-ui.com/) · `@animate-ui/react` (`base-nova` / `@base-ui/react`) | Especificação v2.1 neste plano & `DESIGN.md` | Pipeline CLI em 2 etapas (`shadcn add` → `@animate-ui/cli animate` seletivo com `--dry-run`), `<AnimateUIProvider tempo={0.8}>` em `/dashboard/*` (`tempo={1.0}` nas demais rotas), highlights deslizantes (`ToggleGroup`, `Tabs`, opcional `primitives/sidebar`), overlays/controles (`AlertDialog`, `Dialog`, `Sheet`, `Popover`, `DropdownMenu`, `Tooltip`, `Collapsible`, `Select`, `Switch`, `Progress`), combinado com CSS `@starting-style` (SSE), `--audio-level` 60fps via `ref`+`rAF` (`/room`) e `startViewTransition` + `focus()` (`/evaluation`) | **Nunca** rodar `animate all`; não envolver turnos `.typeset-chat` SSE ou `RagSourceCard` em `motion`; não usar state React para áudio 60fps; não usar carrossel `Questionnaire`, bounce ou auto-avanço em `AccessibleLikertRow`; não usar reset global `0.01ms !important` em `prefers-reduced-motion` |

### Regra das 3 Camadas para Prevenção de Conflitos

1. **Camada 1 — Tokens e Identidade Única (`globals.css` + `layout.tsx`):** Contrato completo `shadcn/ui v4` (`background`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `chart-1..5`, `sidebar-*`) personalizado com OKLCH frio `250–260`, primária índigo, `--series-1..4` como aliases de `--chart-1..4` e namespaces de domínio (`--agent-*`, `--call-*`, `--sim-*`, `--diff-*`).
2. **Camada 2 — Primitivos via CLI & Compostos de Domínio (`components/ui/*` + `components/domain/*`):** 100% dos primitivos vêm de `bunx shadcn@latest add ... -c apps/web`; os 4 compostos de domínio apenas compõem esses primitivos.
3. **Camada 3 — 3 Modos Contextuais de Densidade:** **Densa / Laboratório** (`max-w-7xl`), **Imersiva / Sala** (`100dvh`) e **Calma / Avaliação** (`max-w-2xl`).

---

## 2. Camada 1 — Contrato Completo de Tokens (`shadcn/ui v4` + MoniBot em `globals.css`)

### Correções Estruturais Obrigatórias
- **Paridade Light/Dark real:** Definir `.dark` **e** espelhar `:root:not(.light)` dentro de `@media (prefers-color-scheme: dark)` para alinhar com `@custom-variant dark (&:is(.dark *));`.
- **Tipografia Geist via `next/font/google` + `shadcn/typeset`:** Carregar `Geist` (`--font-geist-sans`) e `Geist_Mono` (`--font-geist-mono`) em `src/app/layout.tsx`, instalar `typeset.css` via CLI e usar `.typeset-chat` (transcrição/respostas LLM em streaming) e `.typeset-doc` (documentos/markdown da base), com `not-typeset` em cartões embutidos e `typeset-scroll` em tabelas/código.
- **Contraste WCAG AA verificado:** `--success-ink` (`#006630`, **7.14:1** em branco vs `#009956` **3.69:1**) e `--warning-ink` (`#8e4a00`, **6.71:1**).
- **Cores 2×2 CVD-validadas (`--chart-1..4` / `--series-1..4`):** Apenas para barras de gráfico, swatches (`8px`) e filetes laterais — **nunca** como cor de texto sobre fundo claro (`#eda100` tem 2.17:1 em branco).

### Tabela Consolidada (OKLCH + Hex Verificados)

| Grupo | Token (`shadcn/ui v4` / MoniBot) | Light (OKLCH / Hex) | Dark (OKLCH / Hex) | Papel / Contraste |
| :--- | :--- | :--- | :--- | :--- |
| **Base** | `--background` / `--foreground` | `oklch(0.99 0.002 250)` `#fbfcfd` / `#11161f` | `oklch(0.17 0.015 260)` `#0c1016` / `#eceff2` | Canvas (17.65:1 L / 16.52:1 D) |
| **Base** | `--card` / `--card-foreground` | `oklch(1 0 0)` `#ffffff` / `#11161f` | `oklch(0.21 0.015 260)` `#14181f` / `#eceff2` | Cards e painéis |
| **Base** | `--popover` / `--popover-foreground` | `oklch(1 0 0)` `#ffffff` / `#11161f` | `oklch(0.21 0.015 260)` `#14181f` / `#eceff2` | Menus, tooltips, `AlertDialog` |
| **Base** | `--muted` / `--muted-foreground` | `#eff2f5` / `#5d646f` | `#20242b` / `#999fa8` | Poços, `Kbd`, hints (5.81:1 L / 7.15:1 D) |
| **Marca** | `--primary` / `--primary-foreground` | `oklch(0.50 0.17 265)` `#325ac2` / `#fcfcfc` | `oklch(0.68 0.15 265)` `#6a94f4` / `#070b14` | Índigo MoniBot (6.06:1 L / 6.71:1 D) |
| **Apoio** | `--secondary` / `--secondary-foreground` | `#ebeff5` / `#1c222b` | `#22272e` / `#eceff2` | Botão/badge secundário |
| **Apoio** | `--accent` / `--accent-foreground` | `#e1ebff` / `#1a2b56` | `#212d47` / `#dbe5f9` | Hover e seleção |
| **Bordas** | `--border` / `--input` / `--ring` | `#dde2e6` / `#d0d5db` / `#325ac2` | `#292e36` / `#2e333b` / `#6a94f4` | Hairline `1px` e foco |
| **Status** | `--destructive` / `-foreground` | `#df2225` / `#fcfcfc` | `#f14d4c` / `#070b14` | Erros e exclusão (4.78:1 L) |
| **Status** | `--success` / `--success-ink` | `#009956` / `#006630` | `#47b777` / `#76d699` | `indexed`, `active` (7.14:1 L ink) |
| **Status** | `--warning` / `--warning-ink` | `#e49e22` / `#8e4a00` | `#f2af48` / `#f6c46d` | `processing` (6.71:1 L ink) |
| **Charts** | `--chart-1` (`--series-1`) | `#2a78d6` | `#3987e5` | **`RAG + Avatar`** (CVD-safe) |
| **Charts** | `--chart-2` (`--series-2`) | `#eb6834` | `#d95926` | **`RAG + Só áudio`** (CVD-safe) |
| **Charts** | `--chart-3` (`--series-3`) | `#1baf7a` | `#199e70` | **`Sem RAG + Avatar`** (CVD-safe) |
| **Charts** | `--chart-4` (`--series-4`) | `#eda100` | `#c98500` | **`Sem RAG + Só áudio`** (CVD-safe) |
| **Charts** | `--chart-5` | `var(--primary)` (`#325ac2`) | `var(--primary)` (`#6a94f4`) | Slot auxiliar v4 |
| **Sidebar** | `--sidebar` / `--sidebar-foreground` | `oklch(0.975 0.004 250)` `#f5f7fa` / `#11161f` | `oklch(0.19 0.015 260)` `#11151c` / `#eceff2` | Rail de navegação do laboratório |
| **Sidebar** | `--sidebar-primary` / `-accent` / `-border` / `-ring` | `var(--primary)` / `var(--accent)` / `var(--border)` / `var(--ring)` | Idem | Espelha tema ativo |
| **Agente** | `--agent-idle` / `-fg` | `#eceff2` / `#3e434b` | `#21242a` / `#c9ced4` | 8.63:1 L / 9.82:1 D |
| **Agente** | `--agent-listening` / `-fg` | `#deecff` / `#1a469d` | `#172641` / `#91b7fe` | 7.29:1 L / 7.49:1 D |
| **Agente** | `--agent-searching` / `-fg` | `#daf6e9` / `#005333` | `#072e20` / `#69d6aa` | 8.03:1 L / 8.31:1 D |
| **Agente** | `--agent-thinking` / `-fg` | `#e8e8ff` / `#433c80` | `#242240` / `#b7b5fc` | 7.93:1 L / 8.00:1 D |
| **Agente** | `--agent-speaking` / `-fg` | `#d2f0ff` / `#004d85` | `#052a3e` / `#75c8fc` | 7.35:1 L / 8.12:1 D |
| **Chamada** | `--call-surface` / `-tile` / `-control` / `-border` | `#ffffff` / `#f0f2f5` / `#ffffff` / `#bdc4cc` | `#101317` / `#1d1f24` / `#26282d` / `#3c3f44` | Element Call `.cpd-theme-*` |
| **RAG Sim.** | `--sim-high` / `--sim-moderate` / `--sim-low` | `#e6f5f0`/`#084c3b` · `#fef6e6`/`#613800` · `#feeceb`/`#7a160e` | `#102a22`/`#6ee7b7` · `#2a2110`/`#fcd34d` · `#2c1414`/`#fca5a5` | `cos >=0.85` / `0.65–0.84` / `<0.65` |
| **Diff / Foco** | `--diff-highlight` · `--focus-high-contrast` | `#fbff7a`/`#212121` · `#ffdd00`/`#0b0c0c` | `#4d4b0f`/`#fef9c3` · `#ffdd00`/`#0b0c0c` | Diff Playground / Foco Avaliação |
| **Motion (Duração)** | `--duration-instant` / `-fast` / `-normal` / `-slow` | `100ms` / `150ms` / `220ms` / `320ms` | Idem | Cadência UI (`tempo={0.8}` no Lab → `80–160ms` efetivos) |
| **Motion (Curvas)** | `--ease-out-ui` / `--ease-in-out-ui` | `cubic-bezier(0.22, 1, 0.36, 1)` / `cubic-bezier(0.65, 0, 0.35, 1)` | Idem | Entradas/overlays vs colapso estrutural/switches |

### Implementação Direta em `apps/web/src/app/globals.css`

```css
@import "tailwindcss";
@import "tw-animate-css";

@custom-variant dark (&:is(.dark *));

:root {
  --radius: 0.625rem; /* 10px base oficial shadcn/ui v4 base-nova */
  --background: oklch(0.99 0.002 250);
  --foreground: oklch(0.2 0.02 260);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.2 0.02 260);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.2 0.02 260);
  --muted: oklch(0.96 0.005 250);
  --muted-foreground: oklch(0.5 0.02 260);
  --primary: oklch(0.5 0.17 265);
  --primary-foreground: oklch(0.99 0 0);
  --secondary: oklch(0.95 0.01 260);
  --secondary-foreground: oklch(0.25 0.02 260);
  --accent: oklch(0.94 0.03 265);
  --accent-foreground: oklch(0.3 0.08 265);
  --destructive: oklch(0.58 0.22 27);
  --destructive-foreground: oklch(0.99 0 0);
  --success: oklch(0.6 0.15 155);
  --success-ink: oklch(0.44 0.13 155);
  --warning: oklch(0.75 0.15 75);
  --warning-ink: oklch(0.48 0.13 65);
  --border: oklch(0.91 0.008 250);
  --input: oklch(0.87 0.01 255);
  --ring: oklch(0.5 0.17 265);
  --focus-high-contrast: #ffdd00;
  --focus-high-contrast-ink: #0b0c0c;

  /* 4 cores CVD-validadas (2x2 RAG x Avatar — PRESERVAR; gráficos/swatches apenas) */
  --chart-1: #2a78d6;
  --chart-2: #eb6834;
  --chart-3: #1baf7a;
  --chart-4: #eda100;
  --chart-5: var(--primary);
  --series-1: var(--chart-1);
  --series-2: var(--chart-2);
  --series-3: var(--chart-3);
  --series-4: var(--chart-4);

  /* Sidebar (shadcn/ui v4) */
  --sidebar: oklch(0.975 0.004 250);
  --sidebar-foreground: var(--foreground);
  --sidebar-primary: var(--primary);
  --sidebar-primary-foreground: var(--primary-foreground);
  --sidebar-accent: var(--accent);
  --sidebar-accent-foreground: var(--accent-foreground);
  --sidebar-border: var(--border);
  --sidebar-ring: var(--ring);

  /* Estados semânticos do agente de voz */
  --agent-idle: oklch(0.95 0.005 250);
  --agent-idle-fg: oklch(0.38 0.015 260);
  --agent-listening: oklch(0.94 0.035 260);
  --agent-listening-fg: oklch(0.42 0.15 262);
  --agent-searching: oklch(0.95 0.035 165);
  --agent-searching-fg: oklch(0.38 0.11 165);
  --agent-thinking: oklch(0.94 0.035 285);
  --agent-thinking-fg: oklch(0.4 0.11 285);
  --agent-speaking: oklch(0.94 0.04 235);
  --agent-speaking-fg: oklch(0.4 0.13 240);

  /* Moldura Element Call (.cpd-theme-light) */
  --call-surface: #ffffff;
  --call-tile: #f0f2f5;
  --call-control: #ffffff;
  --call-border: #bdc4cc;

  /* Tiers de similaridade cosseno RAG & Diff */
  --sim-high-bg: #e6f5f0;
  --sim-high-fg: #084c3b;
  --sim-moderate-bg: #fef6e6;
  --sim-moderate-fg: #613800;
  --sim-low-bg: #feeceb;
  --sim-low-fg: #7a160e;
  --diff-highlight: #fbff7a;
  --diff-highlight-fg: #212121;

  /* Tokens canônicos de Motion v2.1 */
  --duration-instant: 100ms;
  --duration-fast: 150ms;
  --duration-normal: 220ms;
  --duration-slow: 320ms;
  --ease-out-ui: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in-out-ui: cubic-bezier(0.65, 0, 0.35, 1);
}

.dark {
  --background: oklch(0.17 0.015 260);
  --foreground: oklch(0.95 0.005 250);
  --card: oklch(0.21 0.015 260);
  --card-foreground: oklch(0.95 0.005 250);
  --popover: oklch(0.21 0.015 260);
  --popover-foreground: oklch(0.95 0.005 250);
  --muted: oklch(0.26 0.015 260);
  --muted-foreground: oklch(0.7 0.015 260);
  --primary: oklch(0.68 0.15 265);
  --primary-foreground: oklch(0.15 0.02 260);
  --secondary: oklch(0.27 0.015 260);
  --secondary-foreground: oklch(0.95 0.005 250);
  --accent: oklch(0.3 0.05 265);
  --accent-foreground: oklch(0.92 0.03 265);
  --destructive: oklch(0.65 0.2 25);
  --destructive-foreground: oklch(0.15 0 0);
  --success: oklch(0.7 0.14 155);
  --success-ink: oklch(0.76 0.13 155);
  --warning: oklch(0.8 0.14 75);
  --warning-ink: oklch(0.84 0.13 75);
  --border: oklch(0.3 0.015 260);
  --input: oklch(0.32 0.015 260);
  --ring: oklch(0.68 0.15 265);

  --chart-1: #3987e5;
  --chart-2: #d95926;
  --chart-3: #199e70;
  --chart-4: #c98500;
  --chart-5: var(--primary);
  --series-1: var(--chart-1);
  --series-2: var(--chart-2);
  --series-3: var(--chart-3);
  --series-4: var(--chart-4);

  --sidebar: oklch(0.19 0.015 260);
  --sidebar-foreground: var(--foreground);
  --sidebar-primary: var(--primary);
  --sidebar-primary-foreground: var(--primary-foreground);
  --sidebar-accent: var(--accent);
  --sidebar-accent-foreground: var(--accent-foreground);
  --sidebar-border: var(--border);
  --sidebar-ring: var(--ring);

  --agent-idle: oklch(0.26 0.012 260);
  --agent-idle-fg: oklch(0.85 0.01 250);
  --agent-listening: oklch(0.27 0.055 262);
  --agent-listening-fg: oklch(0.78 0.11 262);
  --agent-searching: oklch(0.27 0.05 165);
  --agent-searching-fg: oklch(0.8 0.12 165);
  --agent-thinking: oklch(0.27 0.055 285);
  --agent-thinking-fg: oklch(0.8 0.1 285);
  --agent-speaking: oklch(0.27 0.055 238);
  --agent-speaking-fg: oklch(0.8 0.11 238);

  --call-surface: #101317;
  --call-tile: #1d1f24;
  --call-control: #26282d;
  --call-border: #3c3f44;

  --sim-high-bg: #102a22;
  --sim-high-fg: #6ee7b7;
  --sim-moderate-bg: #2a2110;
  --sim-moderate-fg: #fcd34d;
  --sim-low-bg: #2c1414;
  --sim-low-fg: #fca5a5;
  --diff-highlight: #4d4b0f;
  --diff-highlight-fg: #fef9c3;
}

@media (prefers-color-scheme: dark) {
  :root:not(.light) {
    /* Espelha exatamente o bloco .dark acima */
  }
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-success: var(--success);
  --color-success-ink: var(--success-ink);
  --color-warning: var(--warning);
  --color-warning-ink: var(--warning-ink);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-series-1: var(--series-1);
  --color-series-2: var(--series-2);
  --color-series-3: var(--series-3);
  --color-series-4: var(--series-4);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  --color-agent-idle: var(--agent-idle);
  --color-agent-idle-fg: var(--agent-idle-fg);
  --color-agent-listening: var(--agent-listening);
  --color-agent-listening-fg: var(--agent-listening-fg);
  --color-agent-searching: var(--agent-searching);
  --color-agent-searching-fg: var(--agent-searching-fg);
  --color-agent-thinking: var(--agent-thinking);
  --color-agent-thinking-fg: var(--agent-thinking-fg);
  --color-agent-speaking: var(--agent-speaking);
  --color-agent-speaking-fg: var(--agent-speaking-fg);
  --color-call-surface: var(--call-surface);
  --color-call-tile: var(--call-tile);
  --color-call-control: var(--call-control);
  --color-call-border: var(--call-border);
  --color-sim-high-bg: var(--sim-high-bg);
  --color-sim-high-fg: var(--sim-high-fg);
  --color-sim-moderate-bg: var(--sim-moderate-bg);
  --color-sim-moderate-fg: var(--sim-moderate-fg);
  --color-sim-low-bg: var(--sim-low-bg);
  --color-sim-low-fg: var(--sim-low-fg);
  --color-diff-highlight: var(--diff-highlight);
  --color-diff-highlight-fg: var(--diff-highlight-fg);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --duration-instant: var(--duration-instant);
  --duration-fast: var(--duration-fast);
  --duration-normal: var(--duration-normal);
  --duration-slow: var(--duration-slow);
  --ease-out-ui: var(--ease-out-ui);
  --ease-in-out-ui: var(--ease-in-out-ui);
  --font-sans: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
  --font-mono: var(--font-geist-mono), ui-monospace, "SFMono-Regular", Menlo, monospace;
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground font-sans antialiased;
  }
}

/* PROIBIDO reset global `* { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important }`
   (quebra transições de cor/foco e o cross-fade nativo de acessibilidade do `motion` / Animate UI).
   Usar opt-in caso a caso (`@media (prefers-reduced-motion: no-preference)` / `motion-safe:`) para movimento espacial
   (`translate`, `motion-safe:active:scale-[0.98]`, `@starting-style` `translate`, `scale` de barras de voz)
   e desativar apenas View Transitions em `reduce`: */
@media (prefers-reduced-motion: reduce) {
  ::view-transition-group(*),
  ::view-transition-old(*),
  ::view-transition-new(*) {
    animation: none !important;
  }
}

/* Chegada compositor-only para turnos SSE (.typeset-chat) e RagSourceCard (zero wrappers `motion`) */
@layer components {
  .stream-turn-enter,
  .rag-card-enter {
    transition: opacity var(--duration-fast) var(--ease-out-ui);
    @starting-style {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .stream-turn-enter,
    .rag-card-enter {
      transition:
        opacity var(--duration-fast) var(--ease-out-ui),
        translate var(--duration-normal) var(--ease-out-ui);
      translate: 0 0;
      @starting-style {
        opacity: 0;
        translate: 0 4px;
      }
    }

    /* Barras de áudio 60fps via DOM ref (`--audio-level` 0..1 em requestAnimationFrame, zero React re-render) */
    .voice-level-bar {
      transform-origin: center bottom;
      scale: 1 calc(0.2 + var(--audio-level, 0) * 0.8);
      transition: scale var(--duration-instant) linear;
      will-change: scale;
    }
  }
}
```

---

## 3. Camada 2 — Primitivos `shadcn/ui v4` (CLI) & 4 Compostos de Domínio

### Mapa de Primitivos `shadcn/ui v4` (Substituem Código Ad-Hoc)

| Necessidade MoniBot | Primitivo Oficial (`bunx shadcn@latest add ... -c apps/web`) | Substitui / Corrige |
| :--- | :--- | :--- |
| Confirmação destrutiva de documento | `AlertDialog` | `window.confirm(...)` em `documents-table.tsx` |
| Escala Likert SUS/TAM | `Field` + `RadioGroup` + `Progress` | `likert-scale.tsx` e barra `<div>` sem ARIA em `evaluation-form.tsx` |
| Seletor `Média / Mediana (p50) / p95` | `ToggleGroup` / `ButtonGroup` | `<fieldset>` manual de botões em `analytics-dashboard.tsx` |
| Gráficos 2×2 Recharts | `Chart` (`ChartContainer`, `ChartTooltipContent`) | Wrapper manual em `grouped-bar-chart.tsx` (mantém `--chart-1..4`) |
| Navegação do pesquisador | `Sidebar` + `Breadcrumb` + `Collapsible` | Links escondidos em `< md` no `SiteHeader` e `CreateSessionForm` sempre expandido |
| Listas, estados vazios, loading, atalhos | `Item`, `Empty`, `Spinner`, `Kbd`, `Sonner` | `<p border-dashed>`, texto solto de loading, toasts manuais |
| Transcrição & preview markdown | `ScrollArea` + `shadcn/typeset` (`.typeset-chat`, `.typeset-doc`) | Espaçamento manual instável durante streaming SSE |

### Os 4 Novos Compostos de Domínio (`src/components/domain/*`)

Todos **compõem** primitivos instalados pelo CLI (nunca reimplementam `components/ui/*`):

1. **`AgentStatePill` (`src/components/domain/agent-state-pill.tsx`)**
   - Compõe `Badge` (`rounded-full`) + ícone Lucide + `Spinner`/micro-onda 4 barras.
   - 5 estados em `AGENT_STATE_LABELS`: `idle` (`Aguardando`), `listening` (`Ouvindo`), `searching_rag` (`Consultando o material`), `thinking` (`Pensando`), `speaking` (`Falando`).
   - Props: `{ state: AgentState; size?: 'sm' | 'md'; showPrefix?: boolean; className?: string }`.
   - Acessibilidade: `role="status"`, `aria-live="polite"`, `aria-atomic="true"`, sempre ícone + texto, `prefers-reduced-motion: reduce`.

2. **`RagSourceCard` (`src/components/domain/rag-source-card.tsx`)**
   - Compõe `Card`/`Item` + `Badge` + `ScrollArea` + `Button` (copiar código). Unifica `side-panel.tsx` (`compact`, 2 decimais) e `rag-playground.tsx` (`detailed`, 3 decimais + `metadata.section`).
   - Props: `{ index?: number; documentTitle: string; section?: string; score: number; excerpt: string; isCode: boolean; density?: 'compact' | 'detailed'; scorePrecision?: 2 | 3; copyable?: boolean }`.
   - Tiers cosseno (`tabular-nums`): `>=0.85` `● Alta` (`--sim-high-*`), `0.65–0.84` `◐ Média` (`--sim-moderate-*`), `<0.65` `▲ Baixa` (`--sim-low-*`). Use `not-typeset` quando renderizado dentro de `.typeset-chat`.

3. **`ConditionBadge` (`src/components/domain/condition-badge.tsx`)**
   - Compõe `Badge` (variant `outline`) + swatch `8px` (`--chart-1..4` / `--series-1..4`) com texto em `--foreground` (garante WCAG AA mesmo para `#eda100`).
   - Props: `{ ragEnabled: boolean; avatarEnabled: boolean; variant?: 'cell' | 'split'; compact?: boolean }`.
   - **Cegamento experimental:** uso **exclusivo do pesquisador** (`/dashboard/*`); nunca exibir para estudantes em `/` ou `/room/[sessionId]`.

4. **`AccessibleLikertRow` (`src/components/domain/accessible-likert-row.tsx`)**
   - Compõe `Field` (`data-slot="field-set"`) + `RadioGroup` (`role="radiogroup"`) com `>=44×44px` hit targets e `tabular-nums`.
   - Props: `{ id: string; name: string; statement: string; number?: number; value: number | undefined; onChange: (v: number) => void; error?: string; anchors?: readonly [string, string]; labels?: readonly string[] }`.
   - Desktop (`>=640px`): 5 colunas horizontais com rótulos visíveis; Mobile (`<640px`): 5 linhas empilhadas `48px` com `1 — Discordo totalmente` até `5 — Concordo totalmente`.
   - Erro: `border-l-[5px] border-l-destructive pl-4` + `ErrorSummary` com links âncora no topo. Foco teclado: `#ffdd00`/`#0b0c0c`. **Zero avanço automático.**

---

## 4. Camada 3 — Os 3 Modos Contextuais de Densidade & Orçamentos de Motion (v2.1)

| Modo | Rotas | Container | Composição `shadcn/ui v4` | Orçamento de Motion & Pace Budget (v2.1) | Tema Recomendado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Densa / Laboratório** | `/dashboard/sessions`, `/dashboard/knowledge`, `/dashboard/analytics` | `max-w-7xl px-4 lg:px-6 py-6` | `Sidebar` (`16rem` / `3rem` rail, `Cmd/Ctrl + B`), `Breadcrumb`, `Table` (`36px–40px`), `Collapsible` (`CreateSessionForm`), `ToggleGroup`, `Chart`, `AlertDialog`, `Empty`, `Kbd` | `<AnimateUIProvider tempo={0.8}>`; highlights deslizantes em `ToggleGroup`/`Tabs`/`Sidebar`; feedback seco `100–160ms`; **zero stagger** em tabelas/KPIs; ações reveladas em hover sempre visíveis em `:focus-within` e `@media (hover: none)` | Light ou Dark (seletor 3 vias) |
| **Imersiva / Sala** | `/room/[sessionId]` | `h-[calc(100dvh-3.5rem)]`, `lg:grid-cols-[1fr_24rem]` | Moldura `--call-surface`/`--call-border` (Element Call `.cpd-theme-*`), `AgentStatePill`, `ScrollArea` + `.typeset-chat`, `RagSourceCard compact` (`not-typeset`) | Estritamente compositor-only (`opacity`, `translate`, `scale`); CSS `@starting-style` para turnos `.typeset-chat` e chegada de `RagSourceCard` (**zero `motion` em SSE**); `--audio-level` 60fps atualizado via DOM `ref` + `requestAnimationFrame` (**zero re-renders React**, zero contenção WebRTC com Element Call); pulso calmo `< 2 Hz` no `AgentStatePill` | Segue tema ativo da aplicação |
| **Calma / Avaliação** | `/evaluation/[sessionId]` | `max-w-2xl px-4 py-10` | `Card` (`ring-1`), `Progress` ARIA, `Field` + `RadioGroup` (`AccessibleLikertRow`), `ErrorSummary`, zero avanço automático | `tempo={1.0}` padrão (`Progress`, `Switch`); `AccessibleLikertRow` conservador (**sem** carrossel deslizante `Questionnaire`, **zero auto-avanço**, **zero bounce** para evitar viés SUS/TAM); `document.startViewTransition()` (`flushSync`) progressivo entre etapas com roteamento obrigatório de foco (`headingRef.current?.focus()` em `tabIndex={-1}`) | Light neutro (zero viés) |

---

## 5. Roteiro de Migração Passo a Passo (`apps/web/src`)

### Fase 1 — Bootstrap `shadcn/ui v4` & Tokens
1. Executar `bunx shadcn@latest info --json -c apps/web` para inspecionar o estado atual de `apps/web`.
2. Inicializar/sincronizar `apps/web/components.json` com `bunx shadcn@latest init -t next -b base -p nova -c apps/web` (confirmar se o time prefere `base-nova` com `@base-ui/react` ou `radix-nova` com `radix-ui` unificado — **decisão explícita antes do passo 3**).
3. Atualizar `src/app/layout.tsx` (`Geist` + `Geist_Mono` via `next/font/google`) e `src/app/globals.css` (contrato completo v4 + v2.1: `:root`, `.dark`, `:root:not(.light)`, `popover-*`, `chart-1..5`/`series-1..4`, `sidebar-*`, `--success-ink`, `--warning-ink`, `--agent-*`, `--call-*`, `--sim-*`, `--diff-highlight`, tokens `--duration-*` / `--ease-*`, `@starting-style` e `prefers-reduced-motion` caso a caso **sem** reset global `0.01ms !important`).
4. Instalar `typeset` (`bunx shadcn@latest add typeset -c apps/web`) e unificar rótulos em `src/lib/labels.ts` e `src/components/analytics/conditions.ts` (`Sem RAG` / `Com RAG`).

### Fase 2 — Instalação Auditada dos Primitivos via `shadcn` CLI
- Rodar `search` / `view` / `--dry-run` / `--diff` antes de sobrescrever os 11 primitivos existentes em `src/components/ui/`.
- Adicionar os novos primitivos: `sidebar`, `breadcrumb`, `collapsible`, `button-group`, `toggle-group`, `input-group`, `chart`, `alert-dialog`, `dialog`, `sheet`, `popover`, `dropdown-menu`, `select`, `switch`, `field`, `radio-group`, `progress`, `scroll-area`, `separator`, `item`, `empty`, `spinner`, `kbd`, `sonner`, `tooltip`, `tabs`.
- Atualizar `src/components/layout/site-header.tsx` com `aria-current="page"`, menu mobile (`Sidebar`/sheet `< md`) e seletor de tema 3 vias.

### Fase 2b — Motion Híbrido (`@animate-ui/cli` v2.5+ Seletivo + CSS Nativo)
1. Inspecionar diffs antes de aplicar motion:
   `bunx --cwd apps/web @animate-ui/cli@latest animate toggle-group tabs collapsible alert-dialog dialog sheet popover dropdown-menu tooltip select switch progress --dry-run`
2. Executar a etapa seletiva (`bunx --cwd apps/web @animate-ui/cli@latest animate ...`; **nunca** `animate all`, e reexecutar sempre após qualquer `shadcn add --overwrite`). Avaliar swap opcional de `@animate-ui/react/primitives/sidebar` no shell `/dashboard/*`.
3. Envolver `apps/web/src/app/dashboard/layout.tsx` em `<AnimateUIProvider tempo={0.8}>` (mantendo `tempo={1.0}` fora de `/dashboard/*`) e garantir que ações em hover nas tabelas permaneçam acessíveis via `:focus-within` e `@media (hover: none)`.
4. Configurar em `/room/[sessionId]` as classes nativas `.stream-turn-enter` / `.rag-card-enter` (`@starting-style`, zero `motion` em turnos SSE) e o hook de nível de microfone/voz atualizando `el.style.setProperty('--audio-level', ...)` via `requestAnimationFrame` sem `useState`.
5. Configurar em `/evaluation/[sessionId]` a transição progressiva de etapas com `document.startViewTransition(() => flushSync(() => setStep(next)))` (com fallback direto quando a API não existir) seguida de `headingRef.current?.focus()` no título da etapa (`tabIndex={-1}`).

### Fase 3 — Compostos de Domínio (`src/components/domain/*`)
- Implementar `agent-state-pill.tsx`, `rag-source-card.tsx`, `condition-badge.tsx` e `accessible-likert-row.tsx` compondo exclusivamente os primitivos da Fase 2.

### Fase 4 — Adoção por Rota
- **Sala (`/room/[sessionId]`):** `tutoring-room.tsx` (`<a>` → `<Link>`), `element-call-room.tsx` (`AgentStatePill`), `element-call-frame.tsx` (`--call-surface`/`--call-border`), `lib/element-call/widget-url.ts` (avaliar envio de `theme`), `side-panel.tsx` (`ScrollArea` + `.typeset-chat` + `RagSourceCard compact`).
- **Avaliação (`/evaluation/[sessionId]`):** `evaluation-form.tsx` (`Progress` ARIA, `ErrorSummary` com âncoras, foco no primeiro erro), substituir `likert-scale.tsx` por `AccessibleLikertRow`.
- **Laboratório (`/dashboard/*`):**
  - `sessions/`: `Collapsible` para `CreateSessionForm`, `Table` compacta + `tabular-nums`, `ConditionBadge` em `session-badges.tsx`.
  - `knowledge/`: `AlertDialog` em `documents-table.tsx`, `RagSourceCard detailed` + toggle `Diff` + `tabular-nums` em `rag-playground.tsx`.
  - `analytics/`: `ToggleGroup` para `Média/p50/p95`, `Chart` (`ChartContainer` com `--chart-1..4`), `tabular-nums` nos KPIs hero, menu agrupado de exportação CSV/JSON e breakdown visual `STT → RAG → LLM → TTS → E2E`.

### Checklist de Verificação
1. `bun --cwd apps/web run typecheck` e `bun --cwd apps/web run test` verdes (incluindo `widget-url.test.ts`).
2. `bunx shadcn@latest info --json -c apps/web` sem erros e zero primitivos artesanais fora da CLI em `src/components/ui/`.
3. Paridade **Light / Dark** (`.dark` manual e `prefers-color-scheme`) em todas as 8 rotas.
4. **Cegamento experimental:** nenhum `ConditionBadge` nem cor `--chart-1..4` visível para estudantes em `/` ou `/room/[sessionId]`.
5. **Contraste WCAG AA** (`>=4.5:1` texto, `>=3:1` UI) em `AgentStatePill`, `RagSourceCard`, `ConditionBadge` e `Badge` (`--success-ink`, `--warning-ink`).
6. **Daltonismo (CVD):** validar gráficos e `ConditionBadge` sob protanopia, deuteranopia e tritanopia.
7. `/evaluation/[sessionId]` em `375px` (5 linhas empilhadas com rótulos completos) e 100% via teclado (sem avanço automático).
8. **Motion Híbrido & Acessibilidade Cinética (v2.1):**
   - Pipeline CLI auditado: zero uso de `animate all`; apenas a lista seletiva do `@animate-ui/cli` v2.5+ aplicada sobre primitivos `shadcn`.
   - Ausência do reset global `* { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important }` em `globals.css`; movimento espacial protegido por `@media (prefers-reduced-motion: no-preference)` e `::view-transition-*` desativado em `prefers-reduced-motion: reduce`.
   - `/dashboard/*` envolto em `<AnimateUIProvider tempo={0.8}>`, zero stagger em tabelas/KPIs e ações de linha visíveis em `:focus-within` e `@media (hover: none)`.
   - `/room/[sessionId]`: `.typeset-chat` e `RagSourceCard` usando apenas CSS `@starting-style` (sem layout shift em SSE e zero wrappers `motion`), medidor `--audio-level` 60fps via `ref` + `requestAnimationFrame` com **zero re-renders React**, e pulso de `AgentStatePill < 2 Hz`.
   - `/evaluation/[sessionId]`: `AccessibleLikertRow` sem carrossel `Questionnaire`/bounce/auto-avanço, e mudança de etapa via `startViewTransition` movendo o foco programaticamente (`headingRef.current?.focus()`) para o heading `tabIndex={-1}`.
