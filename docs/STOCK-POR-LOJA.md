# O stock por loja na loja online

A pergunta do dono, a 28/11: «se a livraria da Catumbela registar 23 d'O Grande Conflito, a do Lubango 12 e a do
Huambo 3, ou se só uma loja tiver o livro, como é que o cliente vai conseguir comprar?»

## Como estava

- **A loja online vendia contra o stock total** (`stock_books.stock`, a soma das lojas). Com 23 + 12 + 3, mostrava 38.
  Um levantamento de 5 no Huambo, que só tem 3, entrava.
- **O carrinho só via a marca «temos / não temos» de cada loja,** sem quantidades: uma loja que marcou «não temos»
  saía da lista de levantamento.
- **Uma entrega ia sempre para a loja da província,** tivesse ou não os livros.
- **Na produção, a 28/11, só o Huambo tem dados** (o KanGest e as marcas). A Catumbela e o Lubango ainda não têm nem
  quantidades nem marcas.

## Os casos difíceis, e o que acontece em cada um

Com a fase 2 (as transferências, a decisão do dono de 28/11), a tabela fica assim:

| Caso | Exemplo | Com as fases 1 e 2 |
|---|---|---|
| Várias lojas têm o livro | Catumbela 23, Lubango 12, Huambo 3 | A página do livro mostra «Catumbela (mais de 20) · Lubango (12) · Huambo (3)». |
| Só uma loja tem | «O Desejado» só no Lubango | Só o Lubango aparece. Uma entrega sai do Lubango; levantar noutra loja entra, e o livro vai do Lubango por transferência. |
| Pede mais do que a loja escolhida tem | 5 no Huambo, que tem 3 | O carrinho diz «Vêm de outra loja: 2 × "O Grande Conflito". Chega uns dias mais tarde.»; os 2 vêm da Catumbela (a que tem mais). |
| Pede mais do que qualquer loja tem | 20 de uma vez (16 na Catumbela, 10 no Lubango) | A entrega junta-se na loja da província: 16 da Catumbela e 4 do Lubango por transferência, e o cliente recebe tudo num só envio, com um só porte. |
| Nem as lojas juntas chegam | 50 de uma vez | Um levantamento é recusado («nem juntando as outras lojas»); uma entrega fica na loja da província, sem transferências, para a equipa resolver. |
| Vários livros, cada loja com uma parte | «O Grande Conflito» e «O Desejado» | A entrega sai da única loja que tem os dois; se nenhuma tiver tudo, junta-se por transferência. |
| Duas pessoas compram o último ao mesmo tempo | 1 no Huambo | O checkout bloqueia os produtos por ordem (`for update`) e desconta o stock total na mesma transacção. Na fase 2, a reserva passa a ser por loja. |
| A loja vende ao balcão o que o site já vendeu | O KanGest não viu a encomenda | As encomendas que o posto ainda não emitiu contam contra a loja (`kangest_fila`). Na fase 2, o KanGest avisa ao balcão. |
| O KanGest da loja está sem Internet | Sem sincronizar há 2 dias | Os números dele deixam de contar ao fim de 24 h, e a loja fica como «não se sabe»: nada se recusa por causa de dados velhos. |
| Uma loja sem KanGest | A Catumbela, hoje | Escreve à mão quantos pode vender, e o número conta como o do KanGest durante 14 dias (o prazo muda-se nas regras). Sem contagem, conta a marca: «não temos» é 0; «temos» ou sem marca é «não se sabe». |
| Uma encomenda por pagar | Fica dias por pagar | A regra `unconfirmed_cancel_days` já cancela e devolve o stock. |
| Tamanhos e edições | Uma T-shirt | Ficam com o stock de sempre (por variante): o KanGest ainda não os manda por loja. |
| Uma encomenda grande (uma igreja) | 50 exemplares | A equipa trata-a à mão (fase 3: o pedido à editora). |

**A regra que não muda:** a equipa pode sempre mudar a loja de uma encomenda no painel, e essa mudança nunca é recusada.
É a opção manual ao lado do automático.

## A fase 1 (feita)

Migração `20261128160000_stock_por_loja_na_loja_online.sql`:
- **`private.stock_na_loja(loja, produto)`** dá a quantidade de um produto numa loja, ou `null` quando a loja não a
  sabe:
  - a do KanGest da loja, de postos activos sincronizados nas últimas 24 h, menos as encomendas que o posto ainda não
    emitiu;
  - sem o KanGest, 0 se a loja marcou «não temos».
- **O gatilho `orders_loja`**, que escolhe a loja da encomenda ao criá-la:
  - um levantamento numa loja que sabe que não tem o suficiente não entra, e a mensagem diz que loja tem tudo;
  - uma entrega sai da loja da província se ela tiver tudo, ou se não se souber; senão, da loja que tem tudo e com mais
    desses livros; se nenhuma tiver, fica a da província.
- **`public.disponibilidade_por_loja(produtos)`** é o que a página do produto e o carrinho lêem: a quantidade de cada
  loja activa, até 20 («mais de 20» acima disso, para não publicar o inventário inteiro).

No site:
- **`lib/storeStock.js`:** `quantidadesDosProdutos` e as quantidades em `levantamentoPorLoja` (o «só tem 3»).
- **O carrinho** lê-as para o levantamento.
- **`StoreAvailability`** mostra o número ao lado de cada loja.

**Testes:**
- PGlite `scripts/pglite/stock-por-loja.mjs` (as provas da fase 1, com o exemplo do dono);
- `lib/storeStock.test.js`.

## A fase 2, as transferências (feita)

Migração `20261128170000_transferencias_entre_lojas.sql`:
- **`public.stock_transferencias`** guarda o que vai de uma loja para outra para cada encomenda: «pedida» → «enviada» →
  «recebida», ou «cancelada». Vêem-nas quem tem «Gerir encomendas».
- **`private.plano_de_transferencia`** diz de onde vem o que falta à loja de destino, da loja com mais para a com menos.
  Dá `null` se as lojas juntas não chegam.
- **O gatilho `orders_loja`** decide, e o `orders_transferencias` (depois de criar a encomenda) cria as transferências e
  avisa a equipa «preparação» das duas lojas (o tipo de aviso `stock_transfer`). O plano passa de um gatilho ao outro
  na mesma transacção, antes de a encomenda entrar na fila do KanGest.
- **O stock de cada loja conta-as:** o que vai sair deixa de estar à venda na loja de origem enquanto está «pedida»; o
  que vai chegar conta para a encomenda até chegar. Ao marcar «enviada» e «recebida», a loja regista a saída e a
  entrada no KanGest.
- **Uma encomenda cancelada** cancela as transferências que ainda não saíram.
- **No painel**, o detalhe da encomenda mostra as transferências com «Marcar enviada», «Marcar recebida» e «Cancelar»
  (`OrderTransfers.jsx`, pela função `stock_transferencia_marcar`).
- **No carrinho**, uma loja de levantamento sem tudo volta a poder escolher-se quando as outras têm o que falta, com o
  aviso.

## A quantidade à mão (feita)

Migração `20261128180000_quantidade_a_mao.sql`, para as lojas sem o KanGest:
- **Em «Disponibilidade nas lojas»,** ao lado do «temos» e do «não temos», o campo «Quantos»: escreve-se o que se pode
  vender (o que está na prateleira, sem o que já está separado para encomendas) e grava-se ao sair do campo; Enter
  confirma o mesmo número. Por baixo do título, «Contados 5 há 3 dias · 3 à venda no site».
- **`public.store_stock_contagem`** guarda a contagem. Só as funções a lêem: a `store_stock` é pública, e o número
  exacto não se publica.
- **`private.stock_na_loja_e_origem`** dá o número e de onde vem: o KanGest (sincronizado nas últimas 24 h) manda; senão
  a contagem dentro do prazo, menos o que o site vendeu dessa loja depois dela e o que sai por transferência, mais o que
  chega por transferência para as encomendas feitas depois dela; senão a marca «não temos» (0). A
  `private.stock_na_loja` de sempre lê-a, e por isso a página do produto, o carrinho, a escolha da loja e as
  transferências passam a ver as contagens sem mais mudanças.
- **O prazo** é `site_settings.store_count_valid_days` (14 dias por omissão, de 1 a 90; Configurações → Regras da loja),
  porque o balcão vende sem o site saber. Passado o prazo, a loja volta a «não se sabe», e o painel diz «já não conta».
- **Contar 0 é «não temos».** Marcar «temos», «não temos» ou «por marcar» apaga a contagem: quem marca à mão deixa de
  dizer quantos.
- **Os produtos com tamanhos ou edições** não levam quantidade (o servidor recusa-a), como no KanGest.
- **Na dúvida, o cálculo erra para menos:** uma transferência pedida antes da contagem sai outra vez, e o que chega
  para uma encomenda já cancelada não entra.

**Testes:** PGlite `scripts/pglite/stock-por-loja.mjs` (56 provas, com as da contagem), `lib/storeStock.test.js`.

## O que falta da fase 2

1. **A reserva por loja:** o checkout já reserva no livro de stock da loja da encomenda (B2). Com a B3 (#173,
   `docs/KANGEST-SINCRONIZACAO.md` §21), o stock de cada loja (`stock_na_loja`) sai desse livro, com a fonte «livro»
   ligada pelo dono depois da conferência loja a loja (`stock_livro_conferencia`). Falta o KanGest dessa loja ver a
   reserva e avisar ao balcão antes de vender o último exemplar.
2. **A margem de segurança por loja:** por exemplo, 1 exemplar que o site não vende, porque o balcão vende sem Internet.
   É automática por omissão, com o número à mão no painel.
3. **A transferência no KanGest:** a guia de transferência emitida pelo próprio KanGest ao marcar «enviada», e o aviso
   ao cliente com o prazo a mais.

## A fase 3

- **«Avise-me quando chegar» (feito, migração `20261129120000_avise_me_quando_chegar.sql`):**
  - na página de um livro físico esgotado, quem tem conta pede o aviso; sem conta, o botão abre a entrada (o aviso vai
    para a conta, e assim ninguém inscreve o email de outra pessoa);
  - quando o stock volta a mais de 0 (ou o produto volta à vista com stock), cada pedido vira um aviso no sino da conta
    (`customer_notifications`, tipo `reposicao`), uma vez só; a Edge Function manda-o também por email (o modelo «O
    livro que pediu chegou», editável em Configurações → Emails) e por push, de 2 em 2 minutos;
  - no máximo 50 pedidos à espera por pessoa; cancela-se na mesma página;
  - em «Disponibilidade nas lojas», cada produto mostra quantas pessoas esperam por ele (`avisos_de_reposicao_resumo`);
  - os produtos com tamanhos ou edições ficam para depois (o aviso segue o stock do livro);
  - teste: PGlite `scripts/pglite/avisos-de-reposicao.mjs`.
- O pedido à editora (a Produção) para as encomendas grandes.
- A sugestão de reposição entre lojas: quem tem a mais manda a quem tem a menos.

## Por decidir (dono)

- Mostrar o número exacto ao cliente: fica até 20, e depois «mais de 20» (28/11). Também pode ser só «poucos» (até 3)
  ou «em stock».
- **Decidido a 28/11:** quando nenhuma loja tem tudo, a transferência, com um só envio e um só porte (feita na fase 2).
- A margem de segurança por loja (proposta: 1 exemplar).
