#!/usr/bin/env node
// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
// Pós-build de SEO e partilha. Corre depois do `npm run build`, igual nos dois caminhos de
// publicação — o scripts/deploy-site.sh e o .github/workflows/deploy-cloudflare.yml:
//
//   node scripts/seo-catalogo.mjs <pasta do build> <URL do site>
//
// 1. Troca o endereço de origem pelo de destino no index.html, sitemap.xml e robots.txt
//    (canonical, og:, twitter:): o mesmo commit pode ir para o projecto novo ou para o .ao.
//    Escreve também as páginas fixas do sitemap (shop.html, faq.html…), cada uma com o seu
//    canonical, título e descrição (FIXED_PAGES em seo-paginas.mjs).
//    E põe no manifesto e no título da app no iPhone o nome e a cor do painel (PWA, ver
//    pwa-manifesto.mjs) — sem resposta das definições, ficam os do repositório.
// 2. Junta ao sitemap os livros e as colecções activos.
// 3. Escreve product/<id>.html e colecoes/<slug>.html: o index.html com o título, a
//    descrição e a capa de cada um. Quem partilha um livro no WhatsApp, Facebook ou Telegram
//    vê a capa e o título, e não a imagem genérica da loja — os robôs dessas aplicações não
//    correm o JavaScript que põe as etiquetas certas.
//    São ficheiros estáticos: o Pages serve /product/<id> a partir de product/<id>.html, com
//    os cabeçalhos do _headers (CSP incluída) e sem custo por visita. Uma Pages Function faria
//    o mesmo em cada pedido, e as respostas das Functions não levam os cabeçalhos do _headers.
//    O preço fica de fora de propósito: mudaria sem a página ser publicada de novo.
// 4. Em todas elas, o código da página pedido logo e, no Início, na Loja, na Biblioteca e na ficha de cada livro, o topo já
//    desenhado (arranque.mjs e app/web/src/arranque/topos.js): num telemóvel lento, a página via-se 5 segundos depois.
//
// Lê só o que qualquer visitante lê (livros e colecções activos), com a chave pública do
// app/web/.env ou das variáveis de ambiente. Se a base de dados não responder, o passo 1
// faz-se na mesma e o deploy segue só sem os passos 2 e 3.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROUTES, headersFor } from './partilha-comunidade.mjs';
import path from 'node:path';
import {
  FIXED_PAGES, bookShareDescription, fixedPageFile, isSafeId, isSafeSlug, plainSummary, renderSharePage, rewriteSiteUrl,
  sitemapEntry, SITE_NAME,
} from './seo-paginas.mjs';
import { manifestoDaApp, tituloDaAppNoIphone } from './pwa-manifesto.mjs';
import { medidasDaImagem } from './medidas-da-imagem.mjs';
import { comArranque, comDefinicoes, comInicio, desenhoDoIcone, letraDosTitulos, pedidosDaPagina } from './arranque.mjs';
import { paginaDoEndereco, temPublicidadeNoTopo } from '../app/web/src/lib/paginasRapidas.js';
import { srcSetDoSite, toSiteRelativeUrl } from '../app/web/src/lib/enderecosDoSite.js';
import { resolveShopBgMode, shopDefaults, variaveisDoTema, veuDoLadoDoTexto } from '../app/web/src/lib/shopTheme.js';
import { sortSlides } from '../app/web/src/lib/slideTransitions.js';
import { ICONES, topoDaBiblioteca, topoDaFicha, topoDaLoja, topoDoInicio, topoDoInicioServe } from '../app/web/src/arranque/topos.js';

const [dir, siteArg] = process.argv.slice(2);
if (!dir || !siteArg || !/^https:\/\/[^/]+/.test(siteArg)) {
  console.error('uso: seo-catalogo.mjs <pasta do build> <URL https do site>');
  process.exit(2);
}
const site = siteArg.replace(/\/$/, '');
const at = (name) => path.join(dir, name);
const read = (name) => readFileSync(at(name), 'utf8');
const write = (name, text) => {
  mkdirSync(path.dirname(at(name)), { recursive: true });
  writeFileSync(at(name), text);
};

// 1. Endereços. Um erro aqui pára o deploy: o build mudou e este passo tem de ser revisto.
try {
  for (const name of ['index.html', 'sitemap.xml', 'robots.txt']) write(name, rewriteSiteUrl(read(name), site, name));
} catch (err) {
  console.error(`✘ ${err.message}`);
  process.exit(1);
}
console.log(`→ endereços públicos: ${site}`);

function readEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return out;
}
const env = { ...readEnv('app/web/.env'), ...process.env };
const api = String(env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const key = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || '');

async function rows(query) {
  const res = await fetch(`${api}/rest/v1/${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${query.split('?')[0]}: HTTP ${res.status}`);
  return res.json();
}

/**
 * Repete à espera de uma rede que falha por instantes. O `fetch failed` que se vê aqui é
 * quase sempre isso — um segundo depois já responde —, e sem repetição bastava esse segundo
 * para o site ir para o ar sem as páginas de partilha.
 */
async function insistir(fn, vezes = 3, oQue = 'catálogo') {
  let ultimo;
  for (let i = 1; i <= vezes; i += 1) {
    try { return await fn(); } catch (err) {
      ultimo = err;
      if (i < vezes) {
        console.warn(`⚠ ${oQue} inalcançável (${err.message}) — tentativa ${i} de ${vezes}`);
        await new Promise((r) => setTimeout(r, 1500 * i));
      }
    }
  }
  throw ultimo;
}

// O arranque de cada página (arranque.mjs). O manifesto do Vite só serve aqui: não se publica.
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app', 'web');
const manifesto = existsSync(at('.vite/manifest.json')) ? JSON.parse(read('.vite/manifest.json')) : {};
rmSync(at('.vite'), { recursive: true, force: true });
const icones = Object.fromEntries(ICONES.map((n) => [n, desenhoDoIcone(readFileSync(path.join(web, 'src/icones/desenhos', `${n}.js`), 'utf8'), n)]));
const guardados = new Map();
let haPublicidade = false;
const pedidos = (pagina) => {
  if (!guardados.has(pagina)) {
    guardados.set(pagina, {
      ...pedidosDaPagina(manifesto, pagina, haPublicidade && temPublicidadeNoTopo(pagina) ? ['src/components/anuncios/EspacoAnuncio.jsx'] : []),
      // o topo da página do livro é só texto: o título é o que a pessoa espera para ler
      ...(pagina === 'LivroPage' ? { letras: letraDosTitulos(manifesto) } : {}),
    });
  }
  return guardados.get(pagina);
};
/** O HTML de um endereço, com o pedido do código da sua página e o topo dela (se o houver). */
const arrancar = (html, caminho, extra = {}) => {
  const pagina = paginaDoEndereco(caminho);
  return pagina ? comArranque(html, { pagina, pedidos: pedidos(pagina), ...extra }) : html;
};
let definicoesDoPainel = {};
// 1a. A app instalada (PWA): o nome, o nome curto e a cor que estão no painel vão para o
// manifesto e para o título da app no iPhone (ver pwa-manifesto.mjs). Antes do 1b e do 3,
// porque as outras páginas são cópias do index.html. As definições lêem-se no mesmo endereço
// público que o site usa. Sem resposta, ficam o manifesto e o título do repositório — a app
// continua instalável, só com o nome de omissão —, por isso aqui não se pára o deploy.
try {
  if (!api) throw new Error('VITE_SUPABASE_URL em falta');
  const definicoes = await insistir(async () => {
    const res = await fetch(`${api}/functions/v1/app/settings`);
    if (!res.ok) throw new Error(`settings: HTTP ${res.status}`);
    return res.json();
  }, 3, 'definições');
  definicoesDoPainel = definicoes;
  write('manifest.webmanifest', manifestoDaApp(read('manifest.webmanifest'), definicoes));
  write('index.html', comDefinicoes(tituloDaAppNoIphone(read('index.html'), definicoes), definicoes, variaveisDoTema(definicoes)));
  const m = JSON.parse(read('manifest.webmanifest'));
  console.log(`→ app instalada: «${m.short_name}» (${m.name}), cor ${m.theme_color}`);
} catch (err) {
  console.warn(`⚠ app instalada com o nome do repositório (${err.message})`);
}

// 1b. As páginas fixas do sitemap com o seu próprio HTML (ver FIXED_PAGES): sem isto, todas
// eram o index.html, com o canonical a apontar para a página inicial. Não dependem da base de
// dados, por isso saem mesmo quando o catálogo não responde (SEO_SEM_CATALOGO=1).
//
// O topo da Loja e o da Biblioteca levam o que está nas Configurações e o número de livros de agora; sem resposta, os textos de
// omissão (lib/shopTheme.js e BibliotecaPage.jsx).
const milhares = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
async function chamar(funcao, corpo = {}) {
  const res = await fetch(`${api}/rest/v1/rpc/${funcao}`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!res.ok) throw new Error(`${funcao}: HTTP ${res.status}`);
  const linhas = await res.json();
  return Array.isArray(linhas) ? linhas : [];
}
/** O que só melhora o arranque nunca pára a publicação: sem resposta, a página pede-o como dantes. */
const seDer = async (fn, oQue) => (api && key ? insistir(fn, 3, oQue).catch(() => []) : []);
try {
  const base = read('index.html');
  const [areas, fila, anuncios] = await Promise.all([
    seDer(() => chamar('library_areas'), 'Biblioteca'),
    // a primeira fila da Biblioteca, com os mesmos filtros da BibliotecaPage.jsx
    seDer(() => chamar('library_list', { p_area: 'ellen-white', p_language: 'pt', p_kind: null, p_query: null, p_sort: null, p_offset: 0, p_limit: 6, p_shelf: null }), 'Biblioteca'),
    seDer(() => chamar('anuncios_publicos'), 'anúncios'),
  ]);
  haPublicidade = anuncios.length > 0;
  const livros = areas.reduce((n, a) => n + Number(a.books || 0) + Number(a.studies || 0), 0);
  const d = { ...shopDefaults, ...definicoesDoPainel };
  const imagemDaLoja = resolveShopBgMode(d) === 'image' ? toSiteRelativeUrl(d.shop_bg_image_url) : '';
  const dados = {
    '/biblioteca': { ...(areas.length ? { areas } : {}), ...(fila.length ? { 'fila-ellen-white': fila } : {}) },
  };
  const topos = {
    '/shop': topoDaLoja({
      titulo: d.shop_hero_title || shopDefaults.shop_hero_title,
      frase: d.shop_hero_subtitle || d.tagline || shopDefaults.shop_hero_subtitle,
      etiqueta: d.shop_hero_badge || shopDefaults.shop_hero_badge,
      imagem: imagemDaLoja,
      veu: imagemDaLoja ? veuDoLadoDoTexto(d.shop_bg_overlay === undefined ? undefined : Number(d.shop_bg_overlay)) : '',
      icones,
    }),
    '/biblioteca': topoDaBiblioteca({ frase: livros > 100 ? `${milhares(livros)} livros e estudos em PDF, grátis para ler e comentar.` : 'Livros e estudos em PDF, grátis para ler e comentar.', fila, icones }),
  };
  const imagens = { '/shop': imagemDaLoja.startsWith('/') ? { src: imagemDaLoja } : null };
  const fixed = FIXED_PAGES.map((p) => [fixedPageFile(p.path), arrancar(renderSharePage(base, {
    title: p.title,
    description: p.description,
    url: `${site}${p.path}`,
  }), p.path, { topo: topos[p.path], imagem: imagens[p.path], dados: dados[p.path] })]);
  for (const [name, html] of fixed) write(name, html);
  console.log(`→ páginas fixas: ${fixed.length}, cada uma com o seu canonical`);
} catch (err) {
  console.error(`✘ páginas fixas não geradas (${err.message})`);
  process.exit(1);
}

// 1c. O Início: o index.html com o primeiro diapositivo já desenhado, em inicio.html, servido em `/` (_redirects). O index.html fica
// neutro, porque é o que o Pages serve em todos os endereços sem ficheiro (a conta, o painel…). Sem diapositivos, o Início só ganha
// os pedidos do código e abre com o «A carregar…» de antes.
try {
  const linhas = await seDer(() => rows('hero_slides?select=*&active=eq.true&order=sort_order'), 'diapositivos');
  const agora = Date.now();
  const noAr = sortSlides(linhas
    .filter((r) => (!r.starts_at || new Date(r.starts_at).getTime() <= agora) && (!r.ends_at || new Date(r.ends_at).getTime() > agora))
    .filter((r) => !r.placement || r.placement === 'home' || r.placement === 'both'));
  const slide = noAr[0] && { ...noAr[0], image: toSiteRelativeUrl(noAr[0].image) };
  const serve = topoDoInicioServe(slide);
  const srcSet = serve ? srcSetDoSite(slide.image, new Set(JSON.parse(readFileSync(path.join(web, 'src/lib/slideVariants.json'), 'utf8')))) : '';
  write('inicio.html', arrancar(read('index.html'), '/', serve ? { topo: topoDoInicio({ slide, srcSet, icones }), imagem: { src: slide.image, srcSet }, dados: { diapositivos: noAr } } : {}));
  write('_redirects', comInicio(read('_redirects')));
  console.log(`→ Início ${serve ? `com o topo desenhado («${slide.title}»)` : 'sem topo desenhado'} e ${pedidos('HomePage').js.length} ficheiros pedidos logo`);
} catch (err) {
  console.error(`✘ Início não gerado (${err.message})`);
  process.exit(1);
}

/** URL absoluto de uma imagem: as do próprio site vêm como caminho (/images/…). */
const absolute = (url) => (/^https?:\/\//i.test(url || '') ? url : url?.startsWith('/') && !url.startsWith('//') ? `${site}${url}` : '');

let books;
let collections;
try {
  if (!api || !key) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY em falta');
  [books, collections] = await insistir(() => Promise.all([
    rows('stock_books?select=id,title,author,genre,description,cover,cover_image,updated&active=eq.true&order=id'),
    rows('book_collections?select=id,slug,title,description,cover,updated&active=eq.true&order=sort_order'),
  ]));
} catch (err) {
  // Sem catálogo o site sai sem as páginas de partilha e com o sitemap reduzido às páginas
  // fixas. Isso é uma regressão a sério — é a página de partilha que o WhatsApp lê —, por
  // isso falha-se aqui em vez de se publicar um site meio feito: o `deploy-site.sh` e o
  // workflow param no `|| fail`. Quem quiser mesmo construir sem base de dados pede-o por
  // escrito, com SEO_SEM_CATALOGO=1, e aí assume o que leva.
  const degradar = String(env.SEO_SEM_CATALOGO || '') === '1';
  console[degradar ? 'warn' : 'error'](
    `${degradar ? '⚠' : '✘'} sem catálogo (${err.message}): sitemap só com as páginas fixas e sem páginas de partilha`
    + (degradar ? '' : '\n  Para construir mesmo assim, de propósito: SEO_SEM_CATALOGO=1')
  );
  process.exit(degradar ? 0 : 1);
}

const coverOf = (b) => b.cover
  || (b.cover_image ? `${api}/storage/v1/object/public/media/stock_books/${b.id}/${encodeURIComponent(b.cover_image)}` : '');
/** A forma da capa (largura a dividir por altura), se for um ficheiro do site: a caixa da ficha sai já com ela. */
function proporcaoDaCapa(url) {
  const ficheiro = at(decodeURIComponent(url.split(/[?#]/)[0]));
  if (!url.startsWith('/') || !existsSync(ficheiro)) return null;
  const m = medidasDaImagem(readFileSync(ficheiro));
  return m?.altura ? m.largura / m.altura : null;
}
const bookList = books.filter((b) => isSafeId(b.id) && b.title);
const collectionList = collections.filter((c) => isSafeSlug(c.slug || c.id) && c.title);

// 2. Sitemap.
const sitemap = read('sitemap.xml');
const lines = [
  ...collectionList.map((c) => sitemapEntry(`${site}/colecoes/${c.slug || c.id}`, c.updated, 'weekly', '0.7')),
  ...bookList.map((b) => sitemapEntry(`${site}/product/${b.id}`, b.updated, 'weekly', '0.6')),
];
write('sitemap.xml', sitemap.replace('</urlset>', `${lines.join('\n')}\n</urlset>`));

// 3. Páginas de partilha. Geradas todas em memória antes de escrever: se o index.html mudar e
// uma etiqueta deixar de bater, não fica metade das páginas escrita.
const indexHtml = read('index.html');
let pages;
try {
  pages = [
    ...bookList.map((b) => [`product/${b.id}.html`, arrancar(renderSharePage(indexHtml, {
      title: b.title,
      description: bookShareDescription(b),
      image: absolute(coverOf(b)),
      imageAlt: `Capa de ${b.title}`,
      url: `${site}/product/${b.id}`,
      type: 'book',
    }), `/product/${b.id}`, {
      // Sem capa, a ficha desenha uma com o título (lib/capaGerada.js): essa só o React a faz.
      topo: coverOf(b) ? topoDaFicha({ titulo: b.title, autor: b.author, genero: b.genre || 'Geral', capa: toSiteRelativeUrl(coverOf(b)), proporcao: proporcaoDaCapa(toSiteRelativeUrl(coverOf(b))), icones }) : '',
      imagem: { src: toSiteRelativeUrl(coverOf(b)) },
    })]),
    ...collectionList.map((c) => [`colecoes/${c.slug || c.id}.html`, arrancar(renderSharePage(indexHtml, {
      title: c.title,
      description: plainSummary(c.description) || `Colecção «${c.title}» na ${SITE_NAME}.`,
      image: absolute(c.cover),
      url: `${site}/colecoes/${c.slug || c.id}`,
    }), `/colecoes/${c.slug || c.id}`)]),
  ];
} catch (err) {
  // Aqui já não é a rede: é o próprio desenho das páginas a rebentar. Publicar sem elas, e
  // em silêncio, é como o defeito passa despercebido até alguém partilhar um livro.
  console.error(`✘ páginas de partilha não geradas (${err.message})`);
  process.exit(1);
}
for (const [name, html] of pages) write(name, html);

// 4. Partilha das publicações da comunidade e dos livros da Biblioteca: as Pages Functions
// (functions/) lêem a configuração deste ficheiro gerado (fora do git) e só correm em ROUTES. As
// respostas das Functions não recebem o `_headers`, por isso os cabeçalhos de segurança vão
// com a configuração.
const security = headersFor(read('_headers'));
if (!security['Content-Security-Policy']) {
  console.error('✘ _headers sem Content-Security-Policy em /*: a Function sairia sem ela');
  process.exit(1);
}
const generated = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gerado');
mkdirSync(generated, { recursive: true });
writeFileSync(path.join(generated, 'pages-config.mjs'), `// Gerado por scripts/seo-catalogo.mjs. Não editar nem versionar.\nexport default ${JSON.stringify({ supabaseUrl: api, supabaseKey: key, headers: security, icones, pedidos: { LivroPage: pedidos('LivroPage'), CommunityPostPage: pedidos('CommunityPostPage') } }, null, 2)};\n`);
write('_routes.json', `${JSON.stringify(ROUTES, null, 2)}\n`);
console.log(`→ sitemap e partilha: ${bookList.length} livros e ${collectionList.length} colecções`);
