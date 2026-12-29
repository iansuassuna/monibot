# Refatoração do MoniBot

> **Status:** ordem de execução aprovada em 2026-12-17 ([seção 5](#5-plano-de-execução)) · diagnóstico baseado no commit `074ffaa` · situação revista em 2026-12-25 · teste externo replanejado para o Railway em 2026-12-21
>
> Os achados vêm da leitura do código; a coluna *Onde* aponta a evidência. As decisões que dependem da pesquisa estão na [seção 6](#6-decisões-em-aberto).

## 1. Objetivo

O código está em bom estado: camadas respeitadas, contratos Zod únicos, nenhum `any`, checagens passando. **Não há motivo para reescrever.** A refatoração deve, nesta ordem:

1. **Proteger os dados do estudo**: o que hoje se perde, se duplica ou não pode ser atribuído a um participante.
2. **Fechar o acesso** às sessões e a exposição da condição experimental.
3. **Reduzir a complexidade** concentrada no ciclo de vida da sessão, no `entry` do worker e nas duas salas do frontend.
4. **Automatizar a verificação** (CI) e enxugar a documentação.

**Fora do escopo:** trocar stack ou framework, separar o monolito em serviços, escalar a API para várias instâncias, implantar em produção. O teste externo da etapa 3, agora no Railway, é só um teste, sem dados reais de alunos.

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
2. O pesquisador cria a sessão e fixa as condições. A API cria a sala Matrix, criptografada.
3. O aluno clica em *Entrar na monitoria*. A API chama o MoniBot, cria ou reutiliza a conta Matrix do aluno e devolve as credenciais.
4. Quando o MoniBot chega, a página abre o Element Call como widget. O worker avisa a API da entrada do aluno.
5. A API localiza a sala LiveKit, marca a sessão como ativa e despacha o agente, com até 3 tentativas.
6. O worker entra na chamada com a chave E2EE, cumprimenta o aluno e passa a enviar sua presença a cada 10 s.
7. A cada turno: fala → Whisper → busca RAG (só com `ragEnabled`) → LLM → Piper → áudio. O worker envia os estados à API, que os repassa à página por SSE, e grava a telemetria.
8. Ao desligar, o aluno vai para o questionário SUS/TAM.
9. O pesquisador encerra a sessão (a API retira o agente, revoga os dispositivos e fecha a sala) e exporta os dados.

A variante com sala LiveKit direta, sem Matrix, saiu na etapa 5.

### 2.4 Linha de base da verificação

| Verificação | Resultado em 2026-12-17 |
|---|---|
| `bun run typecheck` | 7 de 7 tarefas passam |
| `bunx @biomejs/biome check .` | 169 arquivos, sem erros |
| `bun run test` | 121 testes passam (API 79, worker 31, web 11) |
| `test:e2e` (46 verificações HTTP) | 46 passam, antes e depois da etapa 2; 41 de 41 depois da etapa 5, que removeu os casos do fluxo antigo |
| `test:voice-e2e` | 3 chamadas passam, antes e depois da etapa 2: Element Call com RAG e avatar, Element Call só com LLM e LiveKit direto com RAG |

Um turno por chamada, em banco separado e nesta máquina: fim da fala até o primeiro áudio entre 8 e 18 s, com o LLM como maior parcela. Serve para detectar quebras, não como medida do estudo.

**Em 2026-12-20:** 134 testes unitários (types 9, API 79, worker 41, web 5) e `test:e2e` com 43 de 43. Em conversas reais pela VPN, com o LLM na nuvem e o Whisper `large-v3-turbo` na placa de vídeo, a transcrição levou de 1,0 a 1,1 s e a resposta completa de 2,7 a 3,6 s.

## 3. O que preservar

- As duas condições RAG diferem **apenas** pela mensagem de sistema com o material recuperado.
- As condições da sessão nunca mudam depois da criação.
- Turno incompleto nunca é gravado com valores inventados; falha de RAG nunca vira resposta sem RAG.
- A API nunca altera salas Matrix que não criou; a chave E2EE nunca volta ao navegador do pesquisador nem aparece em log.
- O dispositivo Matrix fixo por sessão e a saída atrasada (MSC4140) do agente: ambos corrigem falhas reais de reconexão.
  - No `matrix_2_0`, o dispositivo fixo não basta: a identidade do aluno no LiveKit muda a cada entrada, porque o `member.id` é aleatório. O MoniBot terá de acompanhar a identidade nova (feito em 2026-12-25, PR 50). Com chaves por participante, o dispositivo também passa a ser novo a cada abertura da página ([seção 5.2](#52-pontos-de-interesse-para-a-refatoração)).
- As versões fixadas de LiveKit, Synapse, lk-jwt-service e Element Call.
- Os dados já coletados: migrações só aditivas, com backup antes.

## 4. Problemas encontrados

Prioridade: **P0** compromete os dados ou a privacidade do estudo · **P1** causa erro ou dificulta mudanças · **P2** limpeza.

### 4.1 Dados da pesquisa

| ID | Pri. | Problema | Consequência | Onde |
|---|---|---|---|---|
| D1 | P0 | **Resolvido.** O turno não tinha identificador único, e o worker reenvia após timeout de 10 s | Um turno já gravado podia ser duplicado e distorcer as latências | [`api-client.ts:32`](../apps/agent-worker/src/api-client.ts), [`telemetry-reporter.ts`](../apps/agent-worker/src/telemetry-reporter.ts), [`sessions.ts`](../packages/db/src/schema/sessions.ts) |
| D2 | P0 | **Resolvido.** As respostas individuais do TAM eram descartadas; só a média era salva | Impossível calcular a confiabilidade da escala (alfa de Cronbach) depois | [`evaluations.service.ts:37`](../apps/api/src/services/evaluations.service.ts) |
| D3 | P0 | **Resolvido.** Não havia registro de quem participou de cada sessão | Turnos não eram atribuíveis a um aluno; abandono e ordem das condições não eram auditáveis | [`sessions.ts`](../packages/db/src/schema/sessions.ts) |
| D4 | P0 | Turnos descartados ou com falha só vão para o log | As latências refletem só os turnos que deram certo (viés de sobrevivência) | [`main.ts:162`](../apps/agent-worker/src/main.ts) |
| D5 | P0 | O painel mistura `livekit_web` e `element_call` | Compara condições não equivalentes (pendência já descrita no README) | [`analytics.service.ts:42`](../apps/api/src/services/analytics.service.ts) |
| D6 | P1 | **Resolvido.** A avaliação única por aluno era garantida só por consulta prévia, sem restrição no banco | Dois envios simultâneos criavam duplicata | [`evaluations.service.ts:22`](../apps/api/src/services/evaluations.service.ts) |
| D7 | P1 | **Resolvido.** A etapa do avatar podia ser pulada sem aviso | Nota ausente indistinguível de "não se aplica" | [`evaluation-form.tsx:60`](../apps/web/src/components/evaluation/evaluation-form.tsx) |
| D8 | P1 | A sessão registra o modelo LLM, mas não temperatura, versão do prompt, STT, TTS, `topK` ou `minScore` | Mudança de configuração no meio da coleta fica invisível | [`main.ts:99`](../apps/agent-worker/src/main.ts), [`constants.ts`](../packages/types/src/constants.ts) |
| D9 | P1 | `ttsLatencyMs` guarda o tempo até o primeiro áudio, não o tempo total de síntese | O nome sugere outra medida; a metodologia precisa definir qual é | [`turn-tracker.ts`](../apps/agent-worker/src/turn-tracker.ts) |
| D10 | P2 | O playground não define temperatura (o worker usa 0,4) e usa sempre o modelo padrão | A comparação do playground não reproduz a sessão | [`ollama.service.ts:95`](../apps/api/src/services/ollama.service.ts) |

### 4.2 Acesso e privacidade

| ID | Pri. | Problema | Consequência | Onde |
|---|---|---|---|---|
| S2 | P0 | **Resolvido antes da chamada.** A API enviava `ragEnabled` e `avatarEnabled` ao aluno, e só a interface os escondia | O participante podia descobrir a condição e escolher a sessão por ela. Durante a chamada, a condição continua visível, por decisão | [`sessions.service.ts`](../apps/api/src/services/sessions.service.ts), [`student-session-list.tsx`](../apps/web/src/components/sessions/student-session-list.tsx) |
| S3 | P0 | **Resolvido.** O SDK registrava falas de alunos no log, inclusive no nível `info`; o `.env.example` vinha com `debug` | O worker agora esconde esses campos em qualquer nível, e o exemplo usa `info` | [`.env.example:2`](../.env.example) |
| S4 | P1 | `AGENT_SECRET` autentica o worker **e** cifra as chaves das chamadas | Trocar o segredo inutiliza as chaves de sessões abertas | [`sessions.service.ts`](../apps/api/src/services/sessions.service.ts) |
| S5 | P1 | Contas e senhas de demonstração publicadas no README | Risco se existirem fora da máquina local | [`README.md`](../README.md) |

### 4.3 Estrutura do código

| ID | Pri. | Problema | Onde |
|---|---|---|---|
| A1 | P1 | **Resolvido na etapa 6.** O ciclo de vida da sessão está espalhado: ativação e despacho são coordenados pela rota de token, por `matrix.service` e por `matrix-students.service`, e `matrix.service` grava direto em `tutoring_sessions` | [`sessions.routes.ts:66`](../apps/api/src/routes/sessions.routes.ts), [`matrix.service.ts:142`](../apps/api/src/services/matrix.service.ts) |
| A2 | P1 | **Resolvido na etapa 6.** "A sala real já é conhecida?" é deduzido do prefixo `monibot-` no nome da sala | [`sessions.service.ts:36`](../apps/api/src/services/sessions.service.ts) |
| A3 | P1 | Operações parciais sem recuperação: se o `INSERT` falha, a sala Matrix fica órfã; se o Matrix está fora do ar no encerramento, a sala nunca é fechada | [`call.service.ts`](../apps/api/src/services/call.service.ts) |
| A4 | P1 | O `entry` do worker tem cerca de 180 linhas e mistura configuração, modelos, eventos, telemetria e encerramento; não é testável | [`main.ts:44`](../apps/agent-worker/src/main.ts) |
| A5 | P1 | **Resolvido na etapa 5.** Sessão vinculada a uma chamada externa abre a sala embutida, que a API recusa com 409; o aluno lê "Esta ação já foi realizada" | [`tutoring-room.tsx:52`](../apps/web/src/components/room/tutoring-room.tsx), [`matrix-students.service.ts:53`](../apps/api/src/services/matrix-students.service.ts), [`errors.ts:7`](../apps/web/src/lib/errors.ts) |
| A6 | P2 | **Resolvido na etapa 5.** As duas salas repetem cabeçalho e layout, e os dois ouvintes de estado repetem a validação | `room-stage.tsx` (removido), [`element-call-room.tsx`](../apps/web/src/components/room/element-call-room.tsx) |
| A7 | P2 | Os nomes do evento `call.member` são redeclarados em vários arquivos, e o servidor Matrix é extraído do ID do bot em dois lugares | [`matrix-rtc.ts`](../apps/api/src/lib/matrix-rtc.ts), [`matrix.routes.ts:15`](../apps/api/src/routes/matrix.routes.ts), [`matrix-client.service.ts`](../apps/api/src/services/matrix-client.service.ts) |
| A8 | P2 | O web lê `process.env` em três arquivos, sem o `src/env.ts` que o `CLAUDE.md` exige | [`rpc.ts`](../apps/web/src/lib/rpc.ts), [`server-session.ts`](../apps/web/src/lib/server-session.ts), [`next.config.ts`](../apps/web/next.config.ts) |

### 4.4 Código morto, ferramentas e documentação

| ID | Pri. | Problema | Onde |
|---|---|---|---|
| T1 | P1 | **Resolvido.** Não havia CI; as verificações dependiam de execução manual | [`ci.yml`](../.github/workflows/ci.yml) |
| T2 | P1 | **Resolvido na etapa 4.** Ollama e speaches usavam a tag `latest`, o que prejudicava a reprodutibilidade das latências | [`docker-compose.yml:46`](../docker/docker-compose.yml) |
| T3 | P2 | **Resolvido na 6.2.** `POST /sessions/matrix-webhook` só era usado pela suíte e2e; o Synapse usa `/api/matrix` | [`sessions.routes.ts`](../apps/api/src/routes/sessions.routes.ts) |
| T4 | P2 | Sem uso: `condition` e `participantName` em `room-store`; `agentDispatched` é sempre `true` | [`room-store.ts`](../apps/web/src/stores/room-store.ts), [`telemetry.ts`](../packages/types/src/telemetry.ts) |
| T5 | P2 | **Resolvido.** Arquivos indevidos no Git: `Websrc.zip` (cópia do `src` do primeiro commit) e `voice-report.json` (relatório antigo da suíte HTTP) | `apps/web`, `apps/api` |
| T6 | P2 | Documentação defasada: `ARCHITECTURE.md` descreve a versão original (por exemplo, `minScore` 0,65 contra 0,35 atual); o `CLAUDE.md` foi limpo em 2026-12-24; um comentário diz que cada credencial cria um dispositivo novo, mas ele é fixo | [`ARCHITECTURE.md`](ARCHITECTURE.md), [`CLAUDE.md`](../CLAUDE.md), [`sessions.ts:63`](../apps/web/src/hooks/queries/sessions.ts) |

## 5. Plano de execução

Ordem aprovada em 2026-12-17. Cada etapa deixa o sistema funcionando e só começa depois de aprovada.

Em 2026-12-25, a migração para o `matrix_2_0` entrou entre as etapas 6 e 7, em duas partes (6.1 e 6.2). A ordem fica: etapa 6, troca do modo, chaves por participante, etapa 7.

| # | Etapa | Situação |
|---|---|---|
| 1 | Backup e testes locais, como referência | Feita |
| 2 | Preparação para o teste externo | Feita |
| 3 | Teste externo: tudo no Railway, mídia no LiveKit Cloud (antes pela VPN do laboratório) | Feita em 2026-12-24, no Railway, com o teste em duas redes. O backup foi adiado para antes da coleta. O laboratório fica para depois |
| 4 | Redução dos scripts | Feita |
| 5 | Fluxo único com Matrix | Feita |
| 6 | Backend da chamada | Feita em 2026-12-25 (PRs 46, 47, 49 e 52), com chamada de voz completa no mesmo dia, local |
| 6.1 | Element Call no `matrix_2_0`, ainda com a senha compartilhada | Modo trocado em 2026-12-25 (PRs 50, 51, 53 e 54). Chamadas de voz reais feitas no mesmo dia, local e no Railway. Latência medida nos dois modos, sem diferença clara |
| 6.2 | Uma chave por participante | Em uso desde 2026-12-26, local e no Railway; senha compartilhada removida no mesmo dia (ondas 1 a 5). Latência medida no mesmo dia, sem sinal de piora |
| 7 | Frontend da chamada | Feita em 2026-12-26. Telas refeitas no mesmo dia (PRs 79 a 91), com chamadas reais, local e no Railway |
| 8 | Ports & Adapters no pipeline de inferência, conexões e página Pipelines | Em andamento desde 2026-12-28 |

### Etapa 1 — Backup e testes

- [x] Backup do Postgres e dos dados do Synapse, em `docker/data/backups/2026-12-17` do checkout principal (fora do Git).
- [x] Rodar `test:e2e` e `test:voice-e2e` e registrar o resultado na [seção 2.4](#24-linha-de-base-da-verificação).

### Etapa 2 — Preparação

- [x] Servidor Matrix e LiveKit externos configuráveis pelo `.env`; `docker/synapse/render-appservice.sh` gera o registro para qualquer domínio. O Synapse local continua em `localhost`. A configuração do Element Call para o servidor fica para a etapa 3.
- [x] Registro do appservice limitado às salas do MoniBot. Testado: a entrada em uma chamada de sala alheia não chega à API; a de uma sala vinculada chega.
- [x] Transcrições ilegíveis para o servidor LiveKit nas sessões Matrix. Nossos eventos saíram do canal de dados, e o canal agora é criptografado, porque o SDK também publica transcrições nele. Desligar essa publicação faria uma resposta interrompida ser gravada inteira, e não só o que o aluno ouviu. Testado com um participante sem a senha.
- [x] Fixar `record: false` no worker, para o LiveKit Cloud nunca receber áudio nem transcrições.

### Etapa 3 — Teste externo

**Replanejada em 2026-12-21: Railway.** O teste passa a rodar todo no Railway, aberto pela internet. A ida para o servidor do laboratório fica para depois ([abaixo](#migração-para-o-laboratório-depois-do-railway)); o teste pela VPN continua registrado.

- Projeto `monibot`, região Virgínia (us-east4), definido em `.railway/railway.ts` e operado por `docker/railway/railway.sh` (`plan`, `apply`, `secrets`, `domains`, `deploy`, `start`, `stop`, `status`).
- Nove serviços no Railway: `web`, `api`, `agent-worker` (os três com o `docker/Dockerfile`, escolhidos por `APP_TARGET`), `postgres` (pgvector, com volume), `ollama` (só embeddings), `speaches` (Whisper e Piper), ambos no processador e com os modelos dentro da imagem, `synapse` (com volume, atrás de um Caddy que só abre os caminhos do Matrix), `lk-jwt-service` e `element-call`.
- **O LiveKit não roda no Railway:** a mídia continua no LiveKit Cloud, com `record: false` e E2EE. O modelo de linguagem é o da pipeline de cada sessão (até 2026-12-29, o das variáveis `LLM_*`).
- Domínio público só para `web`, `synapse`, `lk-jwt-service` e `element-call`, gerados pelo Railway (`*.up.railway.app`). O `web` tem também um domínio próprio do pesquisador, só no Railway e no DNS. API, Postgres, Ollama e speaches ficam só na rede privada.
- Com domínio próprio, o Railway passa a usá-lo em `RAILWAY_PUBLIC_DOMAIN`, e as variáveis que dependem dele mudam sozinhas: no `web`, a origem aceita no login. Por isso o `synapse`, cujo `server_name` vem dessa variável, nunca pode ter domínio próprio.
- O `server_name` do Synapse é o domínio gerado para ele e não pode mudar depois do primeiro início. A federação sai pela 443 (`serve_server_wellknown`), por onde o `lk-jwt-service` confere os alunos.
- API e worker com uma réplica cada: a deduplicação dos eventos Matrix e o SSE ficam em memória.
- Tudo fica desligado fora das sessões de teste (`stop` remove as implantações; volumes, contas e banco ficam). Custo estimado: de US$ 1 a 1,30 por dia ligado, mais a CPU, no plano Hobby.

Configuração no PR 15, na branch `refactor` (a `main` com o Railway). Situação em 2026-12-21:

- [x] `.railway/`, `docker/railway/` e o limite de tentativas de login por visitante atrás do proxy (`AUTH_CLIENT_IP_HEADER`, que o Railway preenche com `x-real-ip`) estão no Git, sem domínio, IDs nem segredos.
  - Corrigido em 2026-12-24: a consulta de login que o site faz ao abrir cada página não levava o IP do visitante, e todos dividiam um limite de 100 consultas a cada 10 s. Reproduzido localmente: um visitante que abria 70 páginas mandava outro, em outro IP, para a tela de login. Agora cada IP tem o próprio limite.
- [ ] Turma na mesma rede. Os limites do Better Auth contam por IP, e alunos na mesma rede chegam com o mesmo. Medido localmente: de 6 logins ao mesmo tempo, 3 passam e 3 recebem 429; e cerca de 50 páginas abertas em 10 s esgotam as consultas de login. Decidir antes da coleta se ela for em sala.
- [x] Os nove serviços entraram no ar. Site, saúde da API, Synapse (`/versions` e `.well-known`), `config.json` do Element Call e `/healthz` do `lk-jwt-service` responderam 200. A API de administração do Synapse respondeu 404, e o worker se registrou no LiveKit Cloud. `stop` e `start` funcionaram.
- [x] Depois de 3 logins errados, as tentativas seguintes recebem 429, mesmo com `X-Real-IP` forjado.
- [x] Branch `refactor` implantada em 2026-12-21 (`start` e depois `deploy`, de uma cópia limpa, sem `.env`). A API aplicou as migrações ao iniciar; os nove serviços e os endereços públicos responderam como antes.
- [x] Domínio próprio no `web` (2026-12-21): o login funciona só pelo endereço novo; pelo `*.up.railway.app` do `web`, responde 403 (origem inválida). Os endereços do Matrix e do Element Call não mudaram.
- [x] Cadastro só por convite (2026-12-21): com `AUTH_SIGN_UP_CODE` definido, o cadastro exige o código no cabeçalho `x-sign-up-code` e responde 403 `SIGN_UP_CODE_INVALID` sem ele. No Railway o código é gerado, e o pesquisador o envia só a quem vai testar. Sem a variável, o cadastro continua aberto (local e CI).
- [x] Os quatro segredos da `api` no Railway são novos: 48 caracteres, diferentes do `.env.example` e entre si (comparados sem exibir, 2026-12-21). Pelo banco, no mesmo dia: 5 migrações aplicadas, `discarded_turns` presente e nenhuma conta, nem as de demonstração do README (S5), que não devem ser criadas.
- [x] O Whisper roda no processador, com o `small` (aqui levava 3,8 s por fala). Medido no Railway em 2026-12-21, numa chamada com RAG e avatar: a transcrição levou de 8,7 a 9,9 s por turno depois do primeiro, e 21,4 s no primeiro. A espera total ficou em 11,8 s no segundo turno e 23,8 s no primeiro. Assim não dá para conversar. O speaches avisa que o modelo pede `float16`, que o processador não tem, e cai num tipo mais lento. Com `WHISPER__COMPUTE_TYPE=int8` no speaches do Railway, o aviso sumiu. Nos logs do speaches, 2,6 s de áudio levaram 4,3 s para transcrever (4,1 s de áudio levaram 7,9 s, com o modelo ainda carregando). Na telemetria, a transcrição do segundo turno caiu para 4,9 s e a espera total para 9,1 s (18,1 s no primeiro). Melhorou, mas ainda transcrevia mais devagar que a fala. As métricas do Railway mostraram que o limite não era o processador: o speaches tem limite de 80 núcleos e usou menos de 1 por minuto, em média. O faster-whisper usa 4 threads por padrão. Com `WHISPER__CPU_THREADS=8`, cada fala passou a levar de 0,8 a 1,7 vez a própria duração (antes, de 1,7 a 1,9). Uma fala curta ainda custa cerca de 3 s. A espera total ficou entre 3,4 e 7,4 s depois do primeiro turno (15,2 s no primeiro), na faixa do teste pela VPN com o modelo na nuvem (3,6 a 5,9 s). Fica `int8` com 8 threads. O modelo `base` só entra se a qualidade da transcrição permitir. Decidir junto com o item "Escolher a configuração do Whisper" abaixo. O worker também registra falta de processador ("process not scheduled").
- [x] O tempo de transcrição no Railway não é estável. Em 2026-12-22, com a mesma configuração, cada fala levou de 2,9 a 7,3 vezes a própria duração em duas chamadas (até 33 s) e, depois de um novo `deploy`, de 0,5 a 1,0 vez na maioria (de 1,7 a 4,6 s). A primeira fala depois de um tempo parado ainda levou de 7 a 10 s. Na fala mais lenta, o speaches usou em média 0,6 núcleo, o que sugere falta de processador na máquina compartilhada; a causa não foi confirmada. Serve para testar a chamada, não para medir latência.
- [x] Ligar e desligar descarrega os modelos, e a primeira resposta de cada sessão demorava mais: no Railway, 23,8 s contra 11,8 s no turno seguinte, com o speaches recém-iniciado. Desde 2026-12-21, o speaches do Railway aquece o Whisper e o Piper ao iniciar (`docker/railway/speaches/start.sh`, que registra `warm-up done`), como o `bun run up` faz localmente. No `test:voice-e2e` logo depois, o primeiro turno levou 6,3 s. O Ollama ainda não era aquecido: naquele teste, a primeira busca levou de 0,35 a 1,7 s. Desde 2026-12-22, o Ollama do Railway também carrega o modelo de embeddings ao iniciar (`docker/railway/ollama/start.sh`): a carga levou 17,5 s, mais que os 10 s que o worker espera, e a primeira pergunta depois do `deploy` foi descartada.
- [x] O Railway guarda o stdout dos serviços. Nos logs da chamada de 2026-12-21 (worker, API, speaches, Ollama, site e Synapse), nenhuma fala apareceu: o SDK registra `[redacted]` nos campos `lk.pii.*`, e o speaches, só as requisições. O `docker/data/external.log` não existe no Railway; os motivos de descarte continuam em `discarded_turns`.
- [ ] Backup do Postgres, com um teste de restauração. **Adiado para antes da coleta** (decidido em 2026-12-24): até lá, o banco só tem dados de teste. Os backups do painel exigem o plano Pro, que não temos. Alternativa, ainda não testada: `pg_dump` por `railway ssh`, com a cópia em `docker/data/backups/` (fora do Git), restaurada em um banco local temporário. Não inclui o volume do Synapse.
- [x] Uma chamada de voz no Railway, `test:e2e` e `test:voice-e2e` contra ele. Feitos em 2026-12-21:
  - `test:e2e` com 44 de 44, pelo site e com o banco pelo proxy TCP.
  - Chamada de voz com 4 turnos: 2 válidos, 1 descartado por medições incompletas e 1 por fim de fala desconhecido.
  - A chamada só funcionou depois de duas correções. A imagem do worker não tinha os certificados raiz, e o `rtc-node` não abria o `wss://` do LiveKit Cloud. A busca da sala do aluno também desistia quando uma sala fechava no meio da consulta.
  - `test:voice-e2e` com 9 de 9 (RAG e avatar), com a pergunta sintetizada por um speaches local. Transcrição 4,0 s, RAG 0,9 s, primeiro token 0,4 s, voz 0,2 s e espera total 6,3 s.
- [x] Entrar de duas redes diferentes e conferir voz, MoniBot visível, compartilhar tela, reações (inclusive abaixar a mão) e configurações. A troca do fluxo, que vinha antes, terminou em 2026-12-22.
  - Teste em 2026-12-24: pelos logs, dois alunos se conectaram à mesma chamada, o MoniBot entrou, respondeu e saiu, e os dois chegaram ao questionário. O pesquisador confirmou voz, reações, mão, configurações e, em uma segunda chamada, o compartilhamento de tela.
  - Uma pergunta dita em 3 trechos virou um só turno, o que confere no Railway a correção das pausas.
  - Esse turno foi descartado (`incomplete_measurements`), embora a resposta tenha sido ouvida inteira. O aluno falou antes da saudação; ela foi cancelada pela pergunta, e o `TurnTracker` tomou o fim da saudação pelo fim da resposta. Corrigido no mesmo dia: o fim da saudação não fecha turno nenhum. Reproduzido localmente, com um agravante: se a saudação terminava durante a busca, o aluno ficava sem resposta.
  - O que o aluno diz nos 3 primeiros segundos da primeira fala do MoniBot é ignorado, sem aviso. É uma proteção do LiveKit contra eco (`aecWarmupDuration`). **Decidir:** desligar (o navegador já trata eco, mas isso precisa de teste com caixa de som) ou manter e orientar os alunos a esperar a saudação.
  - O serviço do modelo de linguagem, com um modelo gratuito, recusou pedidos por excesso (429) nos testes locais de 2026-12-24. O turno fica sem resposta. Considerar na escolha do modelo da coleta.
  - Revisão antes de levar a `refactor` para a `main` (PR 41, 2026-12-24), com efeito nos dados:
    - Quando o modelo ou a voz falha antes do áudio, o turno é descartado com o motivo `answer_failed`. Antes, a pergunta era juntada com a seguinte, em um só turno, com os tempos de transcrição somados.
    - O que o aluno disse antes de sair não entra na pergunta da volta: nem no texto, nem no `sttLatencyMs`, nem no histórico enviado ao modelo.
    - Uma transcrição sem resposta é abandonada depois de 30 s; antes, depois de 10 minutos.
    - O `deploy` do Railway só envia o `agent-worker` depois que a `api` nova está no ar. Conferido no `deploy` de 2026-12-25.
  - [x] Cortar uma resposta longa antes do primeiro áudio fechava a sessão de voz, e o MoniBot saía da chamada: o SDK conta cada frase abortada como erro e desiste depois de 3. Feito em 2026-12-25 (PR 43), com um TTS próprio que trata o aborto como cancelamento; o pedido ao servidor de voz é o mesmo. Reproduzido em chamada local com modelo simulado: antes ele saía, agora responde à pergunta retomada. Com a voz realmente fora do ar, uma resposta de 4 ou mais frases ainda pode fechar a sessão. Conferido no Railway em 2026-12-25, em uma chamada com RAG e avatar: duas respostas cortadas antes do primeiro áudio, e o MoniBot continuou e respondeu à pergunta inteira. Foram 2 turnos válidos, sem descarte, e a resposta começou uns 7 s depois de o aluno se calar. Os logs não mostram se as sínteses chegaram a ser abortadas; essa condição foi reproduzida só localmente.
- Repetir o teste depois da etapa 7.

Não usar dados reais de alunos: a fala e as transcrições passam pelo Railway, pelo LiveKit Cloud e pelo serviço do modelo de linguagem, todos fora do Brasil. Para uma coleta lá, o termo de consentimento e a aprovação ética precisam prever isso (decisão 8 da seção 6). As latências do Railway não são comparáveis com as locais.

#### Teste pela VPN do laboratório (2026-12-19 a 2026-12-20)

Replanejada em 2026-12-19. O Synapse do laboratório tem domínio fixo e depende de um proxy que não alcança o servidor (erro 504), então o teste usa um Synapse novo no mesmo servidor (uso liberado), com um domínio do pesquisador. O existente não é alterado. Só quem está na VPN precisa entrar; o túnel da Cloudflare, tentado antes, foi descartado: a rede bloqueia a saída dele (porta 7844), e o acesso público não é necessário.

- Entrada: HTTPS na porta 443 do servidor, acessível pela VPN. O Caddy emite o certificado pelo DNS da Cloudflare, por onde o tráfego não passa.
- No servidor, em contêineres: Caddy, Synapse novo (SQLite basta para testes), `lk-jwt-service` e Element Call.
- Na máquina local: site, API, worker e modelos, ligados ao servidor por um túnel SSH reverso.
- Mídia: LiveKit Cloud como SFU, com `record: false` e E2EE.
- Endereços: `matrix.` (Synapse, e o `server_name` das contas), `call.`, `rtc.` e `monibot.`. O domínio principal fica livre.

Passo a passo em [`docker/external/README.md`](../docker/external/README.md).

- [x] Configuração do appservice validada no Synapse 1.165.0 e uma chamada completa pelo LiveKit Cloud com o Synapse local.
- [x] Domínio registrado e adicionado à Cloudflare; porta 443 confirmada pela VPN.
- [x] `docker/external/` adaptado e testado localmente com domínio e certificado fictícios: rotas, cadastro fechado, contas pelo appservice e verificação de identidade do `lk-jwt-service`. O DNS da VPN esconde domínios que apontam para IPs internos: até haver uma exceção, cada testador precisa de uma linha no `/etc/hosts`.
- [x] Registros DNS, token da Cloudflare e contêineres no servidor, com certificado válido e a identidade de um aluno conferida de ponta a ponta.
- Os itens que faltavam (trocar as senhas de demonstração e testar por outro computador) passaram para o Railway.

O `server_name` não pode ser trocado, e o domínio precisa ser mantido enquanto as contas existirem.

#### Modelos

Modelo de linguagem na nuvem, adiantado da etapa 8 porque a máquina local não comporta o Llama junto com o resto:

- [x] `LLM_BASE_URL`, `LLM_API_KEY` e `LLM_MODEL` trocam o modelo das sessões novas e do playground. O modelo gravado na sessão decide o destino; sem as variáveis, tudo continua no Ollama. Testado com um serviço simulado. **Retirado em 2026-12-29**: a chave agora fica em Conexões.
- [x] Testado com o serviço real, com e sem RAG, por texto e por voz pela VPN. Em 4 turnos, o MoniBot começou a falar em 3,6 a 5,9 s, contra 8 a 31 s nos testes com o modelo local. São poucos turnos, com perguntas diferentes: não comparam as condições.
- [x] Whisper e Piper na placa de vídeo, como opção (`SPEACHES_GPU=1`), porque no processador o Whisper tomava de 56% a 73% da espera. Na GTX 1650, a transcrição caiu de 3,8 s (`small`, no processador) para 1,4 s (`large-v3-turbo`), com menos erros. Medido com fala sintética.
- [x] Conferir o ganho numa conversa real: transcrição de 1,0 a 1,1 s e resposta completa de 2,7 a 3,6 s, com o LLM na nuvem.
- [x] Troca do modelo na nuvem em 2026-12-26, decidida pelo pesquisador, local e no Railway: de `nvidia/nemotron-3.5-super-vl:free` para `meta-llama/llama-3.1-8b-instruct`, com `LLM_REASONING_EFFORT` vazio. O modelo gratuito chegou ao limite diário (429) durante os testes. O novo é pago, porque o OpenRouter não tinha nenhum Llama gratuito nesse dia; uma resposta curta de teste custou cerca de US$ 0,00001. **Para a metodologia:** as respostas e as latências do LLM não se comparam com as de antes. O modelo fica gravado em cada sessão e nas exportações.
- [ ] Escolher a configuração do Whisper antes da coleta. No processador do Railway, a transcrição chegou a passar de 30 s (6.2, onda 4).
- [ ] Antes de uma coleta: decidir entre local e nuvem, fixar o fornecedor e separar os modelos no painel.

#### Migração para o laboratório (depois do Railway)

Site, API, banco e embeddings no servidor do laboratório. Aguarda a resposta do laboratório e vem depois do Railway. Testados em contêineres em 2026-12-20, com limites de memória e banco temporário:

- [x] Imagens construídas e `test:e2e` com 43 de 43. Memória em uso: Ollama 1,2 GB (morre com limite de 1,15 GB e funciona com 1,3 GB), API 61 MB, site 45 MB, Postgres 12 MB.
- [x] O `.dockerignore` deixava entrar nas imagens os arquivos gerados para o servidor, que têm segredos.
- [ ] API e site na rede do host: em rede própria, não alcançam os serviços que só escutam em `127.0.0.1`.
- [ ] A API escuta em todas as interfaces. No servidor, precisa escutar só em `127.0.0.1`.
- [ ] Backup diário do banco, com teste de restauração.

### Etapa 4 — Scripts (de 52 para 34 comandos)

- [x] `up` sobe tudo, aquece os modelos e verifica; `dev` sobe só web, API e worker; `down` remove os contêineres.
- [x] Saíram `lint` e `lint:check` dos 7 pacotes, `format` e `db:push`. Três scripts de demonstração viraram um, o `docker/monibot.sh`.
- [x] O `docker-compose.yml` é a única definição dos contêineres, com o proxy TLS e os volumes que já existiam.
- [x] O Synapse usa a rede do host: trocar de rede não interrompe mais os avisos à API.
- [x] O certificado local é reemitido a cada início; vencido, ele fazia as chamadas falharem com 401.
- [x] Versões de Ollama e speaches fixadas (T2).
- [ ] A variante com os apps em contêineres (`--profile apps`) foi testada só em parte, em 2026-12-20: site e API passam no `test:e2e` com a rede do host, mas não em rede própria. O worker em contêiner não foi testado.

### Etapa 5 — Fluxo único com Matrix

- [x] Saíram a sala LiveKit direta, o endpoint de token e o vínculo com chamadas externas (R1). Resolve A5 e A6.
- [x] O valor `livekit_web` continua no banco. Sessões antigas podem ser lidas, avaliadas e encerradas, mas não abertas.
- [x] `MATRIX_AS_TOKEN` passa a ser obrigatório para a API iniciar.
- [x] O CI sobe Synapse e LiveKit de verdade.
- [x] Conferido no navegador, sem microfone: criar a sessão, entrar, ver o MoniBot, levantar e abaixar a mão, sair e cair na avaliação.

### Etapa 6 — Backend da chamada

Feita em 2026-12-25, nos PRs 46, 47, 49 e 52. Resolve A1 e A2 e cobre parte do R3.

- [x] Um endpoint para entrar na chamada, `POST /sessions/:id/call` (PR 46).
- [x] A adoção da sala real gravada no banco, em `call_room_adopted`, no lugar da dedução pelo prefixo `monibot-` (A2, PR 47).
- [x] Um canal de eventos da sessão, `GET /sessions/:id/events`, que envia o estado atual ao conectar (PR 49).
- [x] Um serviço de chamada, o `call.service.ts`: criar, entrar, registrar a entrada do aluno e encerrar (A1, PRs 47 e 52). O `sessions.service.ts` só lê e grava `tutoring_sessions`.
- [x] Removidas as rotas substituídas, `POST /:id/matrix-credentials` e `GET /:id/agent-events` (PR 52). O worker continua a enviar os estados por `POST /:id/agent-events`.
- [x] Uma chamada de voz completa, local (2026-12-25). Os resultados estão na etapa 6.1.
- **Fora desta etapa:** recuperar a criação e o encerramento que falham no meio (A3).
- **Deploy:** a `api` precisa estar no ar antes da `web`, e sem chamada em andamento. Uma página aberta antes do deploy usa as rotas removidas: precisa ser recarregada.

### Etapas 6.1 e 6.2 — Migração para o `matrix_2_0`

O modo define como a presença na chamada é publicada, não a criptografia. Por isso a migração tem duas partes. O modo nunca é trocado durante a coleta.

**6.1 — Troca do modo, com a senha compartilhada**

- [x] Ligar `msc4354_enabled` no Synapse (PR 53). O `matrix_2_0` publica a presença em sticky events `m.rtc.member` (MSC4354).
- [x] Aceitar sticky events no `widget-driver`, que os recusava (PR 51).
- [x] API: ler as entradas e saídas em `m.rtc.member`, sem deixar de aceitar o `call.member` (PR 53). Essa versão entra no ar antes da troca do modo.
- [x] O MoniBot acompanha a identidade do aluno no LiveKit, que muda a cada entrada (PR 50).
- [x] Presença do próprio MoniBot (PR 53). A API copiava o foco do `call.member` do aluno, que deixa de existir. Agora o foco vem do Synapse (`/rtc/transports`), e a presença e a saída atrasada são sticky events nos dois modos.
- [x] Conferir se o Element Call também publica `m.rtc.slot` ao entrar: não publica. Desde o PR 53, as salas novas já nascem com o slot aberto, e só o bot pode alterá-lo; as antigas funcionam sem ele.
- [x] `test:voice-e2e`: publicar a entrada e a saída do aluno em `m.rtc.member` (PR 54); antes, ele imitava o `compatibility`. A volta com outro `member.id` está no `test:e2e`, sem áudio. O teste de voz completo passou em 2026-12-25 (abaixo).
- [x] Trocar `compatibility` por `matrix_2_0` no Element Call (PR 54). A `password` no link mantém a chave compartilhada.
- [x] Testar o Element Call no `matrix_2_0` com o MoniBot na mesma chamada, com voz. Feito em 2026-12-25, local, com o LiveKit local e o LLM na nuvem:
  - `test:voice-e2e` nas quatro condições (RAG e avatar, ligados e desligados): 13 de 13 verificações em cada uma. O MoniBot parou de falar em até 0,13 s depois da saída do aluno.
  - Uma chamada pelo navegador, com microfone, na condição RAG com avatar: perguntar, recarregar a página, fechar a aba, voltar e encerrar. O MoniBot ouviu e respondeu em todas as etapas: 4 turnos completos, nenhum descartado, 1 deles com material recuperado.
- [x] Repetir a chamada de voz no Railway. Feita em 2026-12-25, no `matrix_2_0`, e passou.
- [x] Decidir se o pedido de credenciais também deve chamar o MoniBot de volta no `matrix_2_0`. Resolvido pela 6.2 em 2026-12-26: em toda sessão nova, o pedido de credenciais chama o MoniBot antes de o aluno entrar.
- [x] Medir a latência nos dois modos, no mesmo commit e na mesma máquina, com as mesmas perguntas. Precisava vir antes da troca da 6.2: com a sala criptografada, a comparação com o `compatibility` deixa de ser possível. Feita em 2026-12-25 (abaixo).

**Para a metodologia (2026-12-25):** a chamada passou do modo `compatibility` para o `matrix_2_0`.

- **O que muda:** o formato da presença na chamada, e a identidade do aluno no LiveKit, que é nova a cada entrada. Recarregar a página no meio de uma pergunta conta como sair e voltar, mesmo quando a identidade antiga ainda está na sala: a fala é descartada, e o turno ainda sem áudio vai para `discarded_turns` como `student_left`.
- **O que não muda:** prompt, modelos, busca, criptografia e a definição de cada latência.
- **Latência:** medida em 2026-12-25, **sem diferença clara** entre os modos (abaixo). A amostra é pequena e não prova que eles são iguais: continue a separar os turnos dos dois modos.
- **Como separar as sessões:** o modo não é gravado. Use o `codeVersion` de `inference_config`, que sai nas exportações: a sessão é do `matrix_2_0` se esse commit contém o merge do PR 54 (`git merge-base --is-ancestor <merge do PR 54> <codeVersion>`). Limites:
  - Ele fica vazio com `bun run dev` e nas sessões em que o MoniBot não entrou.
  - Ele é a versão do worker, não a do Element Call. Um contêiner antigo do Element Call continua no modo anterior: recrie-o ([README](../README.md#quick-start)) e confira o `matrix_rtc_mode` em `/config.json` antes de uma sessão que valha.
  - `-dirty` quer dizer que os arquivos diferiam do commit: confira à mão.

**Medição da latência nos dois modos (2026-12-25).** Local, no commit `a888503`, com a senha compartilhada, a transcrição na GPU (`large-v3-turbo`) e o LLM na nuvem (`nvidia/nemotron-3.5-super-vl:free`). Usou a página real e o Element Call 0.30.2 no Chrome, com RAG e avatar ligados. Só o modo mudou: as mesmas 5 perguntas gravadas, na mesma ordem, em 6 chamadas alternadas (`compatibility`, `matrix_2_0`, `matrix_2_0`, `compatibility`, `matrix_2_0`, `compatibility`). São 15 turnos completos por modo.

| Mediana por turno, em ms (menor a maior) | `compatibility` | `matrix_2_0` |
|---|---|---|
| Transcrição (`sttLatencyMs`) | 1043 (999 a 1067) | 1044 (1012 a 1096) |
| Busca (`ragLatencyMs`) | 39 (32 a 43) | 37 (33 a 42) |
| Primeira palavra do LLM (`llmTtftMs`) | 681 (525 a 1416) | 616 (449 a 980) |
| Síntese da primeira frase (`ttsLatencyMs`) | 269 (88 a 406) | 199 (89 a 477) |
| Total (`totalE2eLatencyMs`) | 2909 (2461 a 3892) | 2803 (2405 a 4973) |
| Ouvido no navegador, depois do fim da pergunta | 2944 (2589 a 3995) | 2838 (2540 a 5116) |

- **Diferença no total:** na média por pergunta, o `matrix_2_0` ficou 87 ms mais lento, com intervalo de 95% (*bootstrap*) de 212 ms mais rápido a 425 ms mais lento. Um só turno, de 4973 ms, inverte o sinal: sem ele, o `matrix_2_0` fica 77 ms mais rápido.
- **Entrada:** da entrada na chamada até a saudação, cerca de 2,2 s nos dois modos (3 chamadas em cada).
- **Limites:** uma diferença menor que cerca de 0,4 s não pode ser descartada. A voz das perguntas é sintética. A busca não encontrou material para nenhuma delas, então o LLM respondeu sem trechos.
- **Dados que ficaram de fora:** estavam previstas 8 chamadas. O serviço gratuito do LLM passou a recusar pedidos (429) no terceiro turno da sétima, e essa e a oitava não entram na comparação. A sétima teve 2 turnos completos no `compatibility`, de 2794 e 2562 ms; a oitava, nenhum.

**Como voltar ao `compatibility`:**

1. Confira que nenhuma sessão está aberta. O modo nunca muda durante a coleta.
2. Volte `matrix_rtc_mode` para `compatibility` nos três arquivos, em um commit: `docker/element-call/config.json`, `docker/external/external.sh` e `docker/railway/element-call/40-render-config.sh`.
3. Aplique: no local, recrie o contêiner do Element Call; na VPN, gere os arquivos, envie e recrie os contêineres do servidor; no Railway, rode o `deploy`.
4. Anote a data e o commit aqui. As sessões feitas depois da volta também contêm o PR 54: separe-as pelo commit da volta.

**Desde 2026-12-26, esta volta não é mais possível sozinha:** as salas novas são criptografadas (6.2) e só funcionam no `matrix_2_0`. Seria preciso reverter antes a limpeza (onda 5) e a onda 3.

**6.2 — Uma chave por participante**

Plano aprovado em 2026-12-25, depois de uma prova. **Em uso desde 2026-12-26** (onda 3), só nas sessões criadas a partir daí. No Railway, desde o mesmo dia (onda 4).

**O que muda:** antes, a API criava uma senha por sessão, guardava-a e a enviava no link da chamada. Na 6.2, cada participante cria a própria chave e a envia, cifrada, só aos dispositivos que estão na chamada (MSC4143 e MSC4195). A senha sai do link, da API e das sessões novas.

- A sala Matrix passa a ser criptografada: o Element Call só usa chaves por participante em sala criptografada e sem senha.
- O MoniBot ganha uma segunda conta Matrix, `@monibot-chamada`, só para as chamadas, e o worker entra com ela como cliente Matrix. O Synapse não deixa a conta `@monibot` sincronizar.
- Em sala criptografada, o application service recebe só `m.room.encrypted`. Quem informa à API a chegada do aluno passa a ser o worker.
- Um dispositivo não lê a presença enviada antes de ele existir. Por isso o MoniBot entra antes do aluno, e cada lado reenvia a sua presença quando o outro chega com um dispositivo novo.

**O que não dá:** proteção contra o nosso próprio servidor. A API continua podendo entrar no Matrix como o MoniBot ou como um aluno e, assim, participar de uma chamada.

**Ordem aprovada.** Um PR por item, menos na onda 3, que é um só. Cada onda só começa depois do merge da anterior.

Onda 1, itens independentes entre si, sem mudança nas chamadas:

- [x] Documentação: este plano e o resultado da prova (PR 59).
- [x] Worker: chaves próprias de mídia (PR 62).
- [x] API, banco e Synapse: a conta de chamada do MoniBot, e a opção de sala criptografada, desligada (PR 60).
- [x] Página da chamada: criptografia no cliente Matrix e mensagens cifradas entre dispositivos, que o `widget-driver` recusava (PR 61).
- [x] Worker: cliente Matrix, ainda sem uso na chamada (PR 63).

Onda 2, só para as sessões com sala criptografada, que não existem em uso até a onda 3:

- [x] API e página: o MoniBot é chamado antes do aluno, e o aluno recebe um dispositivo novo a cada abertura da página (PR 65).
- [x] Worker: usar as chaves e o cliente Matrix na chamada, e informar a chegada do aluno (PR 64).

Onda 3, a troca, só depois de medir a latência (6.1), sem chamada em andamento e antes do início da coleta:

- [x] Criar as salas novas criptografadas, tirar a senha do link e registrar a mudança na metodologia, com data.
- [x] Recusar entradas nas sessões de antes da troca, no mesmo PR (abaixo).

Onda 4:

- [x] Levar ao Railway e repetir lá a chamada de voz. Feito em 2026-12-26 (abaixo).

Onda 5, depois que a chamada no Railway funcionar:

- [x] Limpeza: remover a senha compartilhada e o código que só ela usa. As colunas do banco ficam. Feita em 2026-12-26 (abaixo).

**Sessões abertas de antes da troca** (decidido em 2026-12-25): não aceitam entradas. Elas saem da lista do aluno; a quem abre o endereço, a API responde 409 (`SESSION_OUTDATED`), e a página avisa que é preciso pedir outra sessão. O pesquisador ainda as vê, encerra e exporta. A senha guardada é apagada quando a sessão é encerrada.

**Para a metodologia (2026-12-26):** as sessões novas passaram da senha compartilhada para uma chave por participante.

- **O que muda:**
  - A criptografia da chamada.
  - A entrada: o aluno espera o MoniBot antes de a chamada abrir, e vê *Chamando o MoniBot…*. O MoniBot só cumprimenta quando o aluno pode ouvi-lo.
  - O início da sessão (`startedAt`) e a hora de entrada do participante vêm do worker, que lê a presença do aluno; a hora continua a ser a do evento no Synapse.
  - Se o MoniBot sai com o aluno na chamada, a página o chama de volta.
- **O que não muda:** prompt, modelos, busca, voz e a definição de cada latência. Todas são medidas dentro do worker, depois da entrada.
- **Latência:** medida depois da troca (abaixo), mas com outro LLM. O worker passou a fazer também o trabalho do cliente Matrix, e no início das chamadas criptografadas apareceram bloqueios de 112 a 160 ms no event loop. Não junte turnos de antes e de depois sem separar os dois grupos.
- **Como separar as sessões:** a coluna `callRoomEncrypted` das exportações.

**Verificação da troca (2026-12-26), local:**

- Pelo navegador, com a página e o Element Call reais, e voz, transcrição e LLM simulados: entrar, perguntar, recarregar, matar o worker, fechar a aba, voltar e encerrar. Do clique à saudação, 3,1 a 3,5 s. Depois de matar o worker, o MoniBot novo cumprimentou em 32 s. A senha não aparece no link nem na resposta da API.
- `test:voice-e2e` nas quatro condições (RAG e avatar, ligados e desligados), agora com um cliente Matrix criptografado: 14 de 14 verificações em cada uma. Transcrição, busca e síntese reais.
- Uma chamada pelo navegador, com a página e o Element Call reais e perguntas gravadas: 3 de 3 respondidas, ouvidas e gravadas.
- **O LLM foi simulado** nessas chamadas com voz: o serviço gratuito tinha chegado ao limite diário (429). Por isso, os tempos delas não servem de medida.
- Uma chamada com o pesquisador ao microfone, também com o LLM simulado: falar, recarregar, fechar a aba, voltar e encerrar. 2 turnos completos, nenhum descartado.

**Chamada no Railway (2026-12-26), no commit `1102e0d`,** com o pesquisador ao microfone, RAG e avatar ligados e o LLM de verdade (`meta-llama/llama-3.1-8b-instruct`, abaixo). É a primeira chamada criptografada com um LLM de verdade.

- Funcionou: conversar, recarregar, fechar a aba, voltar depois de o MoniBot sair (20 s) e encerrar. Foram 9 turnos gravados e 1 descartado (`student_left`, ao recarregar).
- **A transcrição foi lenta, e 3 perguntas se perderam.** As 11 falas transcritas levaram de 5,2 a 24,2 s (mediana de 12,3 s), para falas de 1,5 a 6 s. As outras 3 passaram do limite de 30 s do worker, duas delas logo no começo: o MoniBot não respondeu nem avisou.
- **Causa provável: falta de processador no Railway.** O Whisper estava aquecido e tem 8 threads. Na primeira fala perdida, porém, o serviço recebeu de 0,06 a 0,8 núcleo, embora o limite seja de 80; mais tarde, com 2 a 3 núcleos, foi mais rápido. A mesma configuração levou menos de 2 s em uma chamada de 2026-12-24 e de 9 a 11 s em outra. O tempo da transcrição no Railway, portanto, varia sem relação com o MoniBot.
- **Uma fala atrasa a seguinte:** o speaches continua a transcrever a fala de que o worker já desistiu, e a próxima espera.
- **Latência:** não comparada com a das chamadas anteriores. A criptografia e o modelo mudaram juntos, e a transcrição variou demais.
- **Em aberto:**
  - [x] Pergunta perdida na transcrição: ficava só no log do worker. Corrigido em 2026-12-26 (abaixo).
  - [ ] Transcrição no Railway: testar menos threads ou outro serviço, se os testes lá continuarem.

**Pergunta perdida na transcrição (corrigido em 2026-12-26):**

- Se nada da pergunta foi transcrito, o MoniBot diz *"Desculpe, não consegui ouvir a sua pergunta. Pode repetir, por favor?"*. O pedido também aparece na página. Se o aluno falava por cima de uma resposta, ela para, como pararia com uma pergunta ouvida.
- Se só um trecho se perdeu, o MoniBot responde ao que ouviu, como antes.
- **Para a metodologia:** os dois casos vão para `discarded_turns`, com o motivo novo `transcription_failed`. Sem `agentResponse`, nada foi ouvido; com ela, faltou um trecho. Antes, o primeiro caso não era gravado, e o segundo contava como turno válido, com a pergunta incompleta e sem o tempo do trecho perdido. O pedido para repetir não entra no que o LLM lê nem conta como resposta.
- O limite continua em 30 s: em uma transcrição travada, o aluno só é avisado depois disso.
- **Conferido localmente** no navegador, com a página e o Element Call reais, e voz, transcrição e LLM simulados: transcrição travada, falha enquanto o aluno falava por cima de uma resposta, trecho perdido e, depois de cada caso, uma pergunta respondida.
- **Com voz real, local** (transcrição, busca, síntese e o LLM `meta-llama/llama-3.1-8b-instruct`): `test:voice-e2e` com 14 de 14 nas quatro condições. Em uma quinta chamada, o serviço de voz ficou congelado durante a pergunta: aos 30 s, o MoniBot pediu que ela fosse repetida, a perda foi gravada, e a pergunta seguinte teve resposta. **Falta** conferir no Railway.

**Limpeza (2026-12-26):** saíram a senha compartilhada e o que só ela usava.

- **API:** a criação e a guarda da senha, `GET /sessions/:id/e2ee-key`, `POST /sessions/matrix-webhook` (T3), a leitura das presenças na sala e a publicação da presença do MoniBot, que hoje é do worker. O endereço que recebe os eventos do Synapse continua a responder, sem usá-los: sem resposta, o Synapse os reenviaria para sempre.
- **Worker e página:** a entrada na chamada com a senha.
- **`bun run up`:** não espera mais o Synapse entregar os eventos à API.
- **O que fica:** as colunas `e2ee_key_ciphertext` e `call_room_encrypted`, e as sessões antigas, que continuam a ser listadas, avaliadas, exportadas e encerradas. Encerrar uma delas ainda apaga a senha guardada.
- **Volta ao `compatibility`:** deixou de ser possível só pela configuração, porque esse modo não funciona em sala criptografada.
- **Para a metodologia:** nada muda nas sessões novas, no prompt, nos modelos, na busca nem na medição.
- **Conferido localmente:** a suíte da API (62 de 62; as verificações do caminho antigo saíram com ele), as chaves entre participantes no LiveKit e duas chamadas no navegador, com a página e o Element Call reais e voz, transcrição e LLM simulados: entrar, perguntar, recarregar, matar o worker, fechar a aba, voltar, encerrar e ter a entrada recusada em uma sessão antiga.
- **Com voz real, local** (transcrição, busca, síntese e o LLM `meta-llama/llama-3.1-8b-instruct`): `test:voice-e2e` com 14 de 14 nas quatro condições, com a stack iniciada pelo `bun run up` já alterado. **Falta** conferir no Railway.

**Latência depois da troca (2026-12-26).** Local, no código do commit `3936506`, com as mesmas 5 perguntas gravadas, a mesma máquina e o mesmo método da 6.1, com RAG e avatar ligados. São 18 turnos completos em 4 chamadas, comparados com os 15 do `matrix_2_0` com senha.

| Mediana por turno, em ms (menor a maior) | Com senha (2026-12-25) | Chave por participante |
|---|---|---|
| Transcrição (`sttLatencyMs`) | 1044 (1012 a 1096) | 1020 (995 a 1227) |
| Busca (`ragLatencyMs`) | 37 (33 a 42) | 39 (31 a 80) |
| Primeira palavra do LLM (`llmTtftMs`) | 616 (449 a 980) | 528 (395 a 947) |
| Síntese da primeira frase (`ttsLatencyMs`) | 199 (89 a 477) | 131 (91 a 515) |
| Total (`totalE2eLatencyMs`) | 2803 (2405 a 4973) | 2394 (2184 a 3026) |
| Do início da resposta até ser ouvida no navegador | 131 (-31 a 186) | 92 (-32 a 158) |

- **O LLM mudou entre as duas medições** (de `nvidia/nemotron-3.5-super-vl:free` para `meta-llama/llama-3.1-8b-instruct`). O total menor não pode ser atribuído à troca das chaves: o LLM novo gera o texto mais depressa, e frases de outro tamanho mudam também a síntese.
- **O que se compara diretamente** não piorou: transcrição, busca e o caminho do áudio até o navegador, que é onde a criptografia age. As medições são de dias diferentes, não alternadas.
- **Entrada:** do clique à saudação, 4,7 a 4,8 s nas três primeiras chamadas (antes, 3,4 s), porque o aluno agora espera o MoniBot. Da entrada na chamada à saudação, 1,6 s (antes, 2,2 s). Na quarta, feita logo depois de reiniciar o serviço de voz, 6,5 s e 3,1 s.
- **Limites:** os mesmos da 6.1: voz sintética, e a busca não encontrou material para nenhuma pergunta.
- **O que ficou de fora:** estavam previstas 3 chamadas. A terceira perdeu 2 das 5 perguntas, uma tentativa de repeti-la falhou na primeira pergunta, e a quarta foi feita depois de reiniciar o serviço de voz. Só com as 3 previstas (13 turnos), a mediana do total é 2370 ms.

**Problemas encontrados nessa medição, em aberto:**

- [x] **O Whisper ficou sem memória na GPU e não se recuperou.** Depois de 7 minutos e 15 transcrições, o speaches passou a responder erro 500 (`CUDA failed with error out of memory`) a todas as perguntas, e a verificação de saúde continuou a dizer que estava bem. Os turnos perdidos foram para `discarded_turns`, como devem. Corrigido em 2026-12-26 (abaixo).
- [x] **O pedido para repetir podia sair pela metade.** Depois do erro 500, o speaches fecha a conexão, e o worker podia tentar usá-la de novo. Em uma das perdas, o aluno ouviu só *"Pode repetir, por favor?"*. Corrigido em 2026-12-26 (abaixo).

**Memória da GPU (corrigido em 2026-12-26):** a causa era a síntese de voz, não o Whisper.

- **Causa:** o speaches passa ao Piper a lista de processadores em ordem aleatória, sorteada a cada início. Quando a GPU vinha primeiro, a memória do Piper dobrava conforme as frases ficavam maiores e nunca era devolvida, até não sobrar para o Whisper. Reiniciar parecia resolver porque sorteava de novo.
- **Correção:** com `SPEACHES_GPU=1`, o Piper fica sempre na CPU. O contêiner não inicia se uma versão nova do speaches mudar a linha corrigida.
- **Conferido:** com 3 sínteses ao mesmo tempo e transcrições intercaladas, o erro se repetiu com o Piper na GPU. Com a correção, a mesma carga teve 25 de 25 transcrições, e a memória ficou em 1,1 GB do início ao fim.
- **Para a metodologia:** muda `ttsLatencyMs` e, com ele, o total, só na instalação com GPU. A síntese da primeira frase leva de 47 a 198 ms na CPU (frases de 13 a 105 caracteres), contra 42 a 62 ms na GPU. **Nas medições locais com GPU anteriores a esta data, o processador da síntese foi sorteado a cada início e não ficou registrado:** não compare `ttsLatencyMs` entre elas. Na medição acima, pela memória da placa, as três primeiras chamadas usaram a GPU, e a quarta, a CPU. O Railway não muda: lá tudo roda na CPU.

**Pedido para repetir (corrigido em 2026-12-26):**

- **Causa:** a transcrição e a síntese reaproveitavam as mesmas conexões com o speaches. Depois de um erro 500, ele fecha a conexão sem avisar, e a primeira frase do pedido, enviada logo em seguida, se perdia nela.
- **Correção:** cada frase sintetizada usa uma conexão própria (`tutor-tts.ts`).
- **Conferido:** com o speaches real e um erro 500 provocado antes de cada pedido, a primeira frase se perdia em 54 de 60 pedidos; com a correção, em nenhum de 60.
- **Para a metodologia:** sem efeito medido na latência. A síntese de uma frase curta levou 51 a 57 ms antes e 50 a 51 ms depois (medianas).

**Chamadas completas com as duas correções (2026-12-26, commit 18b562c, instalação local com GPU):** o `test:voice-e2e` passou nas quatro condições (14 de 14 verificações em cada, com fala, Whisper, Piper e LLM reais), e uma pessoa fez uma chamada pela página nova, com 7 turnos válidos. Nenhum turno foi descartado, o speaches não respondeu nenhum erro, e a memória da GPU terminou em 1,1 GB. Como nenhuma transcrição falhou, o pedido para repetir não chegou a ser usado: a correção dele está conferida só pelo teste acima.

**Como desfazer:** reverter o PR da onda 3. As sessões novas voltam a usar a senha, e as já criadas com sala criptografada continuam a funcionar. Desde a limpeza (onda 5), é preciso reverter antes o PR dela.

**Prova de 2026-12-25.** Feita em um ambiente local separado, com código descartável, que não entra na `main`. Usou a página real e o Element Call 0.30.2, um microfone sintético e um script de teste no lugar do worker, sem Whisper, LLM nem voz sintetizada. Ela mostra que as chaves funcionam; não testa uma monitoria completa nem mede a latência das respostas.

| O que foi testado | Resultado |
|---|---|
| Áudio nos dois sentidos, por 60 s | Sem interrupções |
| Duas trocas de chave no meio da chamada | Nenhuma falha no áudio |
| Recarregar a página | Os dois voltaram a se ouvir em 2,5 s |
| Reiniciar o worker | Os dois voltaram a se ouvir 1,5 s depois do início do novo |
| Fechar a aba | Saída vista na hora, pelo LiveKit |
| Matar o worker | O MoniBot some da chamada em cerca de 8 s, o tempo configurado na prova |
| Participante sem as chaves | Recebeu só ruído e nenhum dado. Em uma chamada de controle, sem criptografia, recebeu os dois |
| Nome da sala do LiveKit | Obtido antes de o aluno chegar |
| Custo no worker | Cerca de 290 MB de memória e 14% de CPU; o maior bloqueio do event loop foi de 75 ms |

- **Não confirmado:** a imagem do avatar depois de reiniciar o worker.
- **Limitação:** um MoniBot reiniciado não consegue ler a saída do aluno no Matrix. A saída do aluno vem, então, do LiveKit.

### Etapa 7 — Frontend da chamada

- [x] **Avaliação do Embedded Package vs. Full Package (`v0.30.2`, 2026-12-26):** manter o **Full Package** (`ghcr.io/element-hq/element-call:v0.30.2`) em modo widget, **com a barra nativa dele** (compartilhar tela, reações/mão levantada e configurações). No `v0.30.2`, o Embedded Package não possui imagem Docker oficial (só tarball/pacote npm), exige `config.json` próprio com `matrix_rtc_mode: "matrix_2_0"` e executa exatamente o mesmo `App.tsx`/`CallView.tsx` em modo widget; o ganho de bundle não justifica trocar a imagem oficial fixada agora (reavaliar apenas se o Element Call passar a ser servido estaticamente sob a mesma origem de `apps/web`).
- [x] **Implementação do frontend da chamada e Design System v2.0 (2026-12-26):**
  - Tela única de entrada nossa (`CallLobby`), sem o lobby duplicado do Element Call (`skipLobby=true`, `returnToLobby=false`, `showControls=true`), com escolha e medidor em tempo real de microfone (`useMicrophonePreview`, liberando todas as `MediaStreamTrack`s antes da abertura do iframe), aviso explícito de que o MoniBot ouve apenas a voz e não enxerga a tela compartilhada, e preservação integral do cegamento experimental.
  - Mesmo tema Claro/Escuro/Sistema do MoniBot sincronizado com o Element Call em fundo liso (`theme` + `background=solid` na abertura e `org.matrix.msc2873.client_theme` em tempo real sem recarregar o iframe nem derrubar a chamada).
  - Estados claros da sessão e do agente (pronto no lobby, preparando chamada, chamando o MoniBot, em chamada com `AgentStatePill` único para os 6 estados, aviso de saída/reconexão do agente, sessão encerrada com link direto para avaliação e erro com recuperação), além de `SidePanel` redesenhado com transcrição `.typeset-chat` e `RagSourceCard`.
- **Para a metodologia (2026-12-26):** a experiência visual e o ritual de entrada do aluno mudaram na Etapa 7 (tela única com teste de microfone, aviso de tela compartilhada, tema sincronizado com fundo liso e estados claros). Como isso pode afetar escores SUS e TAM de facilidade de uso, **sessões anteriores e posteriores a esta mudança devem ser separadas na análise**. Prompt, modelos, busca, voz e definição das latências não mudaram.
- [x] **Tela de sessões (2026-12-26):** a página do pesquisador segue a maquete do design system. O botão "Nova sessão" fica na linha do título e abre um formulário de uma linha; os filtros e a busca cabem em uma linha só; e a tabela tem linhas de 36 px e 20 sessões por página. A coluna de participantes mostra a contagem, que abre os nomes e os horários de entrada. "Avaliação", "Copiar ID da sala" e "Encerrar" ficam no menu de cada linha, e encerrar agora pede confirmação. No celular, os filtros não alargam mais a página, o que escondia parte do botão "Sair". Nada mudou para o aluno.
- [x] **Barra lateral do laboratório (2026-12-26):** as páginas do pesquisador não têm mais o cabeçalho do site. A barra lateral ocupa a altura toda, com o logotipo, as três páginas, o nome do pesquisador, o tema e o botão "Sair". Recolhida, ela mantém o tema e "Sair" como ícones; no celular, fecha depois do toque em um link. As outras páginas continuam com o cabeçalho, agora sem os links do laboratório, e um endereço inexistente mostra uma página em português.
  - **Para a metodologia (2026-12-26):** o aluno vê três diferenças: no celular, a troca de tema do cabeçalho usa ícones no lugar dos nomes, e o botão "Sair" não fica mais cortado; e o cabeçalho tem 56 px em vez de 57, o que tira a barra de rolagem de 1 px da entrada na conta e da sala. Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Tela da base de conhecimento (2026-12-26):** o formulário e a tabela ficam lado a lado, e a quantidade de chunks e o botão de remover não ficam mais cortados.
  - **Arquivos:** o material pode ser arrastado ou escolhido, um arquivo por vez, só nos formatos de texto que já eram aceitos. Arquivos vazios ou fora de UTF-8 são recusados com uma mensagem; antes, os acentos quebrados eram indexados. O campo de texto fica em "Colar texto".
  - **Playground:** Enter compara, Shift+Enter quebra a linha, e os valores inválidos mostram o motivo. O *Diff* mantém as quebras de linha e o recuo do código; antes, ele os apagava.
  - Nada mudou para o aluno. Prompt, modelos, busca e latências também não mudaram.
- [x] **Folha de estilos do shadcn (2026-12-26):** faltava importar `shadcn/tailwind.css` no `globals.css`, e parte dos estilos dos componentes não era aplicada. No laboratório, os três itens da barra lateral pareciam selecionados, o separador do cabeçalho não aparecia e os diálogos abriam sem animação.
  - **Para a metodologia (2026-12-26):** o aluno vê três diferenças: a barra de rolagem do painel lateral da chamada, antes invisível, aparece com 10 px de largura ao passar o mouse; o menu de microfone abre com uma animação de 0,1 s; e, no tema escuro, o botão da opção marcada no questionário fica preenchido com a cor de destaque. Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Ajustes da tela da chamada (2026-12-26):** as faixas de relevância das fontes vinham da maquete e não serviam para o modelo de embeddings em uso, a seção de fontes aparecia vazia também nas sessões sem RAG, e dois avisos de estado estavam errados.
  - **Para a metodologia (2026-12-26):** o aluno vê quatro diferenças. Prompt, modelos, busca, voz e latências não mudaram.
    - **Relevância das fontes:** "Alta" a partir de 0,45 e "Média" a partir de 0,35. Antes, os limites eram 0,85 e 0,65, e trechos relevantes (de 0,44 a 0,55) apareciam como "Baixa". Só o rótulo mudou: os trechos buscados são os mesmos.
    - **Seção *Fontes do material*:** aparece quando chega a primeira fonte e continua na tela, mesmo que uma resposta seguinte não tenha fontes. Antes disso, e em toda sessão sem RAG, o painel mostra só a transcrição, na altura toda.
    - **Estado da sessão na tela de entrada:** uma sessão ainda não iniciada aparece como "Agendada". Antes, toda sessão aparecia como "Em andamento".
    - **Estado do MoniBot:** quando ele sai da chamada, só o aviso de saída aparece. Antes, o indicador do topo dizia "Entrando…" ao mesmo tempo.
- [x] **Layout da chamada (2026-12-26):** durante a chamada há um só cabeçalho, de 56 px, com o logotipo (que não é um link), o título, o tempo, o estado do MoniBot, as configurações e o botão "Painel". O cabeçalho do site não é mais montado nesse momento. A chamada e o painel vão até as bordas da janela, e abrir o painel, trocar o tema ou girar o celular não recarrega a chamada.
  - **Para a metodologia (2026-12-26):** a tela da chamada mudou para o aluno. Como na nota de entrada da Etapa 7, **sessões anteriores e posteriores a esta mudança devem ser separadas na análise**, porque ela pode afetar os escores SUS e TAM. Prompt, modelos, busca, voz e definição das latências não mudaram.
    - **Durante a chamada:** "Sair" e o link do logotipo não aparecem mais, e a troca de tema fica no botão de configurações. A área da chamada ficou maior. Se ela não abre, a mensagem de erro traz um botão que volta à lista de sessões.
    - **No celular:** a chamada fica em cima e o painel embaixo; antes, o painel cobria parte da chamada. O cabeçalho mostra o estado do MoniBot sem o prefixo "MoniBot:" e corta o que não cabe, como em "Consultando o material". Com o celular deitado, os dois ficam lado a lado.
    - **Fora da chamada:** o cabeçalho da sala ganhou o link "Minhas monitorias", que leva à lista de sessões. No celular, ele é só uma seta, e o logotipo aparece sem o nome.
- [x] **Botão "Sair" (2026-12-26):** se o pedido falha, a página continua aberta e mostra um aviso. Antes, ela ia para a entrada na conta com a sessão ainda ativa. Quando dá certo, os dados guardados na aba são apagados, e a próxima conta começa do zero.
  - **Para a metodologia (2026-12-26):** o aluno só vê diferença quando a saída falha: aparece o aviso "Não foi possível sair. Sua conta continua aberta. Tente novamente.". Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Foco no questionário (2026-12-26):** depois de "Continuar" com perguntas sem resposta, o foco vai para o resumo dos erros uma vez por tentativa. Antes, enquanto faltasse outra resposta, cada resposta nova levava o foco e a rolagem de volta ao resumo.
  - **Para a metodologia (2026-12-26):** o defeito podia gravar uma resposta errada no SUS e no TAM. Pelo teclado, quem marcava a opção 1 com a barra de espaço para seguir com as setas até a 4 perdia o foco na primeira tecla, e ficava gravado 1. Só acontecia depois de uma tentativa de continuar com perguntas em branco. Com o mouse, a opção clicada era a gravada, mas a página voltava ao resumo a cada resposta. Avaliações anteriores a esta correção podem ter esse erro, e os dados gravados não permitem identificá-lo; a coleta ainda não tinha começado. As perguntas, a ordem, a escala, os rótulos, as etapas e as respostas obrigatórias são os mesmos. Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Círculo da opção com foco no questionário (2026-12-26):** no tema escuro, o círculo da opção com foco e ainda não marcada tinha borda preta sobre fundo escuro e quase não aparecia. A borda agora usa a cor do texto, que acompanha o tema.
  - **Para a metodologia (2026-12-26):** o aluno vê a diferença só no tema escuro, ao responder pelo teclado: o círculo da opção com foco aparece claro. No tema claro, a borda continua quase preta. As perguntas, a escala, os rótulos e as respostas gravadas são os mesmos. Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Tela de métricas (2026-12-26):** a escolha entre média, mediana (p50) e p95 fica na linha do título e começa na mediana; antes, começava na média. A latência por etapa aparece ao lado do SUS (com a média de referência, 68) e do TAM, que mostram sempre a média. Uma tabela traz a estatística escolhida por condição, e a completa fica em "Estatísticas completas", fechada por padrão.
  - A barra de exportação mostra quantas contas entraram nas chamadas, incluindo as de pesquisadores, além das sessões e dos turnos. Os cinco arquivos exportados são os mesmos.
  - Condição sem dados aparece como "—", e não como 0. O desvio padrão da latência também, quando há um só turno. Se a atualização automática falha, os dados continuam na tela, com um aviso e o horário deles.
  - Só a tela do pesquisador mudou: nada mudou para o aluno, nem nos dados gravados ou nos cálculos.
- [x] **Questionário (2026-12-26):** as perguntas não ficam mais dentro de uma caixa, cuja borda atravessava o enunciado. O espaço entre elas é menor, e as opções ocupam a largura toda do cartão. A tela de entrada foi comparada com a maquete e não precisou mudar. A mensagem de agradecimento do fim, que aparecia espremida em uma coluna estreita, ocupa a largura do cartão.
  - **Para a metodologia (2026-12-26):** o aluno vê a diferença só na aparência do questionário: sem caixas, com opções um pouco mais largas e com menos rolagem (a etapa do SUS ficou cerca de 9% mais baixa no computador e 5% no celular). Em uma pergunta sem resposta, aparecem só a barra vermelha à esquerda e a mensagem, e as opções não se deslocam mais para o lado. As perguntas, a ordem, a numeração, a escala, os rótulos, as etapas e as respostas obrigatórias são os mesmos. Como a aparência pode influenciar as respostas, sessões anteriores e posteriores devem ser separadas na análise, como já pede a nota da Etapa 7. Prompt, modelos, busca, voz e latências não mudaram.
- [x] **Dados extras no laboratório e nas fontes (2026-12-26):** entram os dados que as maquetes mostram e que a API não enviava. Nenhuma migração foi necessária.
  - **Turnos por sessão:** a tabela de sessões tem a coluna "Turnos", e o rodapé soma os das sessões filtradas. São só os turnos válidos, sem os descartados. A rota é só para pesquisadores.
  - **Exportação por sessão:** "Exportar", em cada linha, baixa os mesmos cinco arquivos de *Métricas*, só com os dados daquela sessão. As colunas não mudaram.
  - **Quantidade de avaliações:** o SUS e o TAM mostram de quantas avaliações vem cada média (n). Com uma só, o desvio padrão aparece como "—"; antes, aparecia como 0,0.
  - **Para a metodologia (2026-12-26):** nas sessões com RAG, cada fonte do painel da chamada mostra, abaixo do título, o tipo do material (como "Notas de aula") e a página, quando o trecho tem uma. Hoje nenhum trecho tem, porque só arquivos de texto são indexados. É mais informação na tela do aluno só com RAG: como nas outras notas da Etapa 7, sessões anteriores e posteriores devem ser separadas na análise. O texto enviado ao modelo é o mesmo, sem o tipo nem a página. Prompt, modelos, busca, voz e definição das latências não mudaram.
- [x] **Chamada no Railway com as telas novas (2026-12-26), no commit `a609563`:** repetição do teste em duas redes, com dados de teste, depois dos PRs 79 a 91. Segundo o pesquisador, tudo funcionou. Os registros do servidor mostram o MoniBot cerca de 4 minutos na chamada, sem erros do worker. As latências dessa chamada não foram medidas nem comparadas. Os serviços foram desligados depois.

### Etapa 8 — Ports & Adapters e Pipelines

Escopo decidido em 2026-12-28: portas só em volta do pipeline de inferência (STT, LLM, TTS, embeddings e busca). A chamada, o Matrix, a autenticação e o avatar ficam como estão. O monólito modular continua, sem serviço, contêiner ou gateway novo: o worker cria e executa os adaptadores de voz, e a API cuida de configuração, credenciais, permissões, busca e embeddings. No worker, valem as interfaces do LiveKit Agents. Modelos locais por padrão.

**Termos:** *porta* é o que o pipeline precisa de uma etapa; *adaptador* é o código que fala um protocolo; *conexão* é um endereço com a sua credencial; *modelo* é o que a conexão oferece; *pipeline* é a escolha de cada etapa; *versão* é uma pipeline publicada, que não muda mais.

**Ordem fixa das etapas:** detecção de voz → transcrição → montagem da pergunta → busca (só com RAG) → LLM → voz → reprodução. Um editor de grafo livre fica para depois.

- [x] **1. Extrair os modelos do worker**, sem mudar o comportamento. A configuração gravada e os clientes passam a sair do mesmo lugar. Feito em 2026-12-28: pedidos aos serviços e configuração gravada iguais aos de antes, com quatro chamadas de voz automáticas (RAG × avatar) e a recusa de um worker com outra voz.
- [x] **2. Contratos da configuração v2:** adaptadores, capacidades, validação e comparação completa. As sessões e versões gravadas continuam legíveis e iguais. Feito em 2026-12-28, só como contrato: nenhuma tela, rota ou chamada grava ou executa a v2 ainda.
- [x] **3. Conexões:** cadastro, teste, troca de credencial e desativação pela página, com a credencial cifrada e os endereços de destino restritos. As conexões das variáveis de ambiente continuam, só para leitura. Feito em 2026-12-28; nenhuma chamada usa uma conexão cadastrada antes do passo 4. Decisões:
  - **Credencial:** cifrada (AES-256-GCM) com `CONNECTIONS_KEYS`, que só a API tem. Pertence a um endereço: mudar o endereço pede a credencial de novo. Sem a chave, não há cadastro; perdida a chave, as credenciais são digitadas de novo.
  - **Entrega ao worker:** a API assina, a cada envio do MoniBot a uma sessão, uma autorização de 5 minutos. Com ela e o `AGENT_SECRET`, o worker recebe só as credenciais da pipeline daquela sessão. Nenhum dos dois basta sozinho.
  - **Endereços:** fora da instalação, só HTTPS público. Os internos precisam estar em `TRUSTED_ENDPOINTS`. A ligação é feita ao mesmo endereço IP que foi conferido.
  - **Limite:** o teste sai da API; o worker pode estar em outra rede. Um serviço que lista os modelos sem conferir a credencial aparece como "Responde", não "Funciona".
- [x] **4. Uma versão publicada por sessão:** rascunho, publicação, histórico e arquivamento; duas chamadas simultâneas com pipelines diferentes. Feito em 2026-12-28. Decisões:
  - **Antes de entrar na chamada**, o worker compara o que vai rodar com o que foi pedido e espera a API registrar. Se algo diferir, ele não entra.
  - **Parâmetros do LLM:** na v2, o pedido leva exatamente a temperatura e o esforço de raciocínio gravados. O plugin do LiveKit os mudava em silêncio para alguns modelos.
  - **Disponibilidade:** a Nova sessão confere os serviços da instalação na hora. Uma conexão cadastrada só bloqueia se estiver desativada ou sem credencial, porque o último teste pode ser antigo.
- [x] **5a. Página Pipelines** com dados reais, a partir do protótipo aprovado. Feito em 2026-12-28. Decisões:
  - **Teste de uma pipeline:** a API faz um pedido curto e fixo a cada serviço do rascunho, com os parâmetros exatos, sem dados de alunos nem do material. Nada é gravado, e o teste não é uma medida.
  - **Custo:** a tela diz quem pode cobrar, e só testa depois de confirmado. A resposta do LLM é interrompida no primeiro trecho.
  - **Limite do teste:** ele parte da API. O worker pode estar em outra rede e não é consultado.
- [x] **5b. Aviso na conversa enquanto o aluno fala e é transcrito:** "Ouvindo você…" e "Entendendo sua pergunta…", sem gravar nada. Feito em 2026-12-28. O aviso some se o MoniBot sair da chamada, e o leitor de tela não o repete enquanto o aluno fala.
- [ ] **6. Transcrição do aluno ao vivo**, com um primeiro adaptador (ElevenLabs Realtime). O Whisper continua. Antes: definir as medidas novas e registrá-las na metodologia.
  - [x] **6a. Medidas novas**, no banco, nos exports e no painel, separadas por modo. Feito em 2026-12-28.
  - [x] **6b. Palavras do aluno na conversa** enquanto ele fala. Feito em 2026-12-28. Só aparecem quando o serviço de transcrição as envia (6c); com o Whisper, nada muda. Um evento próprio (`student-speech`), que não é gravado.
  - [x] **6c. Adaptador do ElevenLabs Realtime.** Feito em 2026-12-28, testado com um serviço simulado e, no mesmo dia, em uma chamada do pesquisador com o ElevenLabs real: 3 turnos medidos, nenhum descartado, texto final de 0,80 a 0,82 s depois do fim da fala.

**Regras que valem para todos os passos**

- Texto provisório do aluno nunca inicia busca nem resposta, e não é gravado.
- Se um serviço falha, nenhum outro entra no lugar dele sem aviso.
- Quem lê a v2 entra em uso antes de alguém poder gravá-la.
- Trocar o modelo de embeddings exige reindexar o material; outra dimensão exige migração. Até haver escolha de índice, a pipeline só aceita o modelo do índice em uso.

## 5.1 Pendências do diagnóstico, fora da ordem aprovada

Ainda sem data. Antes de uma coleta valendo, o mínimo recomendado são os itens P0 da [seção 4](#4-problemas-encontrados), incluindo o R2 (turno único).

#### Fase 0 — Rede de segurança (P)

- [x] Criar o CI com typecheck, Biome, testes, checagem de migração pendente, build e `test:e2e` com Postgres (T1). O teste de voz continua local.
- [x] Mudar `LOG_LEVEL` para `info` no `.env.example` (S3).
- [x] Remover `Websrc.zip` e `voice-report.json` do Git e ignorar relatórios (T5).
- [x] Fixar as versões de Ollama e speaches (T2).

**Pronto quando:** um PR com erro de tipo, lint ou teste é barrado automaticamente.

#### Fase 1 — Integridade dos dados (M)

- [x] Gerar `turnId` no worker, enviá-lo nos eventos e na telemetria, e torná-lo único por sessão em `interaction_logs` e `discarded_turns`; reenvio não cria outra linha (D1, T4). Feito em 2026-12-23. Testado com a resposta da API presa por 12 s: o worker reenviou, e ficou uma linha. Os turnos anteriores ficam com `turn_id` nulo; no banco local, nenhum dos 68 estava repetido.
- [x] Guardar as respostas individuais do TAM, com valor nulo para as avaliações antigas (D2). Feito em 2026-12-23. A API também passou a exigir as 4 respostas de cada construto; antes, aceitava qualquer quantidade.
- [x] Criar `session_participants` (sessão, usuário, entrada) (D3). Feito em 2026-12-23. O sistema registra a conta de quem entra na chamada e a hora da primeira entrada; abrir a página não conta. O pesquisador vê os nomes em *Sessões*, e a exportação de participantes traz só o identificador da conta, o mesmo da exportação de avaliações.
  - As sessões anteriores ficam sem participantes. Com vários alunos na mesma sessão, falta registrar quem falou em cada turno.
- [x] Registrar turnos descartados com o motivo, separados dos turnos válidos (D4): tabela `discarded_turns`, contagem no painel e exportação própria.
- [x] Turnos perdidos quando o aluno fala por cima da resposta: o LiveKit avisa do turno novo antes de entregar a resposta interrompida, e o worker descartava os dois. Agora cada medição é ligada à resposta a que pertence. O motivo de qualquer outro descarte fica no banco e em `docker/data/external.log`.
- [x] Pergunta com pausas virava vários turnos. Achado na chamada do Railway de 2026-12-24 (2 de 4 turnos descartados) e corrigido no mesmo dia. O VAD corta a fala a cada meio segundo de silêncio, e o LiveKit fechava um turno por pedaço, apagando o horário de fim de fala dos que ainda esperavam transcrição. Agora o worker junta os pedaços: responde quando o aluno se cala e tudo está transcrito, e refaz a pergunta inteira se ele voltar a falar antes de a resposta começar. Medido localmente com a mesma pergunta em 3 pedaços:

  | Whisper | Antes | Depois |
  |---|---|---|
  | lento (3 s a mais por pedaço) | 1 válido com tempo errado, 2 descartados | 1 válido |
  | rápido | 3 descartados | 1 válido |

  - Com o Whisper lento, o turno válido de antes gravou 5,2 s de espera; a espera real foi de uns 9,8 s.
  - **Para a metodologia:** a busca usava só o último pedaço da pergunta, o que prejudicava só a condição com RAG. `sttLatencyMs` soma todos os pedaços, inclusive os transcritos enquanto o aluno ainda falava, e pode passar do total.
  - Status novo na chamada, igual com e sem RAG: "Entendendo", quando o aluno parou de falar e ainda falta transcrever (só depois de 300 ms, para não piscar). Antes, a tela continuava em "Ouvindo". Ele depende do que falta transcrever, não do Whisper: com um modelo em tempo real quase não aparece. Também corrigido: um ruído deixava a tela em "Ouvindo", e uma resposta interrompida mostrava "Aguardando" durante a pergunta seguinte.
  - Limite: os pedaços são transcritos em fila, então no Railway uma pergunta com muitas pausas ainda demora.
  - Conferido no Railway em 2026-12-24, depois do `deploy`, em uma chamada com RAG e avatar: 3 trechos de fala viraram 2 turnos válidos, sem descarte. Os dois trechos ditos por cima da resposta viraram uma só pergunta. Cada transcrição levou de 9 a 11 s (de 3,1 a 4,3 vezes a fala), e a resposta começou uns 15 s depois de o aluno se calar.
- [x] Resposta que volta a tocar depois de o aluno falar por cima. O LiveKit pausa a resposta quando o aluno fala e, se em 2 s não chega um texto, supõe que foi ruído e retoma. Com a transcrição lenta, o texto chega depois disso: na chamada do Railway de 2026-12-24, o MoniBot voltou a falar duas vezes por cima da pergunta, uma delas por uns 10 s. Corrigido no mesmo dia: a resposta fica pausada enquanto falta transcrever. Se era uma pergunta, ela é cancelada; se era ruído, volta a tocar.
  - Conferido localmente pelo áudio que chega ao aluno, com a transcrição atrasada em 3,5 s: silêncio até a resposta da pergunta nova e, com ruído, retomada quando a transcrição termina.
  - **Para a metodologia:** antes, `agentResponse` de uma resposta interrompida incluía o que tocou por cima do aluno nesse tempo.
  - Limite: com a transcrição lenta, um ruído deixa o MoniBot calado até ela terminar, e a tela mostra "Entendendo".
  - Chamada no Railway em 2026-12-24, depois do `deploy`, com RAG e avatar: 4 falas, 4 turnos válidos, sem descarte. Uma pergunta por cima da resposta a interrompeu, e a nova resposta começou uns 3,5 s depois. A transcrição chegou em menos de 2 s, então a pausa prolongada não foi exercitada lá. O pesquisador tossiu algumas vezes, e nenhum trecho a mais de fala foi detectado.
- [x] Separar `callClient` no painel e nas agregações (D5): **não será feito**, por decisão do pesquisador em 2026-12-23. Todas as sessões existentes são testes e serão apagadas antes da coleta, que usará um só fluxo de chamada.
- [x] Resposta que termina depois de o aluno sair: o MoniBot falava até o fim e o turno contava como ouvido por inteiro. Decidido e feito em 2026-12-23: ele para de falar na saída, e só a parte tocada é gravada. A coluna `answer_ending` diz se a resposta foi ouvida inteira, interrompida pelo aluno ou cortada pela saída; fica nula nos turnos anteriores, porque não dá para saber. Quem sai antes de a resposta começar tem o turno descartado, com o motivo `student_left`. **Para a metodologia:** os turnos de antes e de depois dessa data diferem no que `agentResponse` contém quando o aluno saiu.
  - Limites: se a rede do aluno cai de vez, o LiveKit só percebe depois de uns 20 s, e o que tocou nesse tempo entra no registro. Uma reconexão completa do navegador pode ser avisada como saída, e então a resposta é cortada; o aluno pode perguntar de novo.
- [x] Verificar duplicatas existentes e criar a restrição única `(session_id, user_id)` em avaliações (D6). Feito em 2026-12-23; não havia duplicatas no banco local. Se um banco tiver, a migração falha sem apagar nada, e é preciso decidir qual avaliação fica.
- [x] Exigir a nota do avatar quando `avatarEnabled`, no formulário e na API (D7). Feito em 2026-12-23.
- [x] O formulário era enviado ao clicar em "Continuar" na última etapa de notas, e a de comentários nunca aparecia. Corrigido em 2026-12-23. **Para a metodologia:** nas avaliações anteriores, comentário vazio não quer dizer que o aluno não tinha o que dizer.
- [ ] Apagar as sessões de teste, com seus turnos e avaliações, antes da coleta. É o pesquisador quem apaga.
- [x] Gravar na sessão a configuração de inferência usada (D8). Feito em 2026-12-23: o worker grava ao entrar, em `inference_config`, e ela não muda mais. Sai nas três exportações.
- [x] Documentar a definição exata de cada latência (D9). Feito em 2026-12-23, no README. `ttsLatencyMs` é a síntese completa da primeira frase, porque o plugin de voz só entrega o áudio depois de receber a frase inteira.
- [x] Playground com a mesma temperatura da chamada também no Ollama (D10). Feito em 2026-12-23. Ele continua usando o modelo padrão, que é o das sessões novas.
- [x] Medir a geração antecipada de respostas, ligada por padrão no LiveKit Agents. **Medida e desligada em 2026-12-23.** Quatro chamadas locais, com 7 perguntas cada, e um modelo de linguagem simulado, de tempo fixo. As medianas são de 6 perguntas, sem a primeira, e não incluem a transcrição:

  | Condição | Geração antecipada | Pedidos ao modelo | Tempo total sem o STT |
  |---|---|---|---|
  | Sem RAG | ligada | 7 | 1.366 ms |
  | Sem RAG | desligada | 7 | 1.340 ms |
  | Com RAG | ligada | 14 (7 descartados) | 1.396 ms |
  | Com RAG | desligada | 7 | 1.393 ms |

  - Não havia vantagem sem RAG: a transcrição só chega depois dos 550 ms de silêncio do VAD, quando o turno já pode ser confirmado, e o pedido sai no mesmo instante. Com RAG, ela só dobrava os pedidos.
  - Fica desligada também para o futuro: com transcrição em tempo real, a condição sem RAG poderia ganhar até uns 0,5 s (estimativa) que não vêm do RAG.
  - Não medido: o efeito do pedido descartado no Ollama.

**Pronto quando:** reenviar o mesmo turno mantém uma única linha; as exportações trazem os campos novos; os dados antigos continuam iguais.

#### Fase 2 — Acesso e ciclo de vida da sessão na API (G)

- [x] Criar um contrato de sessão para o aluno, sem condições experimentais (S2). Feito em 2026-12-23. O aluno recebe só título, status e tipo de chamada; RAG, avatar e modelo vão só para o pesquisador e o worker. O questionário informa à parte se há avatar para avaliar, o que o aluno já viu na chamada.
  - **Decidido em 2026-12-23:** a chamada fica como está. Com RAG, o aluno continua vendo "Consultando o material", a cor do avatar durante a busca e as fontes. Motivos do pesquisador: ajuda no debug, mostra que o MoniBot não travou, e a maioria dos alunos não sabe o que é RAG.
  - **Para a metodologia:** a comparação é entre "LLM com RAG e fontes visíveis" e "LLM isolado". Não dá para separar o efeito da resposta do efeito do painel, e quem fizer as duas condições pode notar a diferença. Mudar isso só antes da coleta.
- [x] Concentrar em um único serviço as transições `scheduled → active → ended`, a adoção da sala e o despacho do agente (A1). Feito em 2026-12-25, na etapa 6.
- [x] Substituir o prefixo `monibot-` por estado explícito no banco (A2). Feito em 2026-12-25, na etapa 6.
- [ ] Compensar a criação que falha e permitir repetir o fechamento da sala (A3).
- [ ] Separar a chave de cifragem de `AGENT_SECRET`, com plano para sessões abertas (S4).
- [ ] Migrar a suíte e2e para `/api/matrix` e remover o webhook duplicado (T3).
- [ ] Centralizar as constantes e os utilitários Matrix (A7).

**Pronto quando:** as rotas só validam, autorizam e respondem; só o serviço de sessões grava em `tutoring_sessions`; o e2e cobre um aluno sem acesso recebendo 403.

#### Fase 3 — Worker (M)

- [ ] Dividir o `entry` em módulos: fábrica da sessão de voz, ligação de eventos, recursos da sala (avatar, presença) e encerramento (A4).
- [ ] Reunir os parâmetros de inferência em um só lugar, compartilhado com o playground (D8, D10).
- [ ] Testar a sequência de eventos de um turno, incluindo interrupção e falha de RAG.

**Pronto quando:** `main.ts` apenas monta as peças e `test:voice-e2e` passa nos dois tipos de chamada, sem mudança relevante de latência.

#### Fase 4 — Frontend (M)

- [x] Uma só sala e um só ouvinte de eventos (A5, A6), na etapa 5.
- [ ] Criar `src/env.ts` (A8) e remover o estado sem uso (T4).

**Pronto quando:** a sala tem tela coerente, verificada no navegador.

#### Fase 5 — Documentação (P)

- [ ] Reescrever `ARCHITECTURE.md` com o estado atual e dividir o README em guia rápido, operação e metodologia.
- [x] Limpar o `CLAUDE.md` (T6).
- [ ] Retirar as senhas do README (S5).

**Dependências:** 0 → 1 → 2. As fases 3 e 4 podem ocorrer em paralelo depois da 2. Se a coleta estiver próxima, as fases 0 e 1 mais o item S2 são o mínimo recomendado antes dela.

## 5.2 Pontos de interesse para a refatoração

Comportamentos do pipeline de voz a considerar nas etapas 6 e 8. Nada foi decidido ainda.

**Quem o MoniBot ouve.** O LiveKit Agents (1.9.3) liga a sessão de voz a um único participante: o primeiro que está na sala ou entra nela, sem contar o agente. Depois fica preso a essa identidade; se ela sair, ele espera que volte e não ouve mais ninguém. Com um aluno por sessão isso funciona, mas outra pessoa que entre antes faz o MoniBot ouvir a pessoa errada, e uma sessão com vários alunos não é atendida.

- [ ] Fixar a identidade do aluno da sessão (`participantIdentity` nas opções de entrada), em vez de depender da ordem de chegada. No `matrix_2_0` ela muda a cada entrada: a ligação terá de ser com a conta Matrix do aluno e refeita a cada volta. Desde 2026-12-25 (PR 50), o MoniBot segue quem entrou por último, e não mais o primeiro; falta ligar isso à conta do aluno.
- [x] Decidir se haverá sessões com vários alunos: sim, depois da refatoração (decisão 4 da seção 6).
- [ ] Definir como ouvir cada aluno e registrar quem falou em cada turno (D3).

**Transcrição só depois da fala.** Cada trecho cortado pelo VAD vai inteiro para o Whisper, em `/v1/audio/transcriptions`, quando o aluno para de falar. O modo em tempo real do plugin está desligado porque não funcionou com o speaches, embora a versão usada exponha `/v1/realtime`. Toda a transcrição entra no tempo de resposta.

- [ ] Testar de novo o modo em tempo real do speaches com o plugin.
- [ ] Comparar STTs com transcrição em tempo real em português, locais primeiro; na nuvem, só com o termo de consentimento e a aprovação ética.
- [ ] Muda o `sttLatencyMs` e o tempo total: decidir antes da coleta e registrar na metodologia.

**Element Call na geração anterior.** As versões fixadas (em 2026-12-20: Element Call v0.28.0, Synapse 1.163 no local e 1.165 no servidor, `lk-jwt-service` anterior à 0.10) seguiam o fluxo antigo do MatrixRTC. A migração terminou em 2026-12-22; a tabela mostra a situação de antes. A documentação atual, lida em 2026-12-20 na branch `main` dos dois projetos, descreve outro:

| Ponto | Documentação atual | MoniBot antes da migração |
|---|---|---|
| Pacote em modo widget | *Embedded Package*, dentro de um app de mensagens | *Full Package*, hospedado pela nossa página |
| Descoberta do LiveKit | `GET /_matrix/client/v1/rtc/transports` (`matrix_rtc.transports` no Synapse) | `.well-known` com `rtc_foci` e `livekit_service_url` no `config.json`, que a documentação reserva para desenvolvimento |
| Token do LiveKit | Pedido ao Synapse (`/rtc/livekit/get_token`), com o `lk-jwt-service` como application service que confere a participação na sala | `/sfu/get` direto, com um token OpenID conferido pela federação (por isso o `synapse-tls` na 8448) e `LIVEKIT_FULL_ACCESS_HOMESERVERS`, hoje descontinuado. Desde 2026-12-21 o `lk-jwt-service` já é application service e confere a participação na sala |
| Saída da chamada | Saída agendada delegada ao `lk-jwt-service`, acionada pelo webhook do LiveKit | O Element Call agenda e renova pelo widget |
| Presença | `call.member`, migrando para sticky events (MSC4354) | `call.member` em `compatibility`; sticky events recusados. Desde 2026-12-25, sticky events em `matrix_2_0` |
| Criptografia | Chaves por participante no modo embutido | Chaves por participante desde 2026-12-26; antes, senha compartilhada |
| Agente | Não previsto | Próprio: a API chama o agente, que entra na sala com um cliente Matrix e publica a própria presença |

Funciona enquanto as versões ficarem fixadas. A presença do agente e a troca de chaves do lado dele continuam nossas em qualquer versão ([etapa 6.2](#etapas-61-e-62--migração-para-o-matrix_2_0)).

Avaliação feita em 2026-12-20 com as notas das versões publicadas (Synapse 1.167.1, Element Call 0.30.2, `lk-jwt-service` 0.11.0):

- **O que obriga a migrar:** o `lk-jwt-service` 0.11 só roda como application service e removeu o `LIVEKIT_FULL_ACCESS_HOMESERVERS`. O Synapse sozinho não obriga: o 1.167 serve os endpoints novos só quando nenhum application service os atende, e o `/sfu/get` direto continua com o `lk-jwt-service` 0.10. Desde 2026-12-21 usamos a 0.10.1 nos três ambientes, com o fluxo atual. Ela corrige uma falha de segurança (RUSTSEC-2026-0650), e a 0.10 passa a negar por padrão que o participante altere os próprios metadados.
- **O que quebrava no nosso código, resolvido em 2026-12-21:** a API aceita os dois fluxos ([`matrix-rtc.ts`](../apps/api/src/lib/matrix-rtc.ts), [`sessions.ts`](../packages/types/src/sessions.ts)). No fluxo novo o foco traz `url` no lugar de `livekit_service_url`, e a identidade no LiveKit passa a ser um hash do `membershipID`: a API procura o aluno pelas duas formas, e o agente entra com a que o foco do aluno pede. O `livekit_alias` deixou de ser usado: desde a 0.28.1 o Element Call o preenche com o ID da sala Matrix, que não é o nome da sala do LiveKit.
- **Sticky events não são obrigatórios:** o modo `compatibility`, padrão na 0.30.2, mantém o `call.member`. No `matrix_2_0` a identidade do aluno muda a cada entrada, e o agente ficaria surdo na volta. O `widget-driver` continua a recusá-los (situação de 2026-12-20; mudou em 2026-12-25, abaixo).
  - **Decisão de 2026-12-25:** migrar para o `matrix_2_0` mesmo assim, depois da etapa 6 e antes da etapa 7 ([etapas 6.1 e 6.2](#etapas-61-e-62--migração-para-o-matrix_2_0)). O `widget-driver` passará a aceitar sticky events, e o MoniBot, a acompanhar a identidade nova do aluno.
  - **Conferido em 2026-12-25**, em um ambiente descartável e sem o Element Call: em sala sem criptografia, o application service recebe legíveis as entradas e saídas em `m.rtc.member`; em sala criptografada, recebe só `m.room.encrypted`.
  - **Feito em 2026-12-25:** o `widget-driver` aceita sticky events (PR 51), o MoniBot acompanha a identidade nova (PR 50), e o modo configurado é o `matrix_2_0` (PR 54).
  - **Testado em 2026-12-25:** chamada de voz real no `matrix_2_0`, com o MoniBot, local e no Railway.
- **O que não muda:** o token do agente é gerado pela própria API, não pelo `lk-jwt-service`; o worker, o pipeline de voz e a telemetria não dependem desse fluxo.
- **Webhook do LiveKit:** no fluxo novo, a saída da chamada fica com o `lk-jwt-service`, acionada por webhook do LiveKit. No Railway o `lk-jwt-service` está na internet e o webhook do LiveKit Cloud chega. O risco volta na ida para o laboratório, onde o servidor só é acessível pela VPN.
- **Situação (2026-12-22):** migração concluída, em sete PRs pequenos (20 a 26), antes da coleta, para que ela use um só fluxo. O primeiro passo, o `lk-jwt-service` 0.10.1, veio com a consulta periódica ao LiveKit (`LIVEKIT_SANITY_CHECK_INTERVAL_SECONDS=30`). O Element Call delega a saída com atraso de 1 h, e sem webhook quem fechava a aba continuava na chamada. No teste local de 2026-12-21 a saída veio 26 s depois; na imagem anterior, o aluno ainda estava na chamada após 80 s.
- **Por que o application service vem antes do Synapse novo:** a partir do 1.164, o Synapse só aceita renovar ou enviar uma saída agendada de quem a criou ou de um application service que age por ele. Testado em 2026-12-21: sem autenticação, o 1.163.0 responde 200 e o 1.167.1, 401. Com o `lk-jwt-service` avulso, subir o Synapse deixaria na chamada quem fecha a aba.
- **Application service (2026-12-21):** o `lk-jwt-service` só dá token do LiveKit a quem está na sala Matrix, pelo pedido direto e pelo Synapse; antes, bastava ter conta no servidor. Ele só pode agir em nome das contas `@aluno-…`. Teste local: `test:e2e` com 45 de 45, `test:voice-e2e` completo com RAG e avatar, e a saída de quem fechou a aba em 27 s. Aplicado no Railway em 2026-12-22.
- **Synapse 1.167.1 e `lk-jwt-service` 0.11.0 (2026-12-21):** o Synapse já anuncia o LiveKit em `matrix_rtc.transports`, mas as chamadas seguem no fluxo atual: a 0.11 ainda atende o `/sfu/get`. O webhook do LiveKit passa a avisar as saídas, e a consulta de 30 s fica de reserva. Teste local: `test:e2e` com 45 de 45, `test:voice-e2e` completo com RAG e avatar, e a saída de quem fechou a aba em 20 s, avisada pelo webhook. Voltar ao 1.163.0 funciona: ele iniciou com uma cópia do banco já atualizado e respondeu com as salas. Aplicado no Railway em 2026-12-22, com o webhook cadastrado no LiveKit Cloud.
- **Element Call 0.30.2 e `matrix-js-sdk` 45.4.0 (2026-12-22):** corrigem falhas críticas da biblioteca de criptografia (GHSA-f7mj-mq4w-h54w e outras). O Element Call já prefere os endpoints do Synapse, mas só quando recebe um transporte com `url`: enquanto o `widget-driver` responder com a lista vazia, ele segue no fluxo atual. Testado no Chrome, pelo site: entrada, MoniBot visível, aba fechada, volta e desligar. Os avisos no console são os mesmos da 0.28.0 (sticky events e mensagens cifradas entre dispositivos, que o widget recusa). Aplicado no Railway em 2026-12-22 com os dois passos anteriores e conferido em uma chamada: as saídas chegaram pelo webhook.
- **Virada (2026-12-22):** o `widget-driver` pede ao Synapse o endereço do LiveKit, o token e a entrega da saída agendada. O navegador não fala mais com o `lk-jwt-service`, e o foco publicado traz só `url`. Teste local no Chrome: entrada, aba fechada (saída em 1 s), volta e desligar, sem nenhum `/sfu/get`; `test:e2e` com 45 de 45 e `test:voice-e2e`, já no fluxo novo, com RAG e avatar e sem os dois. As sessões do fluxo anterior ficam separadas na análise. No Railway, em 2026-12-22, uma chamada com três entradas passou inteira pelo Synapse, com três perguntas respondidas.
- **Limpeza (2026-12-22):** saíram o `livekit_service_url`, o `rtc_foci`, o `synapse-tls`, o pedido de token OpenID, o endereço `rtc.` do ambiente externo e, na API, o formato antigo de foco e de identidade. Se o Synapse não informar o endereço do LiveKit, o Element Call mostra um erro (`MISSING_MATRIX_RTC_TRANSPORT`) em vez de usar outro caminho. Mesmos testes locais da virada, mais essa falha simulada. No Railway, `deploy` antes do `apply`: as imagens anteriores não iniciam sem o `RTC_DOMAIN`, que o `apply` remove. Aplicada no Railway no mesmo dia e conferida em uma chamada: entrar, fechar a aba, voltar e desligar, com quatro perguntas respondidas e nenhum pedido pelo caminho antigo.

- [x] Ler a documentação da versão para a qual atualizar: a `main` pode estar à frente da última versão publicada.
- [x] Planejar a migração com a etapa 7: `matrix_rtc.transports`, `lk-jwt-service` como application service (MSC4502 e MSC4512), webhook do LiveKit para ele.
- [x] `lk-jwt-service` 0.10.1 e consulta periódica ao LiveKit.
- [x] API aceita os dois fluxos.
- [x] `lk-jwt-service` 0.10.1 como application service, ainda no Synapse 1.163.0 e no fluxo atual.
- [x] Synapse 1.167.1 e `lk-jwt-service` 0.11.0, com `matrix_rtc.transports` e webhook, ainda no fluxo atual.
- [x] Element Call 0.30.2 e `matrix-js-sdk` 45.4.0, ainda no fluxo atual.
- [x] Virada: o `widget-driver` pede transporte, token e saída ao Synapse.
- [x] Limpeza do fluxo antigo.
- [ ] Avaliar o *Embedded Package* no lugar do *Full Package*.
- [ ] Repetir `test:voice-e2e` e o teste externo depois de cada atualização.

## 5.3 Próximos passos até a coleta

> Ordem proposta em 2026-12-22. As etapas 6, 7 e 8 só começam quando o pesquisador disser. A etapa 6 foi feita em 2026-12-25.

| # | Passo | Depende de |
|---|---|---|
| 1 | Railway: backup do Postgres, com teste de restauração. Adiado: fazer antes do passo 9 | Serviços ligados |
| 2 | Teste em duas redes, que fecha a etapa 3 (feito em 2026-12-24) | Outra pessoa, em outra rede |
| 3 | Levar a `refactor` para a `main` (feito em 2026-12-24, PR 39). A `main` é a base dos próximos PRs | Passo 2 |
| 4 | Dados, um PR por tema: turno único (D1, feito); resposta que termina depois da saída (feito); questionário (D2, D6, D7, feito); configuração por sessão (D8 a D10, feito; D5 dispensado) | Só a máquina local |
| 5 | Acesso: quem participou (D3, feito) e condição escondida do aluno (S2, feito) | — |
| 6 | Medir a geração antecipada (feito: desligada) e escolher os modelos da coleta | Passo 4 |
| 7 | Nesta ordem: etapa 6 (feita em 2026-12-25), `matrix_2_0` com a senha compartilhada (modo trocado em 2026-12-25; chamadas de voz feitas, local e no Railway; latência medida), chaves por participante (em uso nas sessões novas desde 2026-12-26, local e no Railway; latência medida) e etapa 7, com a avaliação do *Embedded Package* (feita em 2026-12-26). Teste externo repetido no Railway no mesmo dia | Passos 2 e 5 |
| 8 | Pôr na base de conhecimento o material real da disciplina e conferir, em uma chamada, respostas com fontes | Material da disciplina |
| 9 | Congelar o que afeta resposta ou latência, e também o modo do Element Call, e começar a coleta | Decisões 1, 2, 7 e 8 |

As decisões 1 e 8 dependem de outras pessoas (comitê de ética, laboratório) e podem andar em paralelo.

### Funcionalidades, depois da refatoração

Decididas em 2026-12-22. A página de pipelines entrou na etapa 8 em 2026-12-28; a outra só começa depois dela. Falta definir se vêm antes ou depois da coleta: as duas podem mudar o que é medido.

- **Vários alunos na mesma sessão.** A sala do MoniBot passa a comportar mais de um aluno. Hoje ele ouve só o primeiro que entra ([seção 5.2](#52-pontos-de-interesse-para-a-refatoração)): será preciso ouvir cada um e registrar quem falou em cada turno. Por isso, o registro de participantes (D3) já deve aceitar vários alunos por sessão.
- **Página de montagem do pipeline.** Editar o pipeline e os protocolos, ver onde cada parte roda e as métricas associadas (as métricas, feitas em 2026-12-29). Faz parte da [etapa 8](#etapa-8--ports--adapters-e-pipelines), a partir da proposta de interface de 2026-12-27 ([seção 8](#8-registro-de-decisões)).

## 6. Decisões em aberto

| # | Decisão | Recomendação |
|---|---|---|
| 1 | Quando começa a próxima coleta? | Concluir o mínimo acima antes; durante a coleta, congelar tudo que afete resposta ou latência |
| 2 | O que fazer com os dados `livekit_web`? | Tratá-los como piloto, analisados à parte |
| 3 | O modo LiveKit direto continua? | **Decidido:** sai na etapa 5 |
| 4 | Cada sessão tem um ou vários alunos? | **Decidido:** vários, como funcionalidade depois da refatoração ([seção 5.3](#53-próximos-passos-até-a-coleta)). Até lá, um por sessão |
| 6 | Vincular chamadas externas ainda é necessário? | **Decidido:** sai na etapa 5 |
| 7 | Reduzir a latência do LLM (modelo menor, histórico ou resposta limitados)? | Decidir antes da coleta e fora da refatoração: muda o que está sendo medido |
| 8 | Onde roda a coleta: Railway ou laboratório? | Decidir com o comitê de ética, porque o Railway guarda os dados nos EUA. Até lá, o Railway recebe só dados de teste. A coleta inteira usa um só ambiente, porque o processador e a rede mudam as latências |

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
| 2026-12-17 | R1. Remover o vínculo com chamadas externas do Element Call | Adiado; depois incluído na etapa 5 |
| 2026-12-17 | R2. Identificador único por turno (D1) | Adiado; feito em 2026-12-23 |
| 2026-12-17 | R3. Ciclo de vida da sessão em um só serviço (A1) | Adiado; feito em 2026-12-25, na etapa 6, menos a recuperação de operações parciais (A3) |
| 2026-12-17 | Ports & Adapters, fluxo único com Matrix e chamada mais integrada | Aprovado (etapas 5 a 8) |
| 2026-12-17 | Element Call | Continua no pacote completo, como widget e com a barra dele; descartados o componente React experimental e a abertura em outra aba |
| 2026-12-17 | Redução dos scripts | Aprovado (etapa 4) |
| 2026-12-17 | Teste externo antecipado, com Synapse próprio e LiveKit Cloud | Aprovado (etapa 3); o LiveKit local continua para desenvolvimento |
| 2026-12-19 | Teste externo com Synapse novo em domínio próprio, no servidor do laboratório, via túnel da Cloudflare | Aprovado; o Synapse existente do laboratório não é alterado |
| 2026-12-19 | Teste externo só pela VPN, com HTTPS no servidor e Synapse em `matrix.` | Aprovado; substitui o túnel da Cloudflare |
| 2026-12-20 | Modelo de linguagem na nuvem (OpenRouter) durante os testes | Aprovado; o Ollama continua como padrão e faz os embeddings |
| 2026-12-20 | Whisper e Piper na placa de vídeo, como opção | Aprovado; sem placa, tudo continua no processador |
| 2026-12-20 | Turnos descartados gravados no banco, com o motivo (D4) | Aprovado; `interaction_logs` não muda |
| 2026-12-21 | Teste externo no Railway, com todos os serviços na nuvem | Decidido pelo pesquisador; o servidor do laboratório fica para depois |
| 2026-12-21 | Domínio próprio só no site e cadastro por convite no Railway | Aprovado |
| 2026-12-21 | Whisper do Railway com `int8` e 8 threads | Aprovado; vale só para os testes |
| 2026-12-21 | Migrar para o fluxo atual do MatrixRTC antes da coleta | Aprovado; concluído em 2026-12-22 (PRs 20 a 26). As sessões de antes ficam separadas na análise |
| 2026-12-21 | Backup do Postgres e teste em duas redes depois dessa migração | Decidido pelo pesquisador |
| 2026-12-22 | Vários alunos na mesma sessão e página de montagem do pipeline | Decidido pelo pesquisador; funcionalidades para depois da refatoração |
| 2026-12-23 | Apagar as sessões de teste antes da coleta, em vez de separá-las no painel (D5) | Decidido pelo pesquisador |
| 2026-12-23 | Geração antecipada de respostas desligada | Aprovado, depois da medição |
| 2026-12-24 | Juntar em um só turno a pergunta feita com pausas | Aprovado, depois de reproduzir o problema |
| 2026-12-24 | Status "Entendendo" na chamada, sem depender do modelo de transcrição | Aprovado |
| 2026-12-24 | Resposta pausada enquanto a fala do aluno por cima dela é transcrita | Aprovado |
| 2026-12-24 | Backup do Postgres do Railway adiado para antes da coleta | Decidido pelo pesquisador |
| 2026-12-24 | TTS próprio, para que uma resposta cortada não feche a sessão de voz | Aprovado, depois de reproduzir o problema |
| 2026-12-25 | Começar a etapa 6 e, depois dela, migrar o Element Call para o `matrix_2_0` | Aprovado, em duas partes: primeiro o modo, com a senha compartilhada; depois, uma chave por participante. As duas vêm antes da etapa 7, e o modo nunca muda durante a coleta |
| 2026-12-25 | Uma chave por participante (6.2), em cinco ondas | Aprovado, depois da prova. A troca só vem depois de medir a latência |
| 2026-12-25 | Sessões ainda abertas de antes da troca para chaves por participante | Decidido pelo pesquisador: não aceitam novas entradas (409 e aviso para criar outra); os dados ficam e podem ser exportados |
| 2026-12-26 | Troca para uma chave por participante (onda 3 da 6.2) | Feita nas sessões novas, antes da coleta. As sessões de antes ficam separadas na análise por `callRoomEncrypted` |
| 2026-12-26 | Modelo na nuvem: `meta-llama/llama-3.1-8b-instruct` no lugar do `nvidia/nemotron-3.5-super-vl:free` | Decidido pelo pesquisador, para os testes; o modelo da coleta continua em aberto |
| 2026-12-27 | Piloto de interface após o PR #100 | Falas e fontes passam a ter entrada breve, com opção de voltar à última mensagem sem perder a posição de leitura. Mesmo comportamento nas quatro condições. O seletor de estatística muda apenas no painel do pesquisador. Teste visual com dados simulados, sem implantação na coleta. |
| 2026-12-27 | Movimento da interface, fase 1: painel do pesquisador | Aprovado pelo pesquisador, depois da avaliação visual. O aluno vê uma diferença pequena, igual nas quatro condições: a seleção de microfone e as configurações da chamada abrem em 110 ms e fecham em 100 ms, com uma escala mais discreta (98%, antes 95%) e sem deslizar. Prompt, modelos, busca, voz e latências não mudaram. Conferido com dados simulados, sem implantação na coleta. |
| 2026-12-27 | Movimento da interface, fase 2: base de conhecimento e métricas | Apresentada ao pesquisador, que pediu a correção da lista de categorias, já feita, e seguiu para a etapa seguinte em 2026-12-28. Só muda o painel do pesquisador; o aluno não vê diferença. No playground, o resultado anterior fica esmaecido enquanto o novo é gerado; antes, ele sumia. Prompt, modelos, busca, voz e latências não mudaram. |
| 2026-12-27 | Pipeline registrada em cada sessão | Aprovado com o desenho de "Nova sessão". A sessão guarda uma cópia da pipeline com que foi criada: LLM, embeddings, busca, transcrição e voz. A API recusa uma pipeline indisponível antes de criar a sala, e o worker não entra em uma sessão cuja configuração ele não tem; antes, ele entrava e só registrava o erro. Prompt, modelos, busca e latências não mudaram. As sessões anteriores ficam sem pipeline registrada. Conferido com a API, o Postgres e o Synapse locais; chamada de voz completa feita em 2026-12-28 (abaixo). |
| 2026-12-27 | Diálogo "Nova sessão" | Aprovado pelo pesquisador a partir de um protótipo. A condição passa a ser uma escolha só, entre quatro, sem nada marcado no início; antes eram duas chaves já posicionadas. O aluno não vê diferença. Implementação aprovada pelo pesquisador em 2026-12-28. |
| 2026-12-27 | Página Pipelines | Proposta de interface, com dados de demonstração e sem gravação, fora do build de produção. Desenho aprovado pelo pesquisador em 2026-12-28. O editor continua previsto para depois da etapa 8 ([seção 5.3](#53-próximos-passos-até-a-coleta)). |
| 2026-12-28 | Movimento da interface, fase 3: telas do aluno | Aprovado pelo pesquisador, que pediu a fase 4 depois da revisão visual. O aluno vê diferenças, iguais nas quatro condições: o medidor do microfone sobe rápido e desce mais devagar, com leitura de cerca de 21 ms de áudio por quadro (antes, cerca de 5 ms a cada 55 ms); cada estado do MoniBot tem um indicador próprio em movimento, com os mesmos rótulos, ícones e cores; o conteúdo do painel entra em 200 ms quando o aluno o abre; o botão principal responde ao toque; e o selo "Em andamento" deixa de pulsar. O indicador vem do estado, não do volume da voz. O aviso "Consultando o material" continua a aparecer só com RAG, como já decidido. Prompt, modelos, busca, voz e latências não mudaram. Conferido com o Element Call, o LiveKit e o Synapse locais: a chamada continua conectada ao abrir e fechar o painel, e a entrada, o cabeçalho e o painel são idênticos nas quatro condições. A presença e os estados do MoniBot foram simulados; chamada de voz completa feita em 2026-12-28 (abaixo). |
| 2026-12-28 | Movimento da interface, fase 4: avaliação | Aprovado pelo pesquisador, depois da avaliação visual. Perguntas, ordem, respostas, validação e pontuação não mudaram, e a página não avança sozinha. Os cinco pontos da escala mudam de cor no lugar, em 100 ms, todos do mesmo jeito. **Correção que importa para os dados:** no computador, marcar 1 ou 5 aumentava a linha em 2 px, e marcar 2, 3 ou 4 não; agora nenhuma opção move a página. A nova etapa abre no topo, sem rolagem, e o título recebe o foco. Dois cliques em "Enviar avaliação" enviam uma vez só; antes, o segundo pedido também saía, e a restrição do banco o recusava. Conferido com dados simulados, com e sem a etapa do avatar. |
| 2026-12-28 | Toque duplo na avaliação | **Correção que importa para os dados:** no celular, um toque duplo em "Continuar" marcava, na etapa seguinte, uma resposta que o aluno não escolheu. Medido em 375 px, com toques a 90, 200 e 350 ms: 16 de 18 trocas de etapa na `main` e 18 de 18 com a fase 4; em 1440 px, nenhuma. A correção do PR #99 tinha saído com a reversão no PR #100. Agora, um toque a até 0,5 s da troca de etapa e a até 40 px do anterior é ignorado: nenhum caso em 36. Tocar em outro lugar e usar o teclado continuam valendo na hora. Avaliações já respondidas no celular podem ter sido afetadas. Conferido com dados simulados. |
| 2026-12-28 | Chamada de voz completa com as telas novas e a pipeline registrada | Feita por uma pessoa, na instalação local, com RAG e avatar e o LLM `nvidia/nemotron-3.5-super-vl:free`. Foram 9 turnos válidos e nenhum descartado, com espera total de 2,3 a 3,4 s. Em 5 deles a resposta foi interrompida de propósito, e a parte ouvida foi gravada. Ao voltar à sala, o MoniBot entrou de novo. **Nenhum turno teve fontes:** a base local só tem um arquivo de código Java, e perguntas gerais de programação chegam a 0,23 de similaridade, abaixo do mínimo de 0,35. Sem material sobre o assunto, uma sessão com RAG se comporta como uma sem RAG. |
| 2026-12-28 | Movimento, pipelines e toque duplo na `main` e no Railway | PRs #101, #102 e #103 mesclados (`ec5f335`) e implantados no Railway no mesmo dia, só para testes. A migração 0015 foi aplicada sem backup anterior: o banco de lá só tem dados de teste. Faltam uma chamada e uma avaliação em um celular real. |
| 2026-12-28 | Resposta do MoniBot ao vivo na transcrição | Pedido e aprovado pelo pesquisador, depois de uma chamada de voz na instalação local. O texto aparece palavra por palavra, no ritmo da voz; antes, só quando a fala terminava. Igual nas quatro condições, sem modelo ou serviço novo. As palavras parciais não são gravadas. **Muda um dado:** a parte ouvida de uma resposta interrompida (`agentResponse`) passa a ser contada pela duração real do áudio. O SDK contava sílabas do inglês, em um ritmo cerca de um terço mais lento que a voz, e gravava menos do que o aluno ouviu. As respostas interrompidas de antes não foram corrigidas, e as latências são medidas como antes. Ponto a considerar na análise: o texto em movimento pode disputar atenção com o avatar. Conferido em três chamadas de voz automáticas na instalação local; na última, já com o ritmo atual, a última palavra apareceu de 0,1 a 0,2 s antes do fim da voz. |
| 2026-12-28 | Transcrição ao vivo da fala do aluno | Definida pelo pesquisador (substitui o "em aberto" do mesmo dia). Transcrição por trecho e ao vivo convivem, e a pipeline sabe o que cada modelo faz. Com um modelo ao vivo, o texto provisório aparece durante a fala e dá lugar ao final. Com o Whisper, a conversa mostra "Ouvindo você…" e "Entendendo sua pergunta…". O MoniBot só busca e responde com o texto final. Passos 5b e 6 da etapa 8. |
| 2026-12-28 | Voz do Piper tocada 8,8% mais rápida | Encontrado, sem correção. A voz `faber` gera áudio a 22 050 Hz, e o plugin de TTS o toca como 24 000 Hz: a fala sai mais rápida e mais aguda. Decidir antes da coleta, porque a correção muda a voz que o aluno ouve. |
| 2026-12-28 | Ports & Adapters no pipeline de inferência | Aprovado pelo pesquisador, em seis passos ([etapa 8](#etapa-8--ports--adapters-e-pipelines)). Substitui o escopo de 2026-12-17, que incluía a chamada e o Matrix. Ordem fixa das etapas, com peças trocáveis. |
| 2026-12-28 | Conexões com serviços de inferência | Aprovado, no modelo misto: um protocolo novo entra por código; endereço, credencial e modelo são cadastrados na página, sem novo deploy, dentro do que a instalação permite. |
| 2026-12-28 | Aviso "Ouvindo você…" na conversa | **Muda o que o aluno vê.** Enquanto ele fala, a conversa mostra "Ouvindo você…"; depois, "Entendendo sua pergunta…", que já existia. Igual nas quatro condições. Não muda prompt, modelo, busca nem medidas, e nada é gravado. Sessões a partir da versão com o PR #118 têm o aviso; o código de cada sessão está em `codeVersion`. |
| 2026-12-28 | Voz do Piper na velocidade certa | **Muda o que o aluno ouve**, igual nas quatro condições. Pedido pelo pesquisador, antes da coleta. O worker passa a pedir ao speaches o áudio a 24 000 Hz, a taxa em que ele é tocado; antes, a fala saía 8,8% mais rápida e mais aguda. A mesma frase passou de 2,9 s para 3,1 s. A resposta falada fica um pouco mais longa; `ttsLatencyMs` mede a síntese, não a duração. Vale para sessões da v1 e da v2 a partir desta versão (`codeVersion`). O aviso de taxa diferente saiu da página Pipelines. |
| 2026-12-28 | LLM hospedado da instalação local | Escolhido pelo pesquisador: `meta-llama/llama-3.1-8b-instruct`, pago, o mesmo do Railway, no lugar do `nvidia/nemotron-3.5-super-vl:free`, cujo limite de uso acabou. Sem esforço de raciocínio, porque o modelo não raciocina. O Nemotron pago foi testado no mesmo dia e deixado de lado: o OpenRouter exige saldo para a maior resposta possível do modelo (131 072 tokens; no Llama, 16 384) e recusa a pergunta com o erro 402. As sessões já criadas guardam o modelo antigo: crie outras. |
| 2026-12-28 | Medidas da transcrição ao vivo | Aprovado pelo pesquisador. As medidas do Whisper não mudam. A transcrição ao vivo tem duas próprias: `sttFirstPartialMs` (do início da fala às primeiras palavras) e `sttFinalizationMs` (do fim da fala ao texto final), e deixa `sttLatencyMs` vazio. `totalE2eLatencyMs` tem a mesma definição nos dois modos. O modo vem da pipeline da sessão, e os dois são analisados separadamente: o painel mostra um por vez. As duas opções podem ser usadas livremente, porque ainda não há alunos nem coleta. |
| 2026-12-28 | Transcrição ao vivo com o ElevenLabs | Aprovado pelo pesquisador, como opção normal de uma pipeline. **Muda a transcrição e o que o aluno vê** só nas sessões cuja pipeline a usa: as palavras dele aparecem enquanto fala. O corte da fala continua sendo do Silero VAD, o mesmo do Whisper, e a busca e a resposta só começam com o texto final. Se o serviço falhar, o MoniBot pede para repetir e o turno é descartado (`transcription_failed`): nunca passa para o Whisper. O áudio do aluno sai da instalação, e a página mostra isso. O modelo e o modo ficam na pipeline de cada sessão. |
| 2026-12-28 | Voz do Piper de volta ao som original | **Muda o que o aluno ouve**, igual nas quatro condições. O pesquisador ouviu a voz na velocidade exata e preferiu a original, 8,8% mais rápida e mais aguda. O worker deixa de pedir 24 000 Hz ao speaches, como antes do PR #119. Só as sessões feitas entre as duas versões têm a voz mais lenta (`codeVersion`). |
| 2026-12-28 | Bolha do aluno desde o começo da fala | **Muda o que o aluno vê**, só em sessões com transcrição ao vivo e igual nas quatro condições. Pedido pelo pesquisador depois da primeira chamada real. A bolha aparece quando o detector de voz percebe a fala, sem esperar as primeiras palavras, e as que ainda podem mudar têm outra cor até a transcrição terminar. Não muda prompt, modelo, busca nem medidas (`sttFirstPartialMs` continua contando até as primeiras palavras), e nada é gravado. O código de cada sessão está em `codeVersion`. |
| 2026-12-29 | Bun 1.4.5 nas imagens (era 1.4.3) | Correção. No Railway, a transcrição ao vivo não conectava: o Bun 1.4.3 confere o certificado de um WebSocket com o endereço, e não com o nome pedido, e recusava até o certificado válido do ElevenLabs. O 1.4.5 aceita o nome certo e continua recusando outro. As chamadas locais já rodavam no 1.4.5; as do Railway, até esta data, no 1.4.3. Nada mudou no prompt, nos modelos ou na busca. |
| 2026-12-29 | Ocultar as fontes do material na chamada | **Muda o que o aluno vê**, só em sessões com RAG e depois da primeira resposta com trechos. Pedido pelo pesquisador. O aluno pode ocultar os trechos; a próxima resposta que trouxer trechos mostra a seção de novo. Uma busca sem resultado não a abre. Não muda prompt, modelo, busca nem medidas, e o que o aluno ocultou não é gravado. |
| 2026-12-29 | Pipeline padrão escolhida no MoniBot | Pedido pelo pesquisador, para a chave da OpenRouter sair do `.env`. Uma pipeline publicada pode ser a padrão: já vem escolhida em "Nova sessão" e responde no playground, que passa a usar também a temperatura dela. Se ela não puder rodar, nenhuma outra entra no lugar. `LOCAL_LLM=off` evita baixar e carregar o LLM do Ollama. Não muda prompt, busca, medidas nem as sessões já criadas: cada uma guarda a sua pipeline. |
| 2026-12-29 | Quem roda o modelo na OpenRouter, escolhido na pipeline | **Pode mudar respostas e latências.** A OpenRouter sorteia, a cada pergunta, a empresa que roda o modelo, e troca por outra se a sorteada falha. O Llama 3.1 8B tinha quatro nesta data, com versões diferentes (`fp8`, `bf16` e duas que não informam) e preços até onze vezes maiores. Nada registrava qual respondeu. Agora a pipeline pode fixar uma: o pedido vai só para ela, sem substituta, e é recusado se ela não aceitar um dos parâmetros. A escolha fica gravada na sessão e sai nas exportações, em `llmOpenRouterProvider`, vazia quando não houve escolha. Sem escolha, tudo continua como antes, com um aviso na pipeline. As sessões já gravadas não mudam, e **nelas não há como saber quem respondeu**. |
| 2026-12-29 | Voz do ElevenLabs | Pedido pelo pesquisador, como opção normal de uma pipeline. **Muda o que o aluno ouve** só nas sessões cuja pipeline a usa; as outras continuam com o Piper, sem nenhuma mudança no som. O texto da resposta sai da instalação, e a página mostra isso; a voz do aluno, não. **`ttsLatencyMs` não compara os dois serviços:** com o Piper, termina quando a primeira frase inteira chegou; com o ElevenLabs, no primeiro pedaço dela, que já começa a tocar. `totalE2eLatencyMs` tem a mesma definição nos dois. No máximo duas frases são pedidas ao mesmo tempo por sessão, porque o plano gratuito só aceita duas: várias chamadas juntas na mesma conta podem passar do limite do plano. Se uma frase falhar, a resposta para e o turno é descartado: nenhuma outra voz entra no lugar. |
| 2026-12-29 | Vozes gravadas longe de 24 000 Hz | Uma voz do Speaches gravada a 16 000 Hz tocava 50% mais rápida. Ao escolher um modelo desses, a pipeline passa a pedir o áudio a 24 000 Hz, e isso fica gravado na sessão (`ttsSampleRateHz`). **A voz Faber não muda:** a 22 050 Hz, continua 8,8% mais rápida, como o pesquisador escolheu. |
| 2026-12-29 | Transcrição do ElevenLabs depois da fala | Pedido pelo pesquisador, como opção normal de uma pipeline (`scribe_v3` e `scribe_v2`). **Muda a transcrição** só nas sessões cuja pipeline a usa. Funciona como o Whisper: a fala inteira é enviada quando termina, o aluno não vê palavras provisórias, e a medida é `sttLatencyMs`. O pedido não marca risos nem ruídos no texto, porque o aluno não disse essas palavras. O modelo decide o modo, e cada um tem um só. O painel de métricas junta Whisper e ElevenLabs em "Após a fala"; as exportações dizem qual transcreveu (`sttAdapter`, `sttModel`). O áudio do aluno sai da instalação, e a página mostra isso. Se o serviço falhar, o MoniBot pede para repetir, sem passar para o Whisper. |
| 2026-12-29 | Transcrição e voz da OpenRouter, da Groq e da OpenAI | Pedido pelo pesquisador, como opções normais de uma pipeline. **Mudam a transcrição e o que o aluno ouve** só nas sessões cuja pipeline as usa. A transcrição é a da fala inteira, depois que ela termina, e a medida é `sttLatencyMs`, como no Whisper. A voz espera a frase inteira, como no Piper, e por isso `ttsLatencyMs` termina no mesmo momento nos dois. O que sai da instalação (o áudio do aluno ou o texto da resposta) aparece na página. Se o serviço falhar, nenhum outro entra no lugar. **O que ficou de fora:** na OpenRouter, os modelos que várias empresas rodam (como o Whisper Large v3), porque ela sorteia uma a cada frase e não há como escolher; as vozes da HeyGen, com áudio a 44 100 Hz, que tocariam quase na metade da velocidade; na Groq, as vozes, que só falam inglês e árabe; na OpenAI, as vozes, que ela desliga em 6 de janeiro de 2027. As transcrições antigas da OpenAI saem do ar em 26 de fevereiro de 2027, e a lista avisa. **Não conferido com uma chave real:** a OpenRouter não informa a quantos hertz vem o áudio de cada voz. Ouça a voz em uma chamada antes de usá-la com alunos. |
| 2026-12-29 | Modelos deste servidor: memória da conversa, raciocínio e modelos já carregados | **Pode mudar respostas e latências**, só em sessões cujo LLM roda no Ollama. (1) Em uma placa de vídeo com menos de 24 GB, o Ollama guarda 4 096 tokens da conversa e esquece os mais antigos sem avisar. As sessões com RAG enchem isso antes, e as duas condições deixariam de diferir só pelo material. O Compose passa a pedir 8 192 (`OLLAMA_CONTEXT_LENGTH`); com o `llama3.1:8b`, isso usou 5 973 MB em vez de 5 325. (2) Uma pipeline pode pedir ao Ollama que não raciocine, ou quanto; antes, um modelo que raciocina deixava o aluno em silêncio sem escolha. (3) Quando o MoniBot é chamado, o Whisper, o LLM do Ollama e, com RAG, o modelo da busca começam a carregar, se ainda não estiverem na memória. A saudação não espera por eles. Com o Whisper fora da memória, a primeira transcrição levou 4,6 s neste computador; com ele carregado, 0,9 s. O `llama3.1:8b` levou 9,9 s para carregar. **As primeiras perguntas de sessões anteriores podem incluir essa espera.** Nada disso muda os LLMs de outros serviços, como o Llama da OpenRouter. |
| 2026-12-29 | A chave do modelo de linguagem saiu do `.env` | Pedido pelo pesquisador. O MoniBot não lê mais as variáveis `LLM_*`: se ainda estiverem no `.env`, a API e o `bun run up` avisam que são ignoradas. A chave fica cifrada no banco, em Conexões. **Muda o que o aluno vê** só em sessões abertas que responderam com a chave antiga: elas saem da lista, e a página avisa que a sessão é de uma versão anterior e pede uma nova. Os dados delas continuam no painel, nas avaliações e nas exportações, sem mudança. Não muda prompt, busca nem medidas. |
| 2026-12-29 | Métricas por pipeline | Pedido pelo pesquisador. *Métricas* ganhou um filtro por versão de pipeline, e a página *Pipelines* mostra um resumo de cada versão, por condição. Cada versão é contada à parte, porque pode usar outros modelos, e com o próprio tipo de transcrição. Sessões criadas sem pipeline aparecem só em "Todas as pipelines". As exportações não mudaram: já traziam a pipeline de cada sessão. Só muda o painel do pesquisador. Prompt, modelos, busca, voz e definição das latências não mudaram. |
| 2026-12-29 | Cursor de mão em tudo o que se clica | Pedido pelo pesquisador. **Muda o que o aluno vê**, igual nas quatro condições e só com mouse: botões e itens de menu passam a mostrar a mão, como os links já mostravam; antes, mostravam a seta. Controles desativados não mostram a mão. As opções do questionário já tinham a mão, todas iguais, e não mudaram. Os controles do Element Call são dele e também não mudaram. Prompt, modelos, busca, voz e medidas não mudaram. |
