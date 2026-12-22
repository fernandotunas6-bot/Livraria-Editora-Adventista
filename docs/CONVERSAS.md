# Conversas: um só módulo de chat

Pedido do dono a 22/12: ao tocar em «Escrever», na comunidade, escolher entre **conversar** e **escrever uma publicação**; e
«manter o mesmo módulo de chat do Android», para todas as comunicações saírem dele.

O ecrã é `components/colportagem/ConversasColportagem.jsx`, o que a app dos colportores já tinha. As conversas vêm de três
fontes (`lib/fontesDasConversas.js`), sempre com os mesmos campos:

| Fonte | Conversas | Ids | Base de dados |
|---|---|---|---|
| `colportagem` | a equipa, os grupos e os colegas | uuid | `colportagem_*` ([COLPORTAGEM.md](COLPORTAGEM.md)) |
| `comunidade` | a sala dos leitores e as privadas entre dois leitores | `sala`, `leitor-…` | `community_chat_*` (`20261222200000`) |
| `livraria` | os pedidos do cliente à equipa da loja | `livraria-…` | `support_*` ([ATENDIMENTO.md](ATENDIMENTO.md)) |

Uma fonte nova precisa só de `listar`, `ler`, `enviar` e `procurar`. Uma que falhe não estraga as outras.

## Onde aparece

| Sítio | `modo` | O que mostra |
|---|---|---|
| App e área do colportor, «Conversas» (`/colportor?tab=conversas`) | `colportor` | colportagem, livraria, comunidade |
| `/comunidade/mensagens` (e `/comunidade/mensagens/<id>`) | `comunidade` | comunidade, livraria e, a um colportor activo, colportagem |
| Painel → Colportagem → Conversas | `equipa` | só as dos colportores com a equipa e os grupos |

- Chega-se lá pelo botão **«Escrever» → «Conversar»**, por **«Mensagens»** (com o número das por ler) no topo da comunidade,
  por «Enviar mensagem» no perfil de um leitor e pelos avisos.
- Na app, o aviso de uma mensagem da comunidade abre a conversa em `/colportor?tab=conversas` (`lib/portaDaApp.js`).
- A equipa da loja responde aos pedidos no painel → Atendimento, como antes: lá estão os prazos, as notas e as equipas.
- As mensagens rápidas são só da colportagem.
- As últimas mensagens ficam no aparelho (`lib/conversasNoTelemovel.js`) para abrirem sem Internet, e saem ao sair da conta.

## Regras da comunidade

- **Sala dos leitores:** lê e escreve quem tem conta. Os links passam pelas regras das publicações; à terceira denúncia a
  mensagem fica oculta até a equipa decidir; quem se bloqueou não se vê.
- **Privadas:** só os dois as lêem.
  - Começar é dos Leitores, dos colportores activos e da equipa; responder é de todos.
  - Só se escreve a quem já participou na comunidade.
  - Quem começa envia até 3 mensagens e espera pela resposta. Máximo de 15 conversas novas por dia e 20 mensagens por minuto.
  - Cada um pode bloquear a outra pessoa, ou desligar as mensagens privadas em Perfil → Notificações. Quem escreve não sabe
    qual foi: vê «não está a receber mensagens».
- **Avisos:** um por conversa até a ler, com o nome de quem escreveu e nunca o texto.
- **Moderação:** painel → Clientes → Comunidade → **Mensagens**. De uma conversa privada, a equipa vê só a mensagem denunciada.
- **Apagar:** o autor apaga a sua mensagem para todos. Apagar a conta apaga as mensagens dela e as conversas privadas inteiras.

## Fotografias e imagens

Pedido do dono a 22/12: «permitir colocar foto nos ícones das conversas e imagens e imagens de grupos» (`20261222210000`).

- **No ícone:** cada pessoa põe a sua em «Pôr a minha fotografia», no topo da lista (`profiles.community_photo`; a da conta e a
  da Google nunca se mostram). A da sala muda-a quem gere a comunidade; a de um grupo, o líder, a missão ou a livraria: toca-se no
  ícone dentro da conversa. Sem fotografia aparecem as iniciais; um colportor aparece aos colegas com a do cartão.
- **Nas mensagens:** na colportagem, como já era; na sala, os Leitores, os colportores activos e a equipa; numa privada, só
  depois de a outra pessoa responder; num pedido à livraria, o cliente (quem atende vê-as no painel; ainda não as envia de lá).
- **Balde privado `conversas`:** `perfil/`, `sala/`, `grupos/`, `comunidade/` e `livraria/`. Só vê uma imagem quem vê a mensagem;
  oculta ou apagada, deixa de se ver. As pastas da comunidade têm a chave pública de leitor, e não o id da conta.
- **Moderação:** a equipa vê a imagem de uma mensagem denunciada e pode retirar a fotografia de uma pessoa. Não há filtro
  automático de imagens: vale a denúncia.
- **Conta apagada:** a Edge Function apaga também os ficheiros (`conversas_ficheiros_da_conta`).

## Tempo real

`conta:<id>` com os eventos `colportagem`, `conversas` e `atendimento`; a sala usa o canal público `comunidade`, evento `sala`,
sem dados. Sem o canal, a conversa aberta pede-se de 12 em 12 segundos.

Cenários: `scripts/pglite/conversas-da-comunidade.mjs` e `imagens-nas-conversas.mjs`. Testes: `ConversasColportagem.test.jsx`, `fontesDasConversas.test.js`.
