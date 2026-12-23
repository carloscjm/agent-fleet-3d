# Propostas de visualização

O dashboard mostra o histórico de cada chat e o pipeline como mapas em pixel art. As demais abaixo são direções para as próximas versões; todas consomem o mesmo `projectDetail()` de `shared/fleet-core.mjs`, então trocar ou somar uma visão não mexe na coleta.

## Implementadas

**Histórico do chat.** Uma trilha por chat: cada pedido é uma placa, cada ação um item que diz o que ela é (livro, lupa, pena, pergaminho, espada, globo, cristal, prancheta, chave) e cada agente ajudante um personagem fora da trilha, com a roupa da sua etapa no pipeline. Vale para qualquer chat salvo no computador, com ou sem o plugin. Os mesmos desenhos aparecem na legenda e no painel da direita.

**Mapa do pipeline.** Uma entrega por mapa: sua casa → torre do Tech Lead → forja do Engenheiro → castelo do QA → porto do DevOps → baú do Git, ligados por uma estrada. O herói leva a tarefa até a etapa atual, marcada com "Agora: etapa 2 de 4". A estrada percorrida é colorida e a que falta é cinza. Um portão entre a torre e a forja só abre quando você aprova o plano, e tudo que depende de você aparece em rosa, com "Sua vez", no mapa, na lista e no painel. Lugar cinza ainda não começou, bandeira verde terminou e bandeira vermelha reprovou; nesse caso abre um caminho do castelo de volta à forja. Quem está trabalhando agora aparece grande, se mexendo, com a luz acesa no chão; a caixa de baixo tem um cartão por agente, com a ação atual e o tempo. É esta tela que abre primeiro. Ao lado de cada personagem ficam as últimas ações dele.

As visões anteriores, **Órbitas** e **Trilhas**, foram substituídas pelo fluxo na versão 0.3.0, e o fluxo em 3D deu lugar ao pixel art na 0.8.0.

## Próximas sugestões

**1. Grafo de forças 3D (3d-force-graph).** Nós para agentes, arquivos e skills; arestas quando um agente lê ou edita um arquivo. Mostra colisões (dois agentes editando o mesmo arquivo) e quais skills estão em uso. Custo: médio, a biblioteca resolve o layout.

**2. Cidade isométrica.** Cada projeto é um quarteirão, cada agente um prédio; altura = número de ferramentas, andares acesos = passo atual, cor = estado. Boa para uma "visão de frota" com muitos projetos ao mesmo tempo, em monitor de parede.

**3. Linha do tempo do pipeline.** Uma barra por etapa, com a duração de cada tentativa; retrabalhos aparecem como barras repetidas do Engenheiro e do QA. Responde onde o pipeline perde mais tempo.

**4. Hélice do tempo.** Os passos de um agente sobem numa espiral ao longo do eixo Y (tempo); voltas mais largas = passos mais longos. Bonita para replay de uma sessão inteira com um controle de linha do tempo.

**5. Metrô.** Cada agente é uma linha de metrô; ferramentas são estações e delegações viram baldeações para a linha do subagente. Legível em 2.5D, ótima para explicar a execução a quem não é técnico.

**6. Mapa de calor do repositório.** A árvore de diretórios do projeto como blocos empilhados (treemap 3D); blocos brilham quando um agente lê ou edita o arquivo. Responde "onde no código os agentes estão mexendo".

## Ideias transversais

- **Replay**: os eventos já ficam em `~/.agent-fleet/events.jsonl`; um controle de tempo pode reproduzir qualquer sessão em qualquer visão.
- **Custo**: somar tokens por agente (via `transcript_path`) e usar como tamanho do corpo.
- **Ações**: botão para abrir o terminal da sessão ou interromper um agente travado (exige integração com o Claude Code além dos hooks).
