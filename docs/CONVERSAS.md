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

- Chega-se lá pelo botão **«Escrever» → «Conversar»**, por **«Mensagens»** (com o número das por ler) no topo da comunidade e
  no menu da conta, por «Enviar mensagem» no perfil de um leitor e pelos avisos.
- Na app, o aviso de uma mensagem da comunidade ou da livraria abre a conversa em `/colportor?tab=conversas`
  (`lib/portaDaApp.js`).
- O aviso, o push e o email de uma resposta da livraria abrem `/comunidade/mensagens/livraria-<pedido>`. Os antigos
  (`/?atendimento=1`) continuam a abrir o painel do assistente. Um pedido resolvido avalia-se na própria conversa.
- A equipa da loja responde aos pedidos no painel → Atendimento, como antes: lá estão os prazos, as notas e as equipas.
- As mensagens rápidas são só da colportagem.
- **Escrever:** a caixa cresce até cinco linhas. No telemóvel, Enter muda de linha e envia-se no botão; com um teclado a sério,
  Enter envia e Shift+Enter muda de linha.
- **Procurar** não faz caso dos acentos nem das maiúsculas (`private.sem_acentos` na base, `semAcentos` em `lib/readerChat.js`).
- **Rascunhos:** o que ficou escrito e por enviar guarda-se no aparelho, por conversa, e vê-se na lista.
- **Poupar dados:** da lista para uma conversa pedem-se só as mensagens; as listas com menos de 30 segundos não se pedem outra
  vez. Uma fotografia que já seguiu não se volta a enviar se a mensagem falhar.
- **O sino do site** actualiza-se ao ler uma conversa (`refreshNotifications({ force: true })`).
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
- **Avisos:** um por conversa até a ler, com o nome de quem escreveu e nunca o texto. Na sala, só a quem recebeu uma resposta à
  sua mensagem.
- **Moderação:** painel → Clientes → Comunidade → **Mensagens**. De uma conversa privada, a equipa vê só a mensagem denunciada.
- **Apagar:** o autor apaga a sua mensagem para todos. Apagar a conta apaga as mensagens dela e as conversas privadas inteiras.

## Fotografias e imagens

Pedido do dono a 22/12: «permitir colocar foto nos ícones das conversas e imagens e imagens de grupos» (`20261222210000`).

- **No ícone:** cada pessoa põe a sua em «Pôr a minha fotografia», no topo da lista (`profiles.community_photo`; a da conta e a
  da Google nunca se mostram). A da sala muda-a quem gere a comunidade; a de um grupo, o líder, a missão ou a livraria: toca-se no
  ícone dentro da conversa. Sem fotografia aparecem as iniciais; um colportor aparece aos colegas com a do cartão.
- **Nas mensagens:** na colportagem, como já era; na sala, os Leitores, os colportores activos e a equipa; numa privada, só
  depois de a outra pessoa responder; num pedido à livraria, o cliente e quem atende (no painel → Atendimento;
  uma nota interna não leva imagem). O email e o push de uma resposta com imagem dizem que ela está na conversa.
- **Balde privado `conversas`:** `perfil/`, `sala/`, `grupos/`, `comunidade/` e `livraria/`. Só vê uma imagem quem vê a mensagem;
  oculta ou apagada, deixa de se ver. As pastas da comunidade têm a chave pública de leitor, e não o id da conta.
- **Quem vê a fotografia de uma pessoa** (`private.can_ver_fotografia_de`, `20261222220000`): quem conversa com ela e, se ela
  participa na comunidade, quem tem conta. Só a que está em uso; as outras, só o próprio e quem gere a comunidade. Um ecrã novo que
  mostre a fotografia tem de entrar nessa função, senão a imagem não abre.
- **Moderação:** a equipa vê a imagem de uma mensagem denunciada e pode retirar a fotografia de uma pessoa. Não há filtro
  automático de imagens: vale a denúncia.
- **Conta apagada:** a Edge Function apaga também os ficheiros (`conversas_ficheiros_da_conta`).

## Tempo real

`conta:<id>` com os eventos `colportagem`, `conversas` e `atendimento`; a sala usa o canal público `comunidade`, evento `sala`,
sem dados. Sem o canal, a conversa aberta pede-se de 12 em 12 segundos.

Cenários: `scripts/pglite/conversas-da-comunidade.mjs`, `imagens-nas-conversas.mjs` e `avisos-da-livraria.mjs`. Testes: `ConversasColportagem.test.jsx`, `fontesDasConversas.test.js`.
