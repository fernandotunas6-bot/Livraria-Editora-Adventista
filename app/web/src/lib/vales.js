// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O vale da casa no carrinho (docs/CLIENTE-DA-CASA.md). O desconto entra no preço de cada livro, em kwanzas inteiros por
// unidade, e a conta é a mesma do servidor (private.vale_nos_itens): se uma mudar sem a outra, o total mostrado deixa de bater
// com o da encomenda. Os casos de vales.casos.json correm nos dois lados.

/** Os números de que a conta precisa, por linha do carrinho: preço (Kz) e quantidade. */
export const linhasDoCarrinho = (cartItems) => (cartItems || []).map((i) => ({
  price: (i.variant.sale_price_in_cents ?? i.variant.price_in_cents) / 100, quantity: i.quantity,
}));

// Os preços vêm em cêntimos e o servidor conta em decimais exactos: aqui conta-se em cêntimos inteiros, sem erros de vírgula.
const cent = (v) => Math.round(Number(v) * 100);

/** O desconto por unidade de cada linha, pela ordem delas. */
export function valePorUnidade(linhas, valor) {
  const precos = linhas.map((l) => cent(l.price));
  const qtd = linhas.map((l) => l.quantity);
  const tecto = precos.map((p) => Math.max(Math.floor(p / 100) - 1, 0));
  const total = precos.reduce((s, p, i) => s + p * qtd[i], 0);
  const maximo = tecto.reduce((s, t, i) => s + t * qtd[i], 0);
  const pedido = Math.min(Math.floor(Math.max(Number(valor) || 0, 0)), maximo);
  const un = linhas.map(() => 0);
  if (pedido <= 0 || total <= 0) return un;
  let resto = pedido;
  for (let i = 0; i < un.length; i++) {
    un[i] = Math.min(Math.floor((pedido * precos[i]) / total), tecto[i]);
    resto -= un[i] * qtd[i];
  }
  while (resto > 0) {
    let e = -1;
    for (let i = 0; i < un.length; i++) {
      if (un[i] >= tecto[i]) continue;
      if (e < 0) { e = i; continue; }
      // primeiro a linha onde o resto dá certo, depois a de menos unidades, depois a mais cara
      const a = [resto % qtd[i] === 0 ? 1 : 0, -qtd[i], precos[i]];
      const b = [resto % qtd[e] === 0 ? 1 : 0, -qtd[e], precos[e]];
      const d = a.findIndex((v, k) => v !== b[k]);
      if (d >= 0 && a[d] > b[d]) e = i;
    }
    if (e < 0) break;
    const mais = Math.min(Math.ceil(resto / qtd[e]), tecto[e] - un[e]);
    un[e] += mais;
    resto -= mais * qtd[e];
  }
  return un;
}

/** O desconto total, em Kz. */
export const descontoDoVale = (linhas, valor) => valePorUnidade(linhas, valor).reduce((s, v, i) => s + v * linhas[i].quantity, 0);

/** Os vales que servem nesta compra (o subtotal chega ao mínimo), do que desconta mais para o que desconta menos. */
export function valesQueServem(vales, linhas, agora = Date.now()) {
  const subtotal = linhas.reduce((s, l) => s + cent(l.price) * l.quantity, 0);
  return (vales || []).filter((v) => new Date(v.valido_ate).getTime() > agora && subtotal >= cent(v.minimo || 0) && descontoDoVale(linhas, v.valor) > 0)
    .sort((a, b) => descontoDoVale(linhas, b.valor) - descontoDoVale(linhas, a.valor) || new Date(a.valido_ate) - new Date(b.valido_ate));
}

/** O que um vale descontou numa encomenda gravada, em Kz: o desconto está em cada linha (`vale`, por unidade). */
export const valeDaEncomenda = (items) => (Array.isArray(items) ? items : [])
  .reduce((s, i) => s + (Number(i.vale) || 0) * (Number(i.quantity) || 1), 0);
