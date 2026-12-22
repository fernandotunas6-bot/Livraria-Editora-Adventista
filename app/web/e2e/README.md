# Testes de ponta a ponta — fluxo de compra e página das lojas

Um navegador a sério (Chromium, pelo Playwright) faz o caminho de quem compra: catálogo → livro →
carrinho → dados e pagamento → página de sucesso → rastreio → confirmação de recepção
(`compra.spec.js`). À parte, `lojas.spec.js` cobre a página das lojas físicas, onde o que
interessa provar no navegador são as fotografias: que abrem em grande e que não são
descarregadas em tamanho grande sem necessidade. `app-ios.spec.js` finge o app iOS (o `window.Capacitor` que a casca injecta) e prova o que o
site muda lá: a edição digital fora de venda e o botão «Continuar com a Apple». `app-android.spec.js` finge o app Android
(o `window.androidBridge` e a ponte `nativePromise`, que regista as chamadas) e prova a conversa do puxar para actualizar:
com o carrinho aberto o site diz ao app que puxar é só deslizar, e o gesto que chega não recarrega. `app-download.spec.js`
prova a página `/app`. Corre em dois tamanhos, computador e telemóvel
(`playwright.config.js`).

```bash
npm run test:e2e                      # na raiz do repositório
npx playwright test --ui              # em app/web: escolher e ver os testes a correr
npx playwright test -g "levantamento" # só os testes com este texto no nome
```

Na primeira vez, numa máquina sem o navegador: `npx playwright install chromium` (em `app/web`).
No CI corre no job **Fluxo de compra (Playwright)** do `ci.yml`, em cada pull request.

## O que é verdadeiro e o que é falso

- **Verdadeiro:** o site. É o build de produção (`vite build`), servido pelo `vite preview`.
- **Falso:** o Supabase. O build aponta para `https://supabase.e2e.invalid`, que não existe, e o
  `lojaFalsa.js` responde a esses pedidos na rede do navegador, com uma loja em memória por teste
  (catálogo, stock, encomendas). Nenhum teste toca a base de dados de produção, e não são precisos
  segredos nem `.env`.

A loja falsa segue as regras que interessam à compra: calcula o total no servidor, desce o stock,
devolve a mesma encomenda quando a chave de idempotência se repete, e só mostra o rastreio a quem
tem o número e o email. As regras a sério (o `place_order`, os gatilhos, a RLS) continuam testadas
contra as migrações reais em `scripts/pglite/`. Aqui prova-se a ligação entre os ecrãs e o pedido
que sai do navegador.

Tudo o que não é o site nem a loja falsa (fontes da Google, mapas) é cortado: os testes não
dependem da internet.

## Cenários

| Teste | O que prova |
|---|---|
| Compra sem conta, com entrega | O caminho inteiro, até à assinatura de quem recebe; o carrinho fica vazio depois de comprar |
| O que falta é dito junto de cada campo | Sem dados, nada segue para o servidor |
| Levantamento na loja | Sem morada nem portes; a loja é obrigatória; «Pagar no Balcão» só aqui |
| Transferência | Fica «registada», não «confirmada»; a nota de encomenda diz o estado do pagamento |
| Localização partilhada | As coordenadas e a precisão chegam ao servidor |
| O stock acabou entretanto | A recusa do servidor aparece e o formulário fica como estava |
| A rede cai depois de o servidor gravar | A segunda tentativa não cria outra encomenda |
| Carregar duas vezes em «Confirmar» | Uma encomenda só |
| Rastreio com o email de outra pessoa | Não abre |
| Fotografias da loja | Abrem em grande, com legenda, e as setas andam na galeria |
| Fotografias no rodapé | Só descem quando se chega ao rodapé, e na variante de 480 px |
| Painel de Vendas de uma loja (`painel-vendas.spec.js`) | Compilado como em produção, desenha os três gráficos, o quadro geral e os meses, com e sem «reduzir movimento», sem erros |

O Painel de Vendas corre no `/admin`, atrás de sessão e permissões. O teste não passa pelo login:
abre a página de teste `e2e/painel/`, que monta o mesmo `mountPainel` com uma api em memória e é
compilada à parte pelo `vite build` (segundo servidor no `playwright.config.js`, porta 4174). O que
se prova é o build: em Novembro de 2026 o painel parou em produção porque o tree-shaking tirou o
`.transition()` do d3, com todos os testes unitários verdes.

## Um spec por função (`e2e/funcoes/`)

Cada função que envia alguma coisa tem o seu ecrã, com o seu endereço, e o seu ficheiro de teste. O teste abre o
endereço (como quem chega por um aviso ou por um link), preenche como uma pessoa, carrega no botão de enviar e prova
duas coisas: que o pedido chegou ao servidor com o que ele espera, e que quem enviou vê a resposta.

O servidor é a loja falsa com uma camada por cima (`funcoes/servidor.js`): as funções da base de dados
(`/rest/v1/rpc/…`), as tabelas da colportagem e da conta, a Auth e as rotas da Edge Function dos formulários. Cada
pedido fica em `servidor.pedidos` (as fotografias das conversas também: `carregar` e `assinar`, no balde); `servidor.esperar('nome')` espera por ele e devolve o corpo. Um teste muda
`servidor.rpc`, `servidor.tabelas` ou `servidor.rotas` antes de abrir a página para pôr os dados de que precisa.
`servidor.entrarComo(page, conta)` entra com a colportora (`COLPORTORA`), uma cliente (`CLIENTE`) ou o
administrador (`ADMIN`).

| Ficheiro | Endereço | O que envia |
|---|---|---|
| `cliente-contacto` | `/contact` | POST `/contact-message` |
| `cliente-candidatura` | `/colportor/candidatura` | POST `/colportores/candidatura` (e nada sem o consentimento) |
| `cliente-newsletter` | rodapé do computador | POST `/newsletter` (no telemóvel o rodapé é o curto, sem ela) |
| `cliente-verificar-colportor` | `/colportor/verificar` | `colporteur_verify` |
| `cliente-recuperar-palavra-passe` | `/forgot-password` | Auth `recover` |
| `cliente-rastrear` | `/rastrear` | POST `/track` |
| `conta-avisos` | `/profile?tab=notifications` | `customer_mark_all_notifications_read`; abrir um assunto marca todos os avisos dele (`customer_mark_notification_read`) |
| `colportor-relatorio` | `/colportor?tab=relatorio` | `colporteur_report_save` (enviar e rascunho) |
| `colportor-trabalho` | `/colportor?tab=trabalho` | `colporteur_work_save` |
| `colportor-entregas` | `/colportor?tab=entregas` | `colporteur_set_accepts_deliveries` |
| `colportor-conversas` | `/colportor?tab=conversas` | `colportagem_conversa_equipa` e `colportagem_enviar` (com `p_responde_a` ao responder; com a fotografia da galeria carregada no balde e `p_anexo`; as mensagens rápidas); `colportagem_procurar` |
| `colportor-pontos` | `/colportor?tab=pontos` e o cartão do Início | `colportagem_classificacao` (de novo ao mudar de mês ou para o ano) |
| `colportor-livros-proprios` | `/colportor?tab=livros`, `?tab=relatorio` e `?tab=historico` | `colporteur_livros_proprios`; no relatório, `colporteur_report_save` com os livros próprios (`source: 'proprio'`); no histórico, «Imprimir o mês» abre o relatório do mês |
| `colportor-levantamentos` | `/colportor?tab=levantamentos` | `colporteur_levantamentos` (de novo ao mudar o período) |
| `colportor-balcao` | `/colportor?tab=vender`, `vendas`, `encomendas`, `clientes`, `pedir`, `relatorio` e `/recibo/<código>` | `colporteur_venda_registar` (com e sem Internet), `colporteur_venda_receber`, `colporteur_cliente_gravar`, `colporteur_pedido_enviar`, `colporteur_report_save` com as vendas do balcão, `colporteur_recibo_avaliar` |
| `painel-guias` | `/admin?tab=colportagem&vista=guias` | `colporteur_issue_document`; os pedidos dos colportores: `colporteur_pedido_atender` e `colporteur_pedido_recusar` |
| `painel-validar-relatorio` | `/admin?tab=colportagem&vista=relatorios` | `colporteur_report_validate` |
| `painel-pontuacao` | `/admin?tab=colportagem&vista=pontuacao` | `colportagem_classificacao`; «Gravar as regras» muda `colporteur_settings.pontuacao` |
| `painel-levantamentos` | `/admin?tab=colportagem&vista=levantamentos` | `colporteur_levantamentos_resumo` e, ao abrir um, `colporteur_levantamentos` |

Correm nos dois tamanhos, como os outros. No telemóvel apanham o que só lá acontece: foi assim que se viu a janela
do relatório no painel mais larga do que o ecrã (o «Validar» ficava fora de alcance) e o texto escondido de um número
na barra das vistas a alargar a página inteira.

Uma função nova que envia alguma coisa leva o seu ficheiro aqui.

## Ao mudar o fluxo de compra

- Uma rota nova da API usada na compra tem de existir em `lojaFalsa.js`. Sem ela o teste falha no
  fim com «rotas da API pedidas que a loja falsa não conhece», em vez de o site receber um 404
  calado.
- Os testes procuram os campos pelo rótulo e os botões pelo nome, como quem usa a página. Mudar um
  texto visível obriga a mudar o teste: é de propósito.
- Quando um teste falha no CI, o relatório (capturas e traço) fica nos artefactos da execução.
