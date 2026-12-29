# Design system do MoniBot

O PR #100 reverteu a implementação de movimento da versão 2.1. O movimento atual tem quatro partes: o piloto, no seletor de estatística e na transcrição, e as fases 1 e 2, no painel do pesquisador, de 27/12/2026; a fase 3, nas telas do aluno, e a fase 4, na avaliação, de 28/12/2026. Em 27/12/2026 entraram também as regras de listas, o diálogo "Nova sessão" e a proposta da página Pipelines. As quatro partes foram aprovadas e estão na `main` desde 28/12/2026 (PRs #101 a #103). O plano anterior fica como referência histórica.

- `DESIGN.md` reúne cores, tipografia, componentes e critérios de movimento.
- `PLAN-DESIGN-SYSTEM-MONIBOT.md` registra a proposta original da versão 2.1.
- `MONIBOT-AUDIT.md`: auditoria do frontend **antes** da etapa 7.
- `refs/`: resumo de cada design system de referência.
- `screens/`: imagens das sete telas do Stitch. São maquetes, com dados inventados. O HTML não foi copiado porque não passa no Biome; ele pode ser exportado do [projeto no Stitch](https://stitch.google.com/projects/17166642287336710912), com a conta que tem acesso.

## Exceções: onde vale o código

O `DESIGN.md` é a referência para toda mudança visual em `apps/web` (regra em `.claude/rules/04-frontend-nextjs.md`). As exceções são estas, em que vale o código:

- **Faixas de similaridade:** as maquetes e o plano trazem 0,85 e 0,65, que não servem para o modelo de embeddings em uso. Valem 0,45 (Alta) e 0,35 (Média), definidos em `packages/types/src/constants.ts` e já corrigidos no `DESIGN.md`.
- **Estilo do shadcn/ui:** o material diz `base-nova`; o app usa `radix-nova` (`apps/web/components.json`).
- **Estados do MoniBot:** o material tem cinco; o app tem seis.
- **Tela da chamada:** as citações numeradas nas respostas, o selo "Element Call · Conectado", os botões de chamada próprios e a moldura brilhante são só da maquete. O Element Call desenha os próprios controles.
- **Questionário:** as três perguntas da maquete são ilustrativas. Valem os 10 itens do SUS que estão no app.
- **Movimento:** os painéis "Motion Híbrido v2.1" e "Pipeline CLI" da tela `researcher-design-system-showcase` descrevem a camada revertida no PR #100. Vale a seção de movimento do `DESIGN.md`.
- **Formulário "Nova sessão":** na tela `researcher-sessions-management` ele abre acima da tabela, com duas chaves. Vale o diálogo descrito no `DESIGN.md`, aprovado em 27/12/2026.
- **Página Pipelines:** a tela do Stitch traz coluna de condição e latências inventadas. A pipeline não define a condição, e só há latência medida por sessão. Vale a proposta do `DESIGN.md`.
- **Cursor dos botões:** `refs/shadcn-ui-v4` descreve botões com a seta (`cursor: default`). Vale a mão em tudo o que se clica, como na seção *Cursor* do `DESIGN.md`, decidida em 29/12/2026.
- **Barra de proporção da latência:** as etapas não somam a latência total, então ela não deve ser implementada.
