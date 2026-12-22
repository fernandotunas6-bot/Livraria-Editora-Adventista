# Colportagem e registo da Igreja

Guia para quem gere o painel. Em **Painel → Igreja → Registo da Igreja**.

## 1. Registo da Igreja

A colportagem assenta nesta estrutura. Cada colportor pertence a uma igreja, cada igreja a um distrito e cada distrito a um campo e a uma província.

```
Campo (União / Associação / Missão)
  └─ Distrito pastoral ── província e município (sede)
       ├─ Pastor titular (um de cada vez) e associados
       └─ Igrejas ── município
```

- **Províncias e municípios** são os do RGPH-2024, as mesmas tabelas das moradas de entrega.
  - O município de uma igreja ou de um distrito tem de pertencer à província escolhida; a base de dados recusa o contrário.
- **Distritos com o mesmo nome** podem existir em províncias diferentes: há "Distrito Centro" no Huambo e no Cuito.
- **Pastores:**
  - Cada pastor tem cargo, campo, província, telefone e "local de serviço". O local de serviço serve para quem não está num distrito, como o ISPAB, a Livraria ou a Missão.
  - O distrito de cada pastor atribui-se em **Distritos → ⇄ (transferir)**. A atribuição anterior fica no histórico (botão do relógio na lista de pastores), com as datas.
  - As **notas de avaliação** que vinham no `pastores.json` **não são importadas**.
- **Fundir:** quando o mesmo distrito ou o mesmo pastor aparece duas vezes, use ⑂ no que fica. As igrejas, as atribuições e os delegados passam para esse, e o outro é apagado. Uma fusão não se desfaz.
- **Desactivar em vez de apagar:** um distrito com igrejas não se pode apagar. Desactivado, sai das listas, mas o histórico mantém-se.
- **Excel:** cada lista exporta o que está filtrado.

### Importar os ficheiros

1. Abra o separador **Importar** e escolha o `churches.json` e/ou o `pastores.json`.
2. Confirme o **campo por omissão** (por exemplo, "Missão Centro"). É usado pelos distritos e pastores que não indicam outro.
3. Reveja a pré-visualização. Os **avisos** dizem o que precisa de confirmação:
   - pastores distritais com "Huambo" no lugar do distrito: ficam sem distrito, e atribui-se depois;
   - telefones repetidos;
   - números em sequência (924700000…), que parecem preenchidos à mão.
4. Reveja os **"Parecidos"**: nomes que talvez sejam o mesmo distrito ou a mesma pessoa, como "Calenga" e "Calenga e Lepi", ou "Feka" e "Feca". Não se juntam sozinhos. Depois de importar, use **Fundir**, ou corrija o delegado na igreja.
5. Carregue em **Importar**. O que já existe não é duplicado, por isso pode importar-se outra vez sem perigo.

Os dois ficheiros têm telefones e avaliações e **não vão para o repositório** (estão no `.gitignore`).

### Quem pode

| Permissão (Utilizadores → gestor) | Pode |
|---|---|
| **Registo da Igreja** | Ver e alterar campos, distritos, igrejas e pastores; importar |
| **Colportagem** | Ver o registo, sem alterar (precisa das igrejas para os colportores) |
| Administrador | Tudo |

Os clientes e os visitantes não vêem nada disto. Os telefones dos pastores só aparecem a quem tem uma destas permissões.

## 2. Colportores

Em **Painel → Igreja → Colportagem**.

### O link de candidatura

`livrariaadventista.com/colportor/candidatura` (também `/ser-colportor`).

- É **diferente do registo de clientes**: quem o abre candidata-se a colportor e **não precisa de conta**.
- O separador **Links** tem o link geral e um link por igreja (`?igreja=001`), que abre o formulário com a igreja já escolhida. Serve para os pastores partilharem por WhatsApp.
- O formulário pede:
  - nome e telefone (WhatsApp); o email é opcional;
  - província → município → igreja;
  - o pastor ou ancião que recomenda (a lista mostra os do distrito da igreja);
  - como quer trabalhar (Aspirante, Estudante ou Tempo parcial) e as horas por semana;
  - a escola, se for estudante;
  - a motivação;
  - o consentimento para o tratamento dos dados.
- Um telefone só pode ter uma candidatura ou ficha em aberto.
- Em **Definições** pode fechar as candidaturas e pôr uma nota no topo do formulário.

### Da candidatura ao colportor

1. **Candidaturas:** abra a ficha.
   - Confirme a recomendação com o pastor e marque "Recomendação confirmada".
   - Use **Pôr em análise**, **Aprovar** ou **Recusar** (recusar pede o motivo).
2. **Aprovar** dá o **código de colportor `CPT-0001`**, `CPT-0002`… O código nasce só na aprovação, por isso as candidaturas recusadas não gastam números, e **nunca muda**. Na aprovação, o colportor fica com a categoria que pediu.
3. **Convite:** na ficha, **Gerar convite** → **Enviar por WhatsApp**.
   - O colportor abre o link, entra (por exemplo com o Google) e a conta fica ligada ao código.
   - O convite é de uso único e vale 14 dias (configurável). Gerar outro invalida o anterior.
4. **Área do colportor** (`/colportor`): o código, a categoria, a igreja e as percentagens em vigor para ele, e o histórico.

Os estados possíveis são candidatura, em análise, activo, suspenso, inactivo e recusado. Suspender e desactivar pedem o motivo. Tudo fica no **histórico** da ficha: quem, quando e porquê.

Um colportor **não** ganha acesso ao painel: é um cliente com uma ficha de colportor ligada.

### Categorias

As categorias seguem a Working Policy da Igreja (FP 70):

| Categoria | Quando |
|---|---|
| Aspirante | Novo, com cartão de identificação |
| Estudante | Plano de bolsa: trabalha nas férias para pagar os estudos |
| Tempo parcial | Não cumpre as horas de tempo inteiro |
| Licenciado | Cumpriu os requisitos do campo |
| Credenciado | 12 meses ou mais e os requisitos do campo |

A categoria muda-se na ficha, com motivo. O separador **Reclassificação** sugere as mudanças a partir das horas dos relatórios validados, com os requisitos em **Definições** (ver a secção 3). A decisão é sempre da equipa.

### Percentagens

Em **Percentagens**:

- **Matriz categoria × modo de venda.** Os modos são consignação, compra com desconto e venda no site.
  - Clique numa célula para definir a percentagem e a data a partir da qual vale.
  - A negrito está o que tem regra própria; o resto herda da linha "Todas as categorias" ou da percentagem base.
- **Por tipo de produto:** por exemplo, as Bíblias com outra percentagem.
- **Percentagem própria de um colportor** (na ficha dele): ganha sempre às regras. Pode ser só para um modo ou um tipo de produto.
- **Ordem de decisão:** percentagem própria → regra mais específica (categoria pesa mais do que tipo de produto, e este mais do que modo de venda) → percentagem base.
- **Mudar não reescreve o passado.** A regra antiga fica até à véspera da nova data, e cada venda guarda a percentagem com que foi feita.
- **Simular:** escolha um colportor, um produto, um modo e uma data. "Confirmar na base de dados" pergunta à base de dados, que é quem decide de facto.

Enquanto não houver percentagens, todos ficam com 0% e o painel avisa.

## 3. Livros, relatórios e contas

### Guias (separador "Guias e stock")

Há três tipos de guia, cada uma numerada (`GUI-000001`) e imprimível, com espaço para as duas assinaturas:

| Guia | O que faz | Na conta do colportor |
|---|---|---|
| **Entrega à consignação** | Os livros saem do stock da loja e ficam a cargo do colportor | + preço de capa |
| **Devolução** | O colportor devolve livros que tinha à consignação; voltam ao stock da loja | − preço de capa |
| **Compra com desconto** | O colportor compra os livros com o desconto da sua percentagem e fica com eles | + preço com desconto |

- O preço é sempre o **preço de capa** do catálogo, sem as promoções do site, porque é a esse preço que o colportor vende.
- Produtos com tamanhos ou variantes (t-shirts, uniformes) não entram em guias.
- **Limite em consignação:** se o saldo do colportor passar o limite (na ficha dele, ou o das Definições), a entrega é recusada. Com 0 não há limite.
- Cada movimento fica também no histórico de stock da loja, com o número da guia.
- **O colportor é avisado na hora** (19/12): cada guia gera um aviso na área dele e na app (o sino, em tempo real, e
  o push/WhatsApp do canal da colportagem). «Guia GUI-000012: 15 livros à consignação», com o valor e a loja, abre os
  Livros; a devolução e a compra abrem os Levantamentos. A guia automática de uma entrega feita não avisa (o aviso da
  entrega já disse tudo). Um erro no aviso nunca desfaz a guia.

### Guias emitidas no KanGest (19/12)

A loja emite a guia no KanGest: **Livraria → Loja online → Colportores**, com a conta do site de quem está ao balcão
(precisa da permissão «Colportagem» no site e, no KanGest, de «Saídas de stock» ou «Entradas de stock»).

1. Escolhe o colportor (os da loja primeiro, com o que têm em mão e o saldo; os parados só aparecem se ainda têm livros
   para devolver).
2. Escolhe o tipo: consignação, devolução ou compra.
3. Junta os livros pelo código de barras ou pela pesquisa (na devolução, diz quantos de cada livro que o colportor tem).
4. «Emitir a guia»: a guia sai no site (o mesmo stock, conta, limite e aviso do painel) e no KanGest sai o documento de
   stock — **SS** (Saída de Stock) na consignação e na compra, **ES** (Entrada de Stock) na devolução —, com o número da
   guia na referência e nas observações. O stock da loja acompanha, e a sincronização leva-o ao site.

- Os livros vão pela **referência do KanGest** (`stock_books.kigest_ref`): um artigo que o site não conhece é recusado,
  e nada sai.
- Na saída, o KanGest confirma a existência na loja **antes** de ir ao site. Se o site recusar (stock, limite, colportor
  parado, sem permissão), nada sai em lado nenhum.
- Se a guia sair no site e o documento de stock falhar, o KanGest diz qual guia é e pede para emitir o documento à mão
  (a guia não se desfaz).
- A guia fica na loja do KanGest (o nome que o site mandou ao emparelhar); sem ela, na loja do colportor.
- Funções do site: `colporteur_guias_kangest_lista`, `colporteur_em_mao_kangest` e
  `colporteur_issue_document_kangest` (migração 20261219110000). No KanGest: `loja.conta.colportores`,
  `loja.conta.colportor.em_mao` e `loja.conta.colportor.guia` (`src-tauri/src/sinc/pessoa.rs`); o ecrã é
  `src/components/GuiasColportor.tsx`. A ligação `/admin?tab=colportagem&vista=guias` do site abre este ecrã no KanGest.

### O balcão do colportor: vender, encomendas, clientes e pedidos (22/12)

Na área do colportor (`/colportor`) e na app. É o registo do próprio colportor: **não mexe no stock à consignação nem na
conta**. Isso continua a acontecer só quando a equipa valida o relatório da semana, que já traz estas vendas.

| Ecrã | O que se faz |
|---|---|
| **Vender** (`?tab=vender`) | Escolhe os livros que tem em mão (à consignação ou próprios), diz quanto recebeu e como, e regista. À consignação o preço é o de capa; nos próprios pode mudar. Quem fica a dever tem de ter cliente. |
| **Vendas** (`?tab=vendas`) | O dia, a semana, o mês e o que falta receber; recebe o resto de uma venda, reenvia o recibo ou anula com o motivo. |
| **Encomendas** (`?tab=encomendas`) | O que os clientes pediram, para quando, e se os livros chegam. «Entregar» passa a venda; «Pedir à livraria» leva os que faltam para o pedido. |
| **Clientes** (`?tab=clientes`) | Contacto, compras e dívida. Só o próprio colportor os vê; a equipa não. |
| **Pedir livros** (`?tab=pedir`) | Pede livros à livraria, à consignação ou para comprar, e vê a resposta. |
| **Avaliações** (`?tab=avaliacoes`) | As dos clientes do site e as das vendas em mão. |

- **Sem Internet:** as vendas, os clientes e as encomendas ficam no telemóvel, contam logo no que tem em mão e seguem
  sozinhos quando a rede volta. Reenviar a mesma venda não a repete. Receber, anular e pedir livros precisam de rede.
- **Relatório da semana:** os livros vendidos no balcão já lá estão («N do balcão») e a quantidade não desce abaixo deles.
  Se a semana já foi enviada, a venda fica no balcão e o Início avisa que falta corrigir o relatório.
- **Recibo:** depois da venda, «Enviar o recibo por WhatsApp» manda a ligação `/recibo/<código>`. O cliente abre-a sem
  conta, vê os livros e o que falta pagar, e dá as estrelas. Estas avaliações aparecem à parte: não contam para a média
  do cartão nem para os pontos.
- **A equipa atende os pedidos** em **Colportagem → Livros e dinheiro → Guias e stock**, no bloco «Pedidos dos
  colportores». Cada livro já vem com o que há em stock; «Emitir guia» faz a guia normal e fecha o pedido, «Recusar» pede
  o motivo, que o colportor lê. Uma guia emitida no KanGest com os mesmos livros também fecha o pedido. A vista mostra o
  número dos que esperam e a equipa recebe o aviso «Pedido de livros de colportor».
- **No Resumo**, «Vendas em mão, últimos 30 dias» mostra os totais por colportor, sem os clientes.
- **Na ficha do colportor**, a equipa vê as avaliações das vendas em mão e pode ocultá-las.

**A navegação da área** (22/12): no computador, um menu à esquerda com oito secções (Início, Vender, Encomendas, Clientes,
Livros, Trabalho, Comunidade, Conta e perfil) e as vistas de cada uma em separadores. No telemóvel, a barra tem Início,
Trabalho, Vender, Conversas e Mais; o «Mais» traz as outras por grupos. Os endereços antigos (`?tab=…`) continuam a abrir.

### Relatórios de levantamento por colportor (19/12)

**Colportagem → Levantamentos** no painel e **Levantamentos** na área do colportor (no «Mais» da app). Por período
(este mês, o mês passado, 30 ou 90 dias, este ano; até 400 dias):

- **Livros levantados**: cada livro, quanto levantou, vendeu, devolveu, comprou e tem em mão, com o valor;
- **Dinheiro**: o saldo no início e no fim, o entregue, o pago ao colportor, as comissões, os portes, o levantado e o
  devolvido, com cada movimento da conta;
- **Encomendas levantadas** na loja para entregar (entregas por colportor com a recolha na loja);
- as **guias** do período, com a loja.

O painel mostra o resumo de todos os colportores (filtro por loja, totais) e abre o de cada um. Os dois imprimem (com as
assinaturas) e descarregam em Excel (CSV). Na área do colportor actualiza-se sozinho quando chega um aviso.
Funções: `colporteur_levantamentos(p_colporteur, p_desde, p_ate)` (a equipa, ou o próprio colportor sem id) e
`colporteur_levantamentos_resumo(p_desde, p_ate, p_store)` (só a equipa); migração 20261219100000.

### Relatório semanal

O colportor envia-o na sua área (`/colportor`), pelo telemóvel. A equipa pode lançá-lo por quem não tem telemóvel ("Lançar por um colportor"). O relatório tem:

- horas, casas ou famílias visitadas, orações, literatura oferecida, inscrições em estudos bíblicos, interessados e baptismos (as perguntas do relatório de Evangelismo pela Literatura);
- **vendas à consignação**: só dos livros que tem em mão, e nunca mais do que tem;
- **vendas de livros que comprou**: contam para as estatísticas, mas não mexem em dinheiro, porque já os pagou;
- **interessados** (nome, telefone, bairro), para a equipa encaminhar ao pastor do distrito;
- notas e experiências da semana.

O fluxo é: rascunho → **enviado** → a equipa **valida** ou **devolve** com o que corrigir.

- Só a validação mexe em valores: as vendas à consignação saem do stock em mão e a comissão entra na conta.
- A percentagem usada é a que vigorava no **último dia da semana** do relatório.
- O separador mostra quem não enviou relatório nas duas últimas semanas fechadas.

### As missões confirmam, a livraria valida (2/12)

Pedido do dono a 2/12; migração `20261202230000_colportagem_missoes_horas_e_fotos`.

- **Quem responde por cada missão:** em **Colportagem → Missões**, quem gere a colportagem junta à Missão Centro, Litoral ou Sul as contas que a representam (director de publicações, secretário ou auxiliar).
  - A conta tem de ser de gestor e ter a permissão **«Colportagem da missão»** (Utilizadores → a pessoa → permissões).
- **O que a missão vê:** a Colportagem só com o Resumo, os Colportores (a ficha só para ler), os Relatórios e os Interessados, e só dos colportores da sua missão.
  - A missão de cada colportor é a da sua igreja. Sem igreja no registo, é a da sua província.
  - Não vê as guias, as contas, as percentagens, as comissões nem as vendas no site.
- **O fluxo:** o colportor envia → a missão **confirma** (com uma nota, se quiser) ou **devolve** («Missão: …») → a livraria **valida**.
  - A missão recebe o aviso no sino quando chega um relatório.
  - Um relatório enviado de novo perde a confirmação.
- **A regra** «A livraria só valida um relatório depois de a missão o confirmar» está ligada por omissão (Definições).
  - Só vale para as missões que têm equipa: uma missão sem ninguém não atrasa a validação.
  - Para desligar a regra: Colportagem → Definições.
- **Relatório geral e individual:**
  - No Resumo há o filtro **Missão**. A impressão leva o cabeçalho do modelo em papel do Departamento de Publicações («UNIÃO SUDOESTE DE ANGOLA · MISSÃO CENTRO · DEPARTAMENTO DE PUBLICAÇÕES») e as assinaturas da missão.
  - Por colportor, o botão da impressora dá o **relatório individual** do período: uma linha por semana com o estado e a confirmação da missão, os totais dos validados, as horas contadas na aplicação e as experiências. Assinam o colportor, o pastor da igreja e o director de publicações.

### Na aplicação: o Trabalho, à mão ou a folha em papel (2/12)

A área do colportor (`/colportor`) abre agora em **Trabalho**:

- **«Começar o trabalho»** conta o tempo e para nas **pausas**.
  - Botões grandes registam as visitas, as orações, a literatura oferecida, os estudos bíblicos e os interessados.
  - Pode-se escrever o local.
  - **«Terminar»** fecha a sessão (no máximo 24 horas).
- **Sem Internet:** a sessão vive no telemóvel (as horas de início e das pausas, não um contador). Fechar a aplicação ou ficar sem rede não perde nada.
  - As sessões terminadas esperam numa fila e seguem sozinhas quando a ligação volta.
  - O identificador de cada sessão não a deixa duplicar.
- **Esqueci-me de começar:** regista-se à mão o dia, as horas e os números.
- **No Relatório**, «Usar o que contei» passa as horas da semana (à meia hora) e os números para o formulário. O colportor confere e envia.
- **A folha em papel:**
  - «Folha em branco» imprime o relatório semanal com o nome, a semana e um **código QR**.
  - Depois de escrita à mão, «Fotografar a folha» junta a fotografia ao relatório (até 6), num balde **privado**. Vêem-na só o colportor, a livraria e a missão.
  - O QR leva a fotografia à semana certa e recusa a folha de outro colportor.
  - A equipa e a missão vêem as fotografias e as horas contadas ao abrir o relatório.
  - **A leitura automática dos números** (decisão do dono a 2/12) é feita pelo telemóvel, na aplicação Android:
    - o leitor de texto do Google (ML Kit, pelos Google Play Services) no plugin `LeitorDeTexto`
      (`app/mobile/android/…/LeitorDeTextoPlugin.java`). Lê sem Internet e a fotografia não vai a lado nenhum;
    - o site procura o rótulo de cada caixa e o número escrito à mão à direita dele (`lib/leituraDaFolha.js`);
    - os campos vazios do formulário ficam já com o que se leu; os que o colportor já tinha escrito com outro número
      aparecem para ele escolher («Usar todos os números da folha»);
    - os algarismos à mão nem sempre saem certos: o colportor confere antes de enviar, e a equipa vê a fotografia.
  - No site, no iPhone e numa aplicação Android antiga (antes do APK com o plugin) não há leitor: o colportor escreve os
    números a olhar para a fotografia, como antes. Precisa do **APK novo** (workflow «App Android»).

### Campanhas, grupos e conversas (2/12)

Pedido do dono a 2/12; migração `20261202233000_colportagem_campanhas_grupos_conversas`.

- **Campanhas** (Colportagem → Campanhas e grupos):
  - têm nome, descrição, missão (ou toda a livraria), início, fim e metas (horas, livros, vendas);
  - a livraria cria para todas as missões; a missão cria as suas;
  - os colportores vêem as da sua missão e as da livraria, em **Grupos** na aplicação.
- **Grupos:**
  - a livraria ou a missão cria o grupo (de uma campanha ou não) e escolhe o **líder**, que entra como membro;
  - o líder junta e retira colegas da sua missão na aplicação; a livraria e a missão fazem-no no painel, também de
    outras missões;
  - cada grupo mostra as horas (as dos relatórios validados ou as contadas na aplicação, as que forem mais), as
    visitas, os estudos e as vendas, a classificação dos membros e a barra da meta (a meta da campanha dividida pelos
    grupos).
- **Conversas** (na aplicação, em «Conversas»; no painel, em Colportagem → Conversas):
  - **do grupo:** os membros; a livraria e a missão do grupo também lêem e escrevem;
  - **com a equipa:** o colportor com a livraria e a sua missão. Cada mensagem do colportor avisa a equipa no sino
    («Mensagem de colportor»);
  - **com um colega:** dois colportores activos da mesma missão ou de um grupo em comum. **Nem a livraria nem a
    missão as lêem.**
  - As mensagens chegam na hora (o sinal pelo canal de cada conta) e, sem ele, de 12 em 12 segundos.
  - Quem tem a conversa por ler recebe um aviso no sino e no telemóvel, um por conversa até a ler.
  - Há no máximo 20 mensagens por minuto por pessoa, com até 2000 caracteres cada.
  - Desde 22/12 o mesmo ecrã traz também a sala dos leitores, as mensagens privadas da comunidade e os pedidos à livraria da
    mesma conta: [CONVERSAS.md](CONVERSAS.md).

### Interessados para os pastores (vista "Interessados")

Os colportores escrevem no relatório semanal as pessoas que pediram estudos bíblicos, visita ou oração (nome, telefone, bairro e pedido). A vista **Interessados** junta-as por **distrito**, para a equipa as encaminhar ao pastor:

- **O distrito** é o da igreja do colportor. O **pastor** é o titular em funções do distrito (Registo da Igreja → Distritos); sem titular, um associado.
- **Período:** as últimas 4 semanas (por omissão), um mês à escolha (as semanas com a quinta-feira nesse mês, como no relatório mensal) ou desde o início. Filtro por distrito e procura por nome, telefone ou bairro.
- **Contam os relatórios enviados e os validados.** Os que vêm de um relatório por validar têm a etiqueta «por validar». A mesma pessoa (o mesmo telefone ou, sem telefone, o mesmo nome) no mesmo distrito aparece uma vez, com o relatório mais recente e o número de relatórios em que apareceu.
- **Em cada distrito:**
  - **Enviar ao pastor** abre o WhatsApp para o telefone do pastor, com a lista já escrita: nome, telefone, bairro, pedido, quem a encontrou e a semana. Uma mensagem leva no máximo 40 pessoas e diz quantas ficaram de fora.
  - **Copiar texto** copia a mesma mensagem, para outro meio.
  - **Imprimir** dá a folha do distrito, com o pastor e o espaço para assinar.
- **Imprimir** (em cima) dá uma página por distrito; **Excel** dá a lista com o distrito e o pastor de cada pessoa.
- Um distrito sem pastor no registo, ou um pastor sem telefone, não tem o botão do WhatsApp, e o ecrã diz onde se corrige. Os colportores sem igreja no registo ficam em «Sem distrito».
- A lista vê-se com a permissão **Colportagem**, a mesma dos relatórios. Não muda nada na base de dados: as mensagens saem do telemóvel ou do computador de quem as envia.

### Contas (separador "Contas")

Cada colportor tem uma conta corrente:

- **saldo positivo** = deve à Livraria (livros à consignação, ou vendidos e por pagar);
- **saldo negativo** = a Livraria deve-lhe (por exemplo, comissões de vendas no site).

Exemplo: leva 10 livros de 1 000 Kz (+10 000), vende 6 a 30% (−1 800 de comissão), paga 4 200 (−4 200) e devolve 4 (−4 000). O saldo fica em 0.

- **Registar pagamento:** recebido do colportor, ou pago ao colportor, com o método (numerário, Multicaixa Express, transferência) e a referência.
- **Correcção à mão:** só com explicação, e fica no extracto.
- **Extracto** para imprimir, com o saldo depois de cada movimento e os livros em mão. O colportor vê o mesmo extracto na sua área.

### Reclassificação

A Working Policy reclassifica os colportores no início de cada ano. O separador sugere, para cada colportor activo:

- Estudante mantém-se;
- média abaixo das horas de tempo inteiro (com pelo menos 4 relatórios) → **Tempo parcial**;
- meses e horas de Credenciado → **Credenciado**; de Licenciado → **Licenciado**.

Os requisitos estão em **Definições**. Cada sugestão aplica-se uma a uma, com o motivo no histórico.

## 4. Vendas no site e resumo

### Vendas no site com o código do colportor

- Cada colportor tem um **link de vendas** na sua área: `livrariaadventista.com/?c=CPT-0007`. Pode copiá-lo ou partilhá-lo por WhatsApp.
- Quem abre o link fica com o código guardado no browser durante 30 dias. No checkout aparece o campo **"Código do colportor (opcional)"** já preenchido. O cliente também o pode escrever à mão.
- A base de dados confirma o código. Um código errado, de um colportor que não está activo, ou do próprio colportor a comprar com a sua conta, é ignorado: **nunca impede a compra**, só não dá comissão. Para comprar para si, o colportor usa a guia de compra com desconto.
- **A comissão entra na conta do colportor quando a encomenda está paga e entregue.** Calcula-se com a percentagem do modo "Venda no site", por tipo de produto, em vigor no dia da encomenda, sobre o valor dos produtos (sem portes).
- Se depois a encomenda for cancelada ou reembolsada, a comissão é anulada com uma correcção no extracto.
- O colportor vê as suas encomendas do site (número, data, valor, estado e comissão paga, prevista ou anulada), **sem os dados do cliente**.
- **Encomenda sem o código:** em Contas → colportor → "Encomenda do site sem o código", com o número da encomenda. Precisa da permissão "Encomendas", e só funciona enquanto a comissão não tiver entrado.

### Resumo e relatório mensal

O separador **Resumo** tem:

- os números do momento: colportores activos, candidaturas e relatórios por decidir, livros à consignação e quanto há a receber;
- uma tabela **por colportor, loja, igreja, distrito, província ou campo**, com uma linha de total, para **este ano**, **um mês** (o relatório mensal), os **últimos 3 meses** ou **desde o início**. As colunas são as perguntas do relatório: relatórios, horas, visitas, orações, literatura oferecida, estudos bíblicos, interessados e baptismos, e depois as vendas dos relatórios, as vendas no site e a comissão;
- **Imprimir** (A4 deitado, com os totais, as notas do período e o espaço para as assinaturas da Livraria e do Director de Publicações; guarda-se em PDF pelo browser) e **Excel**.

**Relatório mensal** (período «Um mês», e escolhe-se o mês, por exemplo Novembro de 2026):

- **As semanas do mês.** Os relatórios são semanais, de segunda a domingo, e uma semana pode ter dias de dois meses. Cada semana conta inteira para o mês da sua **quinta-feira**, por isso um mês tem 4 ou 5 semanas, e nenhuma semana fica de fora nem conta duas vezes. Novembro de 2026 tem 4 semanas, de 02/11 a 29/11. A semana de 30/11 a 06/12 conta para Dezembro.
- **Por colportor**, a coluna Relatórios diz quantas semanas do mês têm relatório validado, por exemplo «3/4».
- **Só contam os relatórios validados.** Se houver relatórios do mês por validar, o ecrã avisa quantos são, e a impressão também.
- **As vendas no site** são as encomendas com o código do colportor feitas do dia 1 ao último dia do mês (em hora de Angola), sem as canceladas nem as reembolsadas. A comissão do site é a que já entrou na conta corrente (a encomenda paga e entregue). Com esta função, as vendas no site entram em qualquer período, e não só em «Este ano».
- Os meses que se podem escolher vão do mês actual até ao primeiro com relatórios ou com colportores a começar.

O painel abre no Resumo, ou nas Candidaturas quando há alguma por decidir.

### Avisos e atalhos

- **Avisos à equipa:** uma candidatura nova e cada relatório enviado geram um aviso no sino do painel para os administradores e para os gestores com a permissão "Colportagem". Saem também por email, WhatsApp ou push, conforme a equipa de cada pessoa em "Equipas e alertas". Abrir o aviso leva ao separador Colportagem.
- **Rodapé do site:** "Ser colportor", na coluna "Comprar", leva à candidatura.
- **Perfil:** quem é colportor vê o atalho "Área do colportor" no seu perfil.
- **Avisos ao colportor (19/12):** as guias (de cada tipo) e o relatório validado ou devolvido. O devolvido traz a
  razão e abre a semana certa no Relatório (`/colportor?tab=relatorio&semana=AAAA-MM-DD`). A área do colportor
  recarrega-se quando chega um aviso (o sinal `avisos` do canal da conta).

## 5. Entregas por colportor

Decisões do dono (2026-11-08). Migrações `20261108100000_entregas_por_colportor.sql` e `20261108170000_entregas_refinamento.sql` (mínimo por entrega, entrega dada por outra pessoa, o gatilho que compara valores, o quadro da equipa e os sinais em tempo real) , `20261108200000_entregas_casos_limite.sql` (reembolso e colportor que deixa de estar activo) e `20261108220000_entregas_loja_e_robustez.sql` (a loja de levantamento, o pagamento protegido, as encomendas com edição digital e a posição de quem entrega).

**Que encomendas vão a um colportor.** Só as entregas ao domicílio (normal ou expressa) **já pagas**: por transferência confirmada, pelo gateway ou ao balcão, ou porque o total baixou e o que já foi pago chega. As de pagamento na entrega ficam com a loja, porque o colportor não recebe dinheiro dos clientes. Os levantamentos na loja nunca vão a colportores.

**Quem recebe a oferta.** O colportor activo mais próximo do cliente, com conta ligada e com «Recebe entregas» ligado:
1. muito perto por GPS (até `delivery_near_km`, 15 km por omissão), quando o cliente partilhou a localização no checkout e o colportor registou a dele;
2. depois, o do mesmo município de entrega;
3. depois, perto por GPS (até `delivery_max_km`, 50 km);
4. por fim, o da mesma província.

**Quem não tem os livros nem loja ao alcance não recebe a oferta**: não a podia cumprir, e o cliente perdia o prazo de cada oferta. Por exemplo, em Luanda ainda não há loja, por isso só recebe quem tiver todos os livros à consignação; sem ninguém, a encomenda vai logo para a equipa. Sem lojas registadas não há esta regra.

Em cada nível, primeiro quem tem todos os livros à consignação, depois o mais perto, o menos ocupado e quem recebeu uma oferta há mais tempo. A mesma encomenda nunca é oferecida duas vezes ao mesmo colportor, nem ao próprio cliente.

**Prazo.** O colportor tem 2 horas (`delivery_offer_minutes`), contadas em horário de funcionamento (Equipas e alertas → horário), para aceitar ou recusar. Por exemplo, uma oferta feita às 17h50 de sexta acaba às 9h50 de sábado. Recusa, ou o prazo esgotado (o agendador `entregas-colportores` corre de 5 em 5 minutos), passa a oferta ao seguinte. Sem mais ninguém, a encomenda fica com a equipa (`orders.delivery_route = 'loja'`) e a equipa de entregas é avisada.

**Os avisos ao colportor** chegam ao sino da área do colportor, por WhatsApp para o telefone dele e por push. O texto diz onde é a entrega, a distância, quanto ganha, se tem os livros consigo e o prazo. O WhatsApp só deixa mandar texto livre a quem escreveu à Livraria nas últimas 24 horas. Por isso, quando há um template aprovado em Aplicações → WhatsApp («Template dos avisos à equipa e aos colportores», com 2 campos: título e texto), os avisos vão por esse modelo, como os da equipa.

**Receber e aceitar (1/12):**
- **A janela da entrega:** quando chega a oferta (ou o lembrete), abre-se uma janela em qualquer página do site e da app (`components/colportagem/AlertaDeEntrega.jsx`).
  - Mostra onde é a entrega, a distância, de onde saem os livros, o tempo que falta e quanto ganha.
  - Tem «Aceitar» e «Recusar» ali mesmo; ao aceitar, abre a entrega na área do colportor.
  - O telemóvel vibra e toca, quando o deixa.
  - Cada aviso abre a janela uma vez; «Depois» deixa-o no sino.
  - No separador Entregas não abre, porque a oferta já está à vista.
- **O lembrete:** a 30 minutos (ou menos) do prazo, quem ainda não respondeu recebe um segundo aviso, uma vez só («Faltam 25 min para aceitar»). Uma oferta feita já com menos de 45 minutos de prazo não o recebe. Fica em `colporteur_deliveries.reminded_at` (migração `20261201130000`).
- **Cada aviso abre a sua entrega:** a ligação leva a encomenda (`/colportor?tab=entregas&encomenda=…`), e a área do colportor abre com ela realçada.
- **A localização do colportor:**
  - «Registar a minha localização» espera pela leitura do GPS: até ±20 m, ou a melhor em 15 segundos (`lib/melhorLeitura.js`). Antes ficava com a primeira, muitas vezes pela rede e com centenas de metros de erro.
  - Quem aceita entregas e já autorizou a localização fica com ela em dia sem carregar em nada, se tiver mais de 12 horas (ou nenhuma). Desde 2/12 isto acontece ao abrir o site ou a app em qualquer página (`LocalizacaoEmDia.jsx`), e não só no separador Entregas. Por aparelho, faz-se no máximo de 6 em 6 horas, nunca durante a pausa, e a permissão nunca se pede aí.
- **Na janela da oferta, «Não posso nas próximas 2 horas»** põe a pausa de 2 horas: a oferta passa logo ao seguinte e, durante esse tempo, não chegam mais.
- **A pausa nas entregas (migração `20261201160000`):** na área do colportor → Entregas, quem não pode fazer entregas por umas horas (uma reunião, uma viagem, doente) carrega em «2 horas», «Até amanhã às 8h» ou «3 dias».
  - Durante a pausa não recebe ofertas, nem aparece em «Escolher o colportor». No fim, volta a recebê-las sozinho; «Retomar já» acaba-a antes.
  - As ofertas que tinha à espera passam logo ao colportor seguinte (fecham como recusadas, «Em pausa»), sem esperar pelo prazo. As entregas já aceites ficam com ele.
  - A pausa vai no máximo até 30 dias; para mais tempo, desliga-se «Aceito fazer entregas», que agora também passa logo as ofertas à espera («Deixou de fazer entregas»).
  - A ficha do colportor, no painel, diz «Em pausa até…».
- **No Android, as ofertas chegam em destaque:** a oferta e o lembrete vão pelo canal «Ofertas de entrega» (com som e vibração, visível no ecrã bloqueado), criado ao abrir a área do colportor. Os avisos da mesma encomenda substituem-se no telemóvel: o lembrete toma o lugar da oferta, e «Oferta passada a outro» tira-a (`supabase/functions/app/colporteurPush.ts`).
- **As notificações no telemóvel com a app fechada** precisam do Firebase, que ainda não está configurado: falta o `GOOGLE_SERVICES_JSON` no GitHub e o `FCM_SERVICE_ACCOUNT` no Supabase. Os passos estão em [APPS.md](APPS.md). Até lá, o aviso chega ao sino, à janela (com a app aberta) e ao WhatsApp.

**A loja passa ou escolhe (1/12).** A oferta segue sozinha para o mais perto. No KanGest (Loja online → a encomenda → «Entrega por colportor») e no painel (a encomenda → «Entrega por colportor»), quem gere as encomendas também pode:
- **«Passar ao seguinte»** sem esperar pelo prazo, quando o mais perto não está disponível. A oferta dele fecha como recusada («Passada pela loja»), e ele é avisado de que já não precisa de responder.
- **«Escolher o colportor»:** abre a lista dos possíveis, pela mesma ordem da oferta automática, com a distância, se tem os livros e quantas entregas tem em curso. «Oferecer» dá a entrega ao escolhido, com o mesmo prazo e os mesmos avisos.
- **Numa encomenda que ficou com a loja** (ninguém aceitou), voltar a oferecê-la aos colportores («Oferecer aos colportores»).
- **«Retirar ao colportor»** uma entrega já aceite, com o motivo. Uma entrega aceite não se passa: retira-se primeiro.

Fica em `public.order_delivery_candidates`, `public.colporteur_delivery_pass` e `private.offer_delivery_to` (migração `20261201150000`), e na rota `/admin/colportores/entregas/passar`. Testes: `scripts/pglite/entregas-passar.mjs`.

**Depois de aceitar:**
- O colportor passa a ver o nome, o telefone, a morada, o contacto próximo, a nota e a localização do cliente. Antes de aceitar vê só a zona e os livros.
- **Se o cliente não marcou o ponto no mapa (2/12):**
  - **«Pedir o ponto ao cliente»** abre o WhatsApp dele com a ligação para «Seguir encomenda», onde marca a porta. Quando a marca, o colportor é avisado e o mapa aparece logo na área dele.
  - **«Navegar até à morada»** abre o Google Maps ou o Waze pela morada escrita. É aproximado. Ver [TRAJETO_GPS.md](TRAJETO_GPS.md).
- **Livros do stock dele** (tem todos à consignação): sai logo. Quando marca «Entregue», o sistema faz sozinho uma guia de devolução (GUI-). Os livros saem do stock dele e voltam ao da loja, que já os tinha descontado ao encomendar, e deixam de lhe ser cobrados na conta corrente.
- **Livros da loja** (não tem todos): a oferta já diz em que loja se levantam, e o colportor vê a morada, o horário, o contacto e o mapa. A equipa dessa loja recebe «Preparar para o colportor», prepara o pacote e marca **«Entregue ao colportor»** na encomenda. A encomenda fica «expedida» e só então ele pode sair. A loja é a dele (a da ficha: por omissão, a que serve a província dele — um colportor do Namibe levanta no Lubango, a sede da Missão Sul, mesmo a mais de 50 km; ver [LOJAS.md](LOJAS.md)); depois, a da província dele; depois, a mais perto por GPS (até `delivery_max_km`); depois, a da província do cliente. Uma loja escondida (a do Bié, até abrir) não conta. Fica decidida na oferta, mesmo que ele mude de localização.
- O colportor marca «Saiu para entrega» e «Entregue», com o nome e a assinatura de quem recebe («Assine como está no Bilhete») e, se quiser, o número do Bilhete. O cliente é avisado de cada passo, como quando a equipa os marca.
- **Quanto ganha:** os portes da encomenda, nunca menos do que o **mínimo por entrega** (`delivery_min_fee`, em Definições; 0 por omissão). Entra na conta corrente dele como «Portes de entrega» (a Livraria deve-lho). Com envio grátis e o mínimo a 0, a entrega não lhe rende nada: a diferença entre os portes e o mínimo paga-a a Livraria.
- **Se outra pessoa marcar «Entregue»** (o cliente a confirmar a recepção, ou a equipa no painel) com a entrega ainda com o colportor:
  - se ele já tinha os livros (do stock dele, ou levantados na loja), conta como entrega dele, com a guia e o que ganha, e é avisado;
  - se ainda não os tinha, a entrega dele fecha como «libertada», sem ganho, e é avisado para falar com a equipa se a fez.
  - Se a guia não se puder fazer (por exemplo, já não tem os livros à consignação), fica também «libertada», e a equipa resolve à mão.
- «Não posso entregar» (antes de levantar os livros na loja) devolve a entrega, que passa ao seguinte. A equipa pode **«Retirar ao colportor»** a qualquer momento, com o motivo, e passa a ser ela a entregar. Cancelar a encomenda cancela a entrega e avisa o colportor.

**Encomendas com impressos e edição digital:** o colportor só leva os impressos. A edição digital não conta para saber se ele tem os livros, não lhe aparece na lista e não entra na guia automática; fica na conta do cliente quando a encomenda é paga. Uma encomenda só digital nunca vai a um colportor.

**A posição de quem entrega** (`docs/TRAJETO_GPS.md`) pára assim que a entrega deixa de ser dele: reembolso, suspensão, desistência ou entrega retirada. O cliente deixa de a ver.

**Se a equipa expedir a encomenda com uma oferta à espera**, a oferta fecha, o colportor é avisado e a encomenda fica com a equipa. Assim não há duas entregas.

**Uma falha a oferecer nunca trava o pagamento**, que pode vir do webhook do gateway: o pagamento fica registado e o agendador volta a tentar de 5 em 5 minutos. Uma encomenda com problema também não pára as outras.

**Nos alertas de encomendas paradas**, uma encomenda com um colportor diz «com um colportor: ver Colportagem → Entregas».

**Se a encomenda deixar de estar paga** (reembolso) com a entrega em curso, a entrega fecha como «Cancelada», sem portes, e o colportor e a equipa são avisados. Se ele já tinha os livros da loja, ou a encomenda já saiu, o aviso à equipa é urgente e a encomenda fica com ela. Se voltar a ficar paga antes de sair, vai ao colportor seguinte. Uma entrega já feita não muda.

**Se o colportor deixar de estar activo** (suspenso, inactivo ou sem conta), as entregas dele fecham como «Devolvida» e deixa de ver os dados do cliente. Uma oferta, ou uma entrega que ainda não saiu, passa logo ao colportor seguinte. A que já saiu ou tem os livros da loja com ele fica com a equipa, com aviso urgente para os recuperar.

**Onde se vê:**
- área do colportor → Entregas: «Aceito fazer entregas», a localização («Registar a minha localização», só dentro de Angola), as ofertas com o tempo que falta, as entregas aceites e os últimos 30 dias, com o motivo de cada uma que fechou e o resumo («3 entregas feitas · ganhou 4 500 Kz»);
- painel → Colportagem → **Entregas** (`?tab=colportagem&vista=entregas`): o quadro da equipa. Os avisos «Preparar para o colportor» e «Entrega pela equipa» abrem-no. A vista mostra um número com as que há por preparar. O quadro, o painel da encomenda e a área do colportor actualizam-se sozinhos (sinal `entregas`, nos canais `painel` e `conta:<id>`) e, sem tempo real, de minuto a minuto.
  - **Disponibilidade agora (2/12):** quantos colportores estão disponíveis, em pausa (e até quando) e quantos não fazem entregas, com a localização de cada um. Mostra também quantos disponíveis não têm a localização em dia (mais de 12 horas), porque esses recebem as ofertas só pelo município e pela província. A regra é a da oferta automática: activo, com conta no site, «Aceito fazer entregas» ligado e sem pausa (`lib/disponibilidadeColportores.js`).
  - Em curso, por esta ordem: primeiro as que é preciso preparar na loja (com «Entregue ao colportor» ali mesmo), depois as ofertas à espera, com o prazo, depois as que estão com o colportor.
  - As encomendas que ficaram com a equipa, com o motivo, e **«Oferecer aos colportores»** ali mesmo (2/12): volta a oferecê-las pela ordem de sempre, e diz a quem foi ou porque não foi (ninguém disponível, entregas desligadas, encomenda já fora do prazo). Ao lado, quantos colportores estão disponíveis agora.
  - Por colportor, no período escolhido (7, 30, 90 ou 365 dias): oferecidas, entregues, recusadas, sem resposta, devolvidas, em curso e quanto ganhou. Exporta para Excel.
  - Não mostra dados do cliente além da zona: para o resto, abre-se a encomenda.
- painel → cada encomenda ao domicílio: a quem foi oferecida, quem aceitou e as acções;
- painel → Colportagem → Definições: ligar e desligar, o prazo, as distâncias e o mínimo por entrega;
- ficha de cada colportor: «Recebe entregas» e a data da localização.

**Técnico:**
- tabela `colporteur_deliveries` (uma oferta activa por encomenda; RLS: a equipa e o próprio);
- `orders.delivery_route` e `orders.delivery_colporteur_id`;
- `private.delivery_candidates`, `private.offer_next_delivery` e os gatilhos `orders_entrega_colportor`, `orders_entrega_sem_pagamento`, `orders_entrega_equipa_expediu`, `colporteurs_entregas_fecham` e `colporteur_deliveries_trajeto_para`; `private.delivery_pickup_store` e `colporteur_deliveries.pickup_store_id` (a loja);
- `private.colporteur_delivery_complete` (a guia, os portes e o fecho, usada pelo colportor e pelo gatilho; o passo do colportor liga `app.colporteur_step` para o gatilho não fechar a entrega duas vezes);
- funções `colporteur_delivery_respond`, `colporteur_delivery_step`, `colporteur_delivery_handover` e `colporteur_delivery_take_back` (só service role) e `colporteur_my_deliveries`, `order_colporteur_deliveries`, `colporteur_deliveries_board` (o quadro; «Gerir encomendas» ou «Gerir colportores»), `colporteur_set_location` e `colporteur_set_accepts_deliveries`;
- a pausa: `colporteurs.deliveries_paused_until`, `public.colporteur_delivery_pause` (só service role) e `private.colporteur_pass_offers`, na rota `/colportores/entregas/pausa`; testes em `scripts/pglite/entregas-pausa.mjs`;
- rotas `/colportores/entregas/responder`, `/colportores/entregas/passo`, `/admin/colportores/entregas/entregue-ao-colportor` e `/admin/colportores/entregas/retirar`;
- avisos do tipo `colportagem` (`dispatchColporteurNotifications`);
- testes: 111 cenários em PGlite, em `scripts/pglite/entregas.mjs`; ecrãs em `ColporteurDeliveries.screen.test.jsx` e `DeliveriesPanel.test.jsx`.

## 6. Igrejas e colportores

Cada colportor pertence a uma igreja do **Registo da Igreja** (a lista é a das igrejas já
registadas). Em **Igreja → Registo da Igreja → Igrejas**:

- a coluna **Colportores** diz quantos estão activos, as candidaturas por decidir e a média das
  avaliações;
- carregar nela abre a **ficha da igreja**:
  - os seus colportores, com o estado, a categoria e a média de cada um;
  - as horas e as vendas validadas no ano, e as entregas feitas no ano;
  - as categorias;
  - os livros mais vendidos pelos colportores da igreja;
- no formulário da igreja entram também o telefone, o email, o responsável (ancião ou secretário),
  o número de membros e a localização (latitude e longitude, com «Ver no mapa» na ficha).

Na lista de **Colportores**, o filtro por igreja tem a opção «Sem igreja ligada (só texto)»: são os
que se candidataram com uma igreja que não está no registo. Ligue-os na ficha (campo Igreja). Cada
um mostra o selo «sem igreja ligada». A lista pública do formulário de candidatura passa a dizer o
campo de cada igreja, e continua sem contactos.

## 7. Cartão de identificação

Cada colportor activo tem um cartão do tamanho de um cartão bancário (85,6 × 54 mm), para imprimir
e plastificar.

- **Frente:** o logótipo, a fotografia tipo passe (ou o espaço para a colar, sem fotografia na ficha), o nome, o
  código `CPT-`, a categoria, a igreja, o distrito, o campo e a validade.
- **Verso:** o QR, o **código de verificação** (8 letras e algarismos, sem I, O, 0 nem 1, por
  exemplo `K7QM-4XPA`), a validade e o espaço para a assinatura.

Como funciona:

- **Emitir:** na ficha do colportor (Colportagem), botão **Imprimir cartão**. A primeira vez emite o
  código de verificação. O colportor também imprime o seu na área dele (`/colportor`).
- **Validade:** até 31 de Dezembro do ano em que foi emitido.
- **Reemitir** (cartão perdido, ou um ano novo): dá outro código de verificação, e o cartão antigo
  deixa de ser válido. Fica no histórico da ficha.
- **Verificar:** qualquer pessoa aponta a câmara ao QR, ou abre
  `livrariaadventista.ao/colportor/verificar` e escreve os dois códigos. A página diz:
  - **válido**;
  - **caducado**: o colportor continua activo, mas o cartão é de um ano anterior;
  - **não activo**: suspenso ou inactivo;
  - **não reconhecido**.
  Mostra o nome, a categoria e a igreja, nunca o telefone. Sem o código de verificação certo não
  diz nada: com os códigos CPT seguidos, qualquer pessoa podia listar todos os colportores.
- Ninguém muda o código de verificação à mão: um trigger só deixa a função do cartão fazê-lo.

### As fotografias dos colportores (30/11)

Cada colportor tem uma fotografia tipo passe (migração `20261130140000_fotografias_dos_colportores`).

- **Quem a carrega:**
  - a equipa, na ficha (Colportagem → Colportores → ficha → Fotografia);
  - o próprio colportor, na sua área (`/colportor` → «A sua fotografia»).
- **Antes de carregar:** o site corta-a ao meio em 3:4 e reduz-a a um JPEG de no máximo 900 px de altura
  (`lib/fotografia.js`), com a rotação do telemóvel corrigida. Fica com cerca de 100 a 200 KB.
- **Onde fica:** no balde `media`, na pasta `colporteurs/<id do colportor>/`. Lê-se pelo endereço público, sem
  listagem. Escrevem nela a equipa da colportagem e o próprio colportor, na sua pasta (`private.can_write_media`).
  Trocada ou retirada, a antiga sai do Storage.
- **Onde aparece:**
  - na frente do cartão impresso;
  - na verificação pública do cartão (só com os dois códigos), para quem verifica conferir que é a mesma pessoa;
  - na lista dos colportores do painel;
  - na publicidade da livraria, só com a autorização do colportor.
- **A autorização para a publicidade** (`photo_ads`): marca-a a equipa na ficha, quando o colportor autoriza. O
  colportor não a muda sozinho.
- **O histórico da ficha** regista quem carregou, trocou ou retirou a fotografia, e a autorização (o tipo
  `fotografia`).
- O colportor grava a sua pela `colporteur_my_photo`: só aceita uma fotografia da pasta dele, ou nenhuma.

## 8. Avaliações dos colportores

- **Quem avalia:** o cliente, com sessão, na página da encomenda (Seguir encomenda), depois de a
  receber. Pode avaliar quem lhe fez a entrega (entrega feita) e o colportor do código usado na
  compra (encomenda paga e entregue). Dá de 1 a 5 estrelas e, se quiser, um comentário.
- **De quem é a encomenda:** da conta que a fez ou, se foi feita sem conta, da conta com o mesmo
  email, só depois de esse email estar confirmado (a mesma regra dos livros digitais).
- **Uma avaliação por encomenda e colportor.** O cliente pode mudá-la.
- **O colportor** vê na sua área a média e os comentários, sem saber quem os escreveu.
- **A equipa:**
  - na ficha de cada colportor vê as avaliações, com o primeiro nome do cliente e o número da
    encomenda, e pode **ocultar** uma (com o motivo) ou voltar a mostrá-la;
  - a vista **Colportagem → Avaliações** tem o ranking dos colportores pela média e as avaliações
    recentes;
  - a média aparece também na lista de colportores e na das igrejas.
- Uma avaliação oculta não conta para a média e o colportor não a vê.

## 9. Livros mais vendidos e avaliações dos livros

- **Livros mais vendidos:** na ficha do colportor, na ficha da igreja e na área do colportor, os
  livros mais vendidos no ano. Contam os relatórios semanais validados (vendas à consignação e de
  livros comprados) e as vendas no site com o código do colportor, pagas e não canceladas. Cada um
  mostra a média das avaliações desse livro no site.
- **Avaliações dos livros:** em Colportagem → Avaliações, quem tem a permissão «Gerir Catálogo» vê
  as avaliações recentes que os leitores escrevem na página de cada livro, e pode ocultar uma (com o
  motivo). A oculta deixa de aparecer no site e de contar para a média, também para a equipa que
  abre a página do livro. O autor continua a vê-la em «A sua avaliação», com o aviso de que a
  equipa a ocultou (sem o motivo), e não a volta a mostrar.

## 10. O espaço de cada igreja (1/12)

Pedido do dono: «cada igreja pode ter um espaço; ao criar uma conta, dar acesso ou permissões para cuidar de uma igreja».

**Quem cuida de uma igreja** é o pastor, o ancião ou o secretário. Não é da equipa: tem uma conta normal do site, e cuidar
da igreja é ter uma linha activa em `church_caretakers`, como ser colportor é ter uma linha activa em `colporteurs`.

**Como se dá o acesso:**
1. Na ficha da igreja (Igreja → Registo da Igreja → Igrejas → coluna Colportores), em **«Quem cuida desta igreja»**,
   escolhe-se o papel (Responsável, Pastor, Ancião ou Secretário), escreve-se para quem é e carrega-se em **«Gerar link
   de acesso»**.
2. O link (`/igreja?convite=…`) só se mostra nesse momento. Copia-se, ou manda-se por WhatsApp.
3. Quem o abre vê de que igreja é, mesmo sem conta. Entra, ou cria a conta (também com o Google), e carrega em
   **«Aceitar e cuidar desta igreja»**.
- O link **serve uma vez e vale 7 dias**. Os que ficarem por usar anulam-se na mesma ficha.
- **Retirar o acesso:** na mesma lista. A pessoa também pode deixar de cuidar da igreja.
- Dar, aceitar e retirar ficam no registo de segurança. O token só se guarda como resumo (SHA-256).
- Quem pode dar o acesso: a equipa com **Registo da Igreja** ou **Colportagem**.

**O espaço da igreja (`/igreja`, «A minha igreja» no menu da conta):**
- o **link de candidatura** da igreja, com «Copiar» e «WhatsApp»: quem o abre candidata-se já com a igreja escolhida;
- os números do ano: os colportores activos, as candidaturas, as horas, as vendas e as entregas;
- as **candidaturas por decidir**, com o contacto, a categoria pedida, a motivação e quem recomendou:
  - quem cuida da igreja responde **«Confirmo»** ou **«Não confirmo»**, com uma nota para a Livraria;
  - é o passo «a equipa confirma a recomendação» que antes se fazia por telefone;
  - **aprovar continua a ser da Livraria** (o código CPT-, a categoria, a conta corrente);
  - a resposta aparece na lista dos colportores e na ficha de cada um («igreja confirma» ou «igreja não confirma», com a
    nota);
- os colportores aprovados da igreja, com o estado, a categoria e o telefone;
- os **contactos da igreja**: o telefone, o email, o responsável e o número de membros.

**Técnico:** migração `20261201140000_espaco_da_igreja.sql`.
- As tabelas `church_caretakers` e `church_invites`, e as colunas `colporteurs.church_confirmed*` e `church_note`.
- As funções `church_invite_create`, `church_invite_revoke`, `church_access_list`, `church_caretaker_revoke`,
  `church_invite_peek`, `church_invite_accept`, `my_churches`, `church_space`, `church_confirm_candidate` e
  `church_update_contacts`.
- A `church_colporteurs` passa a abrir também a quem cuida da igreja (`private.cuida_da_igreja`).
- O ecrã está em `pages/ChurchSpacePage.jsx` e o painel em `components/admin/igreja/AcessoDaIgreja.jsx`.
- Testes: o cenário `scripts/pglite/espaco-da-igreja.mjs` (31) e o `ChurchSpacePage.test.jsx`.

## Técnico

- Migração `supabase/migrations/20261107100000_registo_igreja.sql`:
  - tabelas `church_fields`, `church_districts`, `churches`, `pastors` e `pastor_assignments`, com RLS;
  - funções `church_assign_pastor`, `church_end_assignment`, `church_merge_districts`, `church_merge_pastors` e `church_registry_import`;
  - permissões `manage_church_registry` e `manage_colporteurs` em `users_admin_update`.
- A importação é preparada no browser (`app/web/src/lib/churchImport.js`, com testes) e gravada numa só transacção pela função da base de dados.
- Os testes SQL correram em PGlite: RLS por permissão, geografia coerente, transferência, fusões e importação idempotente.
- Migração `20261107101000_colportores.sql`:
  - tabelas `colporteurs`, `colporteur_events`, `colporteur_invites` (só o hash do token), `colporteur_commission_rules`, `colporteur_commission_overrides` e `colporteur_settings`;
  - código `CPT-` (4 dígitos) no mesmo contador dos outros códigos, e `normalize_person_code` aceita `cpt7`.
  - Estado, categoria, código e conta só mudam pelas funções `colporteur_set_status`, `colporteur_set_category`, `colporteur_claim_invite` e `colporteur_unlink_account`. Um trigger recusa o resto.
- A candidatura entra por `POST /colportores/candidatura` na Edge Function: limite de 3 por minuto por IP, campo isco e validação de novo em `colporteur_apply` (só service role). A lista pública de igrejas (`church_directory`) não tem contactos.
- A percentagem decide-se em `private.colporteur_pct`, com uma cópia em `app/web/src/lib/colporteurCommission.js` para o painel. Os casos de `colporteurCommission.cases.json` correm contra as duas, no vitest e no PGlite.
- Migração `20261107102000_colportagem_movimentos.sql`:
  - tabelas `colporteur_documents` (guias), `colporteur_reports`, `colporteur_stock_moves` (stock em mão) e `colporteur_ledger` (conta corrente);
  - funções `colporteur_issue_document`, `colporteur_report_save`/`_validate`/`_return`, `colporteur_record_payment`, `colporteur_ledger_adjust` e `colporteur_overview`;
  - as tabelas só se lêem pela API (a equipa tudo, o colportor o seu); escreve-se só pelas funções;
  - motivos novos em `stock_movements`: `consignacao`, `devolucao_consignacao` e `compra_colportor`.
- `formata_codigo` deixou de cortar números maiores do que a largura (o funcionário 1000 ficaria `FUN-100`).
- Migração `20261107103000_colportagem_vendas_site.sql`:
  - `orders.colporteur_code` e `orders.colporteur_id`; o trigger `orders_colportor_codigo` confirma o código e nunca aceita o id vindo de fora;
  - o trigger `orders_colportor_comissao` mete a comissão (paga e entregue) ou a anulação (cancelada ou reembolsada) na conta corrente, uma vez por encomenda;
  - `colporteur_overview` passa a trazer as vendas no site.
- O checkout (`POST /checkout`) aceita `colporteurCode`. Sem a migração, o `place_order` ignora a coluna, e por isso a Edge Function pode ser publicada antes.
- Migração `20261107110000_colportagem_avisos.sql`: tipos `colporteur_application` e `colporteur_report` em `staff_notifications`, avisados por triggers em `colporteurs` (inserção) e `colporteur_reports` (passagem a enviado).
- Migração `20261114200000_colportores_igrejas_cartao_avaliacoes.sql`:
  - `churches`: `phone`, `email`, `responsible_name`, `members_count`, `latitude` e `longitude` (as coordenadas vão juntas e dentro de Angola);
  - `church_colporteurs(p_church_id, p_year)` (equipa da colportagem ou do registo) e `church_directory()` com o campo;
  - cartão: `colporteurs.card_check` e `card_issued_at`, só por `colporteur_card(p_id, p_reissue)` (trigger `colporteurs_b_cartao`); `colporteur_verify(p_code, p_check)` é público e responde `{found:false}` sem o código certo; tipo de evento `cartao`;
  - `colporteur_reviews` (RLS: a equipa e o autor lêem; escreve-se só por `colporteur_review_save`), `colporteur_review_targets`, `colporteur_review_hide`, `colporteur_reviews_list` (o colportor sem dados do cliente) e `colporteur_ratings`;
  - `colporteur_top_books(p_colporteur_id, p_church_id, p_year, p_limit)`;
  - `book_reviews.hidden` e `hidden_reason`, com a guarda `book_reviews_oculta_guarda` (o autor não os muda), a política de leitura nova, `book_review_hide` e `book_reviews_recent` (permissão `manage_catalog`).
- Ecrãs: `ColporteurExtras.jsx` (cartão, avaliações e livros na ficha), `ReviewsPanel.jsx` (vista Avaliações), `igreja/ChurchColporteurs.jsx` (ficha da igreja), `colportagem/MyCardReviews.jsx` (área do colportor), `ColporteurReviewPanel.jsx` (página da encomenda) e `pages/ColporteurVerifyPage.jsx` (`/colportor/verificar`). O cartão é `cardHtml` em `lib/colporteurPrint.js`, com o QR de `qrcode-generator`.
- Interessados: `lib/colporteurInterests.js` (`interestRows`, `groupByDistrict`, `districtPastor`, `pastorMessage`, `pastorWhatsApp`), a impressão `interestsHtml` em `lib/colporteurPrint.js` e o ecrã `InterestsPanel.jsx` (vista `interessados`); testes em `colporteurInterests.test.js` e `InterestsPanel.test.jsx`.
- Migração `20261114235000_colportagem_relatorio_mensal.sql`: `colporteur_site_period(p_from, p_to)` (só a equipa da colportagem) soma por colportor as encomendas do site no período, em hora de Angola, com o valor dos produtos e a comissão creditada. As semanas do mês e o resumo estão em `lib/colporteurReports.js` (`weekMonth`, `monthWeeks`, `reportMonths`, `summarize`); a impressão é `summaryHtml` em `lib/colporteurPrint.js`; o ecrã é `SummaryPanel.jsx`. Sem a migração, o Resumo funciona como antes, com as vendas no site só em «Este ano».
- Testes: 91 cenários em PGlite, em `scripts/pglite/colportores.mjs` (13 do relatório mensal: o fuso de Angola nos limites do mês, canceladas, por pagar e quem pode ver); `colporteurReports.test.js` (as semanas de cada mês ao longo de um ano) e `SummaryPanel.test.jsx` (o ecrã).
- Migração `20261222100000_colportor_vendas_clientes_e_pedidos.sql`: tabelas `colporteur_clientes`, `colporteur_encomendas`, `colporteur_vendas` e `colporteur_pedidos` (escreve-se só pelas funções; dos clientes, das encomendas e das vendas a equipa só tem os totais).
  - Colportor: `colporteur_balcao()` (tudo o que os ecrãs mostram), `colporteur_venda_registar`/`_receber`/`_anular`, `colporteur_cliente_gravar`/`_apagar`, `colporteur_encomenda_gravar`/`_cancelar`, `colporteur_pedido_enviar`/`_cancelar`. O id da venda vem do telemóvel: repetir o envio devolve a mesma venda.
  - Equipa: `colporteur_pedido_atender` (emite a guia por `colporteur_issue_document`), `colporteur_pedido_recusar`, `colporteur_vendas_resumo(p_dias)` e `colporteur_venda_avaliacao_ocultar`. O trigger `colporteur_documents_fecha_pedido` fecha o pedido quando a guia sai noutro sítio.
  - Públicas: `colporteur_recibo` e `colporteur_recibo_avaliar`, com o código de 128 bits da ligação. Do cliente só sai o primeiro nome.
  - Sinais: `conta:<id>` com `balcao`, `painel` com `colportor_pedidos`.
- Código: `lib/balcaoColportor.js` (carrinho, prontidão das encomendas, junção ao relatório, fila sem Internet), `components/colportagem/balcao/`, `NavegacaoDoColportor.jsx`, `pages/ReciboPage.jsx`; na equipa, `PedidosDosColportores.jsx` e `VendasEmMao.jsx`. Testes: `balcaoColportor.test.js`, `scripts/pglite/colportor-vendas.mjs` (68 cenários), `e2e/funcoes/colportor-balcao.spec.js` e `painel-guias.spec.js`.
