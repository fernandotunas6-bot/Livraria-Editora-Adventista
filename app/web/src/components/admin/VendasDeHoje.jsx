// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowRight, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePainelGestao } from '@/components/gestao/usePainelGestao';
import { fmtKz, vendasDoInicio } from '@/lib/painelGestao';
import { cn } from '@/lib/utils';

/** «ao vivo» (o tempo real), «de 30 em 30 s» (sem ele) ou «sem ligação». */
function EstadoAoVivo({ estado }) {
  if (estado === 'ao-vivo') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-normal text-emerald-700 dark:text-emerald-400" data-estado="ao-vivo">
        <span className="h-2 w-2 rounded-full bg-emerald-500 motion-safe:animate-pulse" aria-hidden="true" />
        ao vivo
      </span>
    );
  }
  if (estado === 'sem-ligacao') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground" data-estado="sem-ligacao">
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> sem ligação
      </span>
    );
  }
  return <span className="text-xs font-normal text-muted-foreground" data-estado="a-actualizar">actualiza de 30 em 30 s</span>;
}

/**
 * «Vendas de hoje» no Início do painel: as vendas ao balcão das lojas (o KanGest) e as da loja online, como no Painel
 * de Gestão e com os mesmos números (public.painel_gestao, que só mostra a um gerente a sua loja).
 *
 * Antes, o Início só contava as encomendas do site. Uma venda ao balcão chegava à base em segundos, mas só se via
 * no Painel de Gestão e nos documentos do balcão (o dono, a 30/11: «uma venda não vai directamente no painel do
 * site»). Cada venda nova manda o sinal «vendas», e o cartão volta a pedir os números (usePainelGestao).
 */
export default function VendasDeHoje({ onNavigate }) {
  const { dados, erro, estado } = usePainelGestao();
  const v = useMemo(() => vendasDoInicio(dados), [dados]);

  // a venda que acabou de chegar acende 2,5 s (não na primeira leitura, nem quando os números só se refazem)
  const [destaque, setDestaque] = useState('');
  const anterior = useRef(null);
  const relogio = useRef(null);
  useEffect(() => {
    if (!v) return;
    const topo = v.ultimas[0]?.chave || '';
    if (anterior.current !== null && topo && topo !== anterior.current) {
      setDestaque(topo);
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setDestaque(''), 2500);
    }
    anterior.current = topo;
  }, [v]);
  useEffect(() => () => clearTimeout(relogio.current), []);

  const ambito = !v ? '' : v.veTudo
    ? 'Todas as lojas e a loja online'
    : v.lojas.length === 1 ? v.lojas[0].nome : 'As suas lojas';

  return (
    <section className="rounded-xl border border-border bg-card shadow-xs" aria-labelledby="inicio-vendas-hoje" data-vendas-hoje="">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-3">
        <h2 id="inicio-vendas-hoje" className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-sm font-semibold tracking-normal text-foreground">
          <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
          Vendas de hoje
          <EstadoAoVivo estado={estado} />
        </h2>
        <Button variant="ghost" size="sm" className="h-8 text-primary" onClick={() => onNavigate?.('painel-gestao')}>
          Painel de Gestão <ArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      {!v ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground" role={erro ? 'alert' : undefined}>
          {erro ? 'Não foi possível ler as vendas. Tente outra vez daqui a pouco.' : 'A carregar as vendas…'}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-px bg-border lg:grid-cols-5">
            <div className="min-w-0 bg-card p-4 lg:col-span-2">
              <p className="text-xs text-muted-foreground">{ambito}</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-foreground" data-total-hoje="">{fmtKz(v.hoje)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {v.vendas} venda{v.vendas === 1 ? '' : 's'}
                {v.comparacao && (
                  <>
                    {' · '}
                    <span className={cn('font-medium', v.comparacao.sobe ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400')}>
                      {v.comparacao.texto}
                    </span>
                    {' face ao mesmo dia da semana passada'}
                  </>
                )}
              </p>
              {v.lojas.length > 1 && (
                <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                  {v.lojas.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                      <span className={cn('min-w-0 truncate', l.hoje > 0 ? 'text-foreground' : 'text-muted-foreground')}>{l.nome}</span>
                      <span className={cn('shrink-0 tabular-nums', l.hoje > 0 ? 'font-semibold text-foreground' : 'text-muted-foreground')}>{fmtKz(l.hoje)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                Este mês: <strong className="font-semibold text-foreground tabular-nums">{fmtKz(v.mes)}</strong>
                {' · '}{v.mesVendas} venda{v.mesVendas === 1 ? '' : 's'}
              </p>
            </div>

            <div className="min-w-0 bg-card p-4 lg:col-span-3">
              <h3 className="font-sans text-xs font-medium tracking-normal text-muted-foreground">Últimas vendas</h3>
              {v.ultimas.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Ainda sem vendas hoje.</p>
              ) : (
                <ul className="mt-2 space-y-0.5" data-ultimas-vendas="">
                  {v.ultimas.map((u) => {
                    const negativa = u.total < 0;
                    return (
                      <li
                        key={u.chave}
                        data-nova={u.chave === destaque ? '' : undefined}
                        // a hora, a loja com o documento e os livros por baixo, e o valor: cabe também no telemóvel
                        className={cn(
                          'grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-md px-2 py-1.5 text-sm motion-safe:transition-colors motion-safe:duration-700',
                          u.chave === destaque && 'bg-emerald-500/10',
                          u.anulado && 'opacity-60',
                        )}
                      >
                        <span className="font-mono text-xs text-muted-foreground">
                          {u.deOntem ? <span className="block text-[10px] leading-none">ontem</span> : null}
                          {u.hora}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-foreground">{u.loja}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            <span className={cn(u.anulado && 'line-through')}>{u.numero}</span>
                            {u.artigo && <> · {u.artigo}{u.mais > 0 ? ` +${u.mais}` : ''}</>}
                            {u.anulado && ' · anulada'}
                          </span>
                        </span>
                        <span className={cn('font-semibold tabular-nums', negativa ? 'text-red-700 dark:text-red-400' : 'text-foreground')}>
                          {negativa ? '−' : ''}{fmtKz(Math.abs(u.total))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <p className="max-w-none border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            As vendas ao balcão chegam do KanGest de cada loja uns segundos depois de emitidas. As da loja online entram
            quando o pagamento é confirmado.
          </p>
        </>
      )}
    </section>
  );
}
