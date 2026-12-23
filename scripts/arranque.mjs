// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O arranque de cada página pública: o topo já desenhado no HTML (app/web/src/arranque/topos.js) e o pedido do código da
// página ao lado do código comum. Funções puras, usadas pelo pós-build (seo-catalogo.mjs) e pela Pages Function dos livros da
// Biblioteca (partilha-pages.mjs); testadas em arranque.test.mjs.

/**
 * O código que uma página pede logo, a partir do manifesto do Vite (`build.manifest`): o ficheiro dela e tudo o que ele importa,
 * menos o que o index.html já pede. `{ js, css }`, com endereços a partir da raiz do site. `tambem`: outros ficheiros de src/ que a
 * página traz a pedido e que vai mostrar logo.
 */
export function pedidosDaPagina(manifesto, pagina, tambem = []) {
  const js = new Set();
  const css = new Set();
  const jaPedidos = new Set();
  const seguir = (chave, juntar) => {
    const m = manifesto[chave];
    if (!m || !juntar(m)) return;
    for (const outra of m.imports || []) seguir(outra, juntar);
  };
  const entrada = Object.keys(manifesto).find((k) => manifesto[k].isEntry);
  if (entrada) seguir(entrada, (m) => !jaPedidos.has(m.file) && !!jaPedidos.add(m.file));
  for (const ficheiro of [`src/pages/${pagina}.jsx`, ...tambem]) {
    seguir(ficheiro, (m) => {
      if (jaPedidos.has(m.file) || js.has(m.file)) return false;
      js.add(m.file);
      for (const c of m.css || []) css.add(c);
      return true;
    });
  }
  return { js: [...js].map((f) => `/${f}`), css: [...css].map((f) => `/${f}`) };
}

/** O ficheiro da letra dos títulos (Source Serif 4, alfabeto latino), a partir do manifesto do Vite. */
export function letraDosTitulos(manifesto) {
  const chave = Object.keys(manifesto).find((k) => k.endsWith('/source-serif-4-latin-wght-normal.woff2'));
  return chave ? [`/${manifesto[chave].file}`] : [];
}

/** Um bloco de dados dentro do HTML: sem `<`, nenhum texto da base de dados fecha a etiqueta. O CSP não o executa. */
export const blocoDeDados = (dados, id = 'arranque-dados') => `<script type="application/json" id="${id}">${JSON.stringify(dados).replace(/</g, '\\u003c')}</script>`;

const RAIZ = /<div id="root">.*<\/div>(?=\r?\n)/g;
const trocar = (html, padrao, novo, nome) => {
  const vezes = (html.match(padrao) || []).length;
  if (vezes !== 1) throw new Error(`index.html: ${nome} encontrado ${vezes} vezes`);
  // Com função: um `$&` num título não é uma instrução do replace.
  return html.replace(padrao, () => novo);
};

const atributo = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** O pedido antecipado da imagem do topo, com as mesmas variantes que a etiqueta <img> usa: descarrega-se uma vez só. */
const pedidoDaImagem = ({ src, srcSet = '' }) => `<link rel="preload" as="image" href="${atributo(src)}"${srcSet ? ` imagesrcset="${atributo(srcSet)}" imagesizes="100vw"` : ''} fetchpriority="high">`;

/**
 * O HTML de uma página com o que lhe acelera o arranque. `topo` e `pagina` andam juntos: o main.jsx só confia num topo da página
 * que vai abrir (lib/arranque.js). Sem `topo`, fica o «A carregar…» e só se ganham os pedidos.
 */
export function comArranque(html, { pagina, pedidos = { js: [], css: [] }, topo = '', imagem = null, dados = null }) {
  let novo = html;
  // A imagem do topo vai à frente de todo o código: o HTTP/2 entrega pela ordem dos pedidos, e atrás de 300 KB de JavaScript chegava 2 s depois.
  // O mesmo para a letra dos títulos nas páginas em que o topo é só texto: o título aparece logo como fica, em vez de mudar de letra depois.
  const antes = [
    ...(topo && imagem ? [pedidoDaImagem(imagem)] : []),
    ...(topo ? pedidos.letras || [] : []).map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${f}">`),
  ];
  if (antes.length) novo = trocar(novo, /<script type="module"/g, `${antes.join('\n\t\t')}\n\t\t<script type="module"`, 'o código do arranque');
  const ligacoes = [
    ...pedidos.css.map((f) => `<link rel="stylesheet" crossorigin href="${f}">`),
    ...pedidos.js.map((f) => `<link rel="modulepreload" crossorigin fetchpriority="low" href="${f}">`),
  ];
  // Com o topo desenhado, o que falta para a pessoa ver a página é o CSS e a imagem: o código, mesmo o comum, espera a vez dele.
  if (topo) novo = novo.replace(/<link rel="modulepreload" crossorigin href=/g, '<link rel="modulepreload" crossorigin fetchpriority="low" href=');
  if (ligacoes.length) novo = trocar(novo, /<\/head>/g, `${ligacoes.map((l) => `\t${l}\n\t`).join('')}</head>`, '</head>');
  if (topo) novo = trocar(novo, RAIZ, `<div id="root" data-topo="${pagina}">${topo.replace(/[\r\n]+/g, ' ')}</div>${dados ? blocoDeDados(dados) : ''}`, 'o #root');
  return novo;
}

/**
 * As configurações públicas no index.html: as cores da marca no `<html>` e o resto num bloco de dados (lib/arranque.js). Sem isto, a
 * primeira visita desenhava-se com as cores de omissão e mudava-as um segundo depois.
 */
export function comDefinicoes(html, definicoes, variaveis) {
  const estilo = Object.entries(variaveis).map(([nome, valor]) => `${nome}:${String(valor).replace(/[;{}<>"&]/g, '')}`).join(';');
  const comTema = trocar(html, /<html lang="pt">/g, `<html lang="pt" style="${estilo}">`, '<html>');
  return trocar(comTema, /<\/head>/g, `\t${blocoDeDados(definicoes, 'definicoes-do-site')}\n\t</head>`, '</head>');
}

/** O desenho de um ícone do site (app/web/src/icones/desenhos/<Nome>.js, gerado): o traço, sem a sombra. */
export function desenhoDoIcone(codigo, nome) {
  const m = codigo.match(new RegExp(`icone\\('${nome}', '([^']+)'`));
  if (!m) throw new Error(`ícone ${nome} sem desenho`);
  return m[1];
}

/** `/` passa a ser o ficheiro do Início com o topo desenhado; o index.html fica neutro para as páginas sem ficheiro próprio. */
export function comInicio(redirects) {
  const ultima = /^\/\*\s+\/index\.html\s+200\s*$/m;
  if (!ultima.test(redirects)) throw new Error('_redirects sem a regra «/* /index.html 200»');
  return redirects.replace(ultima, (linha) => `# O Início com o topo já desenhado (scripts/seo-catalogo.mjs).\n/    /inicio   200\n${linha}`);
}
