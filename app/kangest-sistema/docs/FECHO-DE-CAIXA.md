# O fecho de caixa

Como o KanGest Livraria fecha o caixa e o guarda (`services/caixa.rs`, `services/caixa_fechos.rs`, migração 0061).

A regra é a de sempre: **tudo automático por omissão, e sempre com a opção manual ao lado**.

## O que o fecho (o Z) mostra

- **O número do fecho:** o Z de cada posto, seguido.
- **As datas:** da abertura e do fecho.
- **O posto, o armazém e quem abriu e fechou.**
- **Os recebimentos por forma de pagamento**, o fundo de maneio, as entradas e saídas, o numerário esperado e o
  contado, com a diferença. Mostra também a contagem das notas e moedas e a conferência das outras formas (o TPA, as
  transferências).
- **Os artigos vendidos, pelo nome.** As notas de crédito abatem: uma devolução tira a quantidade e o valor.
- **Os documentos da sessão**, um a um: o número, a hora, o cliente e o total. No talão de 80 mm e no A4 saem por
  omissão. No de 58 mm escolhe-se, porque o talão fica comprido.
- **As vendas online**, numa secção à parte (ver abaixo).

## A janela do fecho (1.4.18)

- **Conta-se de seguida:** cada nota mostra o seu subtotal e Enter passa ao campo seguinte. As contas (contado, esperado,
  diferença) ficam sempre à vista, ao lado.
- **«Confere»** põe numa forma de pagamento o valor do sistema, quando o talão do TPA ou o extracto dizem o mesmo. No
  fecho cego não existe, nem se vê o esperado.
- **A explicação da diferença** só se pede depois de contar, acima do limite do posto (`justificar_acima`).
- **«A entregar»** é o contado menos o fundo de maneio. Está na janela e junto do relatório; não vai no papel nem se grava.
- **A abertura** propõe o fundo da última sessão fechada no mesmo posto (`useFundoAnterior`, em `lib/hooks.ts`).

## O relatório completo (1.4.11)

Pedido do dono a 27/11: «refinar o fecho da caixa com relatórios extensivos e arquivar».

**O Z guarda também as análises da sessão** (`analise_da_sessao` em `services/caixa.rs`). Ficam no arquivo selado, no
ficheiro A4 e no resumo que segue para o site:
- **o resumo das vendas:** quantas, o valor, o valor médio por venda, as devoluções, os descontos, a primeira e a
  última venda;
- **por tipo de documento**, com os anulados;
- **por operador**, **por hora** e **por família**;
- **o IVA por taxa** (a incidência e o imposto);
- **os documentos anulados**, com a hora e o motivo.

As notas de crédito abatem, como nos artigos. Um fecho de antes da 1.4.11 não tem as análises.

**No ecrã:** o «Relatório de fecho» escolhe entre o **talão** (curto, para o rolo) e o **relatório completo (A4)**, que
junta tudo:
- a gaveta, a contagem e a conferência;
- as análises;
- os artigos, os documentos e os vales;
- as vendas online;
- o selo do arquivo.

Imprime-se ou guarda-se em PDF como o talão, e a impressão fica registada com o formato («a4»). O componente é
`components/FechoA4.tsx`.

**No site:** em *Fechos de caixa dos postos*, «Relatório completo» mostra o mesmo A4 a partir do resumo que o posto
mandou (`KanGestFechoA4.jsx`), e imprime-o. O arquivo dos fechos filtra também por período.

## A leitura X, a diferença explicada, as assinaturas e o resumo do período (1.4.12)

Pedido do dono a 1/12: «melhorar os relatórios de fecho de caixa».

- **A leitura X** (*Caixa → Leitura X*):
  - é o relatório do caixa aberto a meio do dia, sem o fechar, no talão ou no A4 completo, com as mesmas análises do
    Z;
  - sai como «LEITURA X N.º 2», com a hora e quem a pediu, e fica na auditoria (`LEITURA_X`) com o vendido e o
    esperado desse momento;
  - **quem a pode pedir:** quem fecha o caixa. No fecho cego, só quem pode ver o valor esperado, porque a leitura o
    mostra.
- **A diferença explicada:**
  - sem o fecho cego, quem fecha vê a diferença entre o contado e o sistema;
  - por omissão, qualquer diferença tem de vir explicada nas observações, ou o caixa não fecha (no ecrã e no
    servidor);
  - a explicação fica no Z, no arquivo, no site e no resumo do período;
  - **manual:** em *Configurações → Postos*, «Pedir a explicação das diferenças no fecho» desliga-se, ou só vale
    acima de um valor (`fecho_justificar_acima`, em cêntimos);
  - no fecho cego não se pede, porque quem conta não vê a diferença.
- **As assinaturas:** o talão, o A4 e o ficheiro arquivado do Z acabam com as linhas de «Quem fechou» (com o nome) e de
  «Quem conferiu».
- **O resumo do período** (*Caixa → Fechos anteriores → Resumo do período*, com os mesmos filtros):
  - soma os Z a partir do arquivo de cada um, ou seja, o Z tal como ficou no fecho;
  - mostra:
    - as vendas e as formas de pagamento;
    - a gaveta: os fundos, as entradas e as saídas, o esperado e o contado, e as sobras e as faltas à parte;
    - as vendas online;
    - um quadro por dia e outro por quem fechou;
    - a lista dos Z, com a explicação de cada diferença;
  - avisa quantos fechos têm diferença sem explicação;
  - imprime-se em A4, com as linhas para as assinaturas, e guarda-se em CSV para o Excel na pasta dos fechos;
  - é para quem vê os relatórios ou os totais do caixa (`caixa.resumoPeriodo`).

## O arquivo

**Automático:**
- **O Z fica arquivado** na mesma transacção que fecha o caixa (`caixa_fechos`). Fica o relatório completo, tal como
  estava nesse momento, com um selo SHA-256.
- **O arquivo não se altera nem se apaga:** os gatilhos da 0061 recusam. Ver ou reimprimir um fecho lê o arquivo, por
  isso um documento anulado depois já não muda um Z antigo. Se o selo deixar de conferir, o ecrã avisa.
- **Os fechos de antes desta versão**, e os que vêm do KIGEST, arquivam-se ao abrir a base, com os valores desse dia,
  e ficam marcados como «reconstruídos».
- **Cada fecho grava-se sozinho num ficheiro**, em *Documentos/KanGest Livraria/Fechos de caixa*, com o nome «Fecho
  Z-12 Caixa 1 2026-11-25.html». É uma página A4 pronta a imprimir ou a guardar em PDF.

**Manual, em *Caixa → Fechos anteriores*:**
- os filtros por data, posto e número;
- «Abrir a pasta dos fechos»;
- em cada fecho, «Guardar outra vez» e «Imprimir».

## A auditoria

Ficam na auditoria selada, com a ficha e o número:
- a abertura do caixa;
- cada vale (entrada ou saída de dinheiro);
- o fecho, com o contado, a diferença e o selo do arquivo;
- cada venda online que o fecho incluiu;
- cada impressão do fecho.

**A reimpressão de um fecho sai sozinha como «2.ª via em conformidade com o original»**, como os documentos.

## As vendas online no fecho

**O que entra:**
- os documentos que a loja online emitiu (pela API, sem caixa);
- as encomendas pagas no site para esta loja que ainda não têm FR;
- só as de entre a abertura e o fecho.

**Como entram:**
- **À parte, e nunca no numerário da gaveta:** esse dinheiro não passou por ela. As pagas na entrega vêm marcadas.
- **Cada venda online fecha uma só vez** (`caixa_fecho_online`). Numa loja com vários postos, fica com o primeiro Z
  que a inclui. Uma encomenda que já entrou num Z também não volta a entrar pela FR que vier depois.

**Automático:** a opção do posto «Incluir as vendas online no fecho de caixa» vem ligada (*Configurações → Postos*).

**Manual:** no diálogo de fecho, quem fecha desmarca só para esse fecho.

## A cópia no site

**Automático:** com o posto ligado ao site, cada fecho arquivado entra numa fila (`sinc_fechos`, migração 0063). Segue
no mesmo pedido que os documentos e o catálogo (`src/sinc/fechos.rs`).
- **Sem dados pessoais:** os nomes dos clientes, da lista dos documentos e das vendas online, saem do resumo que vai
  para o site.
- **Leva o selo do arquivo,** e também o do resumo que seguiu.
- **Ao ligar o posto,** os fechos de antes também seguem, uma vez só. Os que vieram do KIGEST não seguem.
- **No site, ficam no painel:** *Relatórios → Documentos do KanGest → Fechos de caixa* (e também em *Sistema → Ligação ao
  KanGest*). São uma cópia que não se
  altera (`public.kangest_fechos`), e as encomendas que cada Z fechou ficam marcadas (`kangest_fecho_encomendas`).
- **Quem os vê:** quem vê os relatórios, os de todas as lojas; o gerente da loja, só os da loja dele.
- **O resumo do período** (1/12):
  - «Resumo do período» soma os fechos dos filtros (as datas e a loja), como o KanGest: as vendas e os pagamentos, a
    gaveta com as sobras e as faltas, um quadro por dia, por loja e por quem fechou, e a lista com a explicação de
    cada diferença;
  - imprime-se em A4, com as linhas das assinaturas, e descarrega-se em CSV para o Excel. O CSV leva o separador
    `;`, a vírgula decimal e o texto protegido contra fórmulas;
  - pede à base só as partes do resumo que a soma usa (`lib/kangestFechos.js`), até 2000 fechos;
  - o A4 de cada Z também acaba com as linhas de «Quem fechou» e «Quem conferiu».

## Testes

`services/tests.rs`:
- `fecho_arquivado_com_vendas_online_a_parte`:
  - o selo e o arquivo, que não se altera;
  - a anulação depois do fecho;
  - a devolução a abater;
  - o ficheiro na pasta;
  - a 2.ª via e a auditoria;
  - as vendas online fora da gaveta, cada uma fechada uma vez;
  - a opção desligada só num fecho;
  - o filtro do histórico.
- `fechos_antigos_arquivados_ao_abrir_reconstruidos`.

`services/caixa_fechos.rs`: o nome do ficheiro, o selo, a hora das encomendas do site e o documento (com os nomes
escapados e as linhas das assinaturas).

`services/tests.rs`, `leitura_x_diferenca_explicada_e_resumo_do_periodo`:
- a leitura X numerada e na auditoria, com o caixa ainda aberto;
- o fecho recusado sem a explicação e aceite com ela;
- o limite do posto;
- o resumo de dois Z.

`services/caixa.rs`, `o_resumo_do_periodo_soma_os_z`: a soma, as sobras e as faltas, por dia e por quem fechou.
