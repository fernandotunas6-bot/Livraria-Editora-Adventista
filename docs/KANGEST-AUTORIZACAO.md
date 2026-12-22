# O KanGest pela conta do site

Pedido do dono a 22/12: quem descarrega o KanGest no site da livraria «não precisa começar do zero». Escolhe a
organização, entra com a sua conta do site e o KanGest fica ligado, com a empresa, a loja e os dados. Cada conta recebe
sozinha a **autorização** da versão, com o seu nome e uma saudação.

Só chega a quem instala o KanGest Livraria **a partir da versão que levar este primeiro arranque** (a seguinte à 1.4.16).
O KanGest Escolas continua a começar pelos dados da escola.

## O caminho de quem instala

1. **Descarregar:** a página `/kangest` do site. Com a sessão aberta, mostra a saudação, a autorização em nome da pessoa e
   os instaladores.
2. **Abrir o KanGest:** num computador novo, o primeiro ecrã pede a organização. «A livraria» mostra as lojas; «A minha
   empresa ou escola» segue o caminho de sempre, com o período de experiência.
3. **Entrar:** com a senha, com o Google ou com a sessão que já está aberta no navegador. Quem tem os dois passos escreve
   o código.
4. **Sincronizar:** o site cria o posto já ligado à loja e o KanGest traz as configurações, os artigos, os clientes e os
   fornecedores, com o andamento no ecrã.

Um administrador vê uma vez a senha da conta local de recurso (`admin`), tirada ao acaso. Num computador instalado por um
gestor ou por um caixa ninguém a conhece: um administrador que entre com a sua conta define-a em *Utilizadores*.

## A autorização

Uma por pessoa, em `kangest_autorizacoes`: o número (`KG-2026-00001`), que não muda, o nome, o perfil, a versão, os
computadores ligados e o estado.

| Âmbito | Quem | O que quer dizer |
|---|---|---|
| `livraria` | a equipa (administrador, gestor ou caixa) | trabalha nos computadores da livraria |
| `empresa` | qualquer outra conta | usa o KanGest na sua empresa ou escola, e pode pedir acesso à livraria |

- **Emite-se sozinha** ao abrir a página `/kangest` com a sessão, ao instalar com a conta, ou para toda a equipa no painel.
- **Não dá permissões a ninguém:** o que cada um pode fazer continua a vir da conta do site.
- **Revogar** no painel fecha o KanGest da livraria a essa conta: nem instala outro computador, nem entra nos que já estão
  ligados, porque a `kangest_eu` deixa de lhe dar o perfil. Fica no registo de auditoria.

## Quem liga um computador novo

A regra está no painel, em *Sistema → Ligação ao KanGest → Autorizações* (`site_settings.kangest_autorizar`):

| Regra | Quem liga sem pedir a ninguém |
|---|---|
| Toda a equipa, nas suas lojas (por omissão) | administradores a qualquer loja; gestores às da sua ficha (sem loja na ficha, a qualquer); caixas só às da sua ficha |
| Só administradores e gestores | os caixas pedem ao gestor |
| Só administradores | todos os outros pedem a um administrador |

Quem tem «Gerir configurações» liga sempre: já podia criar postos no painel.

## O que protege isto

- O KanGest não leva nenhuma chave: só recebe a chave pública do Auth, que já está no site. A sessão da pessoa vive em
  memória.
- O primeiro arranque só corre num KanGest sem utilizadores e no próprio computador, nunca pela Internet.
- Uma conta da equipa que precise dos dois passos não instala sem o código.
- Limites: 10 tentativas por minuto por endereço, 5 por conta, e 5 computadores por dia para quem não gere as
  configurações.
- Cada computador novo avisa no painel quem gere as configurações. Se não era esperado, revoga-se o posto e a autorização.
- Uma instalação interrompida deixa um posto que nunca sincronizou; a seguinte, da mesma pessoa e no mesmo computador,
  revoga-o.

## No código

| O quê | Onde |
|---|---|
| As regras (sem base de dados nem rede) | `supabase/functions/app/kangestAutorizacao.ts` |
| Rotas `GET /kangest/organizacoes`, `POST /kangest/autorizar`, `/kangest/a-minha-autorizacao` e `/kangest/pedir-acesso` | `supabase/functions/app/index.ts` |
| A tabela e as funções | migração `20261222140000_kangest_autorizacoes.sql` |
| O primeiro arranque no KanGest | `src-tauri/src/sinc/primeiro.rs` e `src/pages/Comecar.tsx` |
| A página do site e o painel | `lib/kangestAutorizacao.js` e `components/admin/KanGestAutorizacoes.jsx` |

Testes: `scripts/pglite/kangest-autorizacoes.mjs`, `scripts/pglite/kangest-entrada.mjs`,
`supabase/functions/app/kangestAutorizacao.test.ts`, `e2e/funcoes/kangest-autorizacao.spec.js` e os do `primeiro.rs`.
