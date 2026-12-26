# Auditoria Frontend — MoniBot (`apps/web/src`)

Auditoria estática (somente leitura) do frontend do MoniBot (`@monibot/web`, Next.js `16.4.5`, React `19.3.1`, Tailwind CSS `v4.3.3` via `@tailwindcss/postcss`, `tw-animate-css`, Radix UI primitives, `class-variance-authority`, `lucide-react`, `recharts`, `zustand`, `@tanstack/react-query`, `react-hook-form` + `zod`).

- **Idioma da UI**: Português do Brasil (`lang="pt-BR"` em `app/layout.tsx`).
- **Fonte atual**: pilhas de sistema (`ui-sans-serif, system-ui...` e `ui-monospace...`) — sem `next/font` carregado.
- **Identidade visual preservada**: neutros frios OKLCH (hue `250–260`), primária índigo (`oklch(0.5 0.17 265)` light / `oklch(0.68 0.15 265)` dark; ícone SVG em `#3b5bdb`), e as 4 cores categóricas CVD-validadas para o desenho fatorial 2×2 (`RAG × Avatar`).

---

## 1. Tokens Atuais (`src/app/globals.css`)

### Configuração Tailwind v4
- `@import "tailwindcss";`
- `@import "tw-animate-css";`
- `@custom-variant dark (&:is(.dark *));` *(ver lacuna de dark mode abaixo)*
- Mapeamento `@theme inline` para `--color-*`, `--radius-sm/md/lg/xl`, `--font-sans`, `--font-mono`.

### Paleta Light (`:root`) e Dark (`@media (prefers-color-scheme: dark)`)

| Token | Light | Dark | Papel atual |
| :--- | :--- | :--- | :--- |
| `--radius` | `0.625rem` (`10px`) | `0.625rem` | Raio base (`sm=6px`, `md=8px`, `lg=10px`, `xl=14px`) |
| `--background` | `oklch(0.99 0.002 250)` | `oklch(0.17 0.015 260)` | Canvas raiz |
| `--foreground` | `oklch(0.2 0.02 260)` | `oklch(0.95 0.005 250)` | Texto primário |
| `--card` | `oklch(1 0 0)` | `oklch(0.21 0.015 260)` | Superfície de cards, tabelas e iframe |
| `--card-foreground` | `oklch(0.2 0.02 260)` | `oklch(0.95 0.005 250)` | Texto em cards |
| `--muted` | `oklch(0.96 0.005 250)` | `oklch(0.26 0.015 260)` | Bolhas do agente, trechos RAG, skeleton |
| `--muted-foreground` | `oklch(0.5 0.02 260)` | `oklch(0.7 0.015 260)` | Subtítulos, metadados, labels de eixos |
| `--primary` | `oklch(0.5 0.17 265)` | `oklch(0.68 0.15 265)` | Índigo principal (CTAs, links, bolha do estudante, foco) |
| `--primary-foreground` | `oklch(0.99 0 0)` | `oklch(0.15 0.02 260)` | Texto sobre primária |
| `--secondary` | `oklch(0.95 0.01 260)` | `oklch(0.27 0.015 260)` | Superfície secundária, badges neutros |
| `--secondary-foreground` | `oklch(0.25 0.02 260)` | `oklch(0.95 0.005 250)` | Texto secundário |
| `--accent` | `oklch(0.94 0.03 265)` | `oklch(0.3 0.05 265)` | Hover de botões outline/ghost e opções Likert |
| `--accent-foreground` | `oklch(0.3 0.08 265)` | `oklch(0.92 0.03 265)` | Texto em hover accent |
| `--destructive` | `oklch(0.58 0.22 27)` | `oklch(0.65 0.2 25)` | Erros, status `failed`, alertas |
| `--destructive-foreground` | `oklch(0.99 0 0)` | `oklch(0.15 0 0)` | Texto sobre destrutivo |
| `--success` | `oklch(0.6 0.15 155)` | `oklch(0.7 0.14 155)` | Status `active`/`indexed`, confirmação de envio |
| `--warning` | `oklch(0.75 0.15 75)` | `oklch(0.8 0.14 75)` | Status `processing` |
| `--border` | `oklch(0.91 0.008 250)` | `oklch(0.3 0.015 260)` | Bordas 1px estruturais |
| `--input` | `oklch(0.91 0.008 250)` | `oklch(0.32 0.015 260)` | Borda de inputs/selects/switch unchecked |
| `--ring` | `oklch(0.5 0.17 265)` | `oklch(0.68 0.15 265)` | Focus ring (`ring-[3px] ring-ring/50`) |

### Séries Categóricas CVD-Validadas (Desenho 2×2 `RAG × Avatar` — PRESERVAR)

Definidas em `globals.css` e mapeadas em `src/components/analytics/conditions.ts`:

| Token | Célula 2×2 | Label em `conditions.ts` | Light | Dark |
| :--- | :--- | :--- | :--- | :--- |
| `--series-1` | `ragEnabled: true, avatarEnabled: true` | `RAG + Avatar` | `#2a78d6` | `#3987e5` |
| `--series-2` | `ragEnabled: true, avatarEnabled: false` | `RAG + Só áudio` | `#eb6834` | `#d95926` |
| `--series-3` | `ragEnabled: false, avatarEnabled: true` | `Sem RAG + Avatar` | `#1baf7a` | `#199e70` |
| `--series-4` | `ragEnabled: false, avatarEnabled: false` | `Sem RAG + Só áudio` | `#eda100` | `#c98500` |

### Marca (`src/app/icon.svg`)
- Fundo do ícone: `#3b5bdb` (índigo), `rx="8"` em `viewBox="0 0 32 32"`, robô minimalista em `#fff`.

---

## 2. Arquitetura de Rotas e Densidades Observadas

| Rota | Perfil | Container atual | Componentes principais |
| :--- | :--- | :--- | :--- |
| `/sign-in` | Público | `min-h-[calc(100dvh-3.5rem)]`, card `max-w-sm` | `AuthForm` |
| `/sign-up` | Público | `min-h-[calc(100dvh-3.5rem)]`, card `max-w-sm` | `AuthForm` |
| `/` | Estudante (pesquisador → redirect `/dashboard/sessions`) | `max-w-4xl px-4 py-10` | `StudentSessionList` (`sm:grid-cols-2`) |
| `/room/[sessionId]` | Estudante / Pesquisador | Lobby `max-w-md`; sala ativa `h-[calc(100dvh-3.5rem)] p-4`, grid `lg:grid-cols-[1fr_24rem]` | `TutoringRoom`, `ElementCallRoom`, `ElementCallFrame`, `SidePanel`, `AgentEventsListener` |
| `/evaluation/[sessionId]` | Estudante | `max-w-2xl px-4 py-10` | `EvaluationForm`, `LikertScale` |
| `/dashboard` | Pesquisador | Redirect → `/dashboard/sessions` | — |
| `/dashboard/sessions` | Pesquisador | `max-w-7xl px-4 py-8` | `CreateSessionForm`, `SessionsTable`, `ConditionBadges`, `SessionStatusBadge`, `ParticipantsCell` |
| `/dashboard/knowledge` | Pesquisador | `max-w-7xl px-4 py-8`, grid `xl:grid-cols-2` + full-width | `DocumentForm`, `DocumentsTable`, `RagPlayground` |
| `/dashboard/analytics` | Pesquisador | `max-w-7xl px-4 py-8` | `AnalyticsDashboard`, `GroupedBarChart`, `ChartTooltip` |

### Header global (`SiteHeader`)
- `sticky top-0 z-40 border-b bg-background/85 backdrop-blur`, altura `h-14` (`56px`), `max-w-7xl px-4`.
- Links do pesquisador: `Sessões`, `Base de conhecimento`, `Métricas`.
- Ações à direita: nome do usuário (`hidden sm:inline`), `SignOutButton` (`Sair`) ou link `Entrar`.

---

## 3. Copy e Rótulos Exatos em Português (`src/lib/labels.ts`, `questionnaires.ts` e páginas)

### Navegação e Marca
- Título: `MoniBot` (template `%s · MoniBot`)
- Descrição: `Monitor virtual inteligente para Fundamentos de Programação`
- Links pesquisador: `Sessões`, `Base de conhecimento`, `Métricas`
- Auth: `Entrar no MoniBot`, `Criar conta`, `Monitoria de Fundamentos de Programação`, `Nome`, `E-mail`, `Senha`, `Código de convite`, `Se você recebeu um.`, `Sair`
- Home estudante: `Olá, {primeiroNome}!`, `Entre em uma monitoria para tirar dúvidas de Fundamentos de Programação por voz com o MoniBot.`, `Entrar na monitoria`, `Nenhuma monitoria disponível agora. Volte no horário combinado com a turma.`

### Categorias de Conhecimento (`CATEGORY_LABELS`)
- `lecture_slides`: `Notas de aula`
- `exercise_list`: `Lista de exercícios`
- `past_exam`: `Prova anterior`
- `code_reference`: `Código de referência`

### Status de Documentos (`DOCUMENT_STATUS_LABELS`)
- `processing`: `Processando`
- `indexed`: `Indexado`
- `failed`: `Falhou`

### Status de Sessões (`SESSION_STATUS_LABELS`)
- `scheduled`: `Agendada`
- `active`: `Em andamento`
- `ended`: `Encerrada`

### Estados do Agente (`AGENT_STATE_LABELS`)
- `idle`: `Aguardando`
- `listening`: `Ouvindo`
- `searching_rag`: `Consultando o material`
- `thinking`: `Pensando`
- `speaking`: `Falando`

### Métricas de Latência (`METRIC_LABELS`)
- `sttLatencyMs`: `STT`
- `ragLatencyMs`: `RAG`
- `llmTtftMs`: `LLM (TTFT)`
- `llmTotalLatencyMs`: `LLM (total)`
- `ttsLatencyMs`: `TTS`
- `totalE2eLatencyMs`: `Total E2E`

### Condições Experimentais (`conditionLabel` & `CONDITION_SERIES`)
- `conditionLabel`: `Com RAG` / `Sem RAG` · `Com avatar` / `Só áudio`
- `CONDITION_SERIES`: `RAG + Avatar`, `RAG + Só áudio`, `Sem RAG + Avatar`, `Sem RAG + Só áudio`
- Playground RAG: `LLM puro` vs `LLM + RAG`, `Trechos recuperados`, `Nenhum trecho acima do limiar de similaridade.`, `Dúvida do estudante`, `Por que meu laço while nunca termina?`, `Top-K`, `Score mín.`, `Comparar`, `Gerando…`

### Sala de Monitoria (`/room/[sessionId]`)
- Lobby: `Você vai conversar por voz com o MoniBot numa chamada do Element Call. Permita o acesso ao microfone quando o navegador pedir.`, `Entrar na monitoria`, `Preparando a chamada…`
- Sala ativa: `MoniBot: {estado}`, botão `Painel`, `Transcrição`, `Você`, `MoniBot`, `Faça sua pergunta em voz alta. A conversa aparece aqui.`, `Fontes do material`
- Estados especiais: `Esta monitoria já foi encerrada.`, `Responder a avaliação`, `Não foi possível abrir a chamada. Recarregue a página para tentar novamente.`

### Painel Científico (`/dashboard/analytics`)
- Título: `Painel científico`
- Subtítulo: `Latência do pipeline de voz e escores SUS/TAM nos quatro grupos do desenho RAG × Avatar.`
- Estatísticas: `Média`, `Mediana (p50)`, `p95`
- Exportações: `Avaliações (CSV)`, `Interações (CSV)`, `Interações (JSON)`, `Descartados (CSV)`, `Participantes (CSV)`
- Cards/Gráficos: `Latência por etapa do pipeline`, `SUS`, `TAM`, `Utilidade percebida`, `Facilidade de uso`, `Tabela completa`

### Avaliação Pós-Sessão (`questionnaires.ts` & `evaluation-form.tsx`)
- Título: `Como foi a monitoria?` — `Leva cerca de 3 minutos. Não há respostas certas ou erradas.`
- Etapas:
  1. `Usabilidade do sistema` (`Escala SUS — 10 afirmações.`)
  2. `Utilidade percebida` (`O quanto o MoniBot ajuda nos seus estudos.`)
  3. `Facilidade de uso` (`O quanto foi fácil interagir com o MoniBot.`)
  4. `Avatar` (`Sobre a presença visual do MoniBot.`) — condicional a `avatarRated`
  5. `Comentários` (`Opcional: conte como foi a experiência.`)
- Escala Likert 1–5 (`LIKERT_LABELS`): `Discordo totalmente`, `Discordo`, `Neutro`, `Concordo`, `Concordo totalmente`.
- Ações: `Voltar`, `Continuar`, `Enviar avaliação`, `Enviando…`
- Confirmação: `Obrigado pela avaliação!`, `Suas respostas ajudam a pesquisa sobre monitoria inteligente.`, `Voltar ao início`
- Erro de validação: `Responda todas as afirmações desta etapa para continuar.`

---

## 4. Inventário de Primitivos (`src/components/ui/*`)

11 primitivos existentes (estilo shadcn/ui):
- `Alert` (`default`, `destructive`) — `role="alert"`, `rounded-lg border px-4 py-3 text-sm`
- `Badge` (`default`, `secondary`, `success`, `warning`, `destructive`, `outline`) — `rounded-md px-2 py-0.5 text-xs font-medium`
- `Button` (`default`, `destructive`, `outline`, `secondary`, `ghost`, `link`; `default=h-9`, `sm=h-8`, `lg=h-10`, `icon=size-9`) — `rounded-md`, `focus-visible:ring-[3px] focus-visible:ring-ring/50`
- `Card` (`Card`, `CardHeader`, `CardTitle` (`<h3>`), `CardDescription`, `CardContent`, `CardFooter`) — `rounded-xl border bg-card py-5 shadow-xs`
- `Input` — `h-9 rounded-md border-input bg-transparent px-3`
- `Label` — `@radix-ui/react-label`
- `NativeSelect` — `<select>` nativo estilizado
- `Skeleton` — `animate-pulse rounded-md bg-muted`
- `Switch` — `@radix-ui/react-switch`, `h-5 w-9`
- `Table` (`Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`) — wrapper `overflow-x-auto`
- `Textarea` — `min-h-20 rounded-md border-input`

---

## 5. Lacunas e Inconsistências Visuais Identificadas

### Tokens & Tema
1. **Conflito Dark Mode (`.dark` vs `@media`)**: `globals.css` declara `@custom-variant dark (&:is(.dark *));`, mas os tokens escuros só existem dentro de `@media (prefers-color-scheme: dark)`. Não há seletor `.dark` para alternância manual nem garantia de paridade entre utilitários `dark:*` e CSS vars.
2. **Tipografia genérica**: `--font-sans` e `--font-mono` usam fallbacks de sistema em vez de **Geist Sans** e **Geist Mono** via `next/font/google`.
3. **Ausência de tokens de domínio**: Faltam tokens semânticos para os 5 estados do agente (`--agent-idle`, `--agent-listening`, `--agent-searching`, `--agent-thinking`, `--agent-speaking`) e para a moldura de chamada Element Call (`--call-surface`, `--call-border`).
4. **Contraste de `Badge` `success`/`destructive` no light mode**: `bg-success/15 text-success` (`oklch(0.6 0.15 155)`) precisa de versão `-foreground` ou escurecimento de texto para garantir ≥ 4.5:1 WCAG AA (enquanto `warning` já contorna isso usando `text-foreground`).

### Componentes & Duplicação
5. **`ConditionBadges` desconectado do sistema 2×2**: Em `session-badges.tsx`, os badges de condição usam apenas `default` (índigo) e `secondary` (cinza), impedindo o pesquisador de correlacionar visualmente sessões em `/dashboard/sessions` com as 4 cores CVD-validadas (`--series-1..4`) de `/dashboard/analytics`.
6. **Duplicação de card de fonte RAG**: `side-panel.tsx` (`score.toFixed(2)`, `line-clamp-3`) e `rag-playground.tsx` (`cos ${score.toFixed(3)}`, `line-clamp-4`, `metadata.section`) implementam o mesmo cartão de trecho recuperado com estilos divergentes.
7. **Estado do agente sem hierarquia visual**: Em `element-call-room.tsx`, o estado aparece apenas como texto simples (`MoniBot: Ouvindo`) sem badge/pill, ícone ou indicador animado respeitando `prefers-reduced-motion`.
8. **Diálogo de confirmação nativo**: `documents-table.tsx` usa `window.confirm(...)` para exclusão de documentos e seus vetores.
9. **Controles ad-hoc no Analytics**: O seletor `Média / Mediana (p50) / p95` usa `<button>` dentro de `<fieldset>` sem primitivo `SegmentedControl`/`Tabs`; os 5 botões de exportação ficam soltos lado a lado em `flex-wrap`.
10. **Inconsistência terminológica**: `labels.ts` usa `Com RAG` / `Sem RAG`, `conditions.ts` usa `RAG + Avatar` / `Sem RAG + Só áudio`, e `rag-playground.tsx` usa `LLM puro` / `LLM + RAG`.

### Tipografia Numérica & Densidade
11. **`tabular-nums` inconsistente**: Aplicado em tabelas de métricas, chunks, tooltip, playground e pontos Likert, mas **ausente** nos KPIs hero de `analytics-dashboard.tsx` (`text-2xl`), nas datas de `sessions-table.tsx` e `participants-cell.tsx`, e nos inputs numéricos `Top-K` / `Score mín.` de `rag-playground.tsx`.
12. **Formulário sempre expandido em `/dashboard/sessions`**: `CreateSessionForm` ocupa toda a parte superior da página, empurrando a tabela operacional `SessionsTable` para baixo da dobra.
13. **Ausência de `theme` no iframe do Element Call**: `element-call-frame.tsx` usa `bg-card` genérico e `lib/element-call/widget-url.ts` não envia parâmetro de tema, podendo causar flash/borda destoante entre o app host e o iframe do Element Call.

### Acessibilidade & Responsividade
14. **Navegação mobile ausente**: `SiteHeader` esconde os links de pesquisador abaixo de `md:` (`hidden ... md:flex`) sem menu/drawer móvel e sem indicador de rota ativa (`aria-current="page"`).
15. **Hierarquia de headings (`h1` → `h3`)**: `CardTitle` renderiza `<h3>` diretamente; em várias páginas não há `<h2>` intermediário entre o `<h1>` da rota e os cards.
16. **Rótulos Likert invisíveis em mobile**: Em `likert-scale.tsx`, `<span className="hidden ... sm:block">{LIKERT_LABELS[point - 1]}</span>` oculta totalmente os rótulos textuais abaixo de `640px`, deixando apenas os números `1..5` sem âncoras de extremo (“Discordo totalmente” / “Concordo totalmente”). Alvos de toque são menores que `44×44px` no eixo vertical em telas estreitas.
17. **Barra de progresso sem semântica ARIA**: Em `evaluation-form.tsx`, a barra de progresso visual (`div`) não tem `role="progressbar"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow` nem `aria-label`.
18. **Navegação interna com `<a>`**: `tutoring-room.tsx` usa `<a href="/evaluation/...">` em vez de `<Link>`.
19. **Ausência de `prefers-reduced-motion`**: Animações (`animate-pulse`, transições de largura/cor) não preveem degradação para usuários com sensibilidade a movimento.
