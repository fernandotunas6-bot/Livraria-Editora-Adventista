// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { relatedProducts } from '@/lib/discovery';
import { payablePriceInCents } from '@/lib/productSort';

const livroDe = (idDaVariante) => String(idDaVariante || '').replace(/-(default|v\d+)$/, '');

/**
 * O que propor no carrinho: os parecidos com o último produto que lá entrou, e depois com os outros, sem repetir o que já
 * lá está. Só o que se junta com um toque: em stock e sem tamanhos ou edições por escolher.
 *
 * `falta` é o que falta para os portes grátis, em cêntimos. Entre os parecidos, o mais barato que lá chega passa para a
 * frente (e só ele: três livros caros não são uma sugestão, são uma conta).
 */
export function sugestoesDoCarrinho(itens = [], catalogo = [], { falta = 0, max = 3 } = {}) {
  if (!itens.length || !catalogo.length) return [];
  const noCarrinho = new Set(itens.map((i) => livroDe(i.variant?.id)));
  const porId = new Map(catalogo.map((p) => [String(p.id), p]));
  const vistos = new Set();
  const candidatos = [];
  for (const item of [...itens].reverse()) {
    const base = porId.get(livroDe(item.variant?.id));
    for (const p of relatedProducts(base, catalogo, { limit: 24 })) {
      if (vistos.has(p.id) || noCarrinho.has(String(p.id)) || p.variants?.length !== 1 || p.variants[0].digital) continue;
      vistos.add(p.id);
      candidatos.push(p);
    }
  }
  const chega = (p) => falta > 0 && payablePriceInCents(p) >= falta;
  const melhor = candidatos.filter(chega).sort((a, b) => payablePriceInCents(a) - payablePriceInCents(b))[0];
  const ordem = melhor ? [melhor, ...candidatos.filter((p) => p !== melhor)] : candidatos;
  return ordem.slice(0, max).map((produto) => ({ produto, portesGratis: chega(produto) }));
}
