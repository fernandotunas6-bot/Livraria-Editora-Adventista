# Facebook, Messenger e WhatsApp

A ponte entre o site e as redes. No painel fica em **Clientes → Redes sociais**.

## 1. O que faz

- **Partilhar:** cada livro, publicação da comunidade e livro da Biblioteca tem um menu com WhatsApp, Facebook, copiar a ligação e as
  outras aplicações do telemóvel. Funciona já, sem ligar nada. A pré-visualização mostra a capa e o título.
- **Escrever:** quem escreve no WhatsApp ou no Messenger da livraria tem resposta do assistente, com os mesmos conhecimentos do
  chat do site. Se pedir uma pessoa, ou se o assistente não conseguir ajudar, a conversa passa para a equipa e toca no sino.
- **Comentar:** os comentários nas publicações da Página chegam ao painel. A equipa responde, esconde ou carrega em **Mostrar no site**:
  o comentário aparece na página do livro, em «No Facebook», só com o primeiro nome.
- **Publicar:** escolhe-se um livro e ele sai na Página, com a capa e a ligação para o comprar. A página do livro passa a ter
  **Comentar no Facebook**.

> O Facebook retirou os botões «Gosto» e os comentários embutidos noutros sites a 10 de Fevereiro de 2026, sem substituto. Por isso
> comenta-se na publicação da Página e o comentário vem para o site por aqui.

## 2. Ligar (uma vez)

É preciso uma conta em developers.facebook.com que administre a Página. As chaves escrevem-se só no painel, em **Integrações**: nunca
se mandam por mensagem.

1. Na Meta, crie uma aplicação do tipo **Empresa** e junte-lhe os produtos **Webhooks**, **Messenger** e, se usar, **WhatsApp**.
2. Peça as permissões da secção 3. Enquanto a Meta não as aprovar, só funcionam com quem administra a aplicação.
3. No painel, **Integrações → Página do Facebook**: o identificador da Página, a chave de acesso da Página (de longa duração), a chave
   secreta da aplicação (App secret) e um código de verificação (o botão cria um).
4. Na Meta, em Webhooks, cole o **endereço** e o **código** que o painel mostra. Subscreva `feed` e `messages` no objecto **Page**.
5. Volte ao painel, ligue a integração, guarde e carregue em **Ligar a Página**: confirma a chave e pede à Meta que comece a avisar.
6. Para o WhatsApp, **Integrações → WhatsApp Business**: junte a chave secreta e o código. Na Meta, no objecto **WhatsApp Business
   Account**, use o mesmo endereço e subscreva `messages`.
7. Experimente: escreva «olá» de outro telemóvel e comente uma publicação. Aparecem em **Redes sociais** em segundos.

## 3. Permissões

| Para | Permissões da Meta |
|---|---|
| Receber os avisos da Página | `pages_show_list`, `pages_manage_metadata` |
| Ler, responder e esconder comentários | `pages_read_engagement`, `pages_read_user_content`, `pages_manage_engagement` |
| Responder no Messenger | `pages_messaging` |
| Publicar os livros | `pages_manage_posts` |
| WhatsApp | `whatsapp_business_messaging`, `whatsapp_business_management` |

A chave de acesso tem de ser de alguém que possa moderar a Página.

## 4. Regras

- **24 horas:** a Meta só deixa responder à vontade nas 24 horas depois da última mensagem do cliente. Passado o prazo, o painel
  diz-o e não envia.
- **Quem responde:** com a equipa na conversa, o assistente cala-se. **Devolver ao assistente** volta a ligá-lo.
- **SAIR**, PARAR ou STOP desligam os lembretes e sugestões por WhatsApp em todas as contas com aquele telefone.
- Imagens e áudios passam logo à equipa: o assistente só lê texto.
- As conversas apagam-se um ano depois da última mensagem. Um comentário apagado no Facebook sai também daqui.
- O site não carrega código do Facebook: ninguém é seguido por visitar a livraria.

## 5. Segurança e código

- `POST /webhooks/meta` só aceita pedidos com a assinatura `X-Hub-Signature-256` certa. Sem a chave secreta, o endereço responde
  «não encontrado».
- Cada mensagem entra uma vez, mesmo que a Meta a repita (`redes_mensagens.externo_id`).
- As chaves guardam-se nas integrações da loja: só um administrador as vê e muda, e o site público nunca as recebe.
- Responder nas conversas é de quem tem a permissão **Encomendas**; tratar os comentários, **Encomendas** ou **Marketing**; publicar,
  **Marketing**; ligar a Página, só administradores. As rotas são `/admin/redes/…`.
- Migração `20261224123000_ponte_redes_sociais`; cenários em `scripts/pglite/redes-sociais.mjs`; o que se lê da Meta em
  `supabase/functions/app/meta.ts`.
