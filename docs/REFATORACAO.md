# Refatoração do MoniBot

> **Status:** rascunho inicial para discussão · 2026-12-17 · baseado no commit `074ffaa`
>
> Nenhum código da aplicação foi alterado ainda; só a limpeza de arquivos da [seção 8](#8-registro-de-decisões) foi feita. Os achados vêm da leitura do código; a coluna *Onde* aponta a evidência. As decisões que dependem da pesquisa estão na [seção 6](#6-decisões-em-aberto).

## 1. Objetivo

O código está em bom estado: camadas respeitadas, contratos Zod únicos, nenhum `any`, checagens passando. **Não há motivo para reescrever.** A refatoração deve, nesta ordem:

1. **Proteger os dados do estudo**: o que hoje se perde, se duplica ou não pode ser atribuído a um participante.
2. **Fechar o acesso** às sessões e a exposição da condição experimental.
3. **Reduzir a complexidade** concentrada no ciclo de vida da sessão, no `entry` do worker e nas duas salas do frontend.
4. **Automatizar a verificação** (CI) e enxugar a documentação.

**Fora do escopo:** trocar stack ou framework, separar o monolito em serviços, escalar a API para várias instâncias, implantar em produção.

## 2. O sistema hoje

### 2.1 Componentes

| Parte | Tecnologia | Responsabilidade |
|---|---|---|
| `apps/web` | Next.js 16, React 19, TanStack Query, Zustand | Base de conhecimento, sessões, sala, questionário, métricas |
| `apps/api` | Bun, Hono (RPC tipado) | Regras de negócio, RAG, despacho do agente, appservice Matrix, SSE, exportação |
| `apps/agent-worker` | LiveKit Agents | VAD → STT → RAG → LLM → TTS, avatar em vídeo, telemetria |
| `packages/types` | Zod 4 | Contratos, constantes e prompts |
| `packages/db` | Drizzle, PostgreSQL 16, pgvector | Schema, 4 migrações, busca vetorial (768 dimensões, HNSW) |
| `packages/auth` | Better Auth | E-mail e senha; papéis `student` e `researcher` |
| `packages/logger` | — | Log estruturado |
| `docker/` | Compose, scripts | Postgres, Ollama, speaches, LiveKit, Synapse, lk-jwt-service, Element Call |

Modelos padrão: `faster-whisper-small` (STT), `nomic-embed-text-v2-moe` (embeddings), `llama3.1:8b` (LLM), Piper `pt_BR-faber-medium` (TTS).

### 2.2 Dados

- `knowledge_documents` → `knowledge_chunks` (embedding e metadados)
- `tutoring_sessions` (condições `rag_enabled` × `avatar_enabled`, `llm_model`, `call_client`, `status`)
  - → `interaction_logs` (um turno de voz: transcrição, trechos, resposta, 6 latências)
  - → `user_evaluations` (SUS, TAM, naturalidade do avatar, comentários)
- Tabelas do Better Auth (`user`, `session`, `account`, `verification`)

### 2.3 Fluxo de uma monitoria (sala Matrix, o padrão)

1. O pesquisador indexa o material: o texto é dividido em trechos, vetorizado no Ollama e gravado no pgvector.
2. O pesquisador cria a sessão e fixa as condições. A API cria a sala Matrix e a senha da chamada.
3. O aluno clica em *Entrar na monitoria*. A API cria ou reutiliza a conta Matrix dele e devolve as credenciais.
4. A página abre o Element Call como widget. O Synapse avisa a API da entrada do aluno.
5. A API localiza a sala LiveKit, marca a sessão como ativa e despacha o agente, com até 3 tentativas.
6. O worker entra na chamada com a chave E2EE, cumprimenta o aluno e passa a enviar sua presença a cada 10 s.
7. A cada turno: fala → Whisper → busca RAG (só com `ragEnabled`) → LLM → Piper → áudio. O worker envia os estados à API, que os repassa à página por SSE, e grava a telemetria.
8. Ao desligar, o aluno vai para o questionário SUS/TAM.
9. O pesquisador encerra a sessão (a API retira o agente, revoga os dispositivos e fecha a sala) e exporta os dados.

**Variante LiveKit direta** (sessão sem sala Matrix): o aluno recebe um token, entra pela própria página e os estados chegam pelo DataChannel. O avatar é desenhado na página, não como vídeo.

### 2.4 Linha de base da verificação

| Verificação | Resultado em 2026-12-17 |
|---|---|
| `bun run typecheck` | 7 de 7 tarefas passam |
| `bunx @biomejs/biome check .` | 169 arquivos, sem erros |
| `bun run test` | 121 testes passam (API 79, worker 31, web 11) |
| `test:e2e` (46 verificações HTTP) | **Não executado**: exige a stack no ar e grava no banco |
| `test:voice-e2e` | **Não executado**: exige a stack no ar e os modelos |

## 3. O que preservar

- As duas condições RAG diferem **apenas** pela mensagem de sistema com o material recuperado.
- As condições da sessão nunca mudam depois da criação.
- Turno incompleto nunca é gravado com valores inventados; falha de RAG nunca vira resposta sem RAG.
- A API nunca altera salas Matrix que não criou; a chave E2EE nunca volta ao navegador do pesquisador nem aparece em log.
- O dispositivo Matrix fixo por sessão e a saída atrasada (MSC4140) do agente: ambos corrigem falhas reais de reconexão.
- As versões fixadas de LiveKit, Synapse, lk-jwt-service e Element Call.
- Os dados já coletados: migrações só aditivas, com backup antes.

## 4. Problemas encontrados

Prioridade: **P0** compromete os dados ou a privacidade do estudo · **P1** causa erro ou dificulta mudanças · **P2** limpeza.

### 4.1 Dados da pesquisa

| ID | Pri. | Problema | Consequência | Onde |
|---|---|---|---|---|
| D1 | P0 | O turno não tem identificador único, e o worker reenvia após timeout de 10 s | Um turno já gravado pode ser duplicado e distorcer as latências | [`api-client.ts:32`](../apps/agent-worker/src/api-client.ts), [`telemetry-reporter.ts`](../apps/agent-worker/src/telemetry-reporter.ts), [`sessions.ts`](../packages/db/src/schema/sessions.ts) |
| D2 | P0 | As respostas individuais do TAM são descartadas; só a média é salva | Impossível calcular a confiabilidade da escala (alfa de Cronbach) depois | [`evaluations.service.ts:37`](../apps/api/src/services/evaluations.service.ts) |
| D3 | P0 | Não há registro de quem participou de cada sessão | Turnos não são atribuíveis a um aluno; abandono e ordem das condições não são auditáveis | [`sessions.ts`](../packages/db/src/schema/sessions.ts) |
| D4 | P0 | Turnos descartados ou com falha só vão para o log | As latências refletem só os turnos que deram certo (viés de sobrevivência) | [`main.ts:162`](../apps/agent-worker/src/main.ts) |
| D5 | P0 | O painel mistura `livekit_web` e `element_call` | Compara condições não equivalentes (pendência já descrita no README) | [`analytics.service.ts:42`](../apps/api/src/services/analytics.service.ts) |
| D6 | P1 | A avaliação única por aluno é garantida só por consulta prévia, sem restrição no banco | Dois envios simultâneos criam duplicata | [`evaluations.service.ts:22`](../apps/api/src/services/evaluations.service.ts) |
| D7 | P1 | A etapa do avatar pode ser pulada sem aviso | Nota ausente indistinguível de "não se aplica" | [`evaluation-form.tsx:60`](../apps/web/src/components/evaluation/evaluation-form.tsx) |
| D8 | P1 | A sessão registra o modelo LLM, mas não temperatura, versão do prompt, STT, TTS, `topK` ou `minScore` | Mudança de configuração no meio da coleta fica invisível | [`main.ts:99`](../apps/agent-worker/src/main.ts), [`constants.ts`](../packages/types/src/constants.ts) |
| D9 | P1 | `ttsLatencyMs` guarda o tempo até o primeiro áudio, não o tempo total de síntese | O nome sugere outra medida; a metodologia precisa definir qual é | [`turn-tracker.ts`](../apps/agent-worker/src/turn-tracker.ts) |
| D10 | P2 | O playground não define temperatura (o worker usa 0,4) e usa sempre o modelo padrão | A comparação do playground não reproduz a sessão | [`ollama.service.ts:95`](../apps/api/src/services/ollama.service.ts) |

### 4.2 Acesso e privacidade

| ID | Pri. | Problema | Consequência | Onde |
|---|---|---|---|---|
| S1 | P0 | Qualquer conta autenticada lê, entra e acompanha ao vivo qualquer sessão | Um aluno com o ID da sessão (a listagem os fornece) vê a transcrição de outro | [`sessions.routes.ts:53`](../apps/api/src/routes/sessions.routes.ts) |
| S2 | P0 | A API envia `ragEnabled` e `avatarEnabled` ao aluno; só a interface os esconde | O participante pode descobrir a própria condição | [`sessions.service.ts`](../apps/api/src/services/sessions.service.ts), [`student-session-list.tsx`](../apps/web/src/components/sessions/student-session-list.tsx) |
| S3 | P0 | O `.env.example` vem com `LOG_LEVEL=debug`, nível em que o SDK registra transcrições | Quem copia o exemplo e roda `dev:full` expõe falas de alunos no log do worker | [`.env.example:2`](../.env.example) |
| S4 | P1 | `AGENT_SECRET` autentica o worker **e** cifra as chaves das chamadas | Trocar o segredo inutiliza as chaves de sessões abertas | [`sessions.service.ts`](../apps/api/src/services/sessions.service.ts) |
| S5 | P1 | Contas e senhas de demonstração publicadas no README | Risco se existirem fora da máquina local | [`README.md`](../README.md) |

### 4.3 Estrutura do código

| ID | Pri. | Problema | Onde |
|---|---|---|---|
| A1 | P1 | O ciclo de vida da sessão está espalhado: ativação e despacho são coordenados pela rota de token, por `matrix.service` e por `matrix-students.service`, e `matrix.service` grava direto em `tutoring_sessions` | [`sessions.routes.ts:66`](../apps/api/src/routes/sessions.routes.ts), [`matrix.service.ts:142`](../apps/api/src/services/matrix.service.ts) |
| A2 | P1 | "A sala real já é conhecida?" é deduzido do prefixo `monibot-` no nome da sala | [`sessions.service.ts:36`](../apps/api/src/services/sessions.service.ts) |
| A3 | P1 | Operações parciais sem recuperação: se o `INSERT` falha, a sala Matrix fica órfã; se o Matrix está fora do ar no encerramento, a sala nunca é fechada | [`sessions.service.ts:46`](../apps/api/src/services/sessions.service.ts) |
| A4 | P1 | O `entry` do worker tem cerca de 180 linhas e mistura configuração, modelos, eventos, telemetria e encerramento; não é testável | [`main.ts:44`](../apps/agent-worker/src/main.ts) |
| A5 | P1 | Sessão vinculada a uma chamada externa abre a sala embutida, que a API recusa com 409; o aluno lê "Esta ação já foi realizada" | [`tutoring-room.tsx:52`](../apps/web/src/components/room/tutoring-room.tsx), [`matrix-students.service.ts:53`](../apps/api/src/services/matrix-students.service.ts), [`errors.ts:7`](../apps/web/src/lib/errors.ts) |
| A6 | P2 | As duas salas repetem cabeçalho e layout, e os dois ouvintes de estado repetem a validação | [`room-stage.tsx`](../apps/web/src/components/room/room-stage.tsx), [`element-call-room.tsx`](../apps/web/src/components/room/element-call-room.tsx) |
| A7 | P2 | Os nomes do evento `call.member` são redeclarados em vários arquivos, e o servidor Matrix é extraído do ID do bot em dois lugares | [`matrix-rtc.ts`](../apps/api/src/lib/matrix-rtc.ts), [`matrix.routes.ts:15`](../apps/api/src/routes/matrix.routes.ts), [`matrix-client.service.ts`](../apps/api/src/services/matrix-client.service.ts) |
| A8 | P2 | O web lê `process.env` em três arquivos, sem o `src/env.ts` que o `CLAUDE.md` exige | [`rpc.ts`](../apps/web/src/lib/rpc.ts), [`server-session.ts`](../apps/web/src/lib/server-session.ts), [`next.config.ts`](../apps/web/next.config.ts) |

### 4.4 Código morto, ferramentas e documentação

| ID | Pri. | Problema | Onde |
|---|---|---|---|
| T1 | P1 | Não há CI; as verificações dependem de execução manual | — |
| T2 | P1 | Ollama e speaches usam a tag `latest`, o que prejudica a reprodutibilidade das latências | [`docker-compose.yml:46`](../docker/docker-compose.yml) |
| T3 | P2 | `POST /sessions/matrix-webhook` só é usado pela suíte e2e; o Synapse usa `/api/matrix` | [`sessions.routes.ts:57`](../apps/api/src/routes/sessions.routes.ts) |
| T4 | P2 | Sem uso: `condition` e `participantName` em `room-store`; `agentDispatched` é sempre `true`; `turnId` nunca é enviado | [`room-store.ts`](../apps/web/src/stores/room-store.ts), [`telemetry.ts`](../packages/types/src/telemetry.ts) |
| T5 | P2 | **Resolvido.** Arquivos indevidos no Git: `Websrc.zip` (cópia do `src` do primeiro commit) e `voice-report.json` (relatório antigo da suíte HTTP) | `apps/web`, `apps/api` |
| T6 | P2 | Documentação defasada: `ARCHITECTURE.md` descreve a versão original (por exemplo, `minScore` 0,65 contra 0,35 atual); `CLAUDE.md` mantém marcações `[cite: …]` e a etapa de bootstrap já concluída; um comentário diz que cada credencial cria um dispositivo novo, mas ele é fixo | [`ARCHITECTURE.md`](ARCHITECTURE.md), [`CLAUDE.md`](../CLAUDE.md), [`sessions.ts:63`](../apps/web/src/hooks/queries/sessions.ts) |

## 5. Plano por fases

Cada fase vira um ou mais PRs pequenos e deixa o sistema funcionando. Tamanho relativo: P, M, G.

### Fase 0 — Rede de segurança (P)

- [ ] Fazer backup do banco e criar uma tag Git do estado atual.
- [ ] Rodar `test:e2e` e `test:voice-e2e` e registrar o resultado na seção 2.4.
- [ ] Criar o CI com typecheck, Biome, testes e checagem de migração pendente (T1).
- [ ] Mudar `LOG_LEVEL` para `info` no `.env.example` (S3).
- [x] Remover `Websrc.zip` e `voice-report.json` do Git e ignorar relatórios (T5).
- [ ] Fixar as versões de Ollama e speaches (T2).

**Pronto quando:** um PR com erro de tipo, lint ou teste é barrado automaticamente.

### Fase 1 — Integridade dos dados (M)

- [ ] Gerar `turnId` no worker, enviá-lo nos eventos e na telemetria, e torná-lo único em `interaction_logs`; reenvio não cria outra linha (D1, T4).
- [ ] Guardar as respostas individuais do TAM, com valor nulo para as avaliações antigas (D2).
- [ ] Criar `session_participants` (sessão, usuário, entrada) (D3).
- [ ] Registrar turnos descartados com o motivo, separados dos turnos válidos (D4).
- [ ] Separar `callClient` no painel e nas agregações (D5).
- [ ] Verificar duplicatas existentes e criar a restrição única `(session_id, user_id)` em avaliações (D6).
- [ ] Exigir a nota do avatar quando `avatarEnabled`, no formulário e na API (D7).
- [ ] Gravar na sessão a configuração de inferência usada (D8).
- [ ] Documentar a definição exata de cada latência (D9).

**Pronto quando:** reenviar o mesmo turno mantém uma única linha; as exportações trazem os campos novos; os dados antigos continuam iguais.

### Fase 2 — Acesso e ciclo de vida da sessão na API (G)

- [ ] Autorizar o aluno por participação na sessão em leitura, token, credenciais, SSE e avaliação (S1; depende de D3).
- [ ] Criar um contrato de sessão para o aluno, sem condições experimentais (S2). A interface ainda precisa saber se há avatar: ver decisão 3.
- [ ] Concentrar em um único serviço as transições `scheduled → active → ended`, a adoção da sala e o despacho do agente (A1).
- [ ] Substituir o prefixo `monibot-` por estado explícito no banco (A2).
- [ ] Compensar a criação que falha e permitir repetir o fechamento da sala (A3).
- [ ] Separar a chave de cifragem de `AGENT_SECRET`, com plano para sessões abertas (S4).
- [ ] Migrar a suíte e2e para `/api/matrix` e remover o webhook duplicado (T3).
- [ ] Centralizar as constantes e os utilitários Matrix (A7).

**Pronto quando:** as rotas só validam, autorizam e respondem; só o serviço de sessões grava em `tutoring_sessions`; o e2e cobre um aluno sem acesso recebendo 403.

### Fase 3 — Worker (M)

- [ ] Dividir o `entry` em módulos: fábrica da sessão de voz, ligação de eventos, recursos da sala (avatar, presença) e encerramento (A4).
- [ ] Reunir os parâmetros de inferência em um só lugar, compartilhado com o playground (D8, D10).
- [ ] Testar a sequência de eventos de um turno, incluindo interrupção e falha de RAG.

**Pronto quando:** `main.ts` apenas monta as peças e `test:voice-e2e` passa nos dois tipos de chamada, sem mudança relevante de latência.

### Fase 4 — Frontend (M)

- [ ] Extrair o layout comum das salas e uma única função de validação dos eventos do agente (A6).
- [ ] Tratar a sessão vinculada com orientação própria e revisar a mensagem de `CONFLICT` (A5).
- [ ] Criar `src/env.ts` (A8) e remover o estado sem uso (T4).

**Pronto quando:** os três casos de sala (Matrix própria, vinculada e LiveKit direta) têm tela coerente, verificada no navegador.

### Fase 5 — Documentação (P)

- [ ] Reescrever `ARCHITECTURE.md` com o estado atual e dividir o README em guia rápido, operação e metodologia.
- [ ] Limpar o `CLAUDE.md` e retirar as senhas do README (T6, S5).

**Dependências:** 0 → 1 → 2. As fases 3 e 4 podem ocorrer em paralelo depois da 2. Se a coleta estiver próxima, as fases 0 e 1 mais os itens S1 e S2 são o mínimo recomendado antes dela.

## 6. Decisões em aberto

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Quando começa a próxima coleta? | Concluir o mínimo acima antes; durante a coleta, congelar tudo que afete resposta ou latência |
| 2 | O que fazer com os dados `livekit_web`? | Tratá-los como piloto, analisados à parte |
| 3 | O modo LiveKit direto continua? | Manter só para desenvolvimento. Removê-lo dispensaria A6 e parte de S2, pois no Element Call o avatar vem do worker |
| 4 | Cada sessão tem um ou vários alunos? | Um por sessão, o que torna a atribuição dos turnos direta |
| 5 | Como o aluno é associado à sessão? | O pesquisador atribui, o que também permite controlar a ordem das condições |
| 6 | Vincular chamadas externas ainda é necessário? | Remover se não fizer parte do protocolo do estudo |
| 7 | Reduzir a latência do LLM (modelo menor, histórico ou resposta limitados)? | Decidir antes da coleta e fora da refatoração: muda o que está sendo medido |

## 7. Regras de execução

- Um tema por PR; mudança de estrutura e mudança de comportamento nunca no mesmo PR.
- Todo PR passa por typecheck, Biome e testes. Mudança na API exige `test:e2e`; mudança no worker ou na chamada exige `test:voice-e2e`.
- Migração segue adicionar → preencher → restringir, é testada em cópia do banco, e uma segunda execução de `db:generate` não gera diferenças.
- Toda mudança que afete prompt, modelo, recuperação ou latência recebe data e registro na metodologia.

### Riscos

| Risco | Mitigação |
|---|---|
| Quebrar a cadeia Element Call, que não tem teste automático de interface | Teste de voz e verificação manual nas fases 2 a 4 |
| Restrição única falhar por duplicatas existentes | Consultar antes e decidir caso a caso, sem apagar automaticamente |
| Dados de antes e depois deixarem de ser comparáveis | Configuração gravada por sessão (D8) e marco de versão |

## 8. Registro de decisões

Cada sugestão só é executada depois de aprovada.

| Data | Item | Decisão |
|---|---|---|
| 2026-12-17 | L1. Apagar `apps/web/Websrc.zip` | Aprovado e feito |
| 2026-12-17 | L2. Apagar `apps/api/voice-report.json` e ignorar relatórios | Aprovado e feito |
| 2026-12-17 | L3. Apagar o `AGENTS.md` da raiz | Recusado: o arquivo fica |
| 2026-12-17 | L4. Reunir os documentos em `docs/` | Aprovado e feito |
| 2026-12-17 | L5. Apagar o cache `apps/web/.next` | Aprovado e feito |
| 2026-12-17 | R1. Remover o vínculo com chamadas externas do Element Call | Adiado |
| 2026-12-17 | R2. Identificador único por turno (D1) | Adiado |
| 2026-12-17 | R3. Ciclo de vida da sessão em um só serviço (A1) | Adiado |
