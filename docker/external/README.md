# Teste externo pela VPN

Permite que outras pessoas na VPN entrem nas sessões. Usa um Synapse só para testes, num servidor que já tem outro Synapse; o existente não é tocado. **Não use dados reais de alunos**.

| Serviço | Onde roda | Endereço |
|---|---|---|
| Caddy (HTTPS) | Servidor, porta 443 | Recebe os quatro endereços |
| Synapse de teste | Servidor, `127.0.0.1:8018` | `https://matrix.seu-dominio` |
| Element Call | Servidor, `127.0.0.1:8090` | `https://call.seu-dominio` |
| `lk-jwt-service` | Servidor, `127.0.0.1:8080` | `https://rtc.seu-dominio` |
| Site, API, worker e modelos | Sua máquina, por um túnel SSH | `https://monibot.seu-dominio` |
| Áudio e vídeo | LiveKit Cloud | — |

Sem a VPN, os endereços não abrem: o DNS aponta para o IP interno do servidor. O HTTPS é obrigatório porque o navegador só libera o microfone em página segura. O site só fica no ar enquanto `external.sh start` estiver rodando.

## Antes de começar

- Um domínio na sua conta da Cloudflare. Ela só cuida do DNS; o tráfego não passa por ela.
- A porta 443 do servidor livre e acessível pela VPN. Uma porta sem serviço pode parecer bloqueada: teste com algo escutando nela.
- `sudo` no servidor, para o Docker.
- No `.env`, a URL `wss://…`, a chave e o segredo do projeto no LiveKit Cloud, com a observabilidade desligada. Também o `LIVEKIT_AS_TOKEN` e o `LIVEKIT_HS_TOKEN`, aleatórios e diferentes entre si.

## 1. Cloudflare

**DNS:** crie quatro registros do tipo A, `matrix`, `call`, `rtc` e `monibot`, com o IP interno do servidor, em modo **DNS only** (nuvem cinza). O IP interno fica visível no DNS público.

**Token:** em *My Profile → API Tokens*, use o modelo *Edit zone DNS*, limitado a esse domínio. O Caddy o usa para emitir e renovar o certificado. Coloque-o no `.env` da raiz, nunca no chat nem no Git:

```
CLOUDFLARE_DNS_TOKEN=...
```

## 2. Gerar e enviar os arquivos (na sua máquina)

```bash
cp docker/external/external.env.example docker/external/external.env   # domínio e host SSH
bash docker/external/external.sh render
rsync -a --delete docker/external/out/ my-server:monibot-external/
```

**Os arquivos em `out/` têm segredos** e são ignorados pelo Git. O `--delete` apaga do servidor o que não existe mais em `out/`; as contas do Synapse ficam num volume, fora dessa pasta.

## 3. Subir os serviços (no servidor)

```bash
cd ~/monibot-external && sudo docker compose up -d --build --force-recreate
```

A primeira vez demora alguns minutos, porque compila o Caddy com o módulo da Cloudflare. Para acompanhar o certificado:

```bash
cd ~/monibot-external && sudo docker compose logs -f caddy
```

## 4. Conferir (na sua máquina, com a VPN)

```bash
curl -s https://matrix.seu-dominio/.well-known/matrix/server              # {"m.server":"matrix.seu-dominio:443"}
curl -s -o /dev/null -w '%{http_code}\n' https://rtc.seu-dominio/healthz  # 200
curl -s https://call.seu-dominio/config.json                              # endereços do Element Call
curl -s -o /dev/null -w '%{http_code}\n' https://monibot.seu-dominio      # 502 com o site desligado
```

Se o nome não resolver, o DNS da VPN pode estar escondendo domínios públicos que apontam para IPs internos. Compare com `dig +short matrix.seu-dominio @1.1.1.1`. A solução para todos é pedir à equipe de rede uma exceção para o domínio. Até lá, cada computador precisa desta linha no `/etc/hosts`:

```
IP-DO-SERVIDOR matrix.seu-dominio call.seu-dominio rtc.seu-dominio monibot.seu-dominio
```

## 5. Testar

Suba os contêineres locais com `bun run up`, pare os apps com Ctrl+C e rode:

```bash
bash docker/external/external.sh start
```

- [ ] Entrar por outro computador na VPN.
- [ ] Ouvir o MoniBot e ser ouvido; ver o avatar.
- [ ] Compartilhar a tela, reagir, levantar e abaixar a mão, abrir as configurações.
- [ ] Recarregar a página e sair da chamada.

Enquanto o site estiver no ar, qualquer pessoa na VPN pode se cadastrar, e qualquer conta logada acessa qualquer sessão. Troque as senhas de demonstração antes. O cadastro no Synapse de teste é fechado: as contas dos alunos vêm do MoniBot.

## Ver o log do MoniBot

O `external.sh start` grava tudo o que mostra em `docker/data/external.log`, recriado a cada início. As falas aparecem como `[redacted]`. Para ver turnos perdidos e erros:

```bash
grep -E 'Turn discarded|Telemetry|Agent session error|unresponsive' docker/data/external.log
```

## Ver o que acontece no Synapse

**Log ao vivo**, no servidor: salas criadas, entradas, saídas, logins e avisos enviados ao MoniBot.

```bash
cd ~/monibot-external && sudo docker compose logs -f --tail 50 synapse | grep -E --line-buffered 'call\.member|/join|createRoom|/leave|/kick|/login|transactions'
```

**Painel web**, na sua máquina: usuários, salas, membros e dispositivos. Crie antes uma conta de administrador, uma vez, no servidor. O comando pede uma senha; use uma forte, porque o login do Synapse é acessível pela VPN:

```bash
cd ~/monibot-external && sudo docker compose exec synapse register_new_matrix_user -c /config/homeserver.yaml -a -u admin http://127.0.0.1:8018
```

Depois, na sua máquina, com a VPN ligada:

```bash
bun run panel
```

Abra http://localhost:8095 e escolha `http://localhost:8018`. A administração do Synapse continua fechada para a VPN: o painel a alcança pelo túnel SSH.

## Desfazer (no servidor)

Acrescente `-v` para apagar também as contas, as salas e o certificado:

```bash
cd ~/monibot-external && sudo docker compose down
```

Depois, apague os registros DNS e o token na Cloudflare.
