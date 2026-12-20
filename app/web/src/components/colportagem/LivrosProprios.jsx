// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookMarked, Loader2, ShoppingBag, TrendingUp, Wallet } from 'lucide-react';
import { carregarLivrosProprios } from '@/lib/livrosProprios';
import { cn } from '@/lib/utils';

const kz = (v) => `${Math.round(Number(v || 0)).toLocaleString('pt-AO')} Kz`;
const data = (t) => (t ? new Date(t).toLocaleDateString('pt-AO') : '');

function Numero({ icone: Icone, rotulo, valor, dica, tom = 'base', ...rest }) {
  const tons = {
    base: 'bg-sky-50 text-editorial-petroleo dark:bg-sky-950/40 dark:text-sky-300',
    ouro: 'bg-editorial-tela text-editorial-ouro-texto dark:bg-amber-950/40 dark:text-amber-200',
    verde: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  };
  return (
    <div className="rounded-2xl border bg-card p-3 shadow-sm" {...rest}>
      <div className="flex items-center gap-2">
        <span className={cn('flex h-7 w-7 items-center justify-center rounded-lg', tons[tom])}><Icone className="h-4 w-4" aria-hidden="true" /></span>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</span>
      </div>
      <p className="mt-1.5 text-lg font-bold leading-tight tabular-nums">{valor}</p>
      {dica && <p className="text-xs text-muted-foreground">{dica}</p>}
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
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Numero icone={BookMarked} rotulo="Em mão" valor={`${t.em_mao || 0} livros`} dica={kz(t.valor_em_mao)} tom="ouro" data-proprios="em-mao" />
        <Numero icone={ShoppingBag} rotulo="Comprados" valor={`${t.comprados || 0} livros`} dica={`${t.compras || 0} compras · ${kz(t.gasto)}`} data-proprios="comprados" />
        <Numero icone={Wallet} rotulo="Vendidos" valor={`${t.vendidos || 0} livros`} dica={`${kz(t.vendido_valor)}${t.por_validar ? ` · ${t.por_validar} por validar` : ''}`} tom="verde" data-proprios="vendidos" />
        <Numero icone={TrendingUp} rotulo="Ganho estimado" valor={kz(t.ganho)} dica="vendido menos o que pagou" tom="verde" data-proprios="ganho" />
      </div>
      {aMais.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200" role="note">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Vendeu mais do que comprou à livraria em {aMais.map((l) => `«${l.title}» (+${l.a_mais})`).join(', ')}. Se os comprou noutro sítio está certo; senão, corrija o relatório.
        </p>
      )}
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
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
        <details className="rounded-2xl border bg-card px-4 py-2 shadow-sm">
          <summary className="cursor-pointer py-1 text-sm font-semibold">As compras ({compras.length})</summary>
          <ul className="divide-y text-sm">
            {compras.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{c.number}</span>
                  <span className="block text-xs text-muted-foreground">{data(c.created)}{c.store ? ` · ${c.store}` : ''} · {c.qtd} livros</span>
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
