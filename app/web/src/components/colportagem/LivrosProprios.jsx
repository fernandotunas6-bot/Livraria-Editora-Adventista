// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from '@/icones';
import { carregarLivrosProprios } from '@/lib/livrosProprios';
import { cn } from '@/lib/utils';

const kz = (v) => `${Math.round(Number(v || 0)).toLocaleString('pt-AO')} Kz`;
const contar = (v) => `${Number(v || 0)} ${Number(v) === 1 ? 'livro' : 'livros'}`;
const data = (t) => (t ? new Date(t).toLocaleDateString('pt-AO') : '');

/** Um número, dentro do cartão dos quatro. */
export function Numero({ rotulo, valor, dica, ...rest }) {
  return (
    <div className="bg-card p-3" {...rest}>
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-0.5 text-base font-bold leading-tight tabular-nums">{valor}</p>
      {dica && <p className="mt-0.5 text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}

/** Os números e a lista dos livros próprios (os comprados à livraria com desconto). */
export function ResumoDosProprios({ dados, mostrarCompras = true }) {
  const t = dados?.totais || {};
  const livros = dados?.livros || [];
  const compras = dados?.compras || [];
  const aMais = livros.filter((l) => Number(l.a_mais) > 0);
  if (!livros.length && !compras.length) {
    return (
      <p className="rounded-2xl border border-dashed p-4 text-sm text-muted-foreground" data-sem-proprios>
        Ainda não comprou livros à livraria. Quando comprar com desconto (uma guia de compra), aparecem aqui: os que tem em mão,
        os que vendeu e o que ganhou.
      </p>
    );
  }
  return (
    <div className="space-y-3" data-livros-proprios>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
        <Numero rotulo="Em mão" valor={contar(t.em_mao)} dica={kz(t.valor_em_mao)} data-proprios="em-mao" />
        <Numero rotulo="Comprados" valor={contar(t.comprados)} dica={`${t.compras || 0} ${t.compras === 1 ? 'compra' : 'compras'} · ${kz(t.gasto)}`} data-proprios="comprados" />
        <Numero rotulo="Vendidos" valor={contar(t.vendidos)} dica={`${kz(t.vendido_valor)}${t.por_validar ? ` · ${t.por_validar} por validar` : ''}`} data-proprios="vendidos" />
        <Numero rotulo="Ganho estimado" valor={kz(t.ganho)} dica="vendido menos o que pagou" data-proprios="ganho" />
      </div>
      {aMais.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="note">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Vendeu mais do que comprou à livraria em {aMais.map((l) => `«${l.title}» (+${l.a_mais})`).join(', ')}. Se os comprou noutro sítio está certo; senão, corrija o relatório.
        </p>
      )}
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {livros.map((l) => (
          <li key={l.book_id} className="px-4 py-3" data-livro-proprio={l.book_id}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-semibold">{l.title}</p>
              <p className={cn('shrink-0 text-sm font-bold tabular-nums', Number(l.em_mao) === 0 && 'text-muted-foreground')}>
                {l.em_mao} <span className="text-xs font-normal text-muted-foreground">em mão</span>
              </p>
            </div>
            <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
              {l.book_code && <span>{l.book_code}</span>}
              <span>Comprados {l.comprados}</span>
              <span>Vendidos {l.vendidos}</span>
              {Number(l.por_validar) > 0 && <span>Por validar {l.por_validar}</span>}
              {l.custo_medio != null && <span>Custou {kz(l.custo_medio)} · vende a {kz(l.unit_price)}</span>}
            </p>
          </li>
        ))}
      </ul>
      {mostrarCompras && compras.length > 0 && (
        <details className="rounded-xl border bg-card px-4 py-2">
          <summary className="cursor-pointer py-1 text-sm font-semibold">As compras ({compras.length})</summary>
          <ul className="divide-y text-sm">
            {compras.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{c.number}</span>
                  <span className="block text-xs text-muted-foreground">{data(c.created)}{c.store ? ` · ${c.store}` : ''} · {contar(c.qtd)}</span>
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {kz(c.amount)}
                  {Number(c.discount_value) > 0 && <span className="block text-[11px] text-emerald-700 dark:text-emerald-300">desconto {kz(c.discount_value)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/**
 * Os livros próprios de um colportor (sem `colporteurId`: os da conta). `recarregar` muda quando os dados à volta
 * mudam (uma guia nova, um relatório validado), para os números acompanharem.
 */
export default function LivrosProprios({ colporteurId = null, dados: inicial = null, recarregar = null, titulo = '', className }) {
  const [dados, setDados] = useState(inicial);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (inicial) { setDados(inicial); return undefined; }
    let vivo = true;
    carregarLivrosProprios(colporteurId)
      .then((d) => { if (vivo) { setDados(d); setErro(''); } })
      .catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [colporteurId, inicial, recarregar]);
  return (
    <section className={cn('space-y-2', className)} aria-label={titulo || 'Livros próprios'}>
      {titulo && <h3 className="text-sm font-bold">{titulo}</h3>}
      {erro ? <p className="rounded-xl border px-4 py-3 text-sm text-muted-foreground">{erro}</p>
        : !dados ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="A carregar os livros próprios" /></div>
          : <ResumoDosProprios dados={dados} />}
    </section>
  );
}
