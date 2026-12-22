// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import { caminhoDoLeitor } from '@/lib/biblioteca';

/** Os livros começados e por acabar, do mais recente: um toque volta à página em que se ia. */
export default function ContinuarALer({ estante, max = 3 }) {
  const meio = (estante || []).filter((r) => r.page > 1 && !r.finished_at).slice(0, max);
  if (!meio.length) return null;
  return (
    <section aria-labelledby="continuar">
      <h2 id="continuar" className="text-xl font-semibold text-editorial-tinta">Continuar a ler</h2>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {meio.map(({ livro, page, total }) => {
          const p = total ? Math.min(100, Math.round((page / total) * 100)) : 0;
          return (
            <li key={livro.id} className="min-w-0">
              <Link to={caminhoDoLeitor(livro)} className="group flex items-center gap-4 rounded-xl border border-editorial-filete bg-editorial-papel p-3 hover:border-editorial-ouro/60">
                <CapaTipografica livro={livro} mini={!livro.cover} className="w-11 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 block text-sm font-semibold text-editorial-tinta group-hover:text-editorial-petroleo">{livro.title}</span>
                  <span className="mt-0.5 block text-xs text-editorial-tinta-suave">Página {page}{total ? ` de ${total}` : ''}</span>
                  <span className="mt-2 block h-1 overflow-hidden rounded-full bg-editorial-filete" aria-hidden="true"><span className="block h-full rounded-full bg-editorial-petroleo" style={{ width: `${p}%` }} /></span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
