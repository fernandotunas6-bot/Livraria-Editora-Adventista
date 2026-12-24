// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Encher o carrinho a partir de uma lista: «Comprar de novo», a compra contínua (/repor?livros=…) e o carrinho guardado na conta.
import { getProduct } from '@/api/EcommerceApi';

const ID = /^[a-z0-9_-]{3,60}$/i;
const quantidade = (v) => Math.min(Math.max(Math.floor(Number(v) || 1), 1), 99);
export const idDaVariante = (livro, variante) => (Number.isInteger(variante) && variante >= 0 ? `${livro}-v${variante}` : `${livro}-default`);

/** `?livros=<livro>:<quantidade>[:<variante>],…` em linhas do carrinho; o que não tiver a forma certa fica de fora. */
export function linhasDoEndereco(search) {
  return String(new URLSearchParams(search || '').get('livros') || '').split(',').slice(0, 30).flatMap((p) => {
    const [livro, qtd, variante] = p.split(':');
    if (!ID.test(livro || '')) return [];
    return [{ bookId: livro, variantId: idDaVariante(livro, /^\d{1,2}$/.test(variante || '') ? Number(variante) : null), quantity: quantidade(qtd), title: '' }];
  });
}

/** O carrinho como se guarda na conta: só ids e quantidades. As edições digitais ficam de fora: compram-se uma vez. */
export const paraGuardar = (cartItems) => (cartItems || []).filter((i) => i.variant?.digital !== true).map((i) => {
  const m = /^(.+?)-(?:default|v(\d+))$/.exec(String(i.variant?.id || ''));
  return m && { livro: m[1], ...(m[2] ? { variante: Number(m[2]) } : {}), qtd: quantidade(i.quantity) };
}).filter(Boolean).slice(0, 60);

export const linhasGuardadas = (itens) => (Array.isArray(itens) ? itens : []).filter((i) => ID.test(i?.livro || '')).map((i) => ({
  bookId: i.livro, variantId: idDaVariante(i.livro, Number.isInteger(i.variante) ? i.variante : null), quantity: quantidade(i.qtd), title: '',
}));

/**
 * Junta as linhas ao carrinho com o preço e o stock de agora. Devolve os títulos: `juntos`, `faltam` (esgotados ou fora de
 * venda) e `escolher` (passaram a ter tamanho ou edição).
 */
export async function juntarAoCarrinho(linhas, addToCart) {
  const r = { juntos: [], faltam: [], escolher: [] };
  for (const linha of linhas) {
    let titulo = linha.title;
    try {
      const product = await getProduct(linha.bookId);
      titulo = product.title || titulo;
      const variant = (product.variants || []).find((v) => v.id === linha.variantId)
        || (linha.variantId.endsWith('-default') ? product.variants?.[0] : null);
      const available = Number(variant?.inventory_quantity ?? 0);
      if (!variant || available <= 0 || product.purchasable === false) { r.faltam.push(titulo || 'um livro'); continue; }
      await addToCart(product, variant, Math.min(linha.quantity, available), available, { silent: true });
      r.juntos.push(titulo || 'um livro');
    } catch (err) {
      if (/escolha|escolher|na página do produto/i.test(String(err?.message))) r.escolher.push(titulo || 'um livro');
      else r.faltam.push(titulo || 'um livro');
    }
  }
  return r;
}

export const avisoDaReposicao = ({ faltam, escolher }) => [
  faltam.length ? `Já não há: ${faltam.join(', ')}.` : '',
  escolher.length ? `Escolha o tamanho ou a edição na página de: ${escolher.join(', ')}.` : '',
].filter(Boolean).join(' ');
