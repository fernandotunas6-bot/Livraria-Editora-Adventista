// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cloudflare Pages Function: /comunidade/p/:id com as etiquetas de partilha da publicação
// (título, texto, capa do livro), para o WhatsApp e as redes mostrarem a pré-visualização.
//
// A configuração (endereço do Supabase, chave pública e cabeçalhos de segurança) é gerada
// pelo scripts/seo-catalogo.mjs no pós-build e não vai para o git.
import config from '../../../scripts/gerado/pages-config.mjs';
import { isPostId, postShareMeta } from '../../../scripts/partilha-comunidade.mjs';
import { lerFuncao, servirPartilha } from '../../../scripts/partilha-pages.mjs';

export function onRequestGet(context) {
  const id = String(context.params.id || '');
  return servirPartilha(context, config, async (origem) => {
    if (!isPostId(id)) return null;
    const post = (await lerFuncao(config, 'community_thread', { p_id: id })).find((r) => r && !r.parent_id && r.id === id);
    return post ? postShareMeta(post, origem) : null;
  }, 'CommunityPostPage');
}
