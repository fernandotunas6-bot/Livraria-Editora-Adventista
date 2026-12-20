# Spec: KANGEST ONE

O que o KanGest Desktop e o site da Livraria Editora Adventista são como plataforma única. Para cada requisito diz-se
o que está feito, onde, e como se prova.

- **Estado:** em 2026-11-26.
- **O plano aprovado:** está no `~/.claude/plans`, e o essencial está aqui.

**Regra:** quando uma peça mudar, muda aqui e no código, no mesmo commit, como em [SPEC-COMPONENTES.md](SPEC-COMPONENTES.md).

## 1. O pedido

O dono pediu, a 26/11, um só ecossistema: o KanGest Desktop (Tauri 2) e o site (React + Supabase).
- **A mesma identidade** em todos os lados.
- **Os mesmos dados oficiais,** num servidor central.
- **Comunicação só por APIs seguras.**
- **Entrada obrigatória** em cada abertura do desktop.
- **Um único livro de stock.**
- **Sincronização e modo offline.**
- **Monitorização.**
- **14 testes de aceitação** com prova verificável.

Restrições de segurança, palavra por palavra:

> Nunca incluir `service_role`, chaves secretas ou credenciais administrativas no código React, no JavaScript compilado
> ou no instalador Tauri.
>
> Não efectuar alterações destrutivas na produção sem autorização.
>
> Quando uma integração exigir credenciais externas, identifica a variável de ambiente necessária, explica onde deve ser
> configurada e nunca inventes credenciais.
>
> Não utilizar uma chave estática embutida no desktop como mecanismo de autenticação.
>
> Usar armazenamento de sessão apenas em memória no desktop, sem persistir refresh tokens.

## 2. As decisões do dono (26/11)

1. **A API:** o KanGest Core API é a Edge Function `app` do Supabase, sem um Worker da Cloudflare à frente.
2. **A entrada:** faz-se em cada abertura do desktop. Os tokens ficam só em memória. Sem Internet há um modo limitado: vende-se e factura-se, mas a loja online e a confirmação de pagamentos ficam para quando houver ligação.
3. **O stock:** um livro oficial de movimentos no Postgres central.
4. **As contas:** todas são contas do site. As contas locais passam a só leitura, e fica apenas o ADMIN de recurso, auditado.
5. **A ordem:** A → F → B → C → D → E.
6. **A API v1:** com as 17 famílias de rotas, em 3 PRs.
7. **O estilo (fase G):** unifica-se tudo menos as cores da marca. O KanGest mantém o verde-azulado e o site o petróleo e o ouro.

## 3. O mapa

| Peça | Onde | Doc |
|---|---|---|
| Dados | um só projecto Supabase (`bggqkjjqbjhbjsckzopj`): Postgres com RLS, migrações em `supabase/migrations` | [ARQUITETURA.md](ARQUITETURA.md) |
| Core API | Edge Function `app`: as rotas antigas e a API v1 (`/api/v1/*`), cada rota com o acesso declarado (`access.ts`) | [api/README.md](api/README.md), [api/openapi.json](api/openapi.json) |
| Identidade | Supabase Auth, com os dois passos opcionais desde 27/11 (decisão do dono; obrigatórios só com o interruptor do painel); no KanGest, a conta do site (`sinc/entrada.rs`, `services/auth.rs`) | [ENTRADA-COM-A-CONTA-DO-SITE](../app/kangest-sistema/docs/ENTRADA-COM-A-CONTA-DO-SITE.md) |
| Sincronização | cada KanGest é um posto Ed25519, com uma volta assinada e cifrada (`/kangest/sinc`) | [KANGEST-SINCRONIZACAO.md](KANGEST-SINCRONIZACAO.md) |
| Livro de stock | `public.stock_movimentos`: o KanGest (`sinc/livro.rs`) e as encomendas do site | §15 de KANGEST-SINCRONIZACAO |
| Saúde | `GET /api/v1/system/health`, o cartão «Ecossistema» no painel, o «Servidor central» e o painel inicial no KanGest | §16 de KANGEST-SINCRONIZACAO |
| Ambientes | desenvolvimento (PGlite, vitest, Rust), staging e produção | [AMBIENTES.md](AMBIENTES.md) |
| Sistema de desenho | `packages/marca/tokens.css`, partilhado | [SPEC-COMPONENTES.md](SPEC-COMPONENTES.md) §«Estados partilhados» |
| Ligações internas | uma só tabela, `app/kangest-sistema/src/lib/ligacoesInternas.ts`: os endereços do painel (`/admin?tab=…`) levam ao ecrã do KanGest que faz o mesmo | §9 |

## 4. O estado, fase a fase

| Fase | O que faz | PR | Em produção |
|---|---|---|---|
| A1 | a sessão do site no KanGest só em memória: não há tabela `sessoes_site`, e nenhum token vai para o disco | #151 | KanGest 1.4.9 |
| A2 | uma só identidade: num KanGest ligado, as contas locais têm data-limite (30 dias a contar da ligação ao site) e depois só lêem; contas locais novas, só o ADMIN; o modo sem Internet | #152, #167 | KanGest 1.4.9 |
| A3 | as sessões abertas no painel do site, com «Terminar»; o ADMIN de recurso entra no registo de segurança com aviso; o ecrã de entrada mostra a ligação | #153 | sim (20261126180000); o KanGest na 1.4.9 |
| F | o staging antes da produção no `deploy-supabase.yml` (passa à frente sem staging) | #154 | sim; o staging é do dono |
| B1 | o livro de stock em sombra: as aberturas por época e os movimentos do KanGest (só dos artigos que o livro segue) | #155, #167 | sim (20261126190000); o KanGest na 1.4.9 |
| B2 | as encomendas do site no livro: reserva no checkout, libertação no cancelamento ou na FR do posto; o resumo do painel conta só as encomendas em curso | #156, #167 | sim (20261126200000); 20261126230000 com o #167 |
| B3 | o stock à venda passa a sair do livro | #173 (rascunho, desligado; migração 20261127140000) | **por fazer:** espera pelo staging |
| C1–C3 | a API v1 com as 17 famílias, o contrato OpenAPI, o `Idempotency-Key` e as leituras pelo RLS | #157, #158, #160 | sim (20261126210000) |
| D | o artigo no site a partir da ficha do artigo, nunca a 0 Kz | #159 | KanGest 1.4.9 |
| E | a saúde do ecossistema: a API, o painel e o `redact()` | #161 | sim (20261126220000) |
| E2 | a versão mínima do KanGest (`KANGEST_MIN_VERSION`) e o cartão «Servidor central» | #162 | KanGest 1.4.9; o segredo é do dono |
| G1 | os tokens partilhados com o contraste AA conferido | #163 | sim (o site) e KanGest 1.4.9 |
| G2 | o ecossistema no painel inicial do KanGest | #164 | KanGest 1.4.9 |
| Google | entrar no KanGest com o Google: PKCE pelo navegador do sistema, os dois passos e a mesma conta do site; só no programa instalado | #183 | sim (a página de retorno); KanGest 1.4.10, publicada |
| G3 | a revisão do estilo do site: as cinco escolhas do dono (as acções com os cantos dos campos, um só filtro em pílula, os rótulos, o botão do chat e a faixa da Loja), com as capturas antes e depois | #182 | sim |
| §8, 1–5 | o modo sem Internet diz porquê; o estado da ligação na barra para todos; o stock negativo no painel; a saúde do site no «Servidor central»; ligar uma conta local à do site | #169, #170, #171 | sim (20261126240000); KanGest 1.4.10, publicada |
| Capas | as capas dos livros do site como fotografias dos artigos do KanGest (pedido do dono a 27/11) | #172 | sim (a Edge Function); KanGest 1.4.10, publicada |
| Fotografias | o sentido contrário: a fotografia do artigo como capa do produto do site sem capa, só do posto que manda no catálogo e nunca por cima de uma capa | #177 | sim (a Edge Function); KanGest 1.4.10, publicada |
| Dados dos livros | o autor, a editora, o idioma, o ano, as páginas e o ISBN (como código de barras) do site nas fichas dos artigos que não os têm | #178 | sim (20261127100000); KanGest 1.4.10, publicada |
| Dados para o site | o sentido contrário: o que a ficha tem e o produto do site não, só do posto que manda no catálogo e só nos campos vazios | #179 | sim (20261127110000); KanGest 1.4.10, publicada |
| Promoções | as promoções dos artigos no site, com a regra do preço (o posto que manda no catálogo), sem nunca mexer numa promoção do painel | #180 | sim (20261127120000); KanGest 1.4.10, publicada |
| Categorias | as famílias do KanGest ligadas aos géneros do site (pelo nome ou à mão): o artigo na «Geral» recebe a família do género, e o produto em «Catálogo Geral», o género da família | #181 | sim (20261127130000); KanGest 1.4.10, publicada |
| Teste 13 | nenhuma credencial privilegiada no site nem no ecrã do KanGest compilados (o CI) | #165 | sim (CI) |
| Aceitação | `scripts/aceitacao/kangest-one.mjs` contra um ambiente; a volta dos postos sem assinatura recusada (27/11) | #166 | corrido contra a produção: 8 de 8 (27/11) |

**A versão 1.4.10 do KanGest foi publicada a 27/11** (ordem do dono, «sim continua e publica»): a Release
`kangest-livraria-v1.4.10-b197`, com os três instaladores (Windows, Mac Apple Silicon e Mac Intel) e o manifesto em
livrariaadventista.ao/kangest/actualizacoes. Conferido:
- o SHA-256 de cada instalador contra o manifesto, o `SHA256SUMS.txt` e a Release;
- as duas assinaturas minisign de cada um, com a chave 6AD84654812A61BE;
- o `.dmg` de Intel por dentro: a versão 1.4.10, o macOS 10.15 ou mais recente, o x86_64 e o esquema `kangest://`.

**A versão 1.4.11 foi publicada a 30/11** (ordem do dono: «faz a versão 1.4.11», com o #220 e o #221 e sem a escola
completa do #224, que fica para a 1.4.12). É a Release `kangest-livraria-v1.4.11-b261` (corrida 46397435163, do main
014faf83 do #225), copiada para o site pelo deploy 46401243460. O `scripts/kangest/verificar-versao.mjs 1.4.11` deu
tudo certo:
- o SHA-256 dos três instaladores, contra o manifesto, o `SHA256SUMS.txt` e a Release;
- as assinaturas minisign;
- o `.dmg` de Intel por dentro: a versão 1.4.11, o macOS 10.15, o x86_64 e o esquema `kangest://`.

Com ela nos computadores das lojas, passam a poder fazer-se duas coisas:
- ligar o captcha no Auth, porque o KanGest já explica o `captcha_failed` (docs/AUTENTICACAO_E_EMAILS.md);
- gerar no painel as ligações `kangest://painel?…`.

## 5. Os 14 testes de aceitação e a prova de cada um

| # | Cenário | Prova (corre no CI) |
|---|---|---|
| 1–3 | entrar, fechar, abrir e ter de entrar outra vez; nenhum token no disco | Rust: `loja_online_conta_do_site` (sem a tabela `sessoes_site` e nenhum token na base), `entrar_com_a_conta_do_site` e `a_identidade_unica_num_kangest_ligado_ao_site` |
| 4–5 | o produto e o preço do KanGest no site | Rust: `sinc_catalogo_stock_e_artigos` e `o_artigo_no_site_pela_ficha`; PGlite: `kangest.mjs` e `kangest-artigos.mjs` |
| 6 | a encomenda do site no KanGest | Rust: `loja_online_copia_local` e `sinc_encomendas_pela_api_interna`; PGlite: `kangest.mjs` |
| 7 | a venda no KanGest chega ao site | Rust: `livro_de_stock_para_o_site`; PGlite: `stock-livro.mjs` e `stock-livro-site.mjs` |
| 8 | o pagamento confirmado chega ao financeiro | PGlite: `pagamentos.mjs` e `kangest-central.mjs` (`kangest_movimentos`) |
| 9 | a devolução no inventário | Rust: `notas_de_credito_limitadas_a_origem` e `livro_de_stock_para_o_site` (o tipo `devolucao`); PGlite: `stock-livro.mjs` |
| 10 | sem autorização não acede | vitest: `access.test.ts` e `apiV1.test.ts` (a porta de cada rota); PGlite: `como('authenticated', …)` em cada cenário; a aceitação: 401 e 403 sem sessão |
| 11–12 | offline sem perda, e a recuperação | Rust: `sincronizacao_com_a_livraria` (a fila e a idempotência) e `livro_de_stock_para_o_site` (o site sem o livro: tudo espera) |
| 13 | nenhuma credencial privilegiada no cliente | CI: `verificar-segredos.mjs --pasta dist/app/web` e `--pasta dist` (o KanGest); vitest: `verificar-segredos.test.mjs` |
| 14 | tudo fica auditável | Rust: `auditoria_com_antes_depois_e_selo` e `integridade_da_cadeia_e_proteccao`; PGlite: `kangest-sessoes.mjs` (o registo de segurança) e `seguranca.mjs` |

**Contra um ambiente vivo:** `node scripts/aceitacao/kangest-one.mjs <endereço>`. Com `KANGEST_ONE_TOKEN`, confere também a saúde e o livro de stock.

## 6. Como as restrições de segurança se cumprem

| Restrição | Como |
|---|---|
| a `service_role` nunca vai para o cliente | só existe nos segredos da Edge Function; o CI falha se o site ou o ecrã do KanGest compilados a levarem (teste 13); na API v1, as leituras do catálogo, do stock, das encomendas, das vendas, das facturas e dos relatórios vão pela sessão de quem pede (`dbDaPessoa`) e pelo RLS; `users` e `customers` usam a função e a porta das rotas do painel (`admin_users_list`, `manage_users`), como `/admin/users` |
| nada destrutivo na produção sem autorização | as migrações destas fases só acrescentam (tabelas, funções, gatilhos que nunca impedem uma encomenda); um backup cifrado antes de cada migração (`deploy-supabase.yml`); o livro de stock não se altera nem se apaga |
| as credenciais externas | cada variável está identificada em §7 e em [AMBIENTES.md](AMBIENTES.md); nenhuma é inventada |
| nenhuma chave estática como autenticação no desktop | o posto autentica-se com uma chave Ed25519 própria, gerada no emparelhamento e revogável no painel; as pessoas, com a conta do site |
| a sessão só em memória no desktop | `sinc/pessoa.rs` (um mapa em memória por base); a migração 0069 apagou `sessoes_site`; teste 1–3 |

## 7. Variáveis e segredos

| Onde | Nome | Para quê | Estado |
|---|---|---|---|
| Edge Function | `KANGEST_SINC_CHAVES`, `KANGEST_DADOS_CHAVE` | a sincronização dos postos | gerados por `scripts/kangest/chaves-sinc.mjs`; se faltarem, o painel avisa (Configurações → KanGest → Postos) |
| Edge Function | `KANGEST_MIN_VERSION` | a versão mínima do KanGest (fase E) | **do dono, opcional** |
| GitHub, ambiente `staging` | `STAGING_SUPABASE_URL`, `STAGING_DB_PASSWORD` (e, opcionais, `STAGING_SUPABASE_ACCESS_TOKEN` e `STAGING_SUPABASE_ANON_KEY`) | o staging antes da produção (fase F) | **do dono** |
| quem corre a aceitação | `KANGEST_ONE_TOKEN` | a sessão de uma conta da equipa, para as verificações com sessão | só na hora |

## 8. O que falta (verificado no código a 26/11, depois da 1.4.9)

| # | Fase | O que falta | Depende de |
|---|---|---|---|
| 1 | A | ✅ (#169) **O modo sem Internet a dizer porquê.** A sessão fica marcada `offline` e a barra avisa. Mas a Loja online, o atendimento e as alterações às encomendas respondem «Entre com a sua conta do site…», sem dizer que é por estar sem Internet | — |
| 2 | A/G | ✅ (#169) **O estado da sincronização na barra de cima** (ligado, sem ligação, por enviar). Hoje só está no painel inicial e no Centro de Integrações | — |
| 3 | B | ✅ (#169) **O alerta de «stock negativo»:** o livro de um posto que fica abaixo de zero tem de aparecer no painel para acerto, e nunca ser uma perda silenciosa | — |
| 4 | E | ✅ (#170) **O «Servidor central» do KanGest com a saúde do site** (`/api/v1/system/health`), com a conta do site da pessoa. Hoje mostra o estado do lado do KanGest | — |
| 5 | A | ✅ (ligação com o histórico; o convite por email espera pelo envio de email) **«Ligar a uma conta do site»** no ecrã Utilizadores: o convite por email e, à primeira entrada com essa conta, a conta local fica ligada (com o histórico) | — |
| 6 | B3 | (desligado por omissão: o PR #173; o ensaio sobre a cópia da produção substitui o staging, #205) **O stock à venda a sair do livro:** o disponível e o stock de cada loja (`stock_na_loja`, as transferências e a escolha da loja) pelo livro, com a conferência loja a loja antes de ligar. A 29/11, na produção, o livro bate certo com os postos: 409 referências iguais no Huambo | o dono liga a fonte «livro» |
| 7 | G | ✅ no site (G3, a revisão de 27/11; SPEC-COMPONENTES §7b). **No KanGest,** as capturas com a 1.4.10 instalada (publicada a 27/11). **Os componentes de todos os dias com a mesma linguagem nos dois lados,** e as capturas antes e depois | a 1.4.10 |
| 8 | A | ✅ (#183; KanGest 1.4.10) **O Google Login no KanGest:** PKCE pelo navegador do sistema, com o retorno pela página `/kangest/entrar/` do site e a ligação `kangest://auth` | — (o Google já está ligado no Supabase Auth) |
| 9 | F | **A aceitação contra o staging** (com token) | o staging |

## 9. As ligações internas (pedido do dono de 28/11)

O dono pediu: «integrar totalmente com o banco de dados sem depender do livrariaadventista.ao, usar os mesmos links
internos». O KanGest já lê e grava na base central com a conta da pessoa (a Loja online, o atendimento, as fichas, os
documentos). O que faltava era deixar de mandar a pessoa para o site quando o KanGest tem o ecrã.

**Uma só tabela** (`src/lib/ligacoesInternas.ts`, `rotaInterna`): o mesmo endereço do painel leva ao ecrã do KanGest.

| Secção do painel (`tab`) | Ecrã do KanGest |
|---|---|
| `inicio`, `painel-gestao` | o painel |
| `orders` (com `encomenda` ou `filtro`), `acompanhamento` | a Loja online, na encomenda ou no filtro |
| `books` (com `produto`), `collections` | a Loja online, nos produtos (o título vai para a pesquisa) |
| `disponibilidade` | o Mapa e Movimentos de Stock |
| `pagamentos-caixa` | a Loja online, nos pagamentos |
| `support` | a ajuda, no atendimento |
| `users` com `vista=customers` | a Loja online, nos clientes |
| `igreja` | a Loja online, nas igrejas |
| `documentos-kangest` (`fechos`, `dividas`, `dinheiro`) | os documentos, a caixa e os fechos, as contas a receber, o fluxo de caixa |
| `fichas-kangest` (`artigos`, `utilizadores`) | os clientes, os artigos, os utilizadores |
| `relatorios-lojas`, `vendas-huambo` | os relatórios |
| `kangest`, `saude` | a ligação ao site, o Centro de Integrações |

**Por onde entra:**
- os avisos e os atalhos da ajuda (`abrirLigacao` em `src/lib/site.ts`);
- `kangest://painel?tab=…`, do painel ou de um email (`src-tauri/src/ligacoes.rs`, `rota_do_painel`): só passam a
  secção, a vista, a encomenda, a conversa, o filtro e o título de um produto, conferidos;
- o modo web pelo servidor da loja, `#/painel?…&origem=site` (`src/lib/ligacoesWeb.ts`).

**O que não está na tabela** (a comunidade, a colportagem, a editora, as campanhas, as definições do site) abre o ecrã
«Este ecrã é só do painel do site», com o botão para lá. Os botões «Abrir no painel do site» continuam nos ecrãs: são
a escolha manual.

**Ainda depende do site** (as opções estão na análise de 28/11):
- o retorno da entrada com o Google (`/kangest/entrar/`);
- as actualizações (`/kangest/actualizacoes`);
- as secções da sede, que o KanGest não tem.
- O painel só passa a usar `kangest://painel?…` depois de as lojas terem a versão com a tabela: a 1.4.7 do Huambo só traz
  a janela para a frente.

