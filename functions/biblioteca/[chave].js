// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cloudflare Pages Function: /biblioteca/:chave com o título, o autor e a capa do livro nas etiquetas de partilha, para o
// link enviado pelo WhatsApp mostrar o livro. A configuração é a mesma de functions/comunidade/p/[id].js.
import config from '../../scripts/gerado/pages-config.mjs';
import { bookShareMeta, isBookKey } from '../../scripts/partilha-biblioteca.mjs';
import { lerFuncao, servirPartilha } from '../../scripts/partilha-pages.mjs';

export function onRequestGet(context) {
  const chave = String(context.params.chave || '');
  return servirPartilha(context, config, async (origem) => {
    if (!isBookKey(chave)) return null;
    const [livro] = await lerFuncao(config, 'downloads_list', { p_key: chave });
    return livro ? bookShareMeta(livro, origem) : null;
  });
}
