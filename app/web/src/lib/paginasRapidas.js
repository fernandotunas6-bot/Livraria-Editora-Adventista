// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A página (o ficheiro em src/pages) de cada endereço público. Serve dois lados, que têm de dizer o mesmo:
//   - o pós-build (scripts/seo-catalogo.mjs) junta ao HTML de cada endereço o pedido do código da sua página, para o
//     navegador o trazer logo, em paralelo, em vez de só o descobrir depois de correr o arranque;
//   - o arranque (main.jsx) espera por esse código antes de montar, e o que o HTML já desenhou não dá lugar a um «A carregar».
// O painel, a conta e as páginas com sessão não estão aqui: abrem como sempre.
const ROTAS = [
  [/^\/$/, 'HomePage'],
  [/^\/shop$/, 'ShopPage'],
  [/^\/shop\/[^/]+$/, 'CategoryPage'],
  [/^\/product\/[^/]+$/, 'ProductDetailPage'],
  [/^\/colecoes(\/[^/]+)?$/, 'CollectionsPage'],
  [/^\/biblioteca$/, 'BibliotecaPage'],
  [/^\/biblioteca\/[^/]+$/, 'LivroPage'],
  [/^\/comunidade$/, 'CommunityPage'],
  [/^\/comunidade\/p\/[^/]+$/, 'CommunityPostPage'],
  [/^\/lojas$/, 'StoresPage'],
  [/^\/about$/, 'AboutPage'],
  [/^\/contact$/, 'ContactPage'],
  [/^\/faq$/, 'FAQPage'],
  [/^\/shipping-returns$/, 'ShippingReturnsPage'],
  [/^\/privacidade$/, 'PrivacyPage'],
  [/^\/termos$/, 'TermsPage'],
  [/^\/leitura$/, 'LeituraPage'],
  [/^\/cliente-da-casa$/, 'ClienteDaCasaPage'],
  [/^\/app$/, 'AppDownloadPage'],
];

/** O nome da página de um endereço, ou null se não for uma destas. */
export function paginaDoEndereco(caminho) {
  const limpo = String(caminho || '/').replace(/\/+$/, '') || '/';
  return ROTAS.find(([rota]) => rota.test(limpo))?.[1] || null;
}

const COM_PUBLICIDADE = new Set(['HomePage', 'ShopPage', 'CategoryPage']);
/** As páginas com um espaço de publicidade no primeiro ecrã (components/anuncios/EspacoAnuncioLazy.jsx). */
export const temPublicidadeNoTopo = (pagina) => COM_PUBLICIDADE.has(pagina);
