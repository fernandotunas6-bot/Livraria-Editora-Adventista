# Livro de oferta por email

Um livro gratuito da Biblioteca, enviado por email aos clientes: abre no site e descarrega-se em PDF. Painel →
Clientes → Contactos e campanhas → **Livro de oferta** (`/admin?tab=contacts&vista=ofertas`), com a permissão
`manage_marketing`.

## Como se usa

1. **Ver e editar**: o livro, o assunto, a mensagem, quem recebe e quantos por dia. O email vê-se ao lado, tal como sai.
2. **Enviar um teste para mim**: vai só para o email de quem está no painel.
3. **Enviar aos clientes**: diz a quantas pessoas e pede confirmação. Nada sai antes disto.
4. **Parar** e **Continuar**: segue de onde ficou. O que já saiu não volta atrás.

A migração deixa um rascunho pronto, para **todos**: «Caminho a Cristo» e o convite para a Biblioteca. Por baixo da mensagem
vão mais quatro livros de Ellen G. White, com a capa, e a ligação para os ver todos. Não fala de nenhuma época do ano: a
pedido do dono (22/12), o Natal saiu do email, do site, da app e do KanGest.

## Quem recebe

| Escolha | Quem é |
|---|---|
| Quem já comprou | contactos com compras e o email de cada encomenda paga |
| Também contas e newsletter (a do rascunho) | os de cima, as contas de cliente e a newsletter **confirmada** |

Um email por pessoa, mesmo que apareça em várias fichas. Ficam de fora quem pediu para não ser contactado (em qualquer
ficha com aquele endereço), as contas suspensas, os contactos da agenda do Google e os endereços inválidos. Quem pedir
para sair com o envio a meio é saltado à saída.

## Como sai

- `pg_cron` (`livro-de-oferta`, de 10 em 10 minutos, das 8h às 20h de Luanda) chama `POST /cron/ofertas`. Usa os segredos
  da fila de emails (`email_queue_url` e `email_queue_token`): não há nenhum a acrescentar.
- 25 emails de cada vez, até ao limite por dia da oferta (250 por omissão). O plano grátis da Brevo são 300 por dia, e os
  das encomendas contam para o mesmo número.
- Cada email tem a chave `oferta:<oferta>:<contacto>`: repetir não envia duas vezes. Uma falha passageira fica na
  `email_queue`, que repete, e a oferta fica a saber o resultado.
- Sem fornecedor de email, com o envio desligado ou com as campanhas desligadas, o painel diz o que falta e ninguém gasta
  a vez.

## O livro oferecido

Um livro de uma oferta que já saiu (ou está a sair) descarrega-se sem conta e sem compra, por cima da regra da Biblioteca
(`private.library_is_gift` em `start_download`; `library_gifts()` para o botão do site). Os outros seguem a regra do painel.

## Onde está

| Peça | Ficheiro |
|---|---|
| Tabelas e funções | `supabase/migrations/20261222170000_livro_de_oferta.sql` |
| A carta e a limpeza do que o painel grava | `supabase/functions/app/bookGift.ts` |
| Rotas `/ofertas…` e `/cron/ofertas` | `supabase/functions/app/index.ts` |
| Ecrã | `app/web/src/components/admin/LivroDeOferta.jsx` |
| Ensaios | `scripts/pglite/livro-de-oferta.mjs`, `bookGift.test.ts`, `e2e/funcoes/livro-de-oferta.spec.js` |
