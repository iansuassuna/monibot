# Teste externo

Permite que alunos entrem de outras redes. Usa um Synapse só para testes, com um domínio próprio, num servidor que já tem outro Synapse. O Synapse existente não é tocado. É só para testes: **não use dados reais de alunos**.

| Serviço | Onde roda | Endereço público |
|---|---|---|
| Synapse de teste | Servidor, `127.0.0.1:8018` | `https://seu-dominio` (só `/_matrix` e `/.well-known/matrix`) |
| Element Call | Servidor, `127.0.0.1:8090` | `https://call.seu-dominio` |
| `lk-jwt-service` | Servidor, `127.0.0.1:8080` | `https://rtc.seu-dominio` |
| Site, API, worker e modelos | Sua máquina, por um túnel SSH | `https://monibot.seu-dominio` |
| Áudio e vídeo | LiveKit Cloud | — |

Nada escuta na rede do servidor: só o túnel da Cloudflare publica os serviços, e só enquanto estiver rodando. O site só fica no ar enquanto `external.sh start` estiver rodando.

## Antes de começar

- O domínio adicionado à sua conta da Cloudflare. O domínio vira o `server_name` do Synapse, que não pode ser trocado: se ele vencer, as contas de teste param de funcionar.
- `sudo` no servidor para o Docker, e `cloudflared` instalado lá (não precisa de `sudo`).
- No `.env`, a URL `wss://…`, a chave e o segredo do projeto no LiveKit Cloud, com a observabilidade desligada.

## 1. Criar o túnel (no servidor, uma vez)

```bash
cloudflared tunnel login                     # abre um link: escolha o domínio
cloudflared tunnel create monibot-teste      # mostra o ID do túnel
cloudflared tunnel route dns monibot-teste seu-dominio
cloudflared tunnel route dns monibot-teste call.seu-dominio
cloudflared tunnel route dns monibot-teste rtc.seu-dominio
cloudflared tunnel route dns monibot-teste monibot.seu-dominio
```

As credenciais ficam em `~/.cloudflared/` no servidor. Não copie esses arquivos para outro lugar.

## 2. Gerar os arquivos (na sua máquina)

```bash
cp docker/external/external.env.example docker/external/external.env   # domínio, ID do túnel e host SSH
bash docker/external/external.sh render
```

O resultado vai para `docker/external/out/`. **Esses arquivos têm segredos** e são ignorados pelo Git.

```bash
scp -r docker/external/out my-server:monibot-external
```

## 3. Subir os serviços (no servidor)

Confira antes se as portas estão livres. Este comando não deve mostrar nada:

```bash
ss -ltn | grep -E ':(8018|8080|8090|3100|3101) '
```

```bash
cd ~/monibot-external
sudo docker compose up -d
cloudflared tunnel --config ~/monibot-external/cloudflared.yml ingress validate
```

Os contêineres podem ficar ligados: sem o túnel, ninguém de fora os alcança.

## 4. Testar

Em um terminal no servidor, ligue o túnel. Ctrl+C desliga:

```bash
cloudflared tunnel --config ~/monibot-external/cloudflared.yml run
```

Confira de qualquer rede, trocando o domínio pelo seu:

```bash
curl -s https://seu-dominio/.well-known/matrix/server                     # {"m.server":"seu-dominio:443"}
curl -s https://seu-dominio/.well-known/matrix/client                     # inclui rtc.seu-dominio
curl -s -o /dev/null -w '%{http_code}\n' https://rtc.seu-dominio/healthz  # 200
curl -s https://call.seu-dominio/config.json                              # endereços do Element Call
curl -s -o /dev/null -w '%{http_code}\n' https://monibot.seu-dominio      # 502 com o site desligado
```

Na sua máquina, com a VPN ligada, suba os contêineres com `bun run up`, pare os apps com Ctrl+C e rode:

```bash
bash docker/external/external.sh start
```

- [ ] Entrar por outra rede, como a do celular, sem VPN.
- [ ] Ouvir o MoniBot e ser ouvido; ver o avatar.
- [ ] Compartilhar a tela, reagir, levantar e abaixar a mão, abrir as configurações.
- [ ] Recarregar a página e sair da chamada.

Se a chamada falhar com 401, o `lk-jwt-service` não conseguiu confirmar o aluno pelo domínio. Confira o segundo `curl` acima, e se alguma proteção contra robôs da Cloudflare está bloqueando `/_matrix/federation/v1/openid/userinfo`.

O cadastro do site é aberto, e qualquer conta logada acessa qualquer sessão. Troque as senhas de demonstração antes e deixe o site no ar só durante o teste. O cadastro no Synapse de teste é fechado: as contas dos alunos vêm do MoniBot.

A Cloudflare termina o HTTPS e vê o tráfego do site, inclusive as transcrições. Para uma coleta real nessa estrutura, isso precisa constar no termo de consentimento e na aprovação ética.

## Desfazer (no servidor)

```bash
cd ~/monibot-external
sudo docker compose down          # acrescente -v para apagar também as contas e salas de teste
cloudflared tunnel delete monibot-teste
```

Depois, apague os registros DNS do túnel no painel da Cloudflare.
