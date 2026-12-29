---
name: "MoniBot Design System · shadcn/ui v4"
description: "Interface de monitoria por voz e painel de pesquisa. Movimento curto no painel do pesquisador, nas telas do aluno, no seletor de estatística e na transcrição."
---

# Design System · MoniBot

## 1. Visual Theme & Atmosphere

O MoniBot combina monitoria por voz em Fundamentos de Programação e um painel de pesquisa. A interface usa shadcn/ui v4, Radix Nova, React 19 e Tailwind CSS v4.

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
- **Geist Mono** (`next/font/google`, `--font-geist-mono`): Matrix room IDs, RAG code excerpts, cosine scores, latency metrics (`ms`), `Kbd` shortcut caps, token counts, and numeric inputs. **Not** for model names: they are read as names, in Geist medium.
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

### Movimento em avaliação · 27/12/2026

O PR #100 reverteu a camada de movimento da versão 2.1. O piloto, com recursos nativos do navegador, cobre o seletor de estatística e a transcrição. As fases 1 e 2, abaixo, levam a mesma direção ao painel do pesquisador, e as fases 3 e 4, às telas do aluno. Animate UI e Motion continuam como referências, sem instalação. A instalação dos primitivos em `src/components/ui/` continua pela CLI do shadcn, com `--diff` antes de sobrescrever arquivos.

| Superfície | Gesto | Limite |
| --- | --- | --- |
| Estatística de latência | O fundo acompanha a opção selecionada em 180 ms, com `cubic-bezier(.22,1,.36,1)`. | Rótulos fixos. Dados imediatos. Uma nova seleção parte da posição atual. |
| Transcrição | Cada fala nova sobe 4 px e passa de 65% a 100% de opacidade em 140 ms, junto com a identificação de quem falou. | A fala do aluno chega completa; a do MoniBot, enquanto ele fala ([Fala ao vivo](#fala-ao-vivo--28122026)). Reabrir o painel preserva o histórico sem repetir a entrada. |
| Fontes na chamada | Entrada por opacidade em 120 ms. | Atualizar a pontuação do mesmo trecho mantém o cartão. Ocultar e mostrar é imediato, e mostrar não repete a entrada. |

A transcrição acompanha as falas enquanto a distância até o fim for de até 48 px. Acima disso, preservar a leitura e oferecer “Ir para a última mensagem”. Rolar apenas a área da conversa. Manter o foco e o anúncio das falas acessíveis.

**Ocultar as fontes · 29/12/2026.** O cabeçalho "Fontes do material" é um botão de 44 px na largura toda, com "Ocultar" ou "Mostrar" e a seta. Ocultas, só ele fica, no fim do painel, com a quantidade de trechos, e a conversa usa o resto. A seção volta sozinha quando uma nova resposta traz trechos, uma vez por pergunta. Antes da primeira resposta com trechos, nada indica que ela existe.

Com `prefers-reduced-motion: reduce`, aplicar os estados finais imediatamente.

#### Direção: a superfície viaja, o conteúdo fica parado

As telas do Stitch definem todo estado em repouso. O movimento só mostra o caminho entre dois estados que elas já definem: não cria cor, tamanho, sombra, ícone nem elemento novo. A referência interna é o seletor de estatística.

- **Resposta no primeiro quadro.** Foco, estado e texto mudam na hora; só a superfície leva tempo.
- **Saída pelo mesmo caminho da entrada, e mais curta.** Nunca em uma direção nova.
- **Interrupção a partir da posição atual.** Um gesto cortado no meio não salta para o início nem para o fim.
- **Uma curva para entrar e mover** (`--ease-out-ui`). Na saída vale `ease-out`: a curva de entrada faria quase tudo sumir em um quadro.

#### Fase 1: painel do pesquisador · 27/12/2026

Os tempos e as regras ficam em `apps/web/src/app/motion.css`, por `data-slot`.

| Superfície | Gesto | Entrada | Saída |
| --- | --- | --- | --- |
| Item atual da barra lateral | Um só fundo desliza até o item, a partir do clique. Ícones e textos não se movem. | 180 ms | — |
| Passar o mouse na barra lateral | Fundo a 50%, para não esconder a chegada do destaque. | imediato | 100 ms |
| Recolher a barra lateral | Trilho, página e destaque mudam de largura juntos. Os ícones ficam no lugar e os rótulos somem antes de serem cortados. | 200 ms | 200 ms |
| Barra lateral no celular | Painel opaco, que desliza a largura toda. O destaque não desliza dentro dele. | 200 ms | 140 ms |
| Chave (`Switch`) | O botão desliza em 140 ms e a cor muda em 100 ms. | 140 ms | 140 ms |
| Menu, popover, seleção e dica | Escala de 98% a 100% a partir do botão de origem, com opacidade. | 110 ms | 100 ms |
| Diálogo de confirmação | Fundo e caixa juntos. A caixa cresce do próprio centro. | 140 ms | 100 ms |

**Ficam parados:** linhas, filtros, busca e paginação da tabela; o conteúdo da página ao navegar; o primeiro carregamento; tema, trilha, selos e erros de formulário. São de uso constante, ou uma animação atrasaria a leitura ou sugeriria que um dado mudou.

#### Fase 2: base de conhecimento e métricas · 27/12/2026

O gesto de chegada é um só, a classe `arrival`: o conteúdo novo sobe 4 px e vai de 65% a 100% de opacidade em 140 ms. Ele vale para o que acabou de chegar, nunca para o que já estava na tela.

| Superfície | Gesto | Entrada | Saída |
| --- | --- | --- | --- |
| Área de arquivo, ao arrastar | Fundo e borda respondem no primeiro quadro e se apagam ao soltar. A área não muda de tamanho. | imediato | 100 ms |
| Arquivo aceito e material indexado | O nome do arquivo e a linha nova da tabela usam `arrival`. A recusa e os erros aparecem na hora. | 140 ms | imediato |
| Status do material | O selo muda de cor e o rótulo usa `arrival`. A coluna reserva a largura de "Processando". | 100 a 140 ms | — |
| "Colar texto" e "Estatísticas completas" | `CollapsibleReveal`, com a seta no mesmo tempo. | 200 ms | 140 ms |
| Comparação com e sem RAG | As duas condições chegam em um só bloco. Ao comparar de novo, o resultado anterior fica no lugar, a 50%, até o novo chegar. | 140 ms | 100 ms |
| *Diff* | O realce aparece sobre o mesmo texto. Nada muda de linha, e a seleção de texto continua. | 140 ms | 140 ms |
| Dica do gráfico | Surge onde o mouse está, por opacidade. Entre etapas, desliza em 140 ms. | 110 ms | imediato |
| Lista de "Categoria" | O `Select` do sistema, com o gesto de menu da fase 1. O texto das opções alinha com o do campo. | 110 ms | 100 ms |
| Botões de exportação | Fundo imediato ao passar o mouse e mais forte ao pressionar. | imediato | 100 ms |

**Ficam parados:** barras, eixos e números, também quando a estatística muda ou os dados se atualizam; os cartões de fonte, que chegam com o bloco, porque um movimento próprio daria mais destaque à condição com RAG; e a espera pela indexação, sem barra de progresso, porque a API não informa o progresso.

#### Nova sessão · 27/12/2026

| Superfície | Gesto | Entrada | Saída |
| --- | --- | --- | --- |
| Diálogo "Nova sessão" | O mesmo do diálogo de confirmação: fundo e caixa juntos, a partir do centro. Nada dentro dele entra depois. | 140 ms | 100 ms |
| Condição experimental | Um só fundo desliza até a condição escolhida (Deslizar), também na diagonal. A primeira escolha aparece no lugar, porque não há de onde vir. | 180 ms | — |
| Detalhes da pipeline | Só o valor que mudou sobe 2 px e vai de 40% a 100% de opacidade (`ChangingValue`, classe `value-change`). Rótulos, linhas e valores iguais ficam parados. | 180 ms | imediato |

**Ficam parados:** a linha escolhida na lista de pipelines, porque a lista rola e um fundo que viaja atravessaria nomes; a abertura do diálogo, sem animar valores; e a atualização do catálogo, quando os valores são os mesmos.

#### Fase 3: telas do aluno · 28/12/2026

| Superfície | Gesto | Entrada | Saída |
| --- | --- | --- | --- |
| Botão principal | Cede para 98,5% ao ser pressionado (`primary-press`). Só o botão primário: os outros já mudam de fundo. | 80 ms | 140 ms |
| Medidor do microfone | As barras seguem o áudio medido, com subida rápida e queda mais lenta (`followLevel`). A última barra acende em parte. Pausar o teste apaga tudo na hora. | constante de 35 ms | constante de 120 ms |
| Selo do microfone | Só a cor viaja. | 100 ms | — |
| `AgentStatePill` | O rótulo troca na hora e o fundo desliza até a largura nova, a partir da que estava na tela. O centro não se move. | 180 ms | — |
| Painel da chamada, aberto pelo aluno | O vídeo assume o tamanho final no primeiro quadro. Só o conteúdo do painel vem 6 px, da direita quando está ao lado e de baixo quando está empilhado (`panel-arrival`). | 200 ms | imediato |

Cada estado do MoniBot tem **um** indicador em movimento:

| Estado | Indicador |
| --- | --- |
| Aguardando | Parado |
| Ouvindo | As quatro barras clareiam juntas, a cada 2,4 s |
| Entendendo e Pensando | `Spinner` |
| Consultando o material | Um realce percorre as barras, a cada 1,6 s |
| Falando | As barras mudam de altura, a cada 0,9 s |

- **O indicador vem do estado, nunca de um volume.** Só o medidor do microfone responde a áudio, e só ao áudio medido.
- **Aviso na conversa.** Uma linha só, no fim da transcrição, que troca de texto no mesmo lugar: "Ouvindo você…", "Entendendo sua pergunta…", "Consultando o material…" e "Pensando na explicação…". Some quando a resposta começa ou o MoniBot sai.
- **Uma atividade, um movimento.** Os três pontos da transcrição ficam parados em telas largas, onde a pílula já mostra a mesma atividade; no celular, onde a pílula só tem ícone e texto, eles se movem.
- **O painel fecha sem animação.** Ele não pode sair devagar sem cobrir o vídeo ou redimensioná-lo quadro a quadro.
- **O esqueleto tem a altura do conteúdo**, na lista de monitorias e na entrada, para que nada salte quando os dados chegam.

**Ficam parados:** o vídeo e o iframe do Element Call; o painel que já abre com a chamada; os cartões de sessão, o selo "Em andamento" e o aviso de que o MoniBot saiu; e os erros, que aparecem na hora.

#### Fase 4: avaliação · 28/12/2026

A avaliação mede a opinião do aluno: nenhum movimento pode sugerir uma resposta.

| Superfície | Gesto | Tempo |
| --- | --- | --- |
| Opção da escala | Muda de cor no lugar (`likert-option`), igual nos cinco pontos, ao marcar e ao desmarcar. A moldura de 2 px fica sobre a borda, e nada muda de tamanho. | 100 ms |
| Barra de progresso | Avança ou volta até a etapa nova. O número troca na hora. | 180 ms |
| Troca de etapa | A página já abre no topo. Título e perguntas vão de 40% a 100% de opacidade (`step-arrival`), sem deslocamento. | 140 ms |
| Link do resumo de erros | A página rola até a pergunta, que já tem o foco. | rolagem do navegador |

- **Aqui o fundo não desliza.** Entre a opção 2 e a 5, ele passaria pela 3 e pela 4.
- **O foco aparece na hora** e segue a navegação: título da etapa, resumo de erros, pergunta do link e agradecimento.
- **Sem avanço automático, comemoração ou destaque por valor.**
- Com movimento reduzido, a rolagem por JavaScript também é imediata.
- **Toque duplo.** Quando um clique troca o que está sob o dedo, o segundo toque não pode agir sobre o conteúdo novo. Ao trocar de etapa, um toque a até 0,5 s e 40 px do anterior é ignorado (`isRepeatedTap`), contado de quando a tela nova aparece. Tocar em outro lugar e usar o teclado valem na hora.

#### Fala ao vivo · 28/12/2026

A resposta do MoniBot aparece na transcrição no ritmo da voz, em uma só mensagem que cresce. Cada palavra já nasce no lugar definitivo: o que foi lido não muda de linha nem anda para o lado.

| Parte | Gesto | Tempo |
| --- | --- | --- |
| Mensagem | Entra uma vez, com a primeira palavra (`transcript-arrival`). | 140 ms |
| Palavra | Só opacidade, de 0 a 100% (`word-arrival`), sem deslocamento. | 140 ms |
| Fundo da mensagem | Viaja até o tamanho novo e descobre a palavra. O texto não passa da borda. | 180 ms |
| Linha nova | A conversa desliza uma linha para cima, no mesmo tempo do fundo. O nome e a hora ficam parados. | 180 ms |
| Fim da fala | O texto final substitui o parcial no mesmo lugar. Se nada mudou, nada se move. | imediato |

- **Sem cursor, reticências ou efeito de digitação.** O ritmo é o da voz medida, nunca um tempo inventado.
- **Interrupção:** o texto para onde a voz parou, e a mensagem fica acima da pergunta que a interrompeu.
- **Quem está lendo mais acima não é puxado.** Só subir a conversa conta como deixar de acompanhar.
- **Leitor de tela:** a mensagem é anunciada uma vez, quando o MoniBot termina (`aria-busy` enquanto ela cresce).
- **Reabrir o painel no meio da fala** mostra o que já foi dito, sem repetir entradas.
- Igual nas quatro condições.

**A fala do aluno**, só em sessões com transcrição ao vivo. É uma mensagem só, do começo da fala até a pergunta pronta.

| Momento | Aparência | Tempo |
| --- | --- | --- |
| Começou a falar | A bolha entra na hora (`transcript-arrival`), clara, com três pontos: fundo `accent` e contorno `primary` a 40%. Substitui o aviso "Ouvindo você…". | 140 ms |
| Palavras que ainda podem mudar | Em `muted-foreground`. Uma palavra nova só ganha opacidade. | 140 ms |
| Palavras já confirmadas, antes de uma pausa | Em `accent-foreground`, na mesma bolha. | 140 ms |
| Pergunta pronta | A bolha se preenche com `primary`, no mesmo lugar. | 140 ms |

- **O aluno continua a pergunta:** a bolha volta a ficar clara, com o que já foi dito confirmado e os três pontos no fim.
- **Barulho ou fala perdida:** a bolha sai na hora.
- **Leitor de tela:** só lê a pergunta pronta, para não falar por cima do aluno.

#### Qual tecnologia usar

1. **CSS** (`transition` e `@starting-style`): o padrão. Reverte sozinho no meio do caminho.
2. **Web Animations API:** quando a distância precisa ser medida, como no seletor de estatística e no `AgentStatePill`.
3. **Animate UI ou Motion:** só com uma necessidade que as duas primeiras não resolvam, e com aprovação, por ser dependência nova.

#### Como revisar um movimento

Um teste que passa é necessário, mas não basta: a aprovação é visual.

1. **Repouso.** Comparar antes e depois, e com a tela do Stitch, em 1440 e 375 px, claro e escuro. Parado, nada pode ter mudado.
2. **Quadro a quadro.** Ver a 1× e devagar: resposta no primeiro quadro, curva, chegada sem salto e origem do movimento.
3. **Interrupção.** Inverter no meio do caminho, clicar várias vezes e fazer toque duplo no celular.
4. **Nada ao redor se move.** Medir posição e tamanho dos vizinhos antes e depois. Um rótulo, uma borda ou um estado de espera não empurram a página.
5. **Teclado, foco e movimento reduzido**, também para rolagem por JavaScript e Web Animations API.
6. **Remover o que não ajuda.** Se o movimento não explica uma mudança, ele sai.

#### Limites

- Animar `translate`, `scale`, `rotate` e `opacity`. Largura e altura só na barra lateral, no `CollapsibleReveal` no fundo do `AgentStatePill` e no da mensagem do MoniBot, que não empurram nada.
- Nenhuma transição em `all`, nenhum atraso artificial, nenhuma mola e nenhuma animação no primeiro carregamento.
- A regra global de movimento reduzido zera durações, mas não atrasos, rolagem por JavaScript nem a Web Animations API. Esses três precisam de tratamento próprio.

| Usar | Evitar |
| --- | --- |
| Um fundo que desliza entre opções vizinhas | Um fundo que some de um item e aparece no outro |
| Controle que fica no lugar quando o texto ao lado muda | Controle que foge do cursor ao ser clicado |
| Resultado anterior esmaecido enquanto o novo é gerado | Página que encolhe e volta a crescer |
| Painel lateral opaco, que desliza inteiro | Painel translúcido, com o texto dele sobre o da página |
| Só o valor que mudou, animado no lugar | O painel de detalhes inteiro, que some e volta |
| Menu que cresce a partir do botão | Menu que cresce do centro e ainda desliza |
| `Select` do sistema, com a opção atual em Indigo Wash | `<select>` nativo, cuja lista o navegador desenha |
| Página que troca sem transição | Página inteira, cartões ou linhas que entram em sequência |

### Listas e escolhas · 27/12/2026

Quem escolhe precisa comparar? Essa pergunta decide o componente.

| Situação | Componente |
| --- | --- |
| 2 a 4 opções curtas, que valem a pena ver juntas | `RadioGroup` em cartões ou `ToggleGroup` |
| Lista curta de valores conhecidos, em que o nome basta (categoria, voz, versão) | `Select` com `position="popper"` |
| Itens que se comparam pelos detalhes, ou lista que pode crescer | Lista aberta com busca e detalhes ao lado (`ChoiceListbox` e `ChoiceSearch`) |
| Registros com várias colunas e ações | `Table` |

**Lista aberta com detalhes:**

- **Estrutura.** Uma só região com borda: à esquerda a busca e a lista, à direita os detalhes, cerca de 40/60. No celular, a lista fica em cima. A altura não muda com a busca, a escolha nem o estado, e cada lado rola sozinho.
- **Linha de 52 px, `rounded-lg`, sem divisória.** Nome em 13 px médio e, abaixo, em `text-xs`, o que mais diferencia os itens. Nome longo termina em reticências na lista e aparece inteiro nos detalhes. A escolhida usa Indigo Wash a 70%, o nome em `primary` e um ✓, para não depender só da cor.
- **Detalhes.** Fundo `accent` a 25%. Nome em 15 px semibold, com a versão em um selo de borda. Cada linha tem o rótulo à esquerda, em `muted-foreground`, e o valor à direita, em Geist médio, os dois em 13 px. **Sem linhas entre os valores:** o espaço de 8 px basta. Uma só linha fina separa a observação do fim.
- **Valores em uma linha.** Partes unidas por " · " (`llama3.1:8b · Ollama`). O nome do modelo aparece sem a organização que o publica; o identificador completo fica na dica do valor e nas exportações.
- **Busca** no topo da lista, também sem linha abaixo.
- **Grupos.** Rótulo em `text-xs`, só quando a origem dos itens muda o que se pode fazer com eles.
- **Teclado.** Um só ponto de parada para o Tab. Setas, Home e End escolhem ao mover. Na busca, a seta para baixo leva à lista e o Enter não envia nada.
- **Busca sempre visível**, sem diferenciar maiúsculas nem acentos, com a contagem "3 de 12". Buscar, passar o mouse ou atualizar os dados nunca muda a escolha.
- **Escolha fora da busca.** Os detalhes continuam à vista, com um aviso, e o envio espera.
- **Estados.** Carregando, erro com "Tentar novamente", vazia, sem resultado com "Limpar busca", item indisponível com o motivo e item que saiu do catálogo. O sistema nunca troca a escolha sozinho.
- **Valor desconhecido** é escrito como não informado. Nunca supor onde um serviço roda.

### Cursor · 29/12/2026

A mão (`pointer`) aparece em tudo o que se clica. O cursor nunca é o único sinal: o controle também se reconhece pela forma e responde ao passar do mouse.

| Elemento | Cursor |
| --- | --- |
| Link, botão, aba, filtro, chave, opção de rádio, `Select` fechado, título que abre conteúdo | Mão |
| Item de menu, item de `Select`, linha de lista aberta | Mão |
| Rótulo que é o próprio controle: cartão de condição, resposta da avaliação, área de arquivo, texto ao lado de uma chave | Mão |
| Campo de texto e o rótulo dele | O do navegador |
| Borda que recolhe a barra lateral | Redimensionar |
| Controle desativado | Nunca a mão |

- **Por que uma regra própria.** As referências divergem: a Microsoft e o padrão do Tailwind v4 deixam a mão só para links; o shadcn/ui oferece a mão também nos botões. O app misturava as duas. Vale uma só regra em todas as telas.
- **Onde fica.** Em `globals.css`: os botões na camada `base`, e os itens de menu e de `Select` por `data-slot`, sem editar os arquivos do shadcn. Um componente só define o próprio cursor quando não é um botão nem um link.
- **Na avaliação,** todas as opções de uma escala têm o mesmo cursor.

### Nova sessão · 27/12/2026

Diálogo centralizado de até 784 px (`Dialog`, `rounded-xl`), aberto pelo botão ou pela tecla `N`. Segue o protótipo aprovado, com os tamanhos deste documento. Título em 18 px semibold, rótulos em 13 px médio. O fundo é o do cartão, do título ao rodapé, e só o rodapé tem uma linha, recuada nas laterais. A página atrás escurece 35%, sem desfoque, e a caixa tem sombra (`shadow-xl`): é a única superfície que flutua sobre a tela inteira. Título e rodapé ficam sempre à vista; o miolo rola. A ordem é título, condição experimental, pipeline e ações.

- **Condição.** Um `RadioGroup` 2×2, com a escolhida em `accent` a 60%, borda `primary` e o ponto do seletor em `primary` sobre fundo claro: RAG na linha, avatar na coluna, com a cor fixa de cada condição. Começa sem escolha, para ninguém criar uma sessão na condição padrão por descuido.
- **Pipeline.** Lista aberta com detalhes. Em sessões sem RAG, a linha de embeddings diz que não será usada. Com LLM externo, a observação diz, em `warning-ink`, o que sai da instalação.
- **Rascunho.** Esc, × e clique fora fecham e guardam o que foi preenchido; "Cancelar" descarta. Durante a criação, o diálogo não fecha e o botão mantém a largura com "Criando…".
- **Erros** aparecem junto do campo, e o foco vai para o primeiro. Uma falha de rede não apaga nada.

### Página Pipelines · 28/12/2026

- **Lista à esquerda, com três grupos:** "Criadas no MoniBot", "Desta instalação", só para leitura, e "Arquivadas". "Rascunho", "Alterações não publicadas" e "Com problemas" vêm antes do modelo, para nunca serem cortados.
- **O caminho de uma fala, à direita:** detecção de fala, transcrição, busca no material, modelo LLM e síntese, na ordem em que acontecem. A linha é tracejada na busca, porque ela só acontece em sessões com RAG.
- **Mesmo estilo de "Nova sessão":** lista, busca e painel iguais, sem linhas entre os valores. O traço vertical fica, porque liga as etapas em vez de separá-las. Aqui o identificador do modelo aparece inteiro. Ao editar, o painel fica branco.
- **Edição no próprio lugar:** os campos ocupam a posição dos valores, sem diálogo. A linha abaixo de cada campo mostra o problema dele ou, se mudou, o valor anterior.
- **Problemas:** em `destructive`, impedem publicar, mas não salvar o rascunho; em `warning-ink`, só avisam. Cada um diz o que fazer.
- **Modelo é um botão que abre a escolha,** descrita abaixo. O modelo de embeddings só aparece, porque trocá-lo exige indexar o material de novo.
- **Temperatura vazia** quer dizer que ela não é enviada, e a tela diz isso. Se o modelo não aceita temperatura, o campo fica vazio e desativado, com o motivo, e o valor digitado volta com um modelo que aceite.
- **Quem roda o modelo** só aparece com a OpenRouter. É um `Select`, porque são poucas opções, e a primeira é "Qualquer empresa, a cada resposta", com o aviso do que isso faz com o estudo. A linha abaixo mostra preço e contexto da escolhida. Trocar o modelo desfaz a escolha.
- **Versões:** publicar cria a próxima, e as anteriores ficam para consulta. "Usar no rascunho" copia uma delas, sem publicar.
- **Métricas da versão:** abaixo do caminho, depois de uma linha fina, uma `Table` com uma linha por condição: sessões, turnos, descartados, tempo total (p50) e SUS (média). São da versão mostrada ou, no rascunho, da publicada; o título diz qual. Sem sessões, uma frase no lugar da tabela; sem versão publicada, nada. "Ver todas as métricas" abre *Métricas* com essa versão no filtro.
- **Padrão:** a que já vem escolhida em "Nova sessão" tem "Padrão" antes do modelo, nas duas listas. "Usar como padrão" vale na hora, porque pode ser desfeito. Para arquivá-la, é preciso antes escolher outra: nenhuma entra no lugar dela sozinha.
- **Testar** pede confirmação e diz quem pode cobrar. O resultado fica acima do caminho, com uma frase por etapa que falhou, e some quando o rascunho muda.
- **Arquivar** pede confirmação e pode ser desfeito. Nada é excluído. Sair com alterações também pede confirmação.
- **Duas pessoas no mesmo rascunho:** quem salva depois recebe um aviso e não perde o que digitou.

### Escolher modelo · 29/12/2026

Diálogo de até 784 px, com o estilo de "Nova sessão", aberto pelo campo "Modelo" de uma pipeline. Uma conexão pode ter centenas de modelos, e quem escolhe precisa comparar: por isso é uma lista aberta com detalhes, e não um `Select`.

- **Lista e detalhes meio a meio.** A segunda linha de cada modelo é o que mais o diferencia: preço e contexto no LLM, o momento do texto na transcrição, e na síntese a voz ou quantas são, com quantas em português. O identificador, que é o que a pipeline grava, aparece nos detalhes, abaixo do nome.
- **Ao vivo ou depois da fala** é do modelo, e não um campo à parte: escolher o modelo já escolhe o modo.
- **Detalhes na ordem do que pesa em uma chamada:** raciocínio, temperatura, contexto e preço. Raciocinar e sair do ar ficam em `warning-ink`.
- **"Quem roda",** só na OpenRouter: até três empresas pelo nome e quantas mais. Aparece por último, porque vem de uma consulta feita na hora.
- **"O serviço não informa",** em `muted-foreground`, nunca vira "não" nem zero.
- **Nada muda até confirmar.** Clique e setas escolhem. "Usar modelo", Enter ou clique duplo confirmam. Esc, × e "Cancelar" deixam a pipeline como estava.
- **A busca** começa com o foco, e o primeiro resultado já fica escolhido. O que tem as palavras juntas vem antes.
- **Fora da lista.** Nem todo serviço lista tudo o que tem. O nome digitado aparece no fim, como "Usar “nome”", e a pipeline avisa que ele não foi conferido.

### Escolher voz · 29/12/2026

A mesma janela, aberta pelo campo "Voz", que só aparece quando o modelo fala com mais de uma. Os modelos do Piper têm uma voz cada, e com eles o campo some.

- **As feitas para português vêm primeiro,** porque uma conta pode ter centenas. A segunda linha diz gênero, idade e idiomas.
- **O nome, e não o código.** A pipeline grava o código, que aparece nos detalhes; em todo o resto aparece o nome.
- **Nunca uma escolha do sistema.** Trocar de conexão deixa a voz vazia: a primeira da lista não seria escolha de ninguém.

### Página Conexões · 28/12/2026

Os serviços que as pipelines usam. São registros com várias colunas e ações, então a página usa `Table`, em dois cartões: "Desta instalação", só para leitura e teste, e "Adicionadas aqui".

- **Situação.** Um selo e, só quando há algo a fazer ou a saber, uma frase que diz o que fazer. "Responde", em `warning`, não é "Funciona": o serviço respondeu sem conferir a credencial. "Funciona em parte", também em `warning`, é uma chave do ElevenLabs sem alguma permissão: o que ela permite pode ser usado, e a frase dá os nomes das permissões a conferir. Também é o selo de uma lista de modelos que veio só em parte.
- **Fora da instalação** aparece em `warning-ink`, como em "Nova sessão".
- **Formulários em diálogo** (até 512 px), um por tarefa: criar, mudar endereço, trocar credencial e renomear. O foco começa no primeiro campo, e o endereço recusado é explicado no próprio campo.
- **Credencial só entra.** O campo é de senha, começa vazio e nunca mostra a atual, nem em parte. Mudar o endereço pede a credencial de novo.
- **Testar** mantém a largura com "Testando…". Nada se move além do diálogo e do menu.
- **"Qual serviço?", e não o protocolo · 29/12/2026.** A primeira pergunta de "Nova conexão". O `Select` tem dois grupos, "Na nuvem, com chave" e "Em um servidor seu", e cada opção leva uma linha que explica o que ela é, repetida abaixo do campo. Escolher preenche o nome e o endereço conhecidos, sem apagar o que foi digitado.
- **Nome antes do programa.** Os serviços da instalação se chamam "Modelos deste servidor" e "Voz deste servidor". Ollama e Speaches, os programas que os rodam, ficam na coluna "Serviço". Quem procura por eles ainda encontra.

### Radius Scale (`--radius: 0.625rem` / `10px` base, `base-nova` derived)
- `rounded-sm` (`6px`): `Kbd`, compact badges, checkboxes
- `rounded-md` (`8px`): sidebar items, dense table controls
- `rounded-lg` (`10px`): `Button`, `Input`, `Textarea`, `Select`
- `rounded-xl` (`14px`): `Card`, `Dialog`, `AlertDialog`, `Popover`, code wells
- `rounded-full` (`9999px`): `AgentStatePill`, condition swatch dot

### Core v4 Primitives (Installed via `shadcn` CLI)
- **Buttons & Groups (`button`, `button-group`, `toggle-group`)**: `base-nova` `h-8` (`32px`, `default`) to `h-10` (`40px`, `lg` / student CTAs), `rounded-lg`, `focus-visible:ring-3 focus-visible:ring-ring/50`. `ToggleGroup` replaces raw `<fieldset>` stat toggles in `/dashboard/analytics`.
- **Forms & Feedback (`field`, `radio-group`, `input-group`, `alert-dialog`, `sonner`, `empty`, `spinner`, `kbd`)**: `AlertDialog` replaces `window.confirm`; `Field` + `RadioGroup` powers accessible Likert items; `Sonner` handles non-blocking toasts; `Empty` + `Spinner` standardize zero/loading states; `Kbd` displays shortcuts (`Ctrl K`, `B`).
- **Cards, Data & Shell (`card`, `table`, `chart`, `sidebar`, `breadcrumb`, `collapsible`, `scroll-area`, `item`)**: `Card` uses `ring-1 ring-foreground/10` hairline framing with `@container/card-header`; `Chart` wraps Recharts injecting `--chart-1..5`; `Sidebar` uses `16rem` desktop / `18rem` mobile sheet / `3rem` icon rail (`Cmd/Ctrl + B`); `Collapsible` opens secondary content in place (`CollapsibleReveal`); `Dialog` holds `CreateSession`.

### 4 Domain Composite Components (`src/components/domain/*` — Composed over CLI Primitives)
- **`AgentStatePill`**: Composes `Badge` (`rounded-full`) + Lucide icon + `Spinner`/waveform for `Aguardando`, `Ouvindo`, `Consultando o material`, `Pensando`, `Falando`. `role="status"` + `aria-live="polite"`; animations stop under `prefers-reduced-motion`.
- **`RagSourceCard`**: Composes `Card`/`Item` + `Badge` + `ScrollArea` + `Button` (copy) for both `SidePanel` (`compact`, 2 decimals) and `RagPlayground` (`detailed`, 3 decimals + section metadata). Features `[1]` index chip, cosine similarity tier (`● Alta` / `◐ Média` / `▲ Baixa`), and Geist Mono code well.
- **Condition label (`getConditionMeta`)**: Researcher-only mapping of `(ragEnabled, avatarEnabled)` to the four CVD-validated `--chart-1..4` (`--series-1..4`) `8px` swatch dots with high-contrast `--foreground` labels (`RAG + Avatar`, `RAG + Só áudio`, `Sem RAG + Avatar`, `Sem RAG + Só áudio`). Never shown to students.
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

O espaçamento segue uma grade de 4 e 8 px nas três densidades de uso.

1. **Densa / Laboratório (`max-w-7xl px-4 lg:px-6 py-6`)** — `/dashboard/sessions`, `/dashboard/knowledge`, `/dashboard/analytics`: `Sidebar` + `Breadcrumb` shell (`16rem` rail, collapsible to `3rem`), compact `36px–40px` `Table` rows, flush `1px`-bordered KPI cards (`sm:grid-cols-2 xl:grid-cols-4`), `Collapsible` session form, and side-by-side `Sem RAG` vs `Com RAG` Playground (`lg:grid-cols-2`). Manter tabelas e indicadores estáveis durante a atualização.
2. **Imersiva / Sala (`h-dvh`)** — `/room/[sessionId]`: one `56px` call header (no site header during the call), then an edge-to-edge grid (side by side in the `room-wide` variant, stacked otherwise; panel up to `24rem`) splitting the seamless Element Call iframe (`--call-surface`, `--call-border`, container-query responsive at `750/500/370/320px`) from the collapsible `SidePanel` (`ScrollArea` + `.typeset-chat` transcript + compact `RagSourceCard` items). Preservar a conexão do iframe e a rolagem independente das fontes.
3. **Calma / Avaliação (`max-w-2xl px-4 py-10`)** — `/evaluation/[sessionId]`: Single-column `672px` reading lane with semantic `Progress`, chunked SUS/TAM/Avatar/Comments `Field` steps, top Error Summary with anchor links, and explicit `Voltar` / `Continuar` / `Enviar avaliação` actions. Manter a navegação explícita e a resposta visual neutra em toda a escala.

```yaml
motion:
  press: "80ms"
  hover-out: "100ms"
  menu: "110ms"
  short: "140ms"
  selection: "180ms"
  expand: "200ms"
  statistic-selection: "180ms"
  transcript-entry: "140ms"
  source-entry: "120ms"
  ease-out-ui: "cubic-bezier(0.22, 1, 0.36, 1)"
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

- **Atmosphere keywords**: `shadcn-v4-base-nova`, `motion-pilot`, `cool-oklch-indigo`, `ring-1-hairline`, `tabular-telemetry`, `cvd-safe-chart-1-4`, `typeset-chat-doc`, `seamless-call-shell`, `calm-voice-states`, `zero-bias-accessible-forms`.
- **Canonical colors**: Canvas `#fbfcfd` (L) / `#0c1016` (D), Card/Popover `#ffffff` (L) / `#14181f` (D), Border `#dde2e6` (L) / `#292e36` (D), Sidebar `#f5f7fa` (L) / `#11151c` (D), MoniBot Indigo `#325ac2` (L) / `#6a94f4` (D), `chart-1..4` `#2a78d6` / `#eb6834` / `#1baf7a` / `#eda100` (L), Element Call Dark `#101317` / `#1d1f24` / `#3c3f44`, High-Contrast Focus `#ffdd00` + `#0b0c0c`.
- **Component prompts (pt-BR UI)**:
  1. **Painel Científico (`/dashboard/analytics`, Densa)**: *"Desktop research analytics screen in shadcn/ui v4 base-nova (pt-BR) on `#fbfcfd` (L) or `#0c1016` (D) with `max-w-7xl`, collapsible `Sidebar` (`Sessões`, `Base de conhecimento`, `Métricas`), `Breadcrumb`, `Geist` + `Geist Mono` `tabular-nums`, `ToggleGroup` (`Média | Mediana (p50) | p95`), 4 KPI cards with `8px` CVD swatch dots (`chart-1..4`), Recharts `ChartContainer` grouped bar charts (`STT`, `RAG`, `LLM (TTFT)`, `LLM (total)`, `TTS`, `Total E2E`, `SUS`, `TAM`), and a compact `36px`-row summary table."*
  2. **Sala de Monitoria (`/room/[sessionId]`, Imersiva)**: *"Full-height `100dvh` tutoring room in dark mode (`#101317` call stage matching Element Call `.cpd-theme-dark`, `#1d1f24` avatar tile with blue-teal speaking ring, `#26282d` pill `CallFooter` with `#fd3e3c` hangup), slim header with session title and `AgentStatePill` (`Consultando o material`), and a `24rem` `SidePanel` using `ScrollArea`, `.typeset-chat` bubbles, and compact `RagSourceCard` items (`● 0.91 Alta`) with Geist Mono code blocks."*
  3. **Avaliação Pós-Sessão (`/evaluation/[sessionId]`, Calma)**: *"Calm single-column `max-w-2xl` questionnaire screen in pt-BR (`Como foi a monitoria?`) on `#fbfcfd` with `#ffffff` `ring-1` card, semantic progress bar (`Etapa 1 de 4`), `Field` + `RadioGroup` `AccessibleLikertRow` (`1–5` `tabular-nums`, `>=44×44px` hit targets, `Discordo totalmente` to `Concordo totalmente`), dual-ring `#ffdd00`/`#0b0c0c` keyboard focus, and `Voltar` / `Continuar` buttons with no auto-advance."*
