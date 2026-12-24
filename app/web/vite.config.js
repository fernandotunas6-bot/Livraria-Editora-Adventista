// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { supabaseCspPlugin } from '../../scripts/csp-supabase.mjs';
import { appVersionPlugin } from '../../scripts/app-version.mjs';

/** Aviso de direitos de autor no topo de cada ficheiro JavaScript da compilação (depois da minificação). */
const AVISO =
  '/*! Livraria Editora Adventista — © 2026 Valentino Canguele (926 445 277 · valentinocanguele@gmail.com). Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor. */';
function avisoDireitos() {
  return {
    name: 'livraria-aviso-direitos',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const f of Object.values(bundle)) if (f.type === 'chunk') f.code = `${AVISO}\n${f.code}`;
    },
  };
}

const aqui = (f) => path.resolve(__dirname, 'src', f);

const INDICE_DOS_ICONES = aqui('icones/index.js');
const PEDE_ICONES = /import\s*\{([^}]*)\}\s*from\s*["']@\/icones["']/g;

/**
 * Tudo o que estes ficheiros importam logo (sem contar os `import()`), para dentro. O índice dos ícones traz os duzentos e tal:
 * contam-se só os que cada ficheiro pede pelo nome, que são os que ficam depois de o Rollup tirar o que não se usa.
 */
function fecho(ids, getModuleInfo) {
  const vistos = new Set();
  const fila = [...ids];
  while (fila.length) {
    const id = fila.pop();
    if (vistos.has(id)) continue;
    vistos.add(id);
    if (id === INDICE_DOS_ICONES) continue;
    const info = getModuleInfo(id);
    fila.push(...(info?.importedIds || []));
    for (const [, nomes] of (info?.code || '').matchAll(PEDE_ICONES)) {
      for (const nome of nomes.split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) fila.push(aqui(`icones/desenhos/${nome}.js`));
    }
  }
  return vistos;
}

/**
 * Os blocos partilhados pela loja: o que TODAS as páginas da lista `de` usam. O Rollup dava um ficheiro a cada ícone usado por
 * várias páginas: uma página pedia 70 a 125 ficheiros, quase todos com menos de 1 KB, e num telemóvel cada pedido custa mais do
 * que o que traz (medido a 22/12, docs/DESEMPENHO-BASELINE.md).
 *
 * `e`: as outras páginas que também os podem trazer. O que mais alguma página usar fica de fora do bloco: um campo de texto
 * dentro do bloco das conversas obrigava a loja a carregar as conversas. Desses, os ícones juntam-se
 * num bloco só deles, `<nome>-icones`: quem precisar de um traz os outros, que somados pesam poucos KB (`soIcones`: só esse).
 * Só levam o que o arranque (main.jsx) ainda não trouxe. A ordem conta: um ficheiro vai para o primeiro bloco que o quiser.
 */
const COMUNIDADE = ['CommunityPage', 'CommunityPostPage', 'ReaderProfilePage', 'LivroPage', 'LerPage', 'LeituraPage', 'ProductDetailPage'];
const BLOCOS = [
  { nome: 'loja', de: ['HomePage', 'ShopPage', 'CategoryPage', 'ProductDetailPage', 'CommunityPage', 'BibliotecaPage', 'FAQPage'] },
  { nome: 'catalogo', de: ['HomePage', 'ShopPage', 'CategoryPage'] },
  { nome: 'biblioteca', de: ['BibliotecaPage', 'LivroPage'], e: COMUNIDADE },
  { nome: 'conversa', de: ['CommunityPage', 'CommunityPostPage', 'LivroPage', 'ProductDetailPage'], e: COMUNIDADE },
  { nome: 'ficha', de: ['ProductDetailPage'], soIcones: true },
  { nome: 'montra', de: ['ShopPage'], soIcones: true },
];
const eIcone = (id) => id.includes('/src/icones/desenhos/');
function blocosDaLoja() {
  let blocos;
  return (id, getModuleInfo) => {
    if (!blocos) {
      const arranque = fecho([aqui('main.jsx')], getModuleInfo);
      const paginas = new Map(readdirSync(aqui('pages')).filter((f) => /^\w+\.jsx$/.test(f))
        .map((f) => [f.slice(0, -4), fecho([aqui(`pages/${f}`)], getModuleInfo)]));
      blocos = new Map();
      for (const { nome, de, e, soIcones } of BLOCOS) {
        const [primeira, ...outras] = de.map((p) => paginas.get(p));
        const alheias = e || soIcones ? [...paginas].filter(([p]) => !de.includes(p) && !e?.includes(p)).map(([, usa]) => usa) : [];
        for (const m of primeira) {
          if (arranque.has(m) || blocos.has(m) || !outras.every((o) => o.has(m))) continue;
          const deOutras = alheias.some((a) => a.has(m));
          if (!deOutras && !soIcones) blocos.set(m, nome);
          else if (deOutras && eIcone(m)) blocos.set(m, `${nome}-icones`);
        }
      }
    }
    return blocos.get(id);
  };
}
const daLoja = blocosDaLoja();

const SERIE = 'b';

export default defineConfig(({ mode }) => ({
  // O CSP do `_headers` passa a aceitar só o projecto Supabase da loja (ver o script). A versão
  // de cada build vai para o código e para /version.json: é como a app aberta sabe que há uma
  // versão nova (scripts/app-version.mjs).
  plugins: [react(), supabaseCspPlugin(loadEnv(mode, __dirname, 'VITE_').VITE_SUPABASE_URL), appVersionPlugin(), avisoDireitos()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: true,
  },
  // O do leitor de PDF, que se compila à parte.
  worker: { rollupOptions: { output: { entryFileNames: `assets/[name]-[hash].${SERIE}.js` } } },
  build: {
    outDir: '../../dist/app/web',
    emptyOutDir: true,
    chunkSizeWarningLimit: 700,
    // O pós-build (scripts/seo-catalogo.mjs) lê aqui o que cada página pede, e apaga-o antes de publicar.
    manifest: true,
    rollupOptions: {
      output: {
        // A série no fim do nome. Um ficheiro que não mudou mantém o nome de uma versão para a outra, e com ele o que os servidores da
        // Cloudflare guardaram, por um ano: a 2026-12-24 alguns tinham guardado a página inicial no lugar do código. Mudar a série dá
        // nomes novos a tudo, e é o remédio quando não se pode limpar a cache lá (Caching → Configuration → Purge Everything).
        entryFileNames: `assets/[name]-[hash].${SERIE}.js`,
        chunkFileNames: `assets/[name]-[hash].${SERIE}.js`,
        assetFileNames: `assets/[name]-[hash].${SERIE}[extname]`,
        // Blocos fixos só para o que TODAS as páginas usam — o React com o router e o Supabase.
        // Ficam com o mesmo nome entre deploys e o browser reaproveita-os. O Framer Motion saiu
        // daqui: os componentes usam `m` e o motor das animações chega depois, por import
        // dinâmico (LazyMotion, lib/motionFeatures.js); um bloco fixo voltava a pô-lo no início.
        //
        // Tudo o resto fica com o Rollup, que põe cada pacote junto do código que o usa: os
        // gráficos e as suas dependências (lodash, react-smooth, decimal.js…) no painel, o
        // Firebase no seu bloco, carregado a pedido. Um `return 'vendor-core'` para os
        // restantes pacotes metia tudo isso na página inicial: ~80 KB das dependências do
        // Recharts iam para todas as visitas, porque a regra geral as apanhava antes de o
        // Rollup as juntar ao bloco dos gráficos.
        //
        // As expressões são exactas de propósito: `id.includes('/react')` apanhava também o
        // `react-smooth` (dos gráficos) e arrastava-o para o bloco do React.
        //
        // Os de BLOCOS são o contrário: os bocadinhos que várias páginas pediam um a um.
        // `onlyExplicitManualChunks`: sem isto, o Rollup punha nesses blocos também as dependências deles que são do arranque.
        onlyExplicitManualChunks: true,
        manualChunks(id, { getModuleInfo }) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/.test(id)) return 'vendor-react';
          if (/[\\/]node_modules[\\/]@supabase[\\/]/.test(id)) return 'vendor-supabase';
          return daLoja(id, getModuleInfo);
        },
      },
    },
  },
}));
