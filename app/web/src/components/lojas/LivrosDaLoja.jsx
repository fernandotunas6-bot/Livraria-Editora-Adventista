// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from '@/icones';
import { Input } from '@/components/ui/input';
import { getProducts } from '@/api/EcommerceApi';
import { capaGerada } from '@/lib/capaGerada';
import { displayPrice } from '@/lib/productSort';
import { buildProductSearchHaystack, matchesTokenizedSearch } from '@/lib/searchUtils';
import { cidadeDaLoja } from '@/lib/stores';
import { livrosDaLoja, quantidadesDosProdutos, textoDaQuantidade } from '@/lib/storeStock';
import { cn } from '@/lib/utils';

const QUANTOS = 12;

/**
 * Os livros que uma loja diz ter (o «temos» do painel → Disponibilidade nas lojas), com a pesquisa: para quem vai à loja
 * saber antes se o livro lá está. Quando a loja sabe quantos tem, aparece o número, e um livro com 0 sai da lista. Uma loja
 * que ainda não marcou nenhum não mostra nada: «por marcar» não é «não temos».
 */
export default function LivrosDaLoja({ loja, className }) {
  const [livros, setLivros] = useState(null);
  const [texto, setTexto] = useState('');
  const [quantos, setQuantos] = useState(() => new Map());
  const procura = useDeferredValue(texto.trim());
  const id = loja?.id;

  useEffect(() => {
    let vivo = true;
    setLivros(null);
    setTexto('');
    Promise.all([livrosDaLoja(id), getProducts().catch(() => ({ products: [] }))]).then(([ids, { products }]) => {
      if (!vivo) return;
      const tem = new Set(ids);
      setLivros(products.filter((p) => tem.has(String(p.id))));
    });
    return () => { vivo = false; };
  }, [id]);

  const encontrados = useMemo(
    () => (livros || []).filter((p) => !procura || matchesTokenizedSearch(buildProductSearchHaystack(p), procura)),
    [livros, procura],
  );
  const primeiros = useMemo(() => encontrados.slice(0, QUANTOS), [encontrados]);
  const chave = primeiros.map((p) => p.id).join(',');
  useEffect(() => {
    if (!chave) return undefined;
    let vivo = true;
    quantidadesDosProdutos(chave.split(',')).then((lista) => {
      if (vivo) setQuantos(new Map(lista.filter((d) => d.store_id === id).map((d) => [String(d.book_id), d])));
    });
    return () => { vivo = false; };
  }, [chave, id]);

  if (!livros?.length) return null;
  const visiveis = primeiros.filter((p) => quantos.get(String(p.id))?.quantidade !== 0);
  return (
    <section className={className} aria-labelledby={`livros-${id}`} data-livros-da-loja={id}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id={`livros-${id}`} className="text-lg font-semibold">Livros nesta loja</h2>
          <p className="text-xs text-muted-foreground" role="status">
            {procura ? `${encontrados.length} de ${livros.length}` : `${livros.length} confirmados pela loja de ${cidadeDaLoja(loja) || loja.name}`}
          </p>
        </div>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Procurar nesta loja</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="O livro está lá?" className="bg-background pl-9" enterKeyHint="search" />
        </label>
      </div>
      {visiveis.length > 0 ? (
        <ul className="-mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-1 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 xl:grid-cols-6">
          {visiveis.map((p) => {
            const n = textoDaQuantidade(quantos.get(String(p.id)));
            return (
              <li key={p.id} className="w-24 shrink-0 sm:w-auto">
                <Link to={`/product/${p.id}`} className="group block">
                  <img src={p.image || capaGerada(p)} alt="" loading="lazy" decoding="async" className="aspect-2/3 w-full rounded-md bg-muted object-cover shadow-xs" />
                  <span className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug group-hover:text-primary">{p.title}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{[displayPrice(p).price, n && `${n} na loja`].filter(Boolean).join(' · ')}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          Esta loja não marcou nenhum livro com «{procura}».{' '}
          <Link to={`/shop?search=${encodeURIComponent(procura)}`} className="font-medium text-primary hover:underline">Procurar em todo o catálogo</Link>
        </p>
      )}
      {encontrados.length > QUANTOS && (
        <Link to={procura ? `/shop?search=${encodeURIComponent(procura)}` : '/shop'} className={cn('mt-4 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline sm:min-h-0')}>
          Ver o catálogo todo <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
