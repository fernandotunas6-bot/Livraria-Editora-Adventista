# Auditoria visual — site do PR #307 (2ece3a6), servido no runner

2027-01-01 02:58 UTC · 13 páginas × 5 larguras · capturas em `capturas/<página>/<largura>.jpg` (e `-inteira.jpg` a 390 e 1280 px)

Telemóvel: 390 px, rede e processador travados (latência 150 ms, 1,6 Mbit/s, CPU 4×). Computador: 1280 px, sem travões. Objectivos: LCP ≤ 2,5 s · CLS ≤ 0,1. Medições de laboratório, a partir do GitHub.

| Página | LCP telemóvel | CLS telemóvel | LCP computador | CLS computador | TTFB | JS (KB) | Pedidos | axe (telemóvel/computador) | 1.º Tab |
|---|---|---|---|---|---|---|---|---|---|
| inicio | 1.41 s ✅ | 0.008 ✅ | 0.26 s ✅ | 0.004 ✅ | 4 ms | 583 | 172 | 0 / 0 | a «Saltar para o conteúdo» |
| loja | 1.52 s ✅ | 0.003 ✅ | 0.27 s ✅ | 0.043 ✅ | 6 ms | 597 | 136 | 0 / 0 | a «Saltar para o conteúdo» |
| livro | 1.32 s ✅ | 0 ✅ | 0.11 s ✅ | 0.002 ✅ | 4 ms | 496 | 99 | 0 / 0 | a «Saltar para o conteúdo» |
| colecoes | 4.65 s ❌ | 0 ✅ | 0.25 s ✅ | 0.007 ✅ | 4 ms | 432 | 71 | 0 / 0 | a «Saltar para o conteúdo» |
| lojas | 5.00 s ❌ | 0.058 ✅ | 0.52 s ✅ | 0.004 ✅ | 4 ms | 385 | 65 | 1 / 1 | a «Saltar para o conteúdo» |
| sobre | 5.09 s ❌ | 0.003 ✅ | 0.27 s ✅ | 0.002 ✅ | 4 ms | 363 | 38 | 0 / 0 | a «Saltar para o conteúdo» |
| contacto | 4.18 s ❌ | 0 ✅ | 0.26 s ✅ | 0.004 ✅ | 4 ms | 370 | 48 | 0 / 0 | a «Saltar para o conteúdo» |
| faq | 4.41 s ❌ | 0 ✅ | 0.32 s ✅ | 0.002 ✅ | 4 ms | 422 | 63 | 0 / 0 | a «Saltar para o conteúdo» |
| envios | 3.94 s ⚠️ | 0.01 ✅ | 0.28 s ✅ | 0.003 ✅ | 4 ms | 375 | 42 | 0 / 0 | a «Saltar para o conteúdo» |
| rastreio | 4.59 s ❌ | 0.014 ✅ | 0.34 s ✅ | 0.012 ✅ | 4 ms | 485 | 89 | 0 / 0 | a «Saltar para o conteúdo» |
| entrar | 3.80 s ⚠️ | 0.008 ✅ | 0.22 s ✅ | 0 ✅ | 5 ms | 370 | 42 | 0 / 0 | a «Esqueceu?» |
| comunidade | 3.56 s ⚠️ | 0.021 ✅ | 0.26 s ✅ | 0.005 ✅ | 4 ms | 463 | 75 | 0 / 0 | a «Saltar para o conteúdo» |
| pagina-inexistente | 2.85 s ⚠️ | 0.004 ✅ | 0.18 s ✅ | 0 ✅ | 4 ms | 343 | 30 | 0 / 0 | a «Ver o catálogoLivros, Bíblias, materiais» |

## O que mais pesa na página inicial (telemóvel)

| KB | Tipo | Recurso |
|---:|---|---|
| 97 | script | `/assets/pwaInstall-7YhwcxLE.b.js` |
| 70 | img | `/images/capas/novos/tempo-de-esperanca-24-horas-para-voce-renovar-suas-energias.jpg` |
| 64 | img | `/images/capas/kigest/profecias-surpreendentes.webp` |
| 62 | script | `/assets/loja-DTLam5Io.b.js` |
| 59 | script | `/assets/vendor-react-MCR0SgFe.b.js` |
| 57 | script | `/assets/vendor-supabase-Dpyxa9PS.b.js` |
| 56 | img | `/images/capas/novos/esperanca-para-a-familia-o-caminho-para-um-final-feliz.jpg` |
| 56 | img | `/images/capas/novos/a-fe-de-jesus-guia-de-estudos-para-a-classe-baptismal.jpg` |
| 53 | img | `/images/site/960/slide-catalogo.webp` |
| 52 | img | `/images/capas/novos/ainda-existe-esperanca-a-solucao-para-os-problemas-da-vida.jpg` |
| 51 | img | `/images/capas/kigest/conecte-se-com-seu-filho.webp` |
| 50 | img | `/images/capas/kigest/alem-da-magia-livro-infantil.webp` |

## Acessibilidade (axe-core, WCAG 2.2 A/AA)

- **color-contrast** (serious): Elements must meet minimum color contrast ratio thresholds — 2 elementos em lojas@390, lojas@1280. Ex.: `.ml-auto`

## Títulos, canonical e dados estruturados (computador)

| Página | Estado | Título | Canonical | JSON-LD |
|---|---|---|---|---|
| inicio | 200 | Livros e Histórias — Livraria Adventista | https://livrariaadventista.ao/ | 1 |
| loja | 200 | Todos os Livros — Livraria Adventista | https://livrariaadventista.ao/shop | 1 |
| livro | 200 | O Desejado de Todas as Nações — Livraria Adventista | https://livrariaadventista.ao/product/047fsrl1mka65wf | 2 |
| colecoes | 200 | Coleções — Livraria Adventista | https://livrariaadventista.ao/colecoes | 1 |
| lojas | 200 | Lojas físicas — Livraria Adventista | https://livrariaadventista.ao/lojas | 2 |
| sobre | 200 | Sobre Nós — Livraria Adventista | https://livrariaadventista.ao/about | 1 |
| contacto | 200 | Contacto — Livraria Adventista | https://livrariaadventista.ao/contact | 1 |
| faq | 200 | FAQ — Livraria Adventista | https://livrariaadventista.ao/faq | 1 |
| envios | 200 | Políticas de venda — Livraria Adventista | https://livrariaadventista.ao/shipping-returns | 1 |
| rastreio | 200 | Rastrear Encomenda — Livraria Adventista | https://livrariaadventista.ao/ | 1 |
| entrar | 200 | Entrar — Livraria Adventista | https://livrariaadventista.ao/ | 1 |
| comunidade | 200 | Comunidade de Leitores — Livraria Adventista | https://livrariaadventista.ao/comunidade | 1 |
| pagina-inexistente | 200 | Página não encontrada — Livraria Adventista | https://livrariaadventista.ao/ | 1 |

## Problemas encontrados

Nenhum.
