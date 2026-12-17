# Teste externo

Permite que alunos entrem de outras redes, usando um Synapse que já existe. É só para testes: **não use dados reais de alunos**.

| Serviço | Onde roda | Porta no servidor |
|---|---|---|
| Synapse | Servidor | 8008 |
| `lk-jwt-service` | Servidor | 8080 |
| Element Call | Servidor | 8090 |
| Site, API, worker e modelos | Sua máquina, por um túnel SSH | 3000 |
| Áudio e vídeo | LiveKit Cloud | — |

O site só fica no ar enquanto `external.sh start` estiver rodando.

## Antes de começar

- Quatro endereços HTTPS que o proxy de entrada repasse para as portas acima. O do Synapse precisa incluir `/.well-known/matrix/`. O do site precisa aceitar conexões longas, sem buffer.
- Uma pessoa com `sudo` no servidor, e Docker com Compose instalado lá.
- No `.env`, a URL `wss://…`, a chave e o segredo do projeto no LiveKit Cloud, com a observabilidade desligada.

## 1. Gerar os arquivos (na sua máquina)

```bash
cp docker/external/external.env.example docker/external/external.env   # ajuste os endereços
bash docker/external/external.sh render
```

O resultado vai para `docker/external/out/`. **Esses arquivos têm segredos** e são ignorados pelo Git.

```bash
scp -r docker/external/out my-server:monibot-external
```

## 2. Instalar (no servidor)

Faça uma cópia do banco e da configuração. O Synapse para por alguns segundos:

```bash
sudo systemctl stop matrix-synapse
sudo tar -czf /root/synapse-antes-do-monibot.tar.gz /etc/matrix-synapse /var/lib/matrix-synapse
sudo systemctl start matrix-synapse
```

Confira se nenhum arquivo já define as mesmas opções, porque o Synapse usa só a última. Este comando não deve mostrar nada:

```bash
sudo grep -nE '^(public_baseurl|app_service_config_files|experimental_features|max_event_delay_duration|rc_message|rc_delayed_event_mgmt|serve_server_wellknown|extra_well_known_client_content):' /etc/matrix-synapse/homeserver.yaml /etc/matrix-synapse/conf.d/*.yaml
```

Instale e reinicie:

```bash
cd ~/monibot-external
sudo install -o root -g matrix-synapse -m 640 synapse/monibot-appservice.yaml /etc/matrix-synapse/
sudo install -o root -g matrix-synapse -m 640 synapse/monibot.yaml /etc/matrix-synapse/conf.d/
sudo systemctl restart matrix-synapse && systemctl is-active matrix-synapse
sudo docker compose -f services/docker-compose.yml up -d
```

## 3. Conferir

Troque os endereços pelos seus:

```bash
curl -s https://matrix.example.org/.well-known/matrix/server              # {"m.server":"matrix.example.org:443"}
curl -s https://matrix.example.org/_matrix/federation/v1/version          # versão do Synapse
curl -s -o /dev/null -w '%{http_code}\n' https://rtc.example.org/healthz  # 200
curl -s https://call.example.org/config.json                              # endereços do Element Call
curl -s -o /dev/null -w '%{http_code}\n' https://monibot.example.org      # 502 com o túnel desligado
```

O próprio servidor também precisa alcançar o endereço público do Synapse: o `lk-jwt-service` confirma por ele a identidade de cada aluno. Sem isso, a chamada falha com 401.

## 4. Testar

Ligue a VPN e os contêineres locais (`monibot-pg`, `monibot-ollama`, `monibot-speaches`) e rode:

```bash
bash docker/external/external.sh start
```

Ctrl+C tira o MoniBot do ar.

- [ ] Entrar por outra rede, como a do celular, sem VPN.
- [ ] Ouvir o MoniBot e ser ouvido; ver o avatar.
- [ ] Compartilhar a tela, reagir, levantar e abaixar a mão, abrir as configurações.
- [ ] Recarregar a página e sair da chamada.

O cadastro do site é aberto, e qualquer conta logada acessa qualquer sessão. Troque as senhas de demonstração antes e deixe o site no ar só durante o teste.

## Desfazer (no servidor)

```bash
cd ~/monibot-external
sudo docker compose -f services/docker-compose.yml down
sudo rm /etc/matrix-synapse/conf.d/monibot.yaml /etc/matrix-synapse/monibot-appservice.yaml
sudo systemctl restart matrix-synapse
```

As contas `@monibot` e `@aluno-…` e as salas criadas continuam no banco do Synapse.
