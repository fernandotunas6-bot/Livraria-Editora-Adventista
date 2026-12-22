# Biblioteca

Os livros e estudos em PDF para ler no site e na app, dentro da Comunidade. Substitui «Materiais» (o endereço
`/materiais` leva para `/biblioteca`). Os livros digitais **vendidos** pela loja continuam em
[LIVROS_DIGITAIS.md](LIVROS_DIGITAIS.md).

## O que o leitor encontra

| Página | O que tem |
|---|---|
| `/biblioteca` | continuar a ler, a lição da Escola Sabatina da semana, Ellen G. White, as 14 áreas e os que chegaram há pouco; procura por título, autor e tema; filtros por área, língua, tipo e ordem (ficam no endereço) |
| `/biblioteca/<livro>` | a ficha: ler, enviar por WhatsApp, descarregar, gostar, avaliar, guardar, criar um plano e a conversa sobre o livro |
| `/ler/<livro>` | o leitor: texto corrido ou a página do PDF, três cores, tamanho da letra, índice, procura, notas, passagens marcadas, leitura em voz alta e a página onde ficou |
| `/leitura` | os planos: a parte de hoje, o calendário do mês, os dias seguidos, os guardados e os lidos |
| `/comunidade` | as conversas; as três páginas partilham os separadores «Conversas · Biblioteca · Os meus planos» |

- **Comentar uma passagem:** escolhe-se o texto no leitor e «Comentar» abre a publicação já com a citação e a página.
- **Planos:** por páginas por dia ou por data de fim, nos dias da semana escolhidos. Um dia falhado reparte-se pelos
  seguintes. O lembrete chega à hora marcada (aviso na conta e no telemóvel) e o calendário do telemóvel subscreve
  `/leitura/calendario?c=<código>` (o código é secreto e pode ser trocado).
- **Sem conta** também se lê: o lugar e as notas ficam no navegador e passam para a conta ao entrar.
- **Sem rede:** os últimos 12 livros abertos ficam guardados no aparelho.

## De onde vêm os livros

O catálogo tem 5354 livros e 1305 estudos (migrações `20261222110000` a `20261222130000`). Cada um diz de que casa vem e tem
sempre «Abrir na fonte oficial».

| Casa | O quê | Onde se lê |
|---|---|---|
| Ellen G. White Estate, Centro White | as obras de Ellen G. White em português e noutras línguas | no leitor, directamente do site deles; **nunca se copia** |
| Adventist Pioneer Library, Centro White | os pioneiros | no leitor |
| Internet Archive | clássicos e história até 1930 | na moldura do Internet Archive |
| UNASP, FADBA, UAP, UPeU | revistas e estudos com licença Creative Commons | no leitor |
| Universidade Andrews | teses | na página deles (não deixam abrir de fora) |
| Adventech | a lição da Escola Sabatina, todas as semanas | no leitor |

### As capas

`private.library_covers()` corre na migração `20261222190000` e depois de cada procura de novidades, e só mexe em livros sem
capa. A que a equipa puser no Acervo fica.

1. Um livro em português que a loja vende leva **a capa da loja** (o mesmo título e o mesmo apelido do autor).
2. Um clássico do Internet Archive leva **a página de rosto do próprio livro**, pedida ao Internet Archive.
3. Os outros mostram a capa desenhada, com o título e o **ícone oficial de PDF**. É também o que se vê se a imagem falhar. As
   capas das outras editoras não se copiam.

O ícone é o da Adobe (`public/images/icones/pdf.svg`, `IconePdf.jsx`). As condições da Adobe: só no próprio site, a assinalar
um PDF, sem mudar cores nem forma, e com espaço à volta. Não vai nos emails.

### Copiar ou ligar

Só se guarda no bucket `downloads` o que está em domínio público ou tem licença Creative Commons (`downloads.license`), até
ao limite `site_settings.library_copy_mb` (500 MB de origem), à medida que alguém abre cada livro. Tudo o resto abre na casa
que o oferece. Os livros de Ellen G. White são gratuitos, mas o White Estate não dá licença para os redistribuir: pedir essa
autorização por escrito é o passo que falta para os ter guardados na loja.

## Quem descarrega

Ler é livre. O botão «Descarregar» segue `site_settings.library_download_rule` (painel → Biblioteca → Quem descarrega):

| Regra | Quem |
|---|---|
| `compra` (a de origem) | quem já pagou um livro em destaque ou um dos escolhidos em `library_download_books`; não se perde |
| `clientes` | quem já pagou qualquer encomenda |
| `conta` | quem entrou |
| `todos` | todos |

A regra vale para os livros gratuitos sem produto ligado; a equipa descarrega sempre. **A ligação à fonte oficial fica sempre
à vista e a lição da Escola Sabatina descarrega-se sem regra:** estas obras são oferecidas de graça por outras casas, e a
loja só decide sobre o seu próprio botão.

## Como se actualiza sozinha

A tarefa `biblioteca-novidades` corre de hora a hora (minuto 23) e chama `POST /cron/biblioteca`, que lê cada fonte ligada uma
vez por dia (`library_sources`: seis revistas por OAI-PMH e o Internet Archive), junta os títulos novos com `library_add` (sem
repetir endereços nem títulos) e copia alguns PDF com licença. Uma fonte com «Publicar logo» desligado deixa os títulos em
**Acervo → Por aprovar**. É o caso do Internet Archive, cuja pesquisa é larga.

No painel (Catálogo → Biblioteca): **Acervo** procura, corrige, aprova e retira; **Fontes** mostra o que cada uma trouxe,
liga e desliga, e «Procurar novidades agora» lê todas; **Da livraria** são os PDF que a loja carrega.

## No código

| Parte | Onde |
|---|---|
| Dados e regras | `supabase/migrations/20261222110000…130000` e `20261222190000` (cenários em `scripts/pglite/biblioteca.mjs`, `leitura.mjs`, `biblioteca-comunidade.mjs`) |
| Fontes, cópias e calendário | `supabase/functions/app/library.ts`, `readingPlan.ts` e as rotas `/cron/biblioteca`, `/admin/biblioteca/actualizar`, `/biblioteca/copiar`, `/leitura/calendario` |
| Páginas | `app/web/src/pages/{BibliotecaPage,LivroPage,LerPage,LeituraPage}.jsx`, `components/biblioteca/`, `components/leitor/` |
| Lógica | `lib/{biblioteca,leitor,leitura,planoDeLeitura,licaoSabatina,pdfjs}.js` |
| Painel | `components/admin/DownloadsTab.jsx`, `components/admin/biblioteca/` |
| Pré-visualização no WhatsApp | `functions/biblioteca/[chave].js`, `scripts/partilha-biblioteca.mjs` |
| Testes no navegador | `app/web/e2e/funcoes/cliente-biblioteca.spec.js` (a Biblioteca falsa está em `biblioteca.js`) |

Um endereço novo de onde o leitor abra PDF tem de entrar em `modoDeLeitura` (`lib/biblioteca.js`) **e** no `connect-src` de
`app/web/public/_headers`; para copiar, também em `COPY_HOSTS` (`library.ts`).
