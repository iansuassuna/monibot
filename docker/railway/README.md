# Teste no Railway

Coloca o MoniBot na internet, para testes. **Não use dados reais de alunos**: a fala e as transcrições passam pelo Railway, pelo LiveKit Cloud e pelo serviço do modelo de linguagem. As latências também não são comparáveis com as locais.

Os serviços estão definidos em [`.railway/railway.ts`](../../.railway/railway.ts).

| Serviço | Endereço público | Observação |
|---|---|---|
| `web` | sim | O site |
| `api`, `agent-worker` | não | Mesmo `docker/Dockerfile` do site; `APP_TARGET` escolhe o alvo |
| `synapse` | sim | Contas em um volume; só os caminhos do Matrix ficam abertos |
| `element-call`, `lk-jwt-service` | sim | Chamada e tokens do LiveKit |
| `ollama`, `speaches` | não | Embeddings e voz, na CPU, com os modelos dentro da imagem |
| `postgres` | não | pgvector, dados em um volume |

Áudio e vídeo usam o LiveKit Cloud, e o modelo de linguagem é o da pipeline de cada sessão: uma conexão cadastrada no MoniBot ou, enquanto existirem, as variáveis `LLM_*`. Tudo roda na Virgínia (EUA), a região do Railway mais próxima do Brasil.

## Antes de começar

- A CLI do Railway, com `railway login` e `railway link` (projeto `monibot`).
- O plano Hobby ou superior: os modelos não cabem na memória do plano gratuito. A cobrança é por uso de memória e CPU, só enquanto os serviços estão ligados: com tudo ligado, cerca de US$ 1 a 1,30 por dia, mais a CPU. Os US$ 5 do plano já incluem US$ 5 de uso por mês.
- No `.env`, o LiveKit Cloud (`wss://…`, chave e segredo). As variáveis `LLM_*` são opcionais: sem elas, cadastre o serviço em Conexões, publique uma pipeline e escolha "Usar como padrão". Se elas saírem do `.env`, `secrets` não apaga as que já estão no Railway.

O MoniBot do Railway se registra no LiveKit como `monibot-railway`, e o local, como `monibot` (`LIVEKIT_AGENT_NAME`). Os dois podem usar o mesmo projeto do LiveKit Cloud, e com nomes iguais um poderia atender a chamada do outro. Não use `monibot-railway` no `.env`.

## Passos

```bash
bash docker/railway/railway.sh plan      # mostra o que mudaria, sem mudar nada
bash docker/railway/railway.sh apply     # cria os serviços (pede confirmação; já feito)
bash docker/railway/railway.sh secrets   # copia do .env as credenciais do LiveKit e do modelo
bash docker/railway/railway.sh domains   # gera os endereços públicos
bash docker/railway/railway.sh deploy    # envia esta cópia do código e inicia tudo
```

A ordem importa: o Synapse só inicia depois que os endereços existem, porque o dele vira parte de todas as contas. **Não troque o domínio do `synapse` depois do primeiro início**: seria preciso apagar o volume dele.

Para atualizar o código, repita só o `deploy`. Se o `.railway/railway.ts` também mudou, rode `apply` antes. Entre um e outro as chamadas podem falhar: faça os dois fora de uma sessão. O `deploy` envia os serviços em etapas e espera cada uma, o que leva alguns minutos: deixe o terminal aberto.

1. `ollama`, `speaches` e `synapse`.
2. `api`, quando o `synapse` novo está no ar. Um Synapse antigo trataria a presença do MoniBot como um evento comum, sem avisar, e ele não apareceria na chamada.
3. `element-call`, `web` e `agent-worker`, quando a `api` nova está no ar. Uma `api` antiga não tem as rotas de um site mais novo e recusaria registros de um worker mais novo: esses turnos se perderiam.

Faça o `deploy` fora de uma sessão: entre as etapas, um site mais antigo que a `api` pode não mostrar o MoniBot na chamada. Se o `synapse` ou a `api` não subir, o comando para e nada das etapas seguintes é enviado.

## Webhook do LiveKit

O LiveKit Cloud avisa o `lk-jwt-service` quando alguém sai da chamada. Cadastre uma vez, no painel do LiveKit Cloud, em *Settings → Webhooks*:

- **URL:** `https://<endereço do lk-jwt-service>/sfu_webhook`
- **Signing API key:** a mesma chave de `LIVEKIT_API_KEY`. Com outra, o serviço recusa os avisos.

Sem o webhook, a saída de quem fecha a aba depende da consulta periódica, a cada 30 s.

## Domínio próprio

Só o `web` pode ter um domínio próprio:

```bash
railway domain <subdomínio.seu-domínio> --service web --port 3000
```

O comando mostra um CNAME e um TXT (`_railway-verify.…`). Crie os dois no DNS sem proxy, para o Railway emitir o certificado, e copie o valor do TXT inteiro, começando por `railway-verify=`.

Com um domínio próprio, o Railway passa a usá-lo em `RAILWAY_PUBLIC_DOMAIN`. Por isso, `BETTER_AUTH_URL` e `WEB_ORIGIN` da `api` mudam sozinhos. Depois do próximo `start` ou `deploy`, o login só funciona pelo endereço novo: pelo `*.up.railway.app` do `web`, ele responde 403 (origem inválida).

**Nunca dê um domínio próprio ao `synapse`.** O nome do servidor Matrix vem da mesma variável e mudaria no próximo início, o que quebra todas as contas. O `element-call` e o `lk-jwt-service` também ficam nos endereços do Railway, porque o Synapse e a API se referem a eles pela mesma variável.

O domínio fica só no Railway e no DNS, nunca no repositório.

## Ligar e desligar

Deixe tudo desligado fora das sessões de teste:

```bash
bash docker/railway/railway.sh start    # antes da sessão; leva cerca de 1 minuto
bash docker/railway/railway.sh status   # tudo deve estar Online antes de chamar alguém
bash docker/railway/railway.sh stop     # depois da sessão
```

O `stop` remove as implantações, e o uso para de contar. As contas, as salas e o banco ficam nos volumes. O `start` reinicia a última versão que funcionou, sem compilar de novo. Para mudar o código, basta o `deploy`: ele também liga o `postgres` e o `lk-jwt-service` se estiverem desligados.

Um `apply` reinicia o `postgres` e o `lk-jwt-service`, que usam imagens prontas. Rode `stop` depois dele se não for testar.

## Depois

- O cadastro é só por convite: a tela de cadastro pede o código que está em `AUTH_SIGN_UP_CODE`, nas variáveis da `api` no Railway. O Railway gera o código. Envie-o só a quem vai testar. Para trocá-lo, gere outro valor nas variáveis e rode `deploy`.
- Não crie as contas de teste do README principal, que têm senha conhecida.
- Para promover um pesquisador, rode o `update` do README principal no banco. Há dois caminhos: entrar no contêiner com `railway ssh --service postgres` e abrir `psql -U monibot`, ou abrir um proxy TCP para a porta 5432 do `postgres` e conectar de fora. O proxy deixa o banco aberto na internet, protegido só pela senha: remova-o assim que terminar.
- `railway ssh` precisa de uma chave SSH registrada na sua conta do Railway. Sem ela, o `pg_dump` de um backup também não funciona: registre a chave antes do dia em que for precisar.
- `test:e2e` contra o Railway passa pelo site (`API_BASE_URL` e `WEB_ORIGIN` com o endereço do `web`) e precisa do banco pelo proxy TCP (`DATABASE_URL`), além de `AUTH_SIGN_UP_CODE`.
- O speaches carrega o Whisper e o Piper ao iniciar (`start.sh`) e registra `warm-up done` no log: espere essa linha antes de chamar alguém. O Ollama faz o mesmo com o modelo de embeddings, com a mesma linha no log.
- Mesmo aquecido, o Whisper pode demorar: o processador é compartilhado, e o tempo varia de uma chamada para outra. Quando uma fala passa de 30 s, o MoniBot pede ao aluno que repita (`docs/REFATORACAO.md`, 6.2).
