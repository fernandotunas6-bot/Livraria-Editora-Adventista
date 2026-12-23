# Auditoria visual — site do PR #299 (290d917), servido no runner

2026-12-23 05:12 UTC · 13 páginas × 5 larguras · capturas em `capturas/<página>/<largura>.jpg` (e `-inteira.jpg` a 390 e 1280 px)

Telemóvel: 390 px, rede e processador travados (latência 150 ms, 1,6 Mbit/s, CPU 4×). Computador: 1280 px, sem travões. Objectivos: LCP ≤ 2,5 s · CLS ≤ 0,1. Medições de laboratório, a partir do GitHub.

| Página | LCP telemóvel | CLS telemóvel | LCP computador | CLS computador | TTFB | JS (KB) | Pedidos | axe (telemóvel/computador) | 1.º Tab |
|---|---|---|---|---|---|---|---|---|---|
| inicio | 1.41 s ✅ | 0.008 ✅ | 0.27 s ✅ | 0.004 ✅ | 5 ms | 534 | 145 | 0 / 0 | a «Saltar para o conteúdo» |
| loja | 1.50 s ✅ | 0.003 ✅ | 0.32 s ✅ | 0.039 ✅ | 5 ms | 546 | 119 | 0 / 0 | a «Saltar para o conteúdo» |
| livro | 1.33 s ✅ | 0 ✅ | 0.12 s ✅ | 0.04 ✅ | 5 ms | 472 | 93 | 0 / 0 | a «Saltar para o conteúdo» |
| colecoes | 4.57 s ❌ | 0 ✅ | 0.33 s ✅ | 0.007 ✅ | 4 ms | 365 | 45 | 0 / 0 | a «Saltar para o conteúdo» |
| lojas | 4.84 s ❌ | 0.058 ✅ | 0.82 s ✅ | 0.004 ✅ | 24 ms | 372 | 59 | 1 / 1 | a «Saltar para o conteúdo» |
| sobre | 5.19 s ❌ | 0.003 ✅ | 0.56 s ✅ | 0.004 ✅ | 5 ms | 356 | 37 | 0 / 0 | a «Saltar para o conteúdo» |
| contacto | 4.17 s ❌ | 0 ✅ | 0.30 s ✅ | 0.002 ✅ | 4 ms | 356 | 40 | 0 / 0 | a «Saltar para o conteúdo» |
| faq | 3.98 s ⚠️ | 0 ✅ | 0.34 s ✅ | 0.004 ✅ | 4 ms | 360 | 42 | 0 / 0 | a «Saltar para o conteúdo» |
| envios | 3.92 s ⚠️ | 0 ✅ | 0.32 s ✅ | 0.002 ✅ | 4 ms | 358 | 42 | 0 / 0 | a «Saltar para o conteúdo» |
| rastreio | 4.28 s ❌ | 0.022 ✅ | 0.37 s ✅ | 0 ✅ | 4 ms | 419 | 65 | 0 / 0 | a «Saltar para o conteúdo» |
| entrar | 3.16 s ⚠️ | 0.008 ✅ | 0.32 s ✅ | 0 ✅ | 5 ms | 363 | 42 | 0 / 0 | a «Esqueceu?» |
| comunidade | 3.57 s ⚠️ | 0.021 ✅ | 0.31 s ✅ | 0.002 ✅ | 4 ms | 438 | 66 | 0 / 0 | a «Saltar para o conteúdo» |
| pagina-inexistente | 2.92 s ⚠️ | 0.004 ✅ | 0.20 s ✅ | 0 ✅ | 4 ms | 337 | 30 | 0 / 0 | a «Ver o catálogoLivros, Bíblias, materiais» |

## O que mais pesa na página inicial (telemóvel)

| KB | Tipo | Recurso |
|---:|---|---|
| 97 | script | `/assets/pwaInstall-BPLx9zcO.js` |
| 64 | img | `/images/capas/kigest/profecias-surpreendentes.webp` |
| 60 | script | `/assets/loja-B71sA__r.js` |
| 59 | script | `/assets/vendor-react-Dzr3Brgs.js` |
| 57 | script | `/assets/vendor-supabase-CnWDduMa.js` |
| 53 | img | `/images/site/960/slide-catalogo.webp` |
| 51 | img | `/images/capas/kigest/conecte-se-com-seu-filho.webp` |
| 50 | font | `/assets/source-serif-4-latin-wght-normal-DMe4EKeb.woff2` |
| 47 | font | `/assets/inter-latin-wght-normal-Dx4kXJAl.woff2` |
| 45 | img | `/images/capas/novos/biblia-sagrada-capa-dura-olhai-para-as-aves-do-ceu.jpg` |
| 45 | css | `/assets/index-C1TywIdy.css` |
| 36 | img | `/images/capas/LIV-014.jpg` |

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
| envios | 200 | Envios e Devoluções — Livraria Adventista | https://livrariaadventista.ao/shipping-returns | 1 |
| rastreio | 200 | Rastrear Encomenda — Livraria Adventista | https://livrariaadventista.ao/ | 1 |
| entrar | 200 | Entrar — Livraria Adventista | https://livrariaadventista.ao/ | 1 |
| comunidade | 200 | Comunidade de Leitores — Livraria Adventista | https://livrariaadventista.ao/comunidade | 1 |
| pagina-inexistente | 200 | Página não encontrada — Livraria Adventista | https://livrariaadventista.ao/ | 1 |

## Problemas encontrados

Nenhum.
