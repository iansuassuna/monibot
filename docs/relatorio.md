# Relatório do projeto MoniBot

> **Período:** outubro de 2026 a 17/12/2026
>
> **Fontes:** histórico do Git, código, documentação e PR [#1](https://github.com/iansuassuna/monibot/pull/1). O que consta apenas na documentação, sem nova verificação, está indicado.

## 1. Resumo

O MoniBot é um monitor virtual que conversa por voz com alunos de Fundamentos de Programação. Ele também é a plataforma de um experimento que compara quatro condições: com ou sem RAG, com ou sem avatar.

**O protótipo está funcional em ambiente local.** Ele cobre o ciclo completo: preparar o material, criar a sessão, conversar com o agente, responder ao questionário e exportar os dados. O desenvolvimento ocorreu em duas etapas: a plataforma com salas LiveKit e, depois, a migração para chamadas Matrix com o Element Call.

O último commit de código é de 10/11/2026.

## 2. Linha do tempo

| Data | Marco | Evidência |
|---|---|---|
| 16/10/2026 | Banco de dados inicial e primeira versão do frontend | Migração `0000`, cópia `Websrc.zip` (removida em 17/12) |
| 09/11/2026, 11h19 | Primeira versão completa no Git: web, API, agente de voz e infraestrutura | `c5df4a0`, 180 arquivos |
| 09/11/2026, 18h40 | MoniBot participa de chamadas do Element Call, inclusive criptografadas | `c2614e3`, 47 arquivos |
| 09/11/2026, 19h30 | Correção da identidade do agente, que podia ficar invisível na chamada | `5bb4ca1`, 3 arquivos |
| 10/11/2026, 00h57 | Element Call embutido na página, avatar em vídeo e modo de apresentação | `af0c197`, 59 arquivos |
| 10/11/2026, 14h17 | Integração Matrix incorporada à `main` | `074ffaa`, PR #1 |
| 27/11/2026 | Atualização local de Hono e Next.js, ainda **sem commit** | Pasta principal do projeto |
| 17/12/2026 | Análise do sistema e rascunho do plano de refatoração, ainda **sem commit** | [`REFATORACAO.md`](REFATORACAO.md) |

O primeiro commit já trouxe a versão completa. Por isso, o Git não mostra a evolução entre 16/10 e 09/11.

## 3. O que foi feito

### 3.1 Plataforma base (até 09/11)

- **Fundação:** monorepo com Bun e Turborepo, tipos estritos, Biome, log estruturado e contratos compartilhados.
- **Contas:** cadastro e login, com papéis de aluno e pesquisador.
- **Base de conhecimento:** cadastro de material, divisão em trechos sem quebrar blocos de código, busca vetorial e playground que compara respostas com e sem RAG.
- **Sessões:** criação com condições experimentais fixas e modelo LLM configurável.
- **Agente de voz:** detecção de fala, Whisper, RAG, Llama 3.1, Piper e prompt pedagógico que orienta sem entregar a solução.
- **Sala do aluno:** conversa por voz, avatar ou indicador de áudio, transcrição ao vivo e fontes consultadas.
- **Pesquisa:** seis medidas de latência por turno, questionários SUS e TAM, painel de métricas e exportação em CSV e JSON.
- **Infraestrutura:** ambiente completo em Docker Compose.

### 3.2 Entrada no Element Call (09/11)

- O MoniBot passou a entrar em chamadas do Element Call como participante visível.
- Suporte à criptografia de ponta a ponta com chave compartilhada, guardada cifrada e apagada ao fim da sessão.
- Detecção de chave incorreta, que antes resultava apenas em silêncio.
- Proteção contra agentes duplicados ou esquecidos na sala.
- Demonstração local com `bun run demo:up`.

### 3.3 Chamada embutida e avatar em vídeo (10/11)

- Cada sessão ganhou sua própria sala Matrix, privada e criptografada.
- O aluno entra pela página, sem criar conta no Matrix nem receber link.
- O avatar passou a ser transmitido como vídeo do agente, com a boca acompanhando a voz.
- Estados, transcrição e fontes chegam à página em tempo real por SSE.
- Se o agente não chega à chamada, a API tenta novamente, até três vezes ao todo.
- Encerrar a sessão remove os participantes, revoga os acessos e fecha a sala.
- Cada sessão registra o tipo de chamada usado (`call_client`).
- `bun run present` prepara e verifica todo o ambiente para uma apresentação.

## 4. Principais problemas resolvidos

| Problema | Solução |
|---|---|
| Agente invisível no Element Call | A API publica a participação dele na chamada |
| Agente "surdo" quando o aluno recarregava a página | Dispositivo fixo do aluno por sessão |
| Agente fantasma após uma queda | Saída automática em cerca de 30 s |
| Primeira resposta cerca de 20 s mais lenta | Aquecimento dos modelos antes do uso |
| Modelo de embeddings tirava o LLM da GPU de 4 GB | Opção de manter os embeddings na CPU |
| Busca imprecisa em português | Troca para um modelo de embeddings multilíngue |
| Atualizações quebravam a integração Matrix | Versões testadas em conjunto e fixadas |
| Documentos de teste contaminavam o RAG | Documentos apagados; a suíte agora remove o que cria |

## 5. Situação atual

### Testes

| Verificação | 1ª versão | Hoje | Situação |
|---|---|---|---|
| Testes unitários | 32 | 121 | Todos passaram em 17/12 |
| Verificações HTTP (e2e) | 28 | 46 | Não executadas em 17/12 |
| Typecheck e Biome | — | 7 tarefas e 169 arquivos | Sem erros em 17/12 |
| Teste de voz ponta a ponta | Existia | Cobre LiveKit e Matrix | Não executado em 17/12; segundo a documentação, passou nas quatro condições em 10/11 |

### Dados

Segundo o README, havia **50 sessões** no banco em 10/11: 27 no Element Call e 23 no LiveKit direto. O registro não informa quantas eram testes e quantas envolveram alunos reais. O banco não foi consultado para este relatório.

### Repositório

- A `main` do GitHub está atualizada, mas a `main` local continua no primeiro commit.
- A pasta principal está na branch `feat/matrix`, com as atualizações de Hono (4.13.16) e Next.js (16.4.5) pendentes.
- `docs/REFATORACAO.md` e este relatório estão na branch `claude/amazing-bun-4ee464`, sem commit.

## 6. Limitações conhecidas

- **Latência:** na GPU de 4 GB, a resposta leva de 5 a 20 s para começar, segundo o README, e piora em conversas longas.
- **Comparação dos dados:** sessões LiveKit e Element Call não são diretamente comparáveis, e o painel ainda as mistura.
- **Ambiente:** funciona apenas localmente; não há implantação em produção nem integração contínua.
- **Element Call:** não há teste automático da interface.
- **Dados e acesso:** a análise de 17/12 encontrou risco de turnos duplicados, respostas individuais do TAM não salvas, falta de registro de participantes e acesso amplo demais às sessões. Os detalhes estão no [`REFATORACAO.md`](REFATORACAO.md).

## 7. A confirmar

Estes pontos não aparecem no repositório e precisam ser completados pela equipe:

- [ ] Houve sessões com alunos reais? Quantas e em que datas?
- [ ] A apresentação preparada em 10/11 aconteceu? Qual foi o retorno?
- [ ] O que foi feito antes de 16/10, como revisão de literatura, metodologia e comitê de ética?
- [ ] Qual é o prazo da próxima coleta ou entrega?
