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

Áudio e vídeo usam o LiveKit Cloud, e o modelo de linguagem é o serviço das variáveis `LLM_*`. Tudo roda na Virgínia (EUA), a região do Railway mais próxima do Brasil.

## Antes de começar

- A CLI do Railway, com `railway login` e `railway link` (projeto `monibot`).
- O plano Hobby ou superior: os modelos não cabem na memória do plano gratuito. A cobrança é por uso de memória e CPU, só enquanto os serviços estão ligados: com tudo ligado, cerca de US$ 1 a 1,30 por dia, mais a CPU. Os US$ 5 do plano já incluem US$ 5 de uso por mês.
- No `.env`, o LiveKit Cloud (`wss://…`, chave e segredo) e as variáveis `LLM_*`.

## Passos

```bash
bash docker/railway/railway.sh plan      # mostra o que mudaria, sem mudar nada
bash docker/railway/railway.sh apply     # cria os serviços (pede confirmação; já feito)
bash docker/railway/railway.sh secrets   # copia do .env as credenciais do LiveKit e do modelo
bash docker/railway/railway.sh domains   # gera os endereços públicos
bash docker/railway/railway.sh deploy    # envia esta cópia do código e inicia tudo
```

A ordem importa: o Synapse só inicia depois que os endereços existem, porque o dele vira parte de todas as contas. **Não troque o domínio do `synapse` depois do primeiro início**: seria preciso apagar o volume dele.

Para atualizar o código, repita só o `deploy`.

## Ligar e desligar

Deixe tudo desligado fora das sessões de teste:

```bash
bash docker/railway/railway.sh start    # antes da sessão; leva cerca de 1 minuto
bash docker/railway/railway.sh status   # tudo deve estar Online antes de chamar alguém
bash docker/railway/railway.sh stop     # depois da sessão
```

O `stop` remove as implantações, e o uso para de contar. As contas, as salas e o banco ficam nos volumes. O `start` reinicia a última versão que funcionou, sem compilar de novo. Para mudar o código, rode `start` antes do `deploy`: o `deploy` não liga o `postgres`.

Um `apply` reinicia o `postgres` e o `lk-jwt-service`, que usam imagens prontas. Rode `stop` depois dele se não for testar.

## Depois

- O cadastro do site é aberto: qualquer pessoa com o endereço pode criar uma conta de aluno.
- Não crie as contas de teste do README principal, que têm senha conhecida.
- Para promover um pesquisador, entre no contêiner do banco com `railway ssh --service postgres`, abra `psql -U monibot` e rode o `update` do README principal.
- A primeira resposta demora mais, porque os modelos são carregados no primeiro uso.
