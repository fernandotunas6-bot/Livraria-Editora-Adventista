// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing } from '@/icones';
import { getProductsByIds } from '@/api/EcommerceApi';
import { BotaoDoAviso } from '@/components/AviseMeQuandoChegar.jsx';
import { useAvisosPedidos } from '@/hooks/useAvisoDeReposicao';
import { capaGerada } from '@/lib/capaGerada';

/** Os esgotados de que a pessoa pediu aviso, na conta, ao pé da lista de desejos. Sem nenhum, não ocupa lugar. */
export default function AEsperaDeChegar() {
  const ids = useAvisosPedidos();
  const [livros, setLivros] = useState([]);
  const chave = (ids || []).join();
  useEffect(() => {
    if (!chave) { setLivros([]); return undefined; }
    let vivo = true;
    getProductsByIds(chave.split(',')).then((l) => { if (vivo) setLivros(l); }).catch(() => {});
    return () => { vivo = false; };
  }, [chave]);

  if (!livros.length) return null;
  return (
    <section className="mb-6 rounded-xl border bg-card p-6" aria-labelledby="a-espera-de-chegar">
      <h3 id="a-espera-de-chegar" className="flex items-center gap-2 text-lg font-bold">
        <BellRing className="h-5 w-5 text-primary" aria-hidden="true" /> À espera de chegar ({livros.length})
      </h3>
      <p className="mb-2 mt-1 text-sm text-muted-foreground">Avisamos nesta conta quando voltarem a estar à venda.</p>
      <ul className="divide-y divide-border">
        {livros.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-3">
            <img src={l.image || capaGerada(l)} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-md bg-muted object-cover" />
            <Link to={`/product/${l.id}`} className="min-w-0 flex-1 text-sm font-medium hover:text-primary">
              <span className="line-clamp-2">{l.title}</span>
            </Link>
            <BotaoDoAviso bookId={l.id} title={l.title} className="h-10 shrink-0 sm:h-8" />
          </li>
        ))}
      </ul>
    </section>
  );
}
