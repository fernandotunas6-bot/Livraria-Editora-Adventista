# Desempenho — medições antes da intervenção visual

Medido em 2026-11-02, em https://livraria-adventista.pages.dev (commit `21915fd`), pelo
browser integrado, com `PerformanceObserver`. Serve de termo de comparação para o
refinamento visual: sem isto, "sem regressões" não é verificável.

**Condições:** máquina de desenvolvimento, ligação fixa. Não substitui dados de campo de
utilizadores reais em Angola, em rede móvel — esses só o CrUX ou uma ferramenta de RUM dão.

## Medições

| Página | Estado | TTFB | FCP | LCP | CLS | Long tasks |
|--------|--------|-----:|----:|----:|----:|-----------:|
| `/` | cache fria | 2087 | 4592 | **8628** | 0,008 | 91 · 19 733 ms |
| `/` | cache quente | 765 | 1604 | **2652** | 0 | 12 · 5 768 ms |
| `/` | cache quente | 346 | 1400 | **3600** | 0 | 12 · 5 883 ms |
| `/shop` | desktop | 301 | 984 | **2852** | **0,573** | 11 · 4 552 ms |
| `/shop` | mobile 375px | 534 | 1696 | **4148** | **0,257** | 11 · 2 185 ms |

Objectivos: LCP ≤ 2500 ms · INP ≤ 200 ms · CLS ≤ 0,1.

## O que isto diz

**Nenhuma das páginas medidas cumpre o objectivo de LCP**, e `/shop` falha o de CLS por uma
margem grande. Os valores são anteriores a qualquer alteração visual: não foram causados por
este trabalho, são o ponto de partida dele.

1. **CLS de 0,573 em `/shop`** (0,257 em mobile). Um único deslocamento, aos ~7,4 s, num
   `div.max-w-2xl` dentro do `main`. Pelo tempo e pela forma, é o estado intermédio da página
   a ser substituído pela grelha quando os dados chegam.

2. **LCP entre 2,6 s e 4,1 s** com cache quente, e 8,6 s com cache fria. As capas dos livros
   demoram 2,6–3,1 s cada; são 84 a 95 recursos por página.

3. **Thread principal ocupado.** Entre 2,2 s e 5,9 s de long tasks em 6–7 s de observação.
   Numa medição mais longa sem recarregar, acumulou 39 s em 245 tarefas, o que indica
   trabalho contínuo e não só o arranque.

4. **`scrollWidth` igual a `clientWidth` em mobile**: não há deslocamento horizontal
   involuntário a corrigir.

## Consequência para o trabalho visual

Sombras, elevações e transições custam composição e, mal feitas, repintura. Acrescentá-las
sobre um `/shop` com CLS de 0,573 e LCP de 4,1 s em mobile agrava o que já está fora dos
objectivos. A ordem sensata é corrigir primeiro o deslocamento e o custo do arranque, e só
depois acrescentar camadas — medindo a cada passo contra esta tabela.

---

# Depois da Fase 0 (commit `2bfcb7e`)

Mesmo método, mesma máquina, mesmas páginas. Produção, cache quente.

| Indicador | Antes | Depois | Objectivo | |
|-----------|------:|-------:|----------:|---|
| CLS `/shop` desktop | 0,573 | **0,061** | ≤ 0,1 | ✅ |
| CLS `/shop` mobile | 0,257 | **0,095** | ≤ 0,1 | ✅ |
| LCP `/shop` desktop | 2852 ms | **2208–2428 ms** | ≤ 2500 ms | ✅ |
| FCP `/shop` desktop | 984 ms | 912–956 ms | — | = |
| INP (estado estável) | não medido | **272 ms** | ≤ 200 ms | ❌ |

## O que falta

**INP de 272 ms.** Medido com cliques reais em "Filtros avançados", já com a página
assente. O tempo está na apresentação (`processingEnd - processingStart` = 0 ms), ou seja no
re-render e na pintura, não no código do handler. Durante o carregamento chega a 1032 ms.

**CLS residual de 0,053.** Vem das secções "Em Destaque" e da faixa de disponíveis, que
aparecem acima da grelha quando os dados chegam. Reservar-lhes espaço exigiria saber de
antemão quantos destaques existem; com o objectivo já cumprido, não foi perseguido.

## Em repouso a página está calma

Oito segundos sem interacção: 2 long tasks (111 ms no total), nenhum `requestAnimationFrame`
nem `setInterval` novo, uma única animação CSS activa. A faixa de livros usa
`transform: translate3d` com `will-change`, corre no compositor e respeita
`prefers-reduced-motion` — não disputa o thread principal.

Isto é o que dá margem para acrescentar os efeitos visuais: o custo deles tem de continuar a
ser de composição, em `transform` e `opacity`, nunca em propriedades que forcem novo layout.

---

# Depois do ataque ao INP (commit `0917f63`)

| Indicador | Baseline | Fase 0 | Agora | Objectivo | |
|-----------|---------:|-------:|------:|----------:|---|
| CLS `/shop` | 0,573 | 0,061 | **0,055–0,061** | ≤ 0,1 | ✅ |
| LCP `/shop` | 2852 ms | 2208–2428 ms | **2392–2600 ms** | ≤ 2500 ms | ~ |
| Long tasks em 9 s | 4552 ms | 4250–4681 ms | **2212–2434 ms** | — | ✅ −48% |
| Elementos no DOM | 3978 | 3978 | **1910** | — | ✅ −52% |
| Imagens carregadas | 386 | 386 | **90** | — | ✅ −77% |

## O INP não ficou medido

As medições oscilaram entre 16 ms e 1552 ms para acções equivalentes, conforme o que a
página estivesse a fazer e a contenção do painel do navegador. Uma medição única não
distingue melhoria de ruído, e não tenho aqui um ambiente que isole o suficiente.

**O que se pode afirmar** é o trabalho que deixou de existir: menos 48% de tempo em long
tasks, menos 52% de elementos no DOM e menos 77% de imagens. Isso reduz layout, pintura e
memória em cada interacção — mas o número de INP em campo só o CrUX ou uma ferramenta de RUM
o dirão, com utilizadores reais e equipamentos reais.

## O que estava a custar

A faixa "Disponíveis para Encomenda" recebia os 90 livros em stock e multiplicava-os pelas
4 cópias do loop: 360 cartões, 2520 elementos, 360 imagens — 63% do DOM. A faixa reinicia ao
fim de uma cópia, por isso ninguém via mais de uma dúzia de títulos diferentes. Passou a 16.

Os 24 cartões da grelha refaziam-se a cada render do pai, e a grelha tinha uma `key` derivada
dos filtros que os desmontava e remontava a todos sempre que a selecção mudava.

---

# Fase 1 — custo dos efeitos visuais (commit `90a1c02`)

Os interruptores existem para isto: medir a **mesma** página, na mesma máquina e na mesma
rede, com e sem os efeitos. A ordem foi alternada porque as primeiras leituras davam uma
diferença enorme (LCP 3208 vs 1772) que afinal era a cache a aquecer, não os efeitos.

| Ordem | Efeitos | LCP | Long tasks |
|-------|---------|----:|-----------:|
| 3.º | desligados | 1516 ms | 883 ms |
| 4.º | ligados | 1608 ms | 837 ms |
| 5.º | desligados | 1412 ms | 838 ms |
| 6.º | ligados | 1536 ms | 736 ms |
| **média** | **desligados** | **1464 ms** | **861 ms** |
| **média** | **ligados** | **1572 ms** | **787 ms** |

**Diferença: ~108 ms de LCP (7%), dentro da variação das próprias medições — que vão de 1412
a 1608 ms com os mesmos ajustes.** As long tasks ficam iguais, com os efeitos ligados a sair
ligeiramente melhor, o que confirma que a diferença é ruído.

Era o esperado: sombras e transformações correm no compositor. As regras só tocam em
`box-shadow`, `transform`, `opacity` e `filter`, e nenhuma delas obriga o navegador a
recalcular a posição do resto da página.

CLS manteve-se em 0,0607 nas duas condições.

## Como repetir

```
/shop?ff=reset                                     efeitos ligados
/shop?ff=elevacao:0,transicoes:0,zoomImagem:0      efeitos desligados
```

A escolha fica guardada para as páginas seguintes. Alternar a ordem das medições não é
opcional: sem isso mede-se o estado da cache, não o custo do que se quer avaliar.

---

# Fase 2 — custo dos efeitos aplicados (commit `c2129f3`)

Transições em 75 botões, brilho em 7, confirmação ao comprar, indicador próprio e
profundidade nos painéis. Três amostras de cada condição, alternadas, descartando a
primeira depois do deploy (carga fria).

| Condição | LCP das amostras | Média | Long tasks | Média |
|----------|------------------|------:|------------|------:|
| ligados | 2520, 1904, 2400 | **2275 ms** | 2454, 1790, 2914 | 2386 ms |
| desligados | 2220, 2592, 2028 | **2280 ms** | 2497, 3836, 1930 | 2754 ms |

**Diferença de 5 ms no LCP.** A variação dentro de cada condição — 1904 a 2520 com os
efeitos ligados, 2028 a 2592 sem eles — é muito maior do que a diferença entre as duas.
Long tasks saem até mais baixas com os efeitos ligados, o que confirma que o que se está a
medir é ruído e não custo.

CLS igual nas duas condições: 0,0607.

Isto era o esperado pelo desenho: as regras só tocam `transform`, `opacity`, `box-shadow`,
`background-color`, `border-color`, `color` e `filter`. Nenhuma obriga o navegador a
recalcular a posição do resto da página, e as duas primeiras correm no compositor.

## Resumo desde o início

| Indicador | Antes de tudo | Agora | Objectivo | |
|-----------|--------------:|------:|----------:|---|
| CLS `/shop` desktop | 0,573 | 0,061 | ≤ 0,1 | ✅ |
| CLS `/shop` mobile | 0,257 | 0,095 | ≤ 0,1 | ✅ |
| LCP `/shop` | 2852 ms | ~2275 ms | ≤ 2500 ms | ✅ |
| Elementos no DOM | 3978 | 1910 | — | −52% |
| Imagens | 386 | 90 | — | −77% |
| INP | 272 ms medido | não mensurável aqui | ≤ 200 ms | ❓ |

O INP continua sem número fiável: as leituras oscilam entre 16 e 1552 ms para acções
equivalentes neste ambiente. Precisa de dados de campo.

---

# Fase 3 — mobile (commit `1d665f2`)

## Auditoria antes de mexer

| | |
|---|---|
| Alvos de toque abaixo de 44 px | **169 de 260** (65%) |
| Mais comuns | 48× 26×26 ("Visualizar"), 24× 28×28 (favoritos), 19× 160×32 ("Comprar") |
| `safe-area-inset` no CSS | **nenhuma referência**, apesar de `viewport-fit=cover` no HTML |
| Deslocamento horizontal | 0 (já estava bem) |

## Depois

| Indicador | Baseline | Agora | Objectivo | |
|-----------|---------:|------:|----------:|---|
| LCP `/shop` mobile | 4148 ms | **2084–2152 ms** | ≤ 2500 ms | ✅ |
| CLS `/shop` mobile | 0,257 | **0,059–0,095** | ≤ 0,1 | ✅ |
| Long tasks | 2185 ms | 1811–2102 ms | — | ✅ |
| Alvos abaixo de 44 px | 169 | **78** | — | −54% |
| Alvos com área estendida | 0 | 72 | — | |
| Pares de alvos sobrepostos | — | **0** | — | ✅ |

## A armadilha das áreas de toque invisíveis

Estender a área de um alvo por baixo resolve o acerto do dedo sem inchar o desenho — mas
dois alvos próximos passam a disputar o mesmo espaço. À primeira tentativa, "Visualizar" e
"Partilhar" ficaram com **24 pares sobrepostos**: tocar entre eles activava o errado, pior do
que o problema de origem.

A conta é simples e vale a pena deixá-la escrita: com botões de 26 px e áreas de 44 px, os
centros têm de ficar a 44 px ou mais, logo o intervalo mínimo é 44 − 26 = **18 px**.
`gap-5` (20 px) resolve. Confirmado depois: 0 pares.

## Acções que não existiam no telemóvel

A visualização rápida e a partilha por WhatsApp estavam em
`opacity-0 group-hover:opacity-100`. Num ecrã de toque não há "passar por cima": **nunca
chegavam a aparecer**. Não era um problema de desempenho nem de estilo — eram duas funções
invisíveis para quem usa telemóvel, que é a maior parte de quem compra livros em Angola.

---

# Fase 4 e estado final (commit `90da9a7`)

| Indicador | Antes de tudo | Final | Objectivo | |
|-----------|--------------:|------:|----------:|---|
| LCP `/shop` mobile | 4148 ms | **1852–1884 ms** | ≤ 2500 ms | ✅ |
| CLS `/shop` mobile | 0,257 | **0,059** | ≤ 0,1 | ✅ |
| CLS `/shop` desktop | 0,573 | 0,061 | ≤ 0,1 | ✅ |
| Long tasks | 2185 ms | 1222–1682 ms | — | ✅ |
| Elementos no DOM | 3978 | 1910 | — | −52% |
| Imagens | 386 | 90 | — | −77% |
| Alvos de toque < 44 px | 169 | 78 | — | −54% |
| INP | 272 ms | sem número fiável | ≤ 200 ms | ❓ |

## O que foi medido e o que não foi

**Medido em produção, com método repetível:** LCP, CLS, long tasks, tamanho do DOM, número
de imagens, alvos de toque, sobreposição entre alvos, e o custo dos efeitos visuais com e
sem eles (alternando a ordem para não medir o estado da cache).

**Não medido:** o INP. As leituras oscilam entre 16 e 1552 ms para acções equivalentes, e
este ambiente não isola o suficiente para distinguir melhoria de ruído. O que se pode dizer
é o trabalho que deixou de existir — metade do DOM, um quarto das imagens, menos long tasks.

**Nunca medido em campo.** Todos estes números vêm de uma máquina de desenvolvimento com
ligação fixa. O público desta loja está em Angola, em rede móvel e em equipamentos mais
modestos. Ligar o CrUX ou uma ferramenta de RUM é o passo que falta para saber como isto se
comporta a sério — e é também a única forma de obter o INP.

---

# O CLS de `/shop` em telemóvel (commit `4b789aa`, 2026-11-03)

Mesma máquina, mesmo navegador integrado, mesmo endereço de produção.

## O que estava errado

A tabela acima dá `CLS /shop mobile = 0,095`. Repetida hoje, antes de mexer em nada, a mesma
medição deu **0,3225** — e **0,406** com a cache fria. Um único deslocamento, sempre com a
mesma origem: `MAIN.container-custom py-10 min-h-screen`.

Ao acompanhar a posição do `main` durante o carregamento, aos ~2 s ele descia de `y=338`
para `y=883`. Os **545 px** são a soma exacta de duas secções que só nasciam quando os dados
chegavam e ficam acima dele:

| Secção | Altura em 375 px |
|--------|-----------------:|
| Faixa "Disponíveis para Encomenda" | 480 |
| Fila de géneros | 65 |
| **Total** | **545** |

A medição anterior não estava errada: apanhou um carregamento em que os dados chegaram antes
de a página assentar. O deslocamento sempre lá esteve — só não aparecia em todas as corridas.

## O que foi feito

Ambas passam a ter o lugar reservado desde o primeiro desenho. Não é preciso ter os dados
para saber se vão aparecer: isso depende de `hasActiveBrowsing`, que vem do endereço.

O lugar da faixa é a marcação dela repetida, não uma altura escrita à mão — as medidas mudam
com a largura (`sm:w-40`, `md:py-10`, `md:gap-5`) e um número só acertaria numa delas. O
cabeçalho leva o texto verdadeiro, porque o título e a descrição são conhecidos antes dos
livros: a altura sai igual sozinha, incluindo as duas linhas que a descrição ocupa em 375 px
e a única que ocupa em ecrã largo.

## Como se fechou a diferença

Medido no mesmo sítio — a posição do `main` antes e depois de os dados chegarem:

| Passo | Deslocamento |
|-------|-------------:|
| Antes | 545 px |
| Com o esqueleto de alturas aproximadas | 36 px |
| Com o texto verdadeiro no cabeçalho | 16 px |
| Com a linha de subtítulo no cartão | **2 px** |

Os últimos 16 px eram o subtítulo: é opcional no cartão a sério, mas basta um livro o ter
para ser ele a fixar a altura da fila.

| Indicador | Antes | Depois | Objectivo | |
|-----------|------:|-------:|----------:|---|
| CLS `/shop` 375 px, produção | 0,3225 | **0,000** | ≤ 0,1 | ✅ |
| CLS `/shop` 375 px, cache fria | 0,406 | **0,000** | ≤ 0,1 | ✅ |
| CLS `/shop` 1280 px | — | **0,000** | ≤ 0,1 | ✅ |
| Deslocamento do `main` | 545 px | 2 px | — | |

## O LCP não foi medido nesta ronda

O painel do navegador esteve oculto durante as medições de produção, e um separador que não
desenha não produz `first-contentful-paint` nem `largest-contentful-paint` — as leituras
saíram nulas, ou iguais ao instante em que uma captura de ecrã forçou a pintura (13 568 ms).
**Esse número não é o LCP do site; é um artefacto do ambiente** e não entra em tabela nenhuma.

O que se pode afirmar é o da compilação local, com o painel à vista: **LCP 2308 ms e CLS
0,000 em 375 px**. O CLS de produção acima é fiável porque o cálculo do deslocamento depende
do layout, que corre na mesma, e não da pintura.

## 2026-11-08 — configurações guardadas entre visitas e tempo real

Medido em produção (Chrome sem cabeça, a partir desta máquina): as quatro chamadas públicas à Edge
Function que o site faz ao arrancar — `/settings`, `/integrations`, `/chat/config` e
`/payment-methods` — respondem em cerca de **2,1 s** cada (em paralelo). A cache HTTP do servidor
(`max-age=30, stale-while-revalidate=300`) só ajuda nos primeiros 5 minutos; quem voltava no dia
seguinte via o site com as configurações de omissão (tema, ordenação da loja, textos) durante esses
2 s.

- **Configurações e integrações públicas ficam guardadas no navegador** até 7 dias
  (`lib/localCache.js`, `hooks/useSiteSettings.jsx`, `hooks/useIntegrations.jsx`): quem volta vê-as
  logo, e a versão nova chega por trás. Só se guarda uma resposta boa do servidor (um pedido que
  falha não substitui a cópia pelas de omissão). Só dados públicos.
- **O painel deixou de pedir tudo de minuto a minuto**: os sinais em tempo real dizem o que mudou e
  ele pede só as encomendas que mudaram (`updated >= …`) ou o catálogo; a consulta completa passou
  a ser de 5 em 5 minutos com o canal ligado. Ver `docs/PAINEL_ADMIN.md` §1.7.
- Verificado em produção: o canal público `comunidade` liga-se (`phx_reply` com `status: ok`), sem
  erros na consola; a CSP aceita o `wss://` do projecto.

---

# 2026-11-14 — o campo desmente o laboratório, e o primeiro desenho

## O que dizem os telemóveis de quem visita

A Saúde do site (telemetria própria, desde 10–11/11) já tem dados de campo, e não batem com as
tabelas acima. p75 de 10 a 14/11, 45 a 86 medições por métrica (pouco, e com visitas da equipa ao
painel misturadas no total — ver abaixo):

| p75 | Telemóvel | Computador | Objectivo |
|---|---:|---:|---:|
| LCP | 13,2 s | 10,1 s | ≤ 2,5 s |
| FCP | 8,3 s | 8,8 s | ≤ 1,8 s |
| INP | 352 ms | 720 ms | ≤ 200 ms |
| CLS | 0,019 | 0,067 | ≤ 0,1 ✅ |
| TTFB | 1,25 s | 0,65 s | ≤ 0,8 s |

Os ✅ de LCP acima são verdadeiros **naquela máquina**: o build sem limites de rede pinta aos
0,38 s, como foi medido. O que faltava medir era o caminho até lá numa rede como a de Angola.

## Reproduzir no laboratório

Build de produção (`dist/e2e`, com a loja falsa dos testes e2e a responder logo e imagens de um
píxel — portanto o melhor caso possível), servido com brotli, Chromium com rede e CPU limitadas,
página inicial, três corridas (mediana):

| Perfil | FCP antes | FCP depois | LCP |
|---|---:|---:|---:|
| Sem limites | 384 ms | 72 ms | ~370 ms |
| 4G lento (1,6 Mbps, 150 ms, CPU 4×; o perfil móvel do Lighthouse) | 3 824 ms | **1 224 ms** | ~4 650 ms |
| 3G lento (400 kbps, 400 ms, CPU 4×) | 11 176 ms | **4 124 ms** | ~12 300 ms |

**Porquê.** O `index.html` chegava com `<div id="root"></div>` vazio: nada aparecia antes de
chegarem e correrem ~280 kB comprimidos de JS e CSS (o código principal 86 kB, o React 60 kB, o
Supabase 59 kB, o framer-motion 38 kB, o CSS 36 kB) e ~115 kB de tipos de letra, em ~60 ficheiros.

**O que mudou.** O `index.html` traz um esqueleto da página (a barra com o logótipo e «A
carregar…»), só HTML e CSS embutido, que o React substitui ao arrancar. Antes do primeiro desenho
passam a ir 34 kB em 3 ficheiros (o HTML, o CSS e o logótipo), em vez de ~390 kB em ~60.

**O que não mudou: o LCP.** O conteúdo verdadeiro (as capas, o texto da página) continua a
depender do JavaScript, e o LCP mede isso. Baixá-lo pede outra ordem de trabalho — HTML já
desenhado no build para a página inicial e a loja, ou menos código antes do primeiro ecrã (o
framer-motion e o Supabase vão hoje em todas as páginas, pré-carregados) — e fica por fazer.

**O catálogo não é o problema.** As listas pedem o catálogo inteiro (`select *`, 358 livros,
~0,5 MB de JSON antes da compressão), mas o peso são as descrições (155 kB), que a visualização
rápida e a pesquisa usam; o resto são nomes de colunas repetidos, que a compressão quase apaga.
Cortar colunas ganharia pouco e partiria essas duas funções.

## A medição de campo, mais limpa

- A linha de topo da Saúde do site («Toda a loja (sem o painel)») deixou de contar o `/admin`
  (migração `20261114212000_saude_loja_sem_o_painel`): o painel tem a sua linha, mas não desvia o
  número de quem compra.
- Os erros das extensões de carteiras (MetaMask), que chegavam como promessas rejeitadas sem
  ficheiro de origem, deixaram de contar (`lib/telemetry.js`): eram 6 dos 38 erros registados.

---

# 2026-12-22 — o topo de cada página já vem no HTML

O que ficou por fazer em 14/11: o maior elemento da página deixa de esperar pelo JavaScript.

## Medições

Telemóvel de 390×844, 1,6 Mbps, 150 ms, CPU 4×, com o build de produção e o catálogo verdadeiro. Segundos até ao maior
elemento (LCP) e quanto a página salta (CLS).

| Página | LCP antes | LCP, rede repartida por igual | LCP, rede com prioridades | CLS antes | CLS depois |
|---|---:|---:|---:|---:|---:|
| `/` | 5,54 | 2,10 | **1,24** | 0,148 | **0** |
| `/shop` | 7,75 | 1,65 | **1,24–1,40** | 0,547 | **0** |
| `/biblioteca` | 6,82 | 1,16 | **0,61** | 0,066 | **0** |
| `/biblioteca/caminho-a-cristo` | 5,64 | 3,66 | **0,90–1,14** | 0,276 | **0** |
| `/product/…` | 7,48 | 2,40 | **0,59–0,62** | 0 | **0** |

- «Por igual» é a limitação do Chromium: dá a mesma fatia a cada ficheiro, seja a capa ou um ícone. É o pior caso.
- «Com prioridades» serve primeiro o que o browser marca como urgente, como um servidor HTTP/2 que as respeite.
  **Falta confirmar em produção qual das duas o Cloudflare nos dá**: os números de campo estão na Saúde do site.
- Nalgumas cargas do Início e da Loja, o registo do Chrome só conta a imagem quando o React a volta a pôr (3,6 a 4,2 s). Os
  fotogramas mostram-na no ecrã a 1,15–1,23 s em dez de dez cargas do Início, com o servidor de ensaio.

## O que mudou

1. **O topo vai no HTML** (`app/web/src/arranque/topos.js`): cabeçalho, título, imagem e texto, com as classes dos componentes.
   Põe-no lá o pós-build (`scripts/seo-catalogo.mjs`) no Início, na Loja, na Biblioteca e na ficha de cada livro, e a Pages
   Function nos livros da Biblioteca. O `main.jsx` só monta o React quando o código da página já chegou, e a troca não se nota.
   **Mudou o topo de uma destas páginas? Mude também o `topos.js`:** o `topos.test.jsx` falha se um mudar sem o outro.
2. **Cada página pede já o seu código** (`scripts/arranque.mjs`), com pouca pressa: a imagem do topo, o CSS e a letra passam à frente.
3. **Menos ficheiros** (`vite.config.js`, `BLOCOS`): o Início pedia 79 ficheiros além do arranque e pede 8; a Loja 15, a
   Biblioteca 13, a página de um livro 22 e a ficha 36.
4. **Nada chega depois para empurrar a página:** as cores e os textos da loja vão no HTML, a publicidade do cimo lê-se em paralelo
   com o código, e os espaços de espera têm a altura do que lá vai ficar.
5. **A letra de reserva dos títulos** (`Reserva Georgia`, `Noto` e `Times`, no `index.css`) ocupa o mesmo que a Source Serif 4.
6. **Só para quem é da equipa** se carrega a lista do painel; a visualização rápida e a limpeza de HTML só quando se usam.

`/` é servido por `inicio.html` (regra no `_redirects`); o `index.html` fica neutro para os endereços sem ficheiro próprio.

## Erros encontrados pelo caminho, e corrigidos

- A Biblioteca era 25 px mais larga do que o ecrã do telemóvel, e isso empurrava os ícones do cabeçalho para fora.
- O menu do telemóvel, fechado, ocupava 17 px no cabeçalho.
- Ao criar um plano de leitura, a lição ou a estante que chegavam da rede apagavam o que a pessoa já tinha escrito.
- Quem visitou o site uma só vez e abria o Início sem rede via «Algo correu mal»: o service worker passa a guardar esse código.
