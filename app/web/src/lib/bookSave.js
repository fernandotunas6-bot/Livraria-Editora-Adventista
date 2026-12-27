// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { sanitizeImageUrlForSave } from '@/lib/imageUrl';
import { fromLocalInput } from '@/lib/pricing';
import { sanitizeYoutubeUrl } from '@/lib/youtube';

/** Prepara payload de livro para a API compatível — evita blob: e URLs inválidas. */
export function sanitizeBookPayload(data) {
  const out = { ...data };

  out.cover = sanitizeImageUrlForSave(out.cover);
  out.author_photo = sanitizeImageUrlForSave(out.author_photo);

  if (out.collection_id === '_none' || out.collection_id === '') {
    out.collection_id = '';
  }

  if (Array.isArray(out.benefit_bullets)) {
    out.benefit_bullets = out.benefit_bullets.filter(Boolean);
  } else {
    out.benefit_bullets = [];
  }

  if (Array.isArray(out.sample_pages)) {
    out.sample_pages = out.sample_pages
      .map((p) => (typeof p === 'string' ? sanitizeImageUrlForSave(p) : sanitizeImageUrlForSave(p?.url || '')))
      .filter(Boolean);
  } else {
    out.sample_pages = [];
  }

  if (Array.isArray(out.versions)) {
    out.versions = out.versions.map((v) => ({
      ...v,
      price: v.price === '' || v.price == null ? null : Number(v.price),
      stock: v.stock === '' || v.stock == null ? null : Number(v.stock),
    }));
  } else {
    out.versions = [];
  }

  out.price = Number(out.price) || 0;
  out.stock = Number(out.stock) || 0;
  out.pages = Number(out.pages) || 0;
  out.year = Number(out.year) || new Date().getFullYear();
  out.featured = !!out.featured;
  out.active = out.active !== false;
  // Promoção: sem preço promocional, as datas não servem para nada.
  out.sale_price = out.sale_price === '' || out.sale_price == null ? null : Number(out.sale_price);
  if (!(out.sale_price > 0)) out.sale_price = null;
  out.sale_starts_at = out.sale_price ? fromLocalInput(out.sale_starts_at) : null;
  out.sale_ends_at = out.sale_price ? fromLocalInput(out.sale_ends_at) : null;
  out.preview_enabled = !!out.preview_enabled;
  // Vídeo: grava-se a forma canónica do endereço do YouTube, sem os parâmetros de campanha
  // que vêm no "copiar link". Um endereço que não seja do YouTube fica vazio — mais vale
  // nenhum vídeo do que um endereço que a ficha não consegue mostrar e ninguém percebe porquê.
  //
  // Sem vídeo, o campo **não vai** no pedido, em vez de ir vazio. A coluna `video_url` nasce
  // numa migração, e o site e a base de dados são publicados em passos separados: se o site
  // chegar primeiro, um pedido com uma coluna que ainda não existe é recusado pelo PostgREST
  // inteiro — e a equipa ficava sem conseguir gravar livro nenhum por causa de um campo que
  // nem usou. Assim, só quem põe um vídeo depende da migração. Para apagar um vídeo já
  // gravado, quem chama envia `video_url: ''` de propósito (ver `AdminPage`).
  const video = sanitizeYoutubeUrl(out.video_url);
  if (video) out.video_url = video;
  else delete out.video_url;

  // Link de pagamento Multicaixa Express só deste livro (migração 20261227120000_livro_pago_por_link_proprio):
  // como o vídeo, vazio não vai no pedido — só quem põe um link depende da migração. Para tirar um link
  // gravado, quem chama envia `pagamento_link: ''` de propósito (ver `AdminPage`).
  const pagamentoLink = String(out.pagamento_link ?? '').trim();
  if (pagamentoLink) out.pagamento_link = pagamentoLink;
  else delete out.pagamento_link;

  if (!out.description) out.description = '';
  if (!out.author_bio) out.author_bio = '';

  return out;
}
