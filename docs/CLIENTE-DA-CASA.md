# Cliente da casa

O que faz um cliente voltar: serviços que trabalham por ele, vales e mensagens no momento certo. Página pública em
`/cliente-da-casa`; na conta, **Perfil → Cliente da casa**; no painel, **Clientes → Cliente da casa**.

## 1. O que o cliente tem

| Serviço | Onde | Como funciona |
|---|---|---|
| Receber sempre | página do livro | lembra a cada 1, 2, 3, 6 ou 12 meses, com o carrinho pronto. **Não encomenda nem cobra sozinho.** |
| Seguir um autor | página do livro | avisa quando chega um livro novo dele |
| Procuramos por si | pesquisa sem resultados, conta e página pública | o pedido chega ao painel; a resposta vai para a conta |
| Comprar de novo | Perfil → Encomendas | a encomenda antiga volta ao carrinho com o preço e o stock de hoje |
| Carrinho guardado | sozinho, com a conta aberta | começa-se no telemóvel e acaba-se no computador |
| Vales | carrinho | «Usar o vale»: o desconto aparece logo no total |
| Trazer um amigo | conta | uma ligação para WhatsApp ou Facebook (só com a regra ligada) |

## 2. Os vales

Em **Regras dos vales** há três regras. **Nascem desligadas**: nenhuma dá dinheiro sem a livraria a ligar e escolher os valores.

- **A cada tantas compras:** contam todas as compras pagas da conta, também as anteriores à regra. O vale sai na próxima compra
  paga que complete a conta.
- **Trazer um amigo:** o amigo recebe o dele ao criar conta; quem convidou recebe quando o amigo **paga** a primeira compra. No
  máximo 10 por mês a cada pessoa.
- **Regresso:** vai na mensagem a quem não compra há 90 dias (o prazo muda-se em Mensagens).

Também se oferece um vale a uma pessoa em **Vales → Oferecer um vale**, e anula-se um por usar.

As regras de uso estão em `/shipping-returns#vales`:

- um por compra, com conta, a partir da compra mínima e dentro da validade;
- desconta no preço dos livros, nunca nos portes, e não faz perder a entrega grátis;
- encomenda cancelada: o vale volta com pelo menos 15 dias; o que essa compra deu, se ainda não foi usado, anula-se;
- trocar um livro da encomenda: o livro novo leva o mesmo desconto, e a compra tem de continuar a chegar ao mínimo do vale
  (`20261224124000_vale_na_troca.sql`).

O desconto entra no preço de cada livro da encomenda (`items[].vale`, por unidade), por isso os relatórios e as devoluções ficam
certos sem mais contas. No recibo, na nota de encomenda e na mensagem do WhatsApp, cada livro volta ao seu preço e o vale tem a sua
linha; no painel, a página da encomenda diz quanto já está descontado, e a folha das vendas tem a coluna no fim. A conta é feita no servidor (`private.vale_nos_itens`) e repetida no carrinho (`lib/vales.js`); os casos em
`lib/vales.casos.json` provam que dão o mesmo.

## 3. As mensagens

São dez, em **Mensagens**. Cada uma liga-se, desliga-se e reescreve-se, e escolhe-se por onde vai.

| Mensagem | Quando | Tipo |
|---|---|---|
| Receber sempre: está na hora | no dia combinado | pedida |
| Um desejo entrou em promoção | quando o preço baixa | pedida |
| Chegou um livro do autor que segue | quando entra no catálogo | pedida |
| Resposta ao livro procurado | quando a equipa responde | pedida |
| Tem um vale · O vale está a acabar | ao receber · 7 dias antes | pedida |
| Carrinho por acabar | 1 dia depois | da livraria |
| O que achou do livro | 7 dias depois da entrega | da livraria |
| Há livros novos | 90 dias sem comprar | da livraria |
| Aniversário da primeira compra | uma vez por ano | da livraria |

- Saem todos os dias às 9h20 (Luanda). As pedidas respondem ao que o cliente quis; as da livraria são **no máximo uma por
  semana** a cada pessoa, e cada um desliga-as na conta.
- Vão sempre para o sino da conta e para o telemóvel de quem activou as notificações. O **email** sai quando o email da loja
  estiver ligado. **WhatsApp e SMS** só para quem os ligou na conta, e com o canal ligado na mensagem.
- Quem saiu das campanhas não recebe as da livraria. No WhatsApp, responder SAIR desliga-o.
- Fora das 24 horas depois de o cliente escrever, a Meta só entrega **modelos aprovados**: é o modelo dos avisos em Integrações →
  WhatsApp Business.

## 4. O dia-a-dia no painel

- **Compras contínuas:** o que os clientes recebem sempre, quantos exemplares de cada vez e para quando. Serve para saber o que
  encomendar. Numa lição ou revista, **Edição seguinte** diz qual é a próxima: os lembretes passam para ela.
- **Livros procurados:** responder «Encontrámos» (com o livro do catálogo) ou «Não conseguimos». Cada pedido novo toca no sino.

As regras, os vales e as mensagens são de quem tem a permissão **Marketing**; os livros procurados, também de **Encomendas**.

## 5. Para quem mexe no código

- Migrações `20261224120000` a `20261224122000`; cenários em `scripts/pglite/cliente-da-casa.mjs`.
- `private.casa_avisar` é a única porta das mensagens: vê se o momento está ligado, a preferência, o limite semanal e se já foi
  mandada (`casa_enviadas`). `private.casa_correr` é o que o agendamento `casa-mensagens` chama.
- A Edge Function (`casa.ts`, `dispatchCasaNotifications`) só entrega: escolhe os canais e escreve a carta.
- No site: `lib/casa.js`, `hooks/useCasa.jsx`, `components/casa/` e `components/account/CasaDoCliente.jsx`.
- Um erro nas regras nunca impede uma encomenda nem um pagamento (`private.orders_casa`).
