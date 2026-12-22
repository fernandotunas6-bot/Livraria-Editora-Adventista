# Painel de administração — especificação

O painel (`/admin`) tem **uma estrutura e duas disposições**. A estrutura é igual nas duas; muda só
a navegação. Cada pessoa da equipa escolhe a sua, no menu da conta (canto superior direito).

| Disposição | Navegação | Para quem |
|---|---|---|
| **Separadores no topo** (a de omissão) | Linha dos grupos e, por baixo, as secções do grupo aberto | Quem prefere o painel de sempre, com a largura toda para as tabelas |
| **Barra lateral** | As secções à esquerda, por grupos que abrem e fecham; recolhe aos ícones | Quem salta muito entre secções |

A escolha é **por conta** e fica sincronizada:
- neste aparelho (`localStorage`, chave `livraria:painel:disposicao:<id da conta>`) — no computador
  partilhado da loja, cada pessoa fica com a sua;
- na conta (metadados do utilizador, campo `painel_disposicao`) — num aparelho onde a pessoa ainda
  não escolheu, o painel abre com a disposição escolhida noutro;
- entre separadores — com o painel aberto em dois separadores, mudar num muda no outro.

Sem armazenamento (navegação privada bloqueada), vale a de omissão.

**Navegação por contexto.** As secções que se dividem em partes têm **vistas** (Colportagem ›
Contas, Configurações › Envio…). Onde se está — grupo, secção e vista — fica no endereço, no
caminho do topo, no título da página e do separador, e na navegação: a barra lateral desdobra a
secção aberta com as suas vistas. Em todo o lado só aparece o que a pessoa pode abrir, e o ecrã
das permissões mostra-as arrumadas pelas mesmas áreas (§3.3). Fora do painel, a conta e a área do
colportor seguem o mesmo desenho (§9).

## 1. Regiões

```
Separadores no topo                         Barra lateral
┌──────────────────────────────────────┐    ┌────────┬─────────────────────────────┐
│ Barra do topo                        │    │ Barra  │ Barra do topo               │
├──────────────────────────────────────┤    │ lateral├─────────────────────────────┤
│ Grupos                               │    │        │ Alertas da equipa           │
├──────────────────────────────────────┤    │ grupos │─────────────────────────────│
│ Secções do grupo                     │    │   e    │ Cabeçalho da secção         │
├──────────────────────────────────────┤    │secções │                             │
│ Alertas da equipa                    │    │        │ Conteúdo                    │
├──────────────────────────────────────┤    │        │                             │
│ Cabeçalho da secção                  │    │ Ver a  │                             │
│ Conteúdo                             │    │ loja   │                             │
└──────────────────────────────────────┘    └────────┴─────────────────────────────┘
```

### 1.1 Barra do topo — `components/admin/shell/AdminTopBar.jsx`
- Altura 56 px (`h-14`), colada ao topo (`sticky`, `z-40`), fundo translúcido com desfoque.
- Da esquerda para a direita:
  1. Botão do menu: só na barra lateral (abre/recolhe) e no telemóvel (abre a gaveta).
  2. Emblema e "Painel": nos separadores e no telemóvel (na barra lateral estão no topo da barra).
  3. **Onde se está**: `Grupo › Secção › Vista` (o grupo a partir dos 768 px; a secção a partir
     dos 640 px, e carregar nela volta à vista de omissão).
  4. **Sincronização**: "Actualizado há 2 min" (o texto a partir dos 1280 px; antes só o ícone),
     que roda enquanto actualiza; carregar actualiza já. Sem rede: "Sem ligação" (âmbar).
  5. **Procurar** (Ctrl+K / ⌘K): campo de 256 px a partir dos 640 px; abaixo, só a lupa.
  6. **Ver a loja**: abre `/` noutro separador (a partir dos 640 px; sempre no menu da conta).
  7. **Conta**: avatar (e nome a partir dos 1024 px). Menu: nome, email e papel, **Disposição do
     painel**, O meu perfil, Ver a loja, Terminar sessão, e os atalhos de teclado.

### 1.2 Navegação — separadores — `AdminTabsNav.jsx`
- **Grupos** (sublinhado na cor da marca no activo, 44 px de altura): Início, Catálogo, Editora,
  Vendas, Relatórios, Clientes, Pessoal, Igreja, Sistema (Editora e Pessoal desde 2026-11-08,
  [PRODUCAO.md](PRODUCAO.md)). Cada grupo mostra a **soma** dos números das suas secções.
- Carregar num grupo abre **a secção onde se estava nesse grupo da última vez** (ou a primeira).
- **Secções do grupo**: pílulas de 36 px com ícone, nome e número; a activa a cheio.
- No telemóvel só aparece a linha das secções do grupo (desliza na horizontal, colada por baixo da
  barra do topo); os grupos estão na gaveta.

### 1.3 Navegação — barra lateral — `AdminSidebarNav.jsx` (sobre `components/ui/sidebar.jsx`)
- Largura 16 rem; recolhida, 3 rem (só ícones, com o nome em dica e o número como um ponto).
- Abre/recolhe com o botão do topo, **Ctrl+B / ⌘B** ou a margem direita da barra.
- Começa **aberta a partir dos 1024 px** e **recolhida abaixo**; depois vale o que a pessoa escolheu
  (chave `livraria:painel:barra-aberta:<id>`).
- Topo: emblema, "Painel", "Livraria Adventista" (leva ao Início). Fim: "Ver a loja", com espaço
  por baixo para o botão do atendimento (canto inferior esquerdo).
- **Os grupos abrem e fecham** (22/12): só vem aberto o grupo onde se está. Os que a pessoa abre ficam lembrados no
  aparelho (`livraria_painel_menu_abertos`). Um grupo fechado mostra a soma do que pede acção lá dentro. Um grupo com uma
  secção só (Produção, Funcionários) não leva nome: é a própria secção. Recolhida aos ícones, aparecem os ícones todos.
- A secção aberta fica sempre à vista na lista.
- **A secção aberta desdobra-se** e mostra as suas vistas por baixo (por grupos nas
  Configurações e na Colportagem, com o grupo da vista aberta desdobrado e os outros a um toque), com os números do que pede acção (Candidaturas 2); as outras secções continuam
  à vista, e as que têm vistas mostram uma seta. Recolhida aos ícones, as vistas passam para a
  linha das vistas dentro da secção (§1.10).

### 1.4 Telemóvel (< 768 px) — as duas disposições
- A navegação completa é a **gaveta** (abre do botão do menu, fecha ao escolher uma secção, com
  Escape ou tocando fora).
- Alertas da equipa numa linha.

### 1.5 Alertas da equipa — `components/admin/StaffAlertBar.jsx`
Largura inteira, por baixo da navegação, para quem gere encomendas: encomendas novas, alertas
urgentes e de segurança. **Uma linha só** (22/12): o alerta mais urgente (os críticos, depois as encomendas por assumir,
depois o resto) com o botão que o trata, "+N" para abrir os outros numa lista com scroll e o resumo ("4 avisos por tratar ·
3 encomendas por assumir · 1 crítico"), e "Activar som", que no telemóvel é só o ícone. "Ver" leva ao Acompanhamento ou ao Atendimento.

### 1.6 Cabeçalho da secção — `AdminSectionHeader.jsx`
Igual em todas as secções: **grupo** (12 px, só no telemóvel: no computador já está no caminho do topo), **título** (`h1`, 28 px, Source Serif 4),
**descrição** (14 px, até 48 rem) e, à direita, as **acções** da secção (ex.: "Adicionar produto").
Os textos vêm do registo (§3). Os separadores internos não repetem o título; mostram só o seu
estado e os seus botões (ex.: "3 no ar agora", "Actualizar", "Nova loja").

### 1.7 Sincronização dos dados — tempo real e `hooks/useAutoRefresh.js`
Encomendas, produtos e stock actualizam-se sozinhos, sem recarregar a página:

- **Na hora**, pelos sinais em tempo real (`lib/realtimeSignals.js`, `hooks/useSignal.js`, migração
  `20261108132000_sinais_em_tempo_real`). Quando muda uma encomenda ou o catálogo, a base de dados
  manda um sinal pequeno pelo canal privado `painel` (só a equipa o ouve) e o painel pede **só isso**:
  as encomendas que mudaram desde a última vez (`updated >= …`, `lib/ordersSync.js`) ou o catálogo.
  O sinal não leva dados pessoais.
- **Por consulta completa**, de reserva: de 5 em 5 minutos com o canal ligado (de minuto a minuto
  sem ele), **ao voltar ao separador** (se passaram mais de 15 s) e **quando a rede volta**.

Um pedido de cada vez; sem rede não tenta. Só a primeira carga mostra a espera: as seguintes
(incluindo depois de gravar) trocam os dados por baixo, sem a lista piscar. Os números da navegação,
o Início e o título do separador do navegador acompanham.

O menu da conta mostra o papel e o cargo de quem está: «Gestor · Caixa».

A barra do topo mostra o ícone de actualizar com **Em tempo real** (a verde) quando o canal está
ligado; sem ele, "Actualizado há 2 min". O ícone roda enquanto actualiza — também quando a
actualização vem de um sinal (pelo menos 0,7 s, para se ver) — e carregar actualiza já, nos dois
casos. No telemóvel (abaixo de 768 px) o ícone fica escondido, a pedido do dono: os dados
actualizam-se sozinhos na mesma. O aviso "Sem ligação" aparece em todos os tamanhos. O canal
liga-se para toda a equipa.

Uma rajada de sinais dá uma só leitura, mas com todos os sinais da rajada (`useSignal` passa a lista
em terceiro argumento): uma encomenda nova manda «catalogo» (o stock desceu) e «orders» quase juntos,
e o painel lê os dois. Antes ficava só o último, e o stock vendido só aparecia na consulta de 5 em
5 minutos; o mesmo no perfil do cliente («orders» e «avisos») e no atendimento (mensagens de duas
conversas).

O mesmo canal acorda os **alertas da equipa** (antes de 20 em 20 s; agora na hora, e de reserva de
2 em 2 min), o **atendimento** (antes de 30 em 30 s), a **Produção**, os **Funcionários** e as
**Entradas e saídas** (sinais `producao`, `funcionarios` e `financas`, [PRODUCAO.md](PRODUCAO.md)),
e **Pagamentos e caixa**: um pagamento indicado pelo cliente, confirmado pelo gateway ou por um
colega aparece logo na fila dos pagamentos por verificar (sinais `financas` e `orders`), sem
fechar a linha que se está a tratar.
As visitas aos livros não contam como mudança do catálogo (migração `20261108193000_sinais_afinados`). Fora do painel, cada conta ouve o seu canal
`conta:<id>`: as encomendas e o nível no perfil, os avisos do sino e as respostas no chat chegam na
hora. A comunidade tem um canal público (`comunidade`) que só diz «há publicações novas».

O **título do separador do navegador** diz a secção e, para quem gere encomendas, quantas pedem
acção: `(7) Encomendas · Painel`.

### 1.8 Filtros no endereço
Os filtros das listas ficam no endereço da página — recarregar, voltar atrás ou mandar a ligação a
um colega abre a lista como estava. Valores desconhecidos valem "todos".

| Lista | Parâmetros |
|---|---|
| Encomendas | `estado` (pending, confirmed, shipped, delivered, cancelled), `pagamento` (awaiting_confirmation, paid…), `encomenda` (texto procurado) |
| Produtos | `filtro` (featured, low_stock, no_cover, no_description, hidden, promo), `tipo` (livro, biblia…), `produto` (texto procurado) |

Exemplo: `/admin?tab=orders&estado=pending&encomenda=LA-1234`. Nas Encomendas, os estados são
botões com o número de cada um, e "Limpar filtros" aparece quando há algum.

### 1.9 Conteúdo
Largura máxima 1440 px, margens de 16 / 24 / 32 px (telemóvel / tablet / computador), 64 px livres
no fim. Ao mudar de secção, a página volta ao topo e o foco passa para o título da secção.

### 1.10 Vistas (sub-secções) — `components/admin/shell/AdminViewNav.jsx`
- Ficam no endereço em `vista`: `/admin?tab=colportagem&vista=contas`. Uma vista desconhecida, de
  outra secção ou sem acesso abre a de omissão (a primeira).
- **A linha das vistas** aparece no topo do conteúdo da secção — nos separadores no topo, no
  telemóvel e com a barra lateral recolhida. Com a barra lateral aberta, as vistas estão lá e a
  linha não se repete. Nas Configurações é uma coluna à esquerda, com os grupos. Na Colportagem (18 vistas) são duas
  linhas: os grupos (Resumo, Pessoas, Trabalho, Livros e dinheiro, Configuração) e as vistas do grupo aberto.
- Numa vista, o cabeçalho da secção mostra `Grupo › Secção` por cima e o título da vista.
- Voltar a uma secção abre a última vista onde se estava nela (nesta visita).
- **O «voltar» do navegador (e do telemóvel) regressa ao contexto anterior**: mudar de secção ou de
  vista acrescenta uma entrada ao histórico; os filtros e a procura dentro de uma lista substituem a
  entrada (escrever não enche o «voltar»). O mesmo nos separadores do perfil e da área do
  colportor.
- Mudar de vista na linha deixa o foco na linha; mudar pela barra lateral, pelo caminho ou pela
  procura leva o foco ao título, como ao mudar de secção.
- Os números: o que pede acção (`warning`/`info`) aparece na linha e na barra lateral; os totais
  (`count`, "Igrejas (31)") só na linha.
- A Colportagem, sem vista escolhida, abre nas Candidaturas quando há alguma por decidir.
- Vistas são partes diferentes da secção. Os filtros de uma mesma lista (o estado das
  encomendas, o tipo de produto) continuam a ser filtros (§1.8).

## 2. Tamanhos de ecrã

| Largura | Separadores | Barra lateral |
|---|---|---|
| < 768 px | gaveta + linha das secções do grupo | gaveta |
| 768–1023 px | grupos + secções | barra recolhida aos ícones por omissão; aberta, ocupa 16 rem |
| ≥ 1024 px | grupos + secções | barra aberta |

## 3. Secções — `app/web/src/lib/adminSections.js`

O registo central é a única lista de secções: as duas disposições, a gaveta e a procura leem
todas daqui. O identificador vai no endereço (`/admin?tab=<id>`) — **não mudar os existentes**: há
ligações para eles nos alertas, nos emails e noutras páginas.

| Grupo | Secção (`id`) | Quem vê |
|---|---|---|
| — | Início (`inicio`) | toda a equipa com acesso ao painel |
| Catálogo | Produtos (`books`), Coleções (`collections`), Slider (`slides`), Biblioteca (`downloads`: vistas Acervo, Da livraria, Fontes, Quem descarrega e Acessos e pagamentos — [BIBLIOTECA.md](BIBLIOTECA.md), [LIVROS_DIGITAIS.md](LIVROS_DIGITAIS.md)) | `manage_catalog` |
| | Disponibilidade nas lojas (`disponibilidade`): «temos / não temos» por loja ([LOJAS.md](LOJAS.md)) | `manage_catalog` (qualquer loja) ou `manage_store_stock` (só a loja da ficha de funcionário) |
| Vendas | Encomendas (`orders`), Acompanhamento (`acompanhamento`) | `manage_orders` |
| | Equipas e alertas (`equipas`) | `manage_users` ou `manage_orders` |
| | Métodos de pagamento (`payments`) | `manage_payments` |
| | Lojas (`stores`) | `manage_settings` |
| Relatórios | Todas as livrarias (`relatorios-lojas`): o relatório conjunto da rede, com vídeo, exportações e o lançamento das vendas de todas as lojas — [RELATORIOS.md](RELATORIOS.md) | `view_reports` ou `edit_reports` (só de leitura sem `edit_reports`) |
| | Vendas por loja (`vendas-huambo`) | `view_reports` ou `edit_reports` (só de leitura sem `edit_reports`) |
| | Imagens dos vídeos (`imagens-videos`): a biblioteca de imagens dos vídeos e os mais vendidos lançados à mão | `view_reports`, `edit_reports` ou `manage_catalog` (este só a biblioteca); altera com `edit_reports` ou `manage_catalog` |
| | Pagamentos e caixa (`pagamentos-caixa`) | `view_reports` ou `confirm_payments` |
| Clientes | Utilizadores (`users`) | `manage_users` |
| | Contactos e campanhas (`contacts`) | `manage_marketing` |
| | Atendimento (`support`) | `manage_orders` |
| | Comunidade (`community`) | `manage_catalog` |
| Igreja | Colportagem (`colportagem`) | `manage_colporteurs` |
| | Registo da Igreja (`igreja`) | `manage_church_registry` ou `manage_colporteurs` |
| Sistema | Configurações (`settings`) | `manage_settings` |
| | Faixa de aviso (`notices`) | `manage_settings` ou `manage_marketing` |
| | Versões da app (`versoes`): as novidades em `/novidades` e o aviso por push a todos os aparelhos | `manage_settings` |
| | Saúde do site (`saude`): as Core Web Vitals medidas em quem visita (p75 por página, telemóvel e computador) e os erros no navegador, 30 dias | `manage_settings` |
| | Integrações (`apps`), Registo de segurança (`seguranca`) | administrador |

### 3.1 Números ao lado das secções
Só o que **pede acção**, nunca totais:

| Secção | Número | Cor |
|---|---|---|
| Encomendas | por confirmar (`status = pending`) | marca |
| Produtos | com stock baixo ou esgotados | âmbar |
| Pagamentos e caixa | pagamentos que o cliente indicou e falta verificar | âmbar |

### 3.2 Vistas de cada secção

| Secção | Vistas (`vista`) | Quem vê |
|---|---|---|
| Utilizadores | Clientes (`customers`), Equipa (`team`) | quem vê a secção (alterar a equipa é só do administrador) |
| Imagens dos vídeos | Biblioteca de imagens (`imagens`) | quem vê a secção |
| | Mais vendidos (`mais-vendidos`) | `view_reports` ou `edit_reports` (lançar: `edit_reports`) |
| | Cargos (`cargos`) | administrador |
| Contactos e campanhas | Contactos, Grupos, Campanhas, Histórico (`contacts`, `groups`, `campaigns`, `history`) | quem vê a secção |
| Comunidade | Denúncias, Mensagens, Publicações, Temas, Clube do livro, Sites bloqueados, Níveis dos leitores (`denuncias`, `mensagens`, `publicacoes`, `temas`, `clube`, `sites`, `niveis`) | quem vê a secção |
| Colportagem | Resumo, Candidaturas, Colportores, Relatórios, Entregas, Guias e stock, Contas, Reclassificação, Avaliações, Percentagens, Links, Definições (`resumo`, `candidaturas`, `colportores`, `relatorios`, `entregas`, `guias`, `contas`, `reclassificacao`, `avaliacoes`, `percentagens`, `links`, `definicoes`) | quem vê a secção |
| Registo da Igreja | Resumo, Distritos, Igrejas, Pastores, Campos (`resumo`, `distritos`, `igrejas`, `pastores`, `campos`) | quem vê a secção |
| | Importar (`importar`) | `manage_church_registry` (quem só gere colportores vê o registo só de leitura) |
| Configurações | Identidade: Marca, Imagens, Tema visual · Loja: Catálogo e loja, Envio, Regras da loja · Comunicação: Contacto, Email push e chat, Barra superior, Rodapé · Aplicação: PWA (`brand`, `images`, `theme`, `shop`, `shipping`, `rules`, `contact`, `messaging`, `header`, `footer`, `pwa`) | quem vê a secção |
| Integrações | Serviços, Modelos de email, Registo de envios (`apps`, `templates`, `logs`) | administrador |

Os avisos de colportagem para a equipa abrem a vista certa: candidatura nova → `candidaturas`,
relatório enviado → `relatorios`, entrega por preparar ou que ficou com a equipa → `entregas` (quem
não vê a Colportagem vai às Encomendas).

### 3.3 Ecrã das permissões — `components/admin/users/PermissionAreas.jsx`
A permissão **Ver relatórios** (`view_reports`, migração `20261108130000_cargos_e_ver_relatorios`)
separa a facturação das encomendas: Vendas por loja, o relatório de vendas dentro das Encomendas e
os números do mês no Início. Quem trata encomendas sem ela vê as encomendas, não a facturação.
Os gestores que já geriam encomendas receberam-na na migração. **Editar relatórios de vendas**
(`edit_reports`, migração `20261114120000_relatorios_de_todas_as_livrarias`) é a de quem lança os
números do mês: abre os dois ecrãs de vendas (Todas as livrarias e Vendas por loja) e grava-os, sem
abrir o caixa nem as finanças; apagar um ano inteiro continua só do administrador
([RELATORIOS.md](RELATORIOS.md)). As chaves das permissões estão em
três sítios (`lib/permissions.js`, `supabase/functions/app/permissions.ts` e
`private.permission_keys()`), e um teste (`lib/permissions.test.js`) obriga-os a bater certo.

Ao editar um gestor, as permissões aparecem **por área** (Catálogo, Vendas, Clientes, Igreja,
Sistema — o campo `area` em `lib/permissions.js`), cada uma com **"Abre: …"**, as secções que dá,
e por baixo **o menu desta pessoa no painel**, que muda à medida que se ligam e desligam. A ficha
do utilizador mostra o mesmo menu. As duas coisas calculam-se do registo das secções
(`sectionsOpenedBy`, `permissionsOfAccount`): o que se lê é o que a pessoa vai ver.

O administrador vê tudo. Os grupos sem nenhuma secção visível não aparecem. Um endereço com uma
secção a que a pessoa não tem acesso abre o Início. **As permissões no painel são só arrumação: o
que protege os dados são as regras da base de dados (RLS) e da Edge Function.**

## 4. Início — `components/admin/AdminOverview.jsx`
Para quem entra: saudação e data; **Precisa de atenção** (§4.1); **Vendas de hoje** (§4.2); **indicadores** (Por confirmar,
Pagamentos a verificar, Por enviar, Loja online nos últimos 30 dias — com o recebido ao lado; chamava-se "Vendas" e
somava as encomendas por pagar), cada um leva à lista já filtrada; **a loja online no mês até hoje**
(`lib/managerSummary.js`: encomendas, encomendado, recebido e ticket médio, comparados com os mesmos dias do mês
anterior, e as canceladas) e **Mais vendidos online (30 dias)**; **Últimas encomendas** (6,
cada uma abre a encomenda na lista); **Stock** (os 5 mais urgentes, com "Repor"); **Atalhos**
(Adicionar produto, Produtos, Atendimento, Produção da Editora, Funcionários, Entradas e saídas,
Faixa de aviso, Ver a loja). Cada bloco só aparece a quem tem a permissão correspondente, e o
"Tudo em dia" diz só as áreas que a pessoa vê ("nada atrasado na produção").

### 4.2 Vendas de hoje — `components/admin/VendasDeHoje.jsx` (30/11)
As vendas ao balcão das lojas (o KanGest) e as da loja online, ao vivo, com os números do Painel de Gestão
(`public.painel_gestao`, pelo `usePainelGestao`):
- o total de hoje e o número de vendas, comparados com o mesmo dia da semana passada até à mesma hora;
- cada loja hoje e o mês até hoje;
- as últimas vendas (hora, loja, documento, livros e valor), as de ontem marcadas.

Cada venda nova manda o sinal «vendas» (tópico `painel`), e o cartão volta a pedir os números. Sem tempo real, pede-os
de 30 em 30 segundos.

Vêem-no:
- quem vê ou edita os relatórios de vendas (`salesReports`): todas as lojas;
- o gerente de uma loja (`storeDashboard`): só a sua.

Antes, o Início só contava as encomendas do site. Uma venda ao balcão chegava à base uns segundos depois de emitida,
mas só aparecia no Painel de Gestão e nos documentos do balcão. Os números das encomendas dizem agora «Loja online».

### 4.1 Precisa de atenção — `lib/adminAttention.js`
Situações que pioram se ninguém fizer nada, por ordem de urgência, cada uma com "Ver" (a lista já
filtrada). Só as que a pessoa pode tratar. Sem nenhuma: "Tudo em dia".

| Situação | Quando | Gravidade |
|---|---|---|
| Encomendas por confirmar | há mais de 24 h | a tratar; **urgente** a partir de 48 h |
| Pagamentos indicados pelo cliente por verificar | há mais de 48 h | a tratar |
| Confirmadas ainda por enviar (entregas) | há mais de 3 dias | a tratar |
| Produtos em destaque esgotados | visíveis na loja | a tratar |
| Promoções a acabar | nas próximas 48 h | sugestão |
| Produtos sem capa / sem descrição | visíveis na loja | sugestão |

Os prazos estão em `ATTENTION_RULES`.

A **Editora e as finanças** juntam-se à mesma lista (`lib/editoraAttention.js`, lido por
`hooks/useEditoraAttention.js` com os sinais em tempo real «producao», «funcionarios» e «financas»,
e de reserva de minuto a minuto), e dão o número ao lado da secção:

| Situação | Quem vê | Gravidade | Número na navegação |
|---|---|---|---|
| Etapas da produção com o prazo passado (a mais atrasada, com o responsável) | produção | a tratar; **urgente** com mais de 7 dias | Produção (também para as finanças) |
| Ordens com o prazo de entrega passado | produção | a tratar | — |
| Ordens com as etapas todas feitas, por concluir (a tiragem só entra no stock ao concluir) | produção | sugestão | — |
| Salários de meses já fechados por pagar | finanças | a tratar | Funcionários |
| Salários do mês por pagar, a partir do dia 25 | finanças | sugestão | — |
| O que se deve aos fornecedores (total e o maior) | finanças | sugestão | — |

Os limites estão em `EDITORA_RULES`. "Ver" abre a vista onde se resolve (Produção › Etapas e
prazos, Produção › Contas e pagamentos, Funcionários › Salários).

## 5. Procurar (Ctrl+K / ⌘K) — `AdminCommandPalette.jsx`, `lib/adminSearch.js`
- Abre com Ctrl+K / ⌘K em qualquer secção, ou no campo do topo; fecha com Escape.
- Vazia, começa pelas **secções recentes** (as últimas 5 abertas, por pessoa, neste aparelho),
  cada uma com a vista onde se estava («Colportagem › Contas»).
- Encontra secções pelo nome, título, descrição, grupo e **sinónimos** ("iban" → Métodos de
  pagamento, "faturação" → Vendas por loja, "senha" → Utilizadores…), sem acentos nem maiúsculas.
- **Reconhece o que se escreveu** e põe a acção certa à frente:

| Escreve-se | Acção |
|---|---|
| código de produto (`LIV-063`, `liv63`) | **Editar o produto** (abre o formulário) |
| número de encomenda (`LA-1234`) | Abrir a encomenda na lista |
| email | Encomendas desse cliente |
| telefone (com ou sem +244) | Encomendas desse telefone |
| outro texto | "Encomendas com «…»" e "Produtos com «…»" |

Com alguma coisa escrita, encontra também as **vistas** ("contas colportagem", "portes",
"pastores") e abre a secção já nessa vista. Vazia, não as lista (são mais de 40).

## 6. Atalhos de teclado

| Atalho | Faz |
|---|---|
| Ctrl+K / ⌘K | Procurar no painel |
| Ctrl+B / ⌘B | Mostrar ou esconder a barra lateral (no telemóvel, a gaveta) |
| / | Vai à procura da lista aberta (encomendas, produtos…); onde não há, abre a procura do painel |
| Escape | Fecha a procura, a gaveta e os menus |
| Tab no início da página | "Saltar para o conteúdo" |

## 7. Acessibilidade
- Navegação em `nav` com nome ("Grupos do painel", "Secções de …", "Secções do painel",
  "Localização"); a secção aberta tem `aria-current="page"`.
- Um só `h1` por secção, que recebe o foco ao mudar de secção.
- Os números têm texto para leitores de ecrã ("4 por tratar", "2 com alerta").
- Alvos de toque de 40–44 px no telemóvel (gaveta, grupos, botões do topo); contraste AA
  (verificado com axe).

## 8. Acrescentar uma secção
1. Em `lib/adminSections.js`: a entrada em `ADMIN_SECTIONS` (nome, título, descrição, ícone,
   `allowed`) e o `id` no grupo certo de `ADMIN_GROUPS`. Se se divide em partes, as `views`
   (cada uma com `id`, nome, ícone, descrição, sinónimos e, se for preciso, `allowed`); no
   componente, `useSectionView('<id>')` dá a vista aberta, `<AdminViewNav state={…} />` desenha a
   linha e `useReportViewBadges` passa os números à barra lateral.
2. Em `pages/AdminPage.jsx`: `<AdminSection active={activeTab} value="<id>">…</AdminSection>`
   (componente com `lazy`, dentro de `<Suspense fallback={spinner}>`).
3. O componente da secção **não** desenha título nem descrição; começa pelas suas acções.
4. Os testes em `lib/adminSections.test.js` confirmam que a secção tem tudo e aparece uma só vez.

## 9. Fora do painel: a conta, a área do colportor e o cabeçalho — `lib/siteAreas.js`

As áreas de cada pessoa no site seguem o mesmo desenho do painel: um registo com as vistas, a
vista no endereço, o caminho no topo (`components/AreaBreadcrumb.jsx`: Início › A minha conta ›
Encomendas), o título da página e só o que a pessoa pode abrir.

| Área | Endereço | Vistas | Quem |
|---|---|---|---|
| A minha conta | `/profile?tab=…` | Encomendas, PDFs, Notificações, Definições, Segurança, Lista de desejos; Equipa: Google Workspace, CRM Contactos | quem entrou; as da equipa só para quem as pode abrir |
| Área do colportor | `/colportor?tab=…` | Relatório, Entregas, Livros, Relatórios, No site, Conta | quem tem uma ficha de colportor ligada à conta |
| Painel da equipa | `/admin?tab=…&vista=…` | §3 | quem tem alguma permissão |

- **Perfil**: no computador, o menu da conta à esquerda — a conta, as ferramentas da equipa e as
  **outras áreas** da pessoa (Área do colportor, Painel da equipa); no telemóvel, a fila de
  separadores. O atalho do painel aparece a toda a equipa (antes só ao administrador) e diz as
  áreas que a pessoa vê.
- **Menu da conta** (avatar no cabeçalho): arrumado por contexto — A minha conta; Colportagem (só
  colportores); Equipa (Painel da equipa e as três secções mais usadas que a pessoa pode abrir).
- **Menu "Gestão" do cabeçalho** e **menu do telemóvel**: os atalhos do painel vêm das permissões
  da pessoa (`staffShortcuts`). Antes eram sempre os mesmos — Integrações, Utilizadores e o Painel
  de Vendas também para quem não lhes tinha acesso, que caía no Início.
- Saber se a pessoa é colportor é uma pergunta à base de dados por visita, partilhada por todos
  os menus (`hooks/useColporteurMe.js`), feita só quando o menu abre.

## 10. Cargos — Utilizadores › Cargos (`components/admin/users/StaffRolesPanel.jsx`)

Um **cargo** é um conjunto de permissões com nome (migração `20261108130000_cargos_e_ver_relatorios`):

| Cargo de partida | Permissões |
|---|---|
| Gerente de loja | Catálogo, Encomendas, Pagamentos, Confirmar pagamentos, Ver relatórios, Utilizadores, Marketing |
| Caixa | Encomendas, Confirmar pagamentos |
| Atendimento | Encomendas (sem a facturação) |
| Catálogo e stock | Catálogo |
| Marketing | Marketing |
| Contabilidade | Ver relatórios, Confirmar pagamentos |
| Colportagem | Colportagem |
| Registo da Igreja | Registo da Igreja |

- Só o **administrador** cria, edita e apaga cargos, e atribui-os no formulário de cada gestor
  («Cargo»). Com cargo, as permissões da pessoa são as do cargo (os interruptores ficam bloqueados);
  «Sem cargo» deixa escolher uma a uma («personalizado»).
- **Mudar as permissões de um cargo muda logo as de toda a gente que o tem** (gatilho
  `staff_roles_propagate`); o registo de segurança regista cada mudança.
- Apagar um cargo deixa as pessoas com as mesmas permissões, sem cargo.
- Na base de dados, o cargo só muda pela função `staff_role_assign`: uma escrita directa em
  `profiles.staff_role_id`, mesmo de um administrador, é ignorada. `private.has_permission` continua
  a ler `profiles.permissions`, por isso nenhuma regra RLS mudou.
- A lista da Equipa e a ficha de cada pessoa mostram o cargo («Personalizado» sem cargo).
