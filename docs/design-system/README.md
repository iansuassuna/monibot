# Design system do MoniBot

Material de projeto da etapa 7, feito no Stitch em 2026-12-25, copiado para cá em 2026-12-26 e atualizado para **v2.1 (Motion Híbrido: `@animate-ui/cli` seletivo + CSS nativo)** em 2026-12-26.

- `DESIGN.md`: cores, tipografia, componentes, estados e contrato de motion (v2.1).
- `PLAN-DESIGN-SYSTEM-MONIBOT.md`: plano usado para construir o design system e a camada de motion (v2.1).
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
- **Animate UI:** o material pede a versão 2.5 ou mais nova da `@animate-ui/cli`, mas a última publicada é a 2.4.0. O `Select` fica sem animação, porque ela fazia a página ignorar cliques por mais de meio segundo depois da escolha do microfone. `tabs` e `dialog` não estão instalados, e a barra lateral fica como está: a CLI não tem nada a trocar nela.
- **Barra de proporção da latência:** as etapas não somam a latência total, então ela não deve ser implementada.
