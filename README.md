<div align="center">

# Agent Fleet 3D

**Veja todos os seus chats do Claude Code como um jogo em pixel art e passe cada tarefa por um time de agentes: Tech Lead, Engenheiro, QA e DevOps.**
<br/>
**Cada etapa usa as skills do Tech Leads Club, escolhidas sem pagar o catálogo inteiro em tokens.**

![Plugin do Claude Code](https://img.shields.io/badge/Claude%20Code-plugin-1b3a59)
![Node 18+](https://img.shields.io/badge/node-%E2%89%A518-15304b)
![Zero dependências](https://img.shields.io/badge/depend%C3%AAncias-0-138a7d)
![94 skills](https://img.shields.io/badge/skills%20TLC-94-c98500)
![Testes](https://img.shields.io/badge/testes-44%2F44-138a7d) ![Versão](https://img.shields.io/badge/vers%C3%A3o-0.11.0-1b3a59)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-647d99)

<img src="docs/media/demo.gif" alt="Dashboard: lista de chats à esquerda, o histórico do chat selecionado como uma trilha em pixel art, com placas para os pedidos e itens para cada ação, a visão do pipeline e o agrupamento por status" width="860" />

[Instalar](#instalação) · [Usar](#uso) · [Pipeline](#o-pipeline) · [Como funciona](#como-funciona) · [Roteador de skills](#roteador-de-skills) · [Visualizações](#visualizações) · [Desenvolvimento](#desenvolvimento)

</div>

---

## O que é

Um plugin do Claude Code com três partes que trabalham juntas:

| | O que faz |
| --- | --- |
| **Pipeline de agentes** | `/agent-fleet-3d:pipeline <tarefa>` mede o risco, escreve o plano, **para para você aprovar**, implementa, testa, revisa o diff, testa de novo com a base atual e abre o PR. Se algo for reprovado, a tarefa volta para o Engenheiro, até três vezes. |
| **Histórico em pixel art** | À esquerda, **todos os chats do Claude Code salvos no computador**, inclusive os que nunca usaram o plugin, com busca, agrupamento por data, projeto ou **status** e filtros. Ao clicar num chat, o histórico dele vira uma trilha num mapa de jogo dos anos 80: cada pedido seu é uma placa, cada ação do Claude é um item no chão (livro para leitura, pena para edição, espada para comando, globo para web, cristal para skill…) e cada agente ajudante é um personagem fora da trilha. O herói fica onde o chat está agora; clicar num pedido só move a câmera. O painel da direita explica tudo em português simples. |
| **Pipeline em pixel art** | É a tela de entrada: o painel abre no pipeline em andamento, e cada chat clicado também abre no dele (chat que nunca rodou o pipeline abre no histórico). É um mapa com a torre do Tech Lead, a forja do Engenheiro, o castelo do QA, o porto do DevOps e o baú do Git. O herói fica na etapa atual, que ganha a etiqueta **Agora: etapa 2 de 4**; a estrada já feita é colorida e a que falta é cinza. O que depende de você aparece em rosa, com **Sua vez**, e entre a torre e a forja há um portão que só abre quando você aprova o plano. Os subagentes trabalhando agora aparecem grandes e se mexendo no mapa, com nome, ação atual e tempo correndo na caixa de baixo, e também na lista de chats. O caminho de volta aparece quando algo é reprovado. Funciona ao vivo e também para chats antigos. |
| **Roteador de skills** | As 94 skills do [Tech Leads Club](https://agent-skills.techleads.club/skills/) ficam no plugin. Cada agente do pipeline usa as dele, e nos seus pedidos comuns um índice local escolhe a skill certa. Carregar o catálogo inteiro custaria cerca de 12.700 tokens por sessão; uma sugestão custa de 60 a 200, e nada quando nenhuma skill se aplica. |

<img src="docs/media/sua-vez.png" alt="Pipeline parado no portão: estrada colorida até o Tech Lead, cinza daí em diante, e o aviso rosa Sua vez: aprove o plano" width="860" />

<img src="docs/media/trabalhando-agora.png" alt="Subagente trabalhando agora: o QA grande e iluminado no mapa, com um cartão na caixa de baixo mostrando a ação e o tempo" width="860" />

Tudo roda na sua máquina: o dashboard só aceita conexões do próprio computador (`127.0.0.1`), e nenhum chat sai dele.

## Prints

<table>
  <tr>
    <td width="50%"><img src="docs/media/historico.png" alt="Histórico de um chat com três pedidos: placas na trilha e um item para cada ação; à direita, o pedido selecionado com o resumo, a resposta e o passo a passo" /></td>
    <td width="50%"><img src="docs/media/historico-pipeline.png" alt="Histórico de um chat que rodou o pipeline: cada agente é um personagem fora da trilha, e a revisão reprovada aparece em vermelho, com um monstro ao lado" /></td>
  </tr>
  <tr>
    <td><b>Histórico.</b> Cada placa é um pedido seu; os itens depois dela mostram o que o Claude fez, na ordem. À direita, um resumo em frases simples ("Leu 2 arquivos, editou 1 arquivo…") e o passo a passo com ícones.</td>
    <td><b>Agentes ajudantes.</b> Cada agente é um personagem: mago para o Tech Lead, ferreiro para o Engenheiro, cavaleiro para o QA e capitão para o DevOps. O que foi reprovado aparece em vermelho.</td>
  </tr>
  <tr>
    <td><img src="docs/media/retrabalho.png" alt="Mapa do pipeline: torre, forja, castelo, porto e baú do Git, com o caminho de retrabalho do castelo de volta à forja" /></td>
    <td><img src="docs/media/agrupar-status.png" alt="Lista de chats agrupada por status: Trabalhando agora, Barrado nos testes, Terminou com erro e Entregue no Git" /></td>
  </tr>
  <tr>
    <td><b>Pipeline.</b> Seu pedido passa por quatro lugares; cada um diz o que fez ("Planejou em 48s", "Aprovou em 2 min") e o caminho de retrabalho aparece quando o QA reprova.</td>
    <td><b>Agrupar por status.</b> Primeiro o que precisa de você: esperando sua resposta, trabalhando agora, barrado nos testes, terminou com erro, entregue no Git e concluído.</td>
  </tr>
  <tr>
    <td><img src="docs/media/agrupar-filtrar.png" alt="Lista de chats agrupada por projeto e filtrada para mostrar só chats com pipeline" /></td>
    <td><img src="docs/media/tema-claro.png" alt="O mesmo dashboard no tema claro" /></td>
  </tr>
  <tr>
    <td><b>Agrupar e filtrar.</b> Por data, projeto ou status, e só os ativos, com pipeline, sem pipeline ou com erros.</td>
    <td><b>Dia e noite.</b> No tema claro do sistema é dia; no escuro, é noite.</td>
  </tr>
</table>

> [!TIP]
> Quer ver antes de instalar? Baixe [`docs/demo.html`](docs/demo.html) e abra no navegador. A demo roda sozinha com pipelines simulados.

## Instalação

**Requisito:** [Node.js](https://nodejs.org) 18 ou mais, instalado no computador. Não há `npm install`.

**No app do Claude (Windows ou Mac)**
1. Baixe o zip do plugin: no GitHub, **Code → Download ZIP**. O zip baixado já serve para o upload.
2. Vá em **Personalizar → Plugins → Adicionar → Upload plugin** e escolha o zip.
3. Feche e abra o app. O plugin funciona na aba **Code**, numa sessão local.

**No Claude Code (terminal)**

```bash
/plugin marketplace add carloscjm/agent-fleet-3d
/plugin install agent-fleet-3d@agent-fleet-3d
```

Para conferir: ao digitar `/` aparecem `agent-fleet-3d:pipeline`, `agent-fleet-3d:fleet` e `agent-fleet-3d:find-skill`.

## Uso

### 1. Abra o dashboard

```
/agent-fleet-3d:fleet
```

O navegador abre o dashboard, normalmente em `http://localhost:4317`. Use `/agent-fleet-3d:fleet demo` para ver com dados simulados.

### 2. Escolha um chat

A coluna da esquerda lista todos os chats do Claude Code salvos no computador: aba Code do app, terminal e IDE. Isso inclui chats que nunca usaram o plugin.

| Controle | O que faz |
| --- | --- |
| **Buscar chats** | Procura no título, no projeto, na branch, nos prompts e nas skills usadas. Ignora acentos |
| **Agrupar** | Por data (Hoje, Ontem, Últimos 7 dias, Últimos 30 dias, meses), por projeto, **por status**, **por favoritos** ou sem grupos. Clique no nome do grupo para recolher |
| **Mostrar** | Todos, só os ativos agora, só os que rodaram o pipeline, só os que não rodaram, ou só os que tiveram erros |

A escolha de agrupamento e filtro fica salva no navegador. Cada chat mostra o status dele em uma etiqueta colorida. No agrupamento **Por favoritos**, os chats fixados no app do Claude ficam no topo, na ordem em que estão lá, e os outros vêm abaixo; o painel só lê essa lista dos arquivos do app, e fixar ou desafixar continua sendo feito nele. No agrupamento **Por status**, os grupos aparecem nesta ordem, primeiro o que precisa de você:

| Status | Quando |
| --- | --- |
| 🟡 Esperando sua resposta | O Claude parou e está aguardando você |
| 🟠 Trabalhando agora | O chat está rodando neste momento |
| 🔴 Barrado nos testes | O QA reprovou e a entrega não foi para o Git |
| 🔴 Terminou com erro | Alguma ação do último pedido falhou |
| 🟢 Entregue no Git | Passou pelo pipeline inteiro e o DevOps enviou |
| ⚪ Concluído | Conversa encerrada sem pendências |

### 3. Leia o histórico

Cada ação é um item na trilha, e a legenda embaixo do mapa usa os mesmos desenhos:

| Desenho | Significa |
| --- | --- |
| Placa | Um pedido seu. Clique para a câmera ir até ela e o texto aparecer na caixa de diálogo |
| Herói | Onde o chat está agora. **Sua vez!** em rosa quer dizer que o Claude espera você |
| Trecho cinza no fim | O que ainda vem, enquanto o chat está aberto |
| Livro | Leu um arquivo |
| Lupa | Buscou no código (procurar texto, listar arquivos) |
| Pena | Editou um arquivo |
| Pergaminho | Criou um arquivo novo |
| Espada | Rodou um comando |
| Globo | Pesquisou ou abriu uma página na web |
| Cristal | Consultou uma skill (manual de instruções) |
| Prancheta | Atualizou a lista de tarefas |
| Chave | Usou um conector (Jira, GitHub, Slack…) |
| Moeda | Qualquer outra ação |
| Personagem | Um agente ajudante que o Claude chamou |
| Caveira | Aquela ação deu erro |
| Monstro vermelho | O agente ao lado reprovou o trabalho ou deu erro |
| Brilho piscando no fim | O chat está ativo agora |

Os agentes do pipeline têm roupa própria: mago (Tech Lead), ferreiro (Engenheiro), cavaleiro (QA) e capitão (DevOps). Cada projeto fica numa região do mapa: campo, deserto ou neve.

A trilha faz curvas quando o chat é longo. Arraste ou use a roda do mouse para andar pelo mapa, e Ctrl + roda para mudar o zoom. Clique numa placa ou num pedido do painel. O painel explica em português simples o que você pediu, um resumo do que o Claude fez ("Leu 3 arquivos, editou 2 arquivos e rodou 1 comando."), o que ele respondeu, quais agentes ajudaram e o passo a passo, com ícone e duração de cada ação.

### 4. Rode uma tarefa pelo pipeline

```
/agent-fleet-3d:pipeline adicionar endpoint /health com teste
```

O chat aparece no topo da lista. Use o botão **Pipeline** para ver o mapa da entrega; os agentes trocam o trabalho por arquivos numa pasta `.agent-pipeline/<tarefa>/` do projeto, que fica fora do git.

| No pipeline | Significa |
| --- | --- |
| Casa no começo | Seu pedido. O herói sai dela com a tarefa na cabeça e anda até a etapa atual |
| Estrada colorida e estrada cinza | O que já foi feito e o que falta |
| Moldura piscando e etiqueta | A etapa atual. Amarela: o agente está trabalhando. Rosa: é a sua vez |
| Portão | Fechado até você aprovar o plano |
| Personagem grande, com luz no chão | Subagente trabalhando agora. Clique nele, ou no cartão da caixa de baixo, para ver o passo a passo |
| Torre, forja, castelo e porto | Os lugares do Tech Lead, do Engenheiro, do QA e do DevOps |
| Lugar escuro | A etapa ainda não começou; o cartão diz o que ela vai fazer ("Vai testar") |
| Luz piscando e cartão amarelo | Etapa em andamento; o cartão mostra o passo atual |
| Bandeira verde | Etapa concluída; o cartão diz o que fez e quanto levou ("Planejou em 48s") |
| Bandeira vermelha, caminho extra e monstros | O QA, a revisão do diff ou o reteste reprovou; o trabalho volta para o Engenheiro corrigir |
| Baú no fim | O Git: abre quando o DevOps enviou o commit e abriu o PR |
| Itens ao lado do personagem | As últimas ações daquela etapa |

### Comandos

| Comando | O que faz |
| --- | --- |
| `/agent-fleet-3d:pipeline <tarefa>` | Executa a tarefa pelo pipeline completo, com parada para você aprovar o plano |
| `/agent-fleet-3d:fleet` | Abre o dashboard |
| `/agent-fleet-3d:fleet demo` | Abre o dashboard com dados simulados |
| `/agent-fleet-3d:find-skill <tarefa>` | Pergunta ao roteador qual skill usar e aplica |

## O pipeline

<a href="docs/media/fluxo-completo.png"><img src="docs/media/fluxo-completo.png" alt="Fluxo completo do pipeline em cinco faixas: scout de risco, Tech Lead e segurança; sua aprovação do plano; Engenheiro; QA, revisão do diff e reteste com a base, que devolvem ao Engenheiro quando reprovam; DevOps, sinais e o seu merge" width="100%" /></a>

| Agente | Faz | Skills do Tech Leads Club | Não faz |
| --- | --- | --- | --- |
| **Scout de risco** | Dá notas de complexidade, impacto e risco, com arquivo e linha, e lista os lugares que devem mudar. Sem dado, escreve `nao-avaliado` | | Não propõe solução |
| **Tech Lead** | Escreve o `PLAN.md`: tarefas pequenas, critérios de aceite, comandos de teste e rollback. Cada proteção pedida pelo risco vira critério | `tlc-plan`, `tlc-spec-lean` quando a complexidade é alta, `create-adr` em decisões difíceis de reverter | Não escreve código nem muda nota |
| **Segurança** | Só com risco de segurança alto ou não avaliado: transforma ameaças em requisitos testáveis, que entram no plano antes da sua aprovação | `security-threat-model` | Não edita o plano |
| **Engenheiro** | Implementa o plano, escreve testes e roda testes, lint e build. No retrabalho, corrige cada falha | `tlc-implement`, `coding-guidelines` | Não faz commit nem push |
| **QA** | Verifica cada critério com evidência e roda os testes por conta própria | `spec-driven-eval`, `playwright-skill` quando há interface web | Não corrige código |
| **Revisão do diff** | Lê o diff inteiro e quem depende dele, atrás do que os testes não pegam: regressão, falha silenciosa, permissão, diferença do plano | | Não publica nada no PR |
| **Reteste com a base** | Faz o commit na branch, traz a base atual e roda os testes de novo | | Não faz push |
| **DevOps** | Envia a branch e abre o PR com `gh`. Se a base andou, volta para o reteste | `gh-fix-ci` se o CI falhar depois | Nunca força push, envia direto para `main` ou faz merge |

Os critérios das notas ficam em `pipeline/criteria.json`. Cada eixo é avaliado sozinho, o risco vale a pior dimensão, e login, permissão, pagamento, dados pessoais, acesso externo e dados sem volta são sempre risco alto. Só você muda uma nota.

O orquestrador passa só o caminho da pasta de uma etapa para a outra, nunca o relatório inteiro, para gastar menos tokens.

### Estado e sinais

`pipeline/delivery.mjs` guarda o andamento em `.agent-pipeline/<tarefa>/state.json`. Com isso, uma entrega interrompida continua de onde parou, e etapas fora de ordem são recusadas: não há código sem plano aprovado, e mudar o plano pede nova aprovação.

No fim, uma linha por entrega vai para `~/.agent-fleet/signals.jsonl`, só na sua máquina: as notas iniciais e finais, os lugares previstos e os que mudaram de fato, os caminhos que o QA e a revisão acharam sem o scout prever, e os retrabalhos. **Nada é ajustado sozinho.** Para ver os totais:

```bash
node pipeline/delivery.mjs report
```

Toda mensagem do pipeline para você termina com **Seu próximo passo**: a ação que depende de você naquele momento (decidir, aprovar, fazer o merge, liberar um acesso), com o link ou comando e o que ela destrava. Quando nada depende de você, a linha diz isso e o que está rodando.

## Como funciona

```mermaid
flowchart LR
  subgraph CC["Claude Code"]
    P["Seu prompt"]
    T["Ferramentas, subagentes, fim de turno"]
  end
  P -->|UserPromptSubmit| R["router/route-hook.mjs<br/>~76 ms, sem chamar o modelo"]
  R -->|"1 linha: skill + caminho do SKILL.md"| P
  T -->|"hooks assíncronos<br/>agent_type → etapa"| E["telemetry/emit.mjs"]
  R --> F[("~/.agent-fleet/events.jsonl")]
  E --> F
  F -->|"lê o arquivo continuamente"| S["server/server.mjs<br/>HTTP + SSE"]
  S -->|"atualização ao vivo"| U["Dashboard em pixel art"]
```

1. **Histórico.** O servidor lê os chats que o Claude Code grava em `~/.claude/projects/` (no Windows, `%USERPROFILE%\.claude\projects`), um arquivo `.jsonl` por chat, e os subagentes em `<chat>/subagents/`. Só relê o que mudou desde a última leitura e guarda um índice em `~/.agent-fleet/history-index.json`. Para chats antigos, o pipeline é reconstruído a partir do próprio arquivo.
1. **Coleta ao vivo.** Hooks do Claude Code gravam um evento compacto a cada ação: sessão, subagente, ferramenta e um resumo legível do passo (`Edit checkout.ts`, `Rodar testes`, `Delegando: mapear módulos`). Eles rodam em segundo plano e não atrasam o agente.
2. **Projeto.** O projeto é a raiz git mais próxima da pasta onde o agente está.
3. **Estado.** Um reducer (`shared/fleet-core.mjs`) transforma eventos em agentes com estado. Cada subagente do tipo `tech-lead`, `engineer`, `qa` ou `devops` vira uma etapa do pipeline daquela sessão; scout e segurança aparecem na estação do Tech Lead, e revisão e reteste na do QA; o veredito do QA é lido da última mensagem dele. O mesmo código roda no servidor e no navegador.
4. **Tela.** O servidor envia as mudanças por SSE; o mapa é desenhado em canvas 2D, com sprites próprios escritos em `ui/pixel.js`.

<details>
<summary><b>Exemplo de evento gravado</b></summary>

```json
{
  "t": 1792378255386,
  "e": "PreToolUse",
  "sid": "11111111-2222",
  "aid": "ag1",
  "at": "Explore",
  "proj": { "id": "08a36877fd", "name": "checkout-api", "root": "/home/carlos/code/checkout-api" },
  "tool": "Grep",
  "tuid": "t3",
  "step": "Grep \"<form\""
}
```

</details>

<details>
<summary><b>Regras de estado</b></summary>

- Um projeto fica na lista enquanto tiver agente ativo ou atividade na última hora.
- Um agente sem eventos há 15 minutos aparece como **sem atividade**.
- Uma nova execução do pipeline começa quando o scout ou o Tech Lead é chamado de novo depois que outras etapas já rodaram.
- A cena mostra até 4 sessões do projeto, uma por linha; as demais aparecem no painel.
- Subagentes fora do pipeline aparecem como pontos ao lado da sessão e saem 2 minutos depois de terminar.
- Cada agente guarda os últimos 40 passos; cada lugar do mapa mostra os 4 mais recentes.
- O arquivo de eventos é rotacionado em 20 MB.

</details>

## Roteador de skills

### O problema

Skills nativas do Claude Code colocam a descrição de cada skill no contexto de **todas** as sessões. Com as 94 skills da TLC, isso daria cerca de **12.700 tokens fixos**, mesmo numa conversa que não usa nenhuma.

### A solução

As skills ficam em `skills-library/`, fora do carregamento automático. A cada prompt, um hook decide **fora do modelo** se alguma skill se aplica:

```mermaid
flowchart TD
  A["Prompt"] --> B{"Comando / ou<br/>prompt curto?"}
  B -->|sim| N["Não injeta nada<br/>0 tokens"]
  B -->|não| C["Pontua as 94 skills<br/>no índice local"]
  C --> D{"Confiança"}
  D -->|baixa| N
  D -->|"vencedora clara"| S["Injeta 1 skill<br/>~60 tokens"]
  D -->|empate| L["Injeta lista curta de até 3<br/>~120 a 200 tokens"]
  S --> X{"Já sugerida<br/>nesta sessão?"}
  L --> X
  X -->|sim| N
  X -->|não| M["Claude lê só aquele SKILL.md"]
```

A pontuação combina:

- **BM25** sobre nome, descrição, cláusula *"Use when…"* e títulos de cada SKILL.md;
- **frases‑gatilho** que o próprio autor da skill escreveu entre aspas;
- **pares de termos** que aparecem juntos na descrição;
- **menção explícita** ao nome da skill;
- as regras **"Do NOT use for X (use Y)"** de cada skill, que viram penalidades e redirecionamentos;
- **português → inglês**, por um dicionário de sinônimos (`router/synonyms-pt.json`).

### Exemplos reais

```text
$ node router/route-cli.mjs "crie um ADR registrando por que escolhemos Postgres"

Skill router: the "create-adr" skill matches this request. Its instructions are at
${CLAUDE_PLUGIN_ROOT}/skills-library/creation/create-adr/SKILL.md (read that file only;
open its references/ files only if a step needs them).

(single, ~58 tokens injected)
   20.31  create-adr        [creation]
    3.15  harness-eval      [development]
    2.36  subagent-creator  [creation]
```

```text
$ node router/route-cli.mjs "decompor o monolito em módulos por domínio"

(shortlist, ~196 tokens injected)
   24.20  modular-decomposition              [architecture]
   22.17  nestjs-modular-monolith            [development]
   17.85  evolutionary-modular-architecture  [architecture]
```

```text
$ node router/route-cli.mjs "obrigado, valeu!"

Skill router: no skill clearly matches; proceed without one.
(none, ~0 tokens injected)
```

### Resultados

Medido com `npm test` sobre 49 prompts em português e inglês (`test/cases.json`):

| Métrica | Valor |
| --- | --- |
| Skill certa em primeiro lugar | **98%** |
| Skill certa dentro da lista curta | **100%** |
| Custo médio por sugestão | **~72 tokens** |
| Tempo por prompt (incluindo a partida do Node) | **~76 ms** |
| Custo de carregar o catálogo inteiro, para comparação | ~12.700 tokens por sessão |

<details>
<summary><b>As 94 skills incluídas, por categoria</b></summary>

| Categoria | Skills | Exemplos |
| --- | --- | --- |
| Development | 19 | `tlc-spec-driven`, `tlc-prd`, `docs-writer`, `jira-assistant`, `react-native-expert` |
| Go-to-Market | 18 | `ai-pricing`, `ai-cold-outreach`, `positioning-icp`, `gtm-metrics` |
| Architecture | 14 | `modular-decomposition`, `coupling-analysis`, `tactical-ddd`, `legacy-migration-planner` |
| Tooling | 8 | `mermaid-studio`, `excalidraw-studio`, `gh-fix-ci`, `chrome-devtools` |
| Quality | 7 | `the-judge`, `web-accessibility`, `seo`, `web-quality-audit` |
| Skill & Agent Creation | 6 | `create-adr`, `create-rfc`, `skill-architect`, `subagent-creator` |
| Cloud & Infrastructure | 5 | `aws-advisor`, `vercel-deploy`, `netlify-deploy`, `cloudflare-deploy` |
| Design | 4 | `frontend-design`, `figma-implement-design`, `web-design-guidelines` |
| Performance | 4 | `core-web-vitals`, `perf-lighthouse`, `perf-astro` |
| Security | 3 | `security-best-practices`, `security-threat-model`, `security-ownership-map` |
| Decision Making | 2 | `the-fool`, `the-jury` |
| Web Automation | 2 | `playwright-skill`, `demo` |
| Learning & Growth | 1 | `learning-opportunities` |
| Monitoring | 1 | `sentry` |

Catálogo completo: [agent-skills.techleads.club/skills](https://agent-skills.techleads.club/skills/)

</details>

<details>
<summary><b>Como melhorar o roteamento</b></summary>

1. Adicione o prompt que falhou em `test/cases.json`, com a skill esperada.
2. Se for vocabulário em português, inclua o termo em `router/synonyms-pt.json`.
3. Rode `npm run build:index` e `npm test`.

O teste falha se a acurácia ficar abaixo de 90%.

</details>

## Visualizações

A visão atual é um **mapa em pixel art**, no estilo dos jogos de aventura dos anos 80. Ela substituiu a cena em 3D da versão 0.7. O nome do plugin e os comandos continuam os mesmos. Todas as visões usam os mesmos dados, então adicionar uma nova não mexe na coleta.

Próximas propostas, detalhadas em [docs/visualizacoes.md](docs/visualizacoes.md):

- [ ] **Linha do tempo do pipeline**, com a duração de cada etapa e de cada retrabalho, para achar gargalos
- [ ] **Grafo de forças** ligando agentes, arquivos e skills, mostrando quando dois agentes mexem no mesmo arquivo
- [ ] **Cidade isométrica** com um prédio por projeto, para ver muitos pipelines de uma vez
- [ ] **Mapa de calor do repositório**, mostrando onde no código os agentes estão mexendo

## Configuração

| Variável | Padrão | Efeito |
| --- | --- | --- |
| `AGENT_FLEET_HOME` | `~/.agent-fleet` | Onde ficam os eventos e o cache do roteador |
| `AGENT_FLEET_PORT` | `4317` | Porta do dashboard |
| `AGENT_FLEET_REDACT_PROMPTS` | vazio | Se definida, o texto dos seus prompts não é gravado pelos hooks |
| `AGENT_FLEET_CLAUDE_DIR` | `~/.claude` | Outra pasta de dados do Claude Code para ler o histórico; aceita várias, separadas por vírgula |

## Desenvolvimento

```bash
git clone https://github.com/carloscjm/agent-fleet-3d && cd agent-fleet-3d

npm run demo          # dashboard com dados simulados
npm test              # roteador (acurácia) + estado dos agentes
npm run route -- "sua tarefa aqui"
npm run build:index   # reconstrói router/index.json
npm run build:demo    # gera docs/demo.html
npm run sync:skills   # baixa a versão mais nova das skills da TLC
```

<details>
<summary><b>Estrutura de pastas</b></summary>

```
.claude-plugin/    plugin.json e marketplace.json
hooks/hooks.json   roteador (síncrono) + telemetria (assíncrona)
agents/            tech-lead, engineer, qa e devops
skills/            pipeline, fleet, find-skill e skill-router
skills-library/    94 skills do Tech Leads Club, por categoria
router/            índice, pontuação, hook e CLI
telemetry/         captura de eventos dos hooks
shared/            estado dos agentes, leitor de histórico e dados de demonstração
server/            servidor HTTP + SSE e índice do histórico, sem dependências
ui/                dashboard: sprites (pixel.js), motor do mapa (world.js) e as duas cenas
docs/              demo autônoma, prints e propostas de visualização
test/              testes com node --test
```

</details>

## Solução de problemas

<details>
<summary><b>Não aparece nenhum chat na lista</b></summary>

A lista vem da pasta `.claude/projects` da sua conta. Ela é criada quando você usa o Claude Code pela primeira vez na aba **Code** ou no terminal. Conversas da aba de chat comum do Claude ficam na nuvem, não no computador, e por isso não aparecem. Se você usa outra pasta de dados, defina `AGENT_FLEET_CLAUDE_DIR`.

</details>

<details>
<summary><b>O estado ao vivo não aparece</b></summary>

Veja se `~/.agent-fleet/events.jsonl` cresce enquanto o agente trabalha. Se não crescer, os hooks não estão rodando: confira `/hooks` no Claude Code e se o `node` está no PATH do terminal onde o Claude Code foi aberto.

</details>

<details>
<summary><b>A porta 4317 está ocupada</b></summary>

```bash
AGENT_FLEET_PORT=4400 node server/server.mjs --open
```

</details>

<details>
<summary><b>O fluxo não aparece, só a sessão principal</b></summary>

As estações acendem quando os subagentes `tech-lead`, `engineer`, `qa` e `devops` rodam, então use `/agent-fleet-3d:pipeline`. Separar os passos por subagente depende dos campos `agent_id` e `agent_type` que o Claude Code envia nos hooks; versões antigas não enviam, então atualize o Claude Code.

</details>

<details>
<summary><b>A skill sugerida não foi a ideal</b></summary>

O roteador é lexical: entende bem pedidos que usam o vocabulário das skills e menos bem pedidos muito indiretos. Em caso de dúvida ele oferece uma lista curta ou não sugere nada. Use `/agent-fleet-3d:find-skill <tarefa>` para forçar uma busca, ou cite o nome da skill no pedido. Veja também [como melhorar o roteamento](#roteador-de-skills).

</details>

## Créditos e licença

- Skills em `skills-library/`: © [Tech Leads Club](https://github.com/tech-leads-club/agent-skills), licença MIT ([LICENSE-TLC](skills-library/LICENSE-TLC)). O commit de origem fica em `skills-library/.source-commit`.
- Todos os desenhos são originais, feitos para este projeto. As fontes [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) e [VT323](https://fonts.google.com/specimen/VT323) vêm do Google Fonts (licença OFL).
- Restante do projeto: [MIT](LICENSE) © Carlos.
