// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O topo de cada página pública em HTML, tal como o React o desenha, para ir já dentro do ficheiro que o servidor envia.
//
// Antes, quem abria a loja no telemóvel via «A carregar…» até chegar e correr o código todo: 5 segundos numa ligação 4G
// lenta (docs/DESEMPENHO-BASELINE.md). Com isto, a imagem do topo, o título e o texto aparecem com o primeiro HTML, e o React
// substitui-os pelos mesmos quando estiver pronto (main.jsx).
//
// Quem o usa: scripts/seo-catalogo.mjs, depois de cada build, e functions/biblioteca/[chave].js, a cada livro da Biblioteca.
// Só texto e caminhos relativos: o Node e a Pages Function lêem este ficheiro sem o Vite. Está dentro de src/ para o Tailwind
// gerar as classes que usa. As classes são as dos componentes; topos.test.jsx compara os dois e falha se um mudar sem o outro.
import { coresDaCapa, letraDoTitulo } from '../lib/corDaCapa.js';
import { areaDe } from '../lib/areasDaBiblioteca.js';
import { toSiteRelativeUrl } from '../lib/enderecosDoSite.js';

const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Tudo o que vem da base de dados passa por aqui: um título nunca vira etiqueta. */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);

/** Os ícones que os topos usam: o pós-build lê-lhes o desenho em src/icones/desenhos. */
export const ICONES = ['Search', 'ShoppingCart', 'User', 'Menu', 'ArrowRight', 'ArrowLeft', 'ChevronRight', 'Sparkles', 'MessagesSquare', 'Library', 'CalendarClock', 'Heart', 'Star'];

const svg = (icones, nome, classe) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="24" height="24" fill="currentColor" aria-hidden="true" class="${classe}"><path d="${esc(icones[nome])}" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>`;

/** Só endereços da própria loja (`/…`): um botão do topo nunca leva a outro sítio antes de o site o verificar (lib/safeLink.js). */
export const enderecoDaCasa = (v) => (/^\/(?![/\\])[^\s\\]*$/.test(String(v || '')) ? String(v) : '');

const LOGOTIPO = '<a class="shrink-0" aria-label="Livraria Adventista — Início" href="/"><div class="flex items-center gap-2.5">'
  + '<img src="/logo-icon-light.svg" alt="Livraria Adventista" class="h-11 w-11 object-contain shrink-0 sm:hidden lg:block xl:hidden">'
  + '<img src="/logo-compact-light.svg" alt="" class="h-9 sm:h-10 w-auto max-w-[190px] sm:max-w-[220px] object-contain shrink-0 hidden sm:block lg:hidden xl:block"></div></a>';

// Os ícones do cabeçalho são só desenho até o React chegar: um botão que não responde é pior do que um que ainda não o é.
const botoes = (icones, nomes) => `<div class="flex items-center gap-1" aria-hidden="true">${nomes.map((n) => `<span class="inline-flex h-11 w-11 items-center justify-center text-white sm:h-9 sm:w-9">${svg(icones, n, 'h-5 w-5')}</span>`).join('')}</div>`;

/** O cabeçalho: `preso` na ficha de um livro (ocupa lugar); nas outras páginas, a barra fina por cima do topo. */
function cabecalho(icones, { preso = false } = {}) {
  const completo = (classe) => `<header class="safe-top top-0 border-b border-border shadow-xs glass-topbar text-white z-40 ${classe}">`
    + '<div class="hidden sm:block text-white/90 text-center text-xs py-1.5 px-4 border-b border-white/5 bg-white/5">Envio em todo o país · Compre sem conta</div>'
    + `<div class="container-custom"><div class="flex items-center justify-between h-16 gap-3">${LOGOTIPO}${botoes(icones, ['Search', 'ShoppingCart', 'User'])}</div></div></header>`;
  if (preso) return completo('sticky');
  return '<div class="inset-x-0 z-30 bg-linear-to-b from-black/50 via-black/25 to-transparent safe-top fixed top-0 lg:hidden">'
    + `<div class="container-custom flex h-14 items-center justify-between gap-3">${LOGOTIPO}${botoes(icones, ['Search', 'ShoppingCart', 'User'])}</div></div>`
    + completo('fixed inset-x-0 hidden lg:block');
}

/** Se o topo do Início pode ir no HTML: um diapositivo com imagem, sem fim marcado e num dos modelos simples. */
export function topoDoInicioServe(slide) {
  return !!slide && !!slide.title && !!enderecoDaCasa(slide.image) && !slide.ends_at && !slide.body_html
    && (slide.media_type || 'image') === 'image' && (slide.template || 'classic') === 'classic' && !(Number(slide.promo_price) > 0);
}

/** O primeiro diapositivo do Início (components/HeroSlider.jsx). */
export function topoDoInicio({ slide, srcSet = '', icones }) {
  const para = enderecoDaCasa(slide.cta_link);
  return `${cabecalho(icones)}<main><section class="hero-height heroi-subida relative min-h-[520px] max-h-[900px] overflow-hidden bg-foreground" aria-label="Destaques">`
    + '<div class="absolute inset-0">'
    + `<img src="${esc(slide.image)}"${srcSet ? ` srcset="${esc(srcSet)}" sizes="100vw"` : ''} width="1920" height="1080" decoding="async" alt="${esc(slide.title)}" class="w-full h-full object-cover" fetchpriority="high">`
    + '<div class="absolute inset-0 bg-linear-to-r from-black/85 via-black/70 to-black/50 md:from-black/75 md:via-black/45 md:to-black/20"></div></div>'
    + '<div class="relative z-10 h-full flex items-center"><div class="container-custom w-full"><div class="max-w-2xl text-white">'
    + (slide.promo_badge ? `<span class="inline-block bg-amber-400/90 text-amber-900 text-xs font-bold px-3 py-1 rounded-full mb-3">${esc(slide.promo_badge)}</span>` : '')
    + `<h1 class="text-4xl sm:text-5xl/none md:text-6xl/none lg:text-7xl/none font-bold mb-4 md:mb-6 text-balance leading-tight">${esc(slide.title)}</h1>`
    + (slide.subtitle ? `<p class="text-lg md:text-xl text-white/85 mb-4 max-w-xl">${esc(slide.subtitle)}</p>` : '')
    + (para ? `<a href="${esc(para)}"><span class="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium bg-primary text-primary-foreground shadow-sm h-10 btn-primary text-base md:text-lg px-6 md:px-8 py-5 md:py-6 rounded-md mt-6">${esc(slide.cta_text || 'Explorar')}${svg(icones, 'ArrowRight', 'size-4 shrink-0')}</span></a>` : '')
    + '</div></div></div></section></main>';
}

/** O topo da loja (pages/ShopPage.jsx com components/PageBannerSlider.jsx). `veu`: o degradé por cima da imagem. */
export function topoDaLoja({ titulo, frase, etiqueta, imagem = '', veu = '', icones }) {
  const foto = enderecoDaCasa(imagem);
  return `${cabecalho(icones)}<section class="pt-below-thin-bar relative isolate flex min-h-[150px] items-center overflow-hidden bg-[#0c4a6e] text-white sm:min-h-[200px] md:min-h-[250px]">`
    + (foto ? `<img src="${esc(foto)}" alt="" class="absolute inset-0 h-full w-full object-cover object-[20%_center] md:left-[38%] md:w-[62%] md:object-[65%_center] md:[mask-image:linear-gradient(to_right,transparent,#000_30%)] md:[-webkit-mask-image:linear-gradient(to_right,transparent,#000_30%)]">` : '')
    + (veu ? `<div class="absolute inset-0" style="background:${esc(veu)}"></div>` : '')
    + '<div class="container-custom relative z-10 w-full pb-4 pt-6 sm:pb-10 sm:pt-8 md:py-10 text-left">'
    + `<div class="flex items-center gap-2 text-white/70 text-sm mb-2">${svg(icones, 'Sparkles', 'h-4 w-4')}<span>${esc(etiqueta)}</span><span class="text-white/40">·</span><a class="-my-1.5 inline-block py-1.5" href="/">Início</a>${svg(icones, 'ChevronRight', 'h-3 w-3')}<span class="text-white">Loja</span></div>`
    + `<h1 class="text-2xl sm:text-3xl md:text-4xl font-bold mb-1 sm:mb-2 tracking-tight">${esc(titulo)}</h1>`
    + `<p class="text-white/85 max-w-xl text-sm line-clamp-1 sm:line-clamp-none sm:text-base mb-1 sm:mb-0">${esc(frase)}</p></div></section>`;
}

const ABAS = [['/comunidade', 'Conversas', 'Conversas', 'MessagesSquare'], ['/biblioteca', 'Biblioteca', 'Biblioteca', 'Library'], ['/leitura', 'Os meus planos', 'Planos', 'CalendarClock']];
/** As três partes da Comunidade (components/biblioteca/AbasDaComunidade.jsx), com a Biblioteca aberta. */
const abas = (icones, classe = '') => `<nav aria-label="Comunidade" class="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none] ${classe}">${ABAS.map(([para, nome, curto, icone]) => (
  `<a class="inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors sm:px-4 ${para === '/biblioteca' ? 'border-[#e2c27d] text-white' : 'border-transparent text-white/70'}" href="${para}">${svg(icones, icone, 'h-4 w-4')}`
  + `${curto === nome ? nome : `<span class="sm:hidden">${curto}</span><span class="hidden sm:inline">${nome}</span>`}</a>`)).join('')}</nav>`;

/** O topo da Biblioteca (pages/BibliotecaPage.jsx com FaixaDaComunidade). A pesquisa funciona já: é um formulário normal. */
export function topoDaBiblioteca({ frase, fila = [], icones }) {
  return `${cabecalho(icones)}<main class="min-h-[70vh] bg-editorial-tela"><section class="relative overflow-hidden bg-editorial-marinho text-white pt-20 sm:pt-28 md:pt-32"><div class="container-custom relative">`
    + '<h1 class="text-3xl font-semibold text-white sm:text-4xl md:text-5xl">Biblioteca</h1>'
    + `<p class="mt-2 max-w-2xl text-sm text-white/80 sm:mt-3 sm:text-base md:text-lg">${esc(frase)}</p>`
    + '<form role="search" action="/biblioteca" method="get" class="mt-5 flex max-w-2xl gap-2"><label class="relative min-w-0 flex-1"><span class="sr-only">Procurar na Biblioteca</span>'
    + svg(icones, 'Search', 'pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-editorial-tinta-suave')
    + '<input type="search" name="q" enterkeyhint="search" placeholder="Título, autor ou tema" maxlength="120" class="h-12 w-full rounded-lg bg-white pl-12 pr-4 text-base text-editorial-tinta placeholder:text-editorial-tinta-suave"></label>'
    + '<button type="submit" class="inline-flex items-center justify-center rounded-md text-sm shadow-sm h-12 bg-[#e2c27d] px-5 sm:h-12 font-semibold text-editorial-marinho">Procurar</button></form>'
    + `${abas(icones, 'mt-5 sm:mt-7')}</div></section>`
    // O corpo só serve a Biblioteca sem filtros: com `?area=` ou `?q=`, o iniciarArranque (lib/arranque.js) tira-o logo.
    + `<div class="container-custom space-y-12 py-8 sm:py-10" data-so-sem-filtros><div class="animate-pulse bg-muted h-86 w-full rounded-2xl sm:h-66"></div>${prateleira(fila, icones)}</div></main>`;
}

/** A primeira fila de livros da Biblioteca, com os cartões do components/biblioteca/CartaoDoLivro.jsx. */
function prateleira(livros, icones) {
  if (!livros.length) return '';
  return '<section aria-labelledby="ellen-white"><div class="mb-4 flex items-baseline justify-between gap-4"><h2 id="ellen-white" class="text-xl font-semibold text-editorial-tinta">Ellen G. White</h2>'
    + `<a class="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-editorial-petroleo" href="/biblioteca?area=ellen-white&amp;lingua=pt">Ver todos ${svg(icones, 'ArrowRight', 'h-4 w-4')}</a></div>`
    + `<ul class="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 lg:gap-x-6">${livros.map((l, i) => cartao(l, icones, i < 2)).join('')}</ul></section>`;
}

/** `noEcra`: a capa vê-se logo num telemóvel, e passa à frente do código. */
function cartao(livro, icones, noEcra) {
  const notas = [livro.kind === 'estudo' ? 'Estudo' : '', livro.year || ''].filter(Boolean).join(' · ');
  const estrelas = Number(livro.rating_count) > 0;
  return `<li class="min-w-0"><a class="group block rounded-lg" href="/biblioteca/${encodeURIComponent(livro.slug || livro.id)}">${capa(livro, 'w-full', noEcra ? 'fetchpriority="high"' : 'loading="lazy"')}`
    + `<span class="mt-2.5 line-clamp-2 block text-sm font-semibold leading-snug text-editorial-tinta">${esc(livro.title)}</span>`
    + `${livro.author ? `<span class="mt-0.5 line-clamp-1 block text-xs text-editorial-tinta-suave">${esc(livro.author)}</span>` : ''}`
    + `<span class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-editorial-tinta-suave">${notas ? `<span>${esc(notas)}</span>` : ''}`
    + `${estrelas ? `<span class="inline-flex items-center gap-1 tabular-nums">${svg(icones, 'Star', 'h-3.5 w-3.5 fill-current text-editorial-ouro')}<span>${Number(livro.rating).toFixed(1).replace('.', ',')}</span></span>` : ''}`
    + `${Number(livro.likes_count) > 0 ? `<span class="inline-flex items-center gap-1 tabular-nums">${svg(icones, 'Heart', 'h-3.5 w-3.5')}${Number(livro.likes_count)}</span>` : ''}</span></a></li>`;
}

/** A capa de um livro da Biblioteca (components/biblioteca/CapaTipografica.jsx). */
function capa(livro, classe = 'mx-auto w-44 sm:w-full', pedido = 'fetchpriority="high"') {
  const [clara, escura] = coresDaCapa(livro);
  const titulo = String(livro.title || '');
  const endereco = toSiteRelativeUrl(livro.cover || '');
  const imagem = /^(https:\/\/|\/(?!\/))/.test(endereco) ? endereco : '';
  return `<span aria-hidden="true" class="@container relative block aspect-2/3 overflow-hidden rounded-md text-white shadow-md ring-1 ring-black/10 ${classe}" style="background-image:linear-gradient(155deg, ${clara}, ${escura});background-color:#fff">`
    + '<span class="absolute inset-y-0 left-[5%] w-px bg-white/20"></span><span class="absolute inset-y-0 left-0 w-[5%] bg-black/15"></span>'
    + '<span class="absolute inset-0 flex flex-col text-[13cqw]"><span class="flex min-h-0 flex-1 flex-col px-[10%] pb-[6%] pl-[14%] pt-[11%]"><span class="mb-[7%] block h-px w-[34%] shrink-0 bg-[#e2c27d]"></span>'
    + `<span class="block font-serif font-semibold leading-[1.16] ${letraDoTitulo(titulo)} line-clamp-5 text-balance wrap-break-word">${esc(titulo)}</span>`
    + `<span class="mt-auto line-clamp-2 block pt-[4%] text-[0.46em] leading-tight text-white/75">${esc(livro.author || livro.collection)}</span></span>`
    + '<span class="grid h-[33%] shrink-0 place-items-center bg-white"><img src="/images/icones/pdf.svg" alt="" width="26" height="32" class="w-auto object-contain h-[19cqw]"></span></span>'
    + `${imagem ? `<img src="${esc(imagem)}" alt="" referrerpolicy="no-referrer" ${pedido} class="absolute inset-0 size-full object-cover object-top">` : ''}</span>`;
}

/** Um livro da Biblioteca (pages/LivroPage.jsx): a capa, o título e o autor. */
export function topoDoLivro({ livro, icones }) {
  const area = areaDe(livro.area);
  return `${cabecalho(icones)}<main class="min-h-[70vh] bg-editorial-tela"><div class="bg-editorial-marinho pt-16 sm:pt-20 md:pt-24"><div class="container-custom">${abas(icones)}</div></div>`
    + `<div class="container-custom py-6 sm:py-8"><a class="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-editorial-petroleo" href="/biblioteca${area ? `?area=${area.id}` : ''}">${svg(icones, 'ArrowLeft', 'h-4 w-4')} ${esc(area ? area.nome : 'Biblioteca')}</a>`
    + `<div class="mt-2 space-y-12"><article class="grid gap-6 sm:grid-cols-[14rem_1fr] sm:gap-10 lg:grid-cols-[16rem_1fr]">${capa(livro)}<div class="min-w-0">`
    + `<h1 class="text-balance text-3xl font-semibold leading-tight text-editorial-tinta sm:text-4xl">${esc(livro.title)}</h1>`
    + `${livro.author ? `<p class="mt-2 text-lg text-editorial-tinta-suave">${esc(livro.author)}</p>` : ''}</div></article></div></div></main>`;
}

/** A ficha de um livro à venda (pages/ProductDetailPage.jsx): a capa, o título e o autor. O preço não: muda sem se publicar. */
export function topoDaFicha({ titulo, autor, genero, capa: foto, proporcao = null, icones }) {
  const seta = svg(icones, 'ChevronRight', 'h-3.5 w-3.5 shrink-0 opacity-60');
  return `${cabecalho(icones, { preso: true })}<main class="container-custom py-5 md:py-12"><nav aria-label="Caminho" class="mb-4 flex md:mb-8 min-w-0 items-center gap-1.5 text-sm text-muted-foreground">`
    + `<a class="-my-1.5 shrink-0 py-1.5" href="/">Início</a>${seta}<a class="-my-1.5 shrink-0 py-1.5" href="/shop">Loja</a>${genero ? `${seta}<a class="-my-1.5 truncate py-1.5" href="/shop?category=${encodeURIComponent(genero)}">${esc(genero)}</a>` : ''}</nav>`
    + '<div class="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12"><div class="min-w-0 lg:sticky lg:top-24 lg:self-start">'
    + `<div class="relative overflow-hidden rounded-2xl bg-muted aspect-3/4 max-h-[44vh] lg:max-h-[78vh] mx-auto w-full"${proporcao ? ` style="aspect-ratio:${Math.min(1.6, Math.max(0.6, proporcao)).toFixed(4)}"` : ''}><img src="${esc(foto)}" alt="${esc(titulo)}" fetchpriority="high" class="w-full h-full object-contain p-3"></div></div>`
    + `<div class="flex flex-col min-w-0"><h1 class="text-2xl sm:text-4xl md:text-5xl font-bold mb-2 md:mb-3 text-foreground text-balance">${esc(titulo)}</h1>`
    + `${autor ? `<p class="mb-1.5 text-base text-muted-foreground md:mb-2 md:text-xl">de <span class="font-medium text-primary">${esc(autor)}</span></p>` : ''}</div></div></main>`;
}
