// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Loader2, RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { usePerguntaActual } from '@/hooks/usePerguntaActual';
import { useAuth } from '@/hooks/useAuth';
import { downloadCsv } from '@/lib/churchRegistryApi';
import { usePapel } from '@/hooks/usePapel';
import { LEDGER_KINDS } from '@/lib/colporteurReports';
import {
  ENTREGA_ESTADOS, GUIA_TIPOS, PERIODOS, kzTexto, levantamentoPapel, linhasDoExcel, loadLevantamentos, periodo, periodoTexto,
  saldoTexto, livros,
} from '@/lib/colporteurLevantamentos';
import { accountTopic, subscribeSignal } from '@/lib/realtimeSignals';
import { carregarLivrosProprios } from '@/lib/livrosProprios';
import { Numero, ResumoDosProprios } from './LivrosProprios';
import { cn } from '@/lib/utils';

const dataCurta = (v) => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short', timeZone: 'Africa/Luanda' }) : String(v || '');
};

/** Os botões dos períodos. */
export function PeriodoChips({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Período" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {PERIODOS.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          onClick={() => onChange(p.id)}
          className={cn('shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
            value === p.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground')}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

function Seccao({ titulo, contagem, children, vazio }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <h3 className="flex items-center justify-between border-b px-4 py-3 text-sm font-bold">
        {titulo}
        {contagem > 0 && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">{contagem}</span>}
      </h3>
      {contagem > 0 ? children : <p className="px-4 py-6 text-center text-sm text-muted-foreground">{vazio}</p>}
    </section>
  );
}

/**
 * O relatório de levantamentos de um colportor: os livros que levantou, vendeu, devolveu e tem em mão, as guias, o
 * dinheiro entregue e as encomendas levantadas na loja. Sem `colporteurId`, é o do colportor da conta (a sua área);
 * actualiza-se sozinho quando chega um aviso (uma guia nova, um relatório validado).
 */
export default function Levantamentos({ colporteurId = null, titulo = 'Levantamentos', className }) {
  const { user } = useAuth() || {};
  const [periodoId, setPeriodoId] = useState('mes');
  const [dados, setDados] = useState(null);
  // Os livros próprios (comprados à livraria): de sempre, não do período. Sem a migração, a secção não aparece.
  const [proprios, setProprios] = useState(null);
  const [erro, setErro] = useState('');
  const [aCarregar, setACarregar] = useState(true);

  const perguntar = usePerguntaActual(`${colporteurId}|${periodoId}`);
  const carregar = useCallback(async () => {
    const vale = perguntar();
    setACarregar(true);
    setErro('');
    try {
      const p = periodo(periodoId);
      const [l, pr] = await Promise.all([
        loadLevantamentos({ colporteurId, desde: p.desde, ate: p.ate }),
        carregarLivrosProprios(colporteurId).catch(() => null),
      ]);
      if (!vale()) return;
      setDados(l);
      setProprios(pr);
    } catch (e) {
      if (vale()) setErro(e.message);
    } finally {
      if (vale()) setACarregar(false);
    }
  }, [colporteurId, periodoId, perguntar]);

  useEffect(() => { carregar(); }, [carregar]);
  // na área do colportor, uma guia nova (o aviso chega pelo canal da conta) actualiza os números na hora
  useEffect(() => {
    if (colporteurId || !user?.id) return undefined;
    return subscribeSignal(accountTopic(user.id), 'avisos', () => carregar());
  }, [colporteurId, user?.id, carregar]);

  const t = dados?.totais || {};
  const d = dados?.dinheiro || {};
  const { abrir, aAbrir } = usePapel();
  const exportar = () => {
    const { cab, linhas } = linhasDoExcel(dados);
    downloadCsv(`levantamentos-${dados?.colportor?.code || 'colportor'}`, cab, linhas);
  };

  return (
    <div className={cn('space-y-4', className)} data-levantamentos>
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight">{titulo}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {dados?.colportor ? `${dados.colportor.code} · ${dados.colportor.name}${dados.colportor.store ? ` · ${dados.colportor.store}` : ''} · ` : ''}
              {periodoTexto(dados?.periodo || periodo(periodoId))}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={carregar} disabled={aCarregar} aria-label="Actualizar">
              <RefreshCw className={cn('h-4 w-4', aCarregar && 'animate-spin')} aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={!dados || aAbrir} onClick={() => abrir(levantamentoPapel(dados))}>
              <FileText className="h-4 w-4" aria-hidden="true" />PDF
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={!dados} onClick={exportar}>
              <Download className="h-4 w-4" aria-hidden="true" />Excel
            </Button>
          </div>
        </div>
        <div className="mt-3"><PeriodoChips value={periodoId} onChange={setPeriodoId} /></div>
      </div>

      {erro && <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive" role="alert">{erro}</p>}
      {aCarregar && !dados && (
        <div className="flex justify-center py-10" role="status" aria-label="A carregar os levantamentos"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" /></div>
      )}

      {dados && (
        <>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
            <Numero rotulo="Levantados" valor={livros(t.levantados)} dica={kzTexto(d.levantado_valor)} data-kpi="levantados" />
            <Numero rotulo="Vendidos" valor={livros(t.vendidos)} dica="nos relatórios validados" data-kpi="vendidos" />
            <Numero rotulo="Devolvidos" valor={livros(t.devolvidos)} dica={kzTexto(d.devolvido_valor)} data-kpi="devolvidos" />
            <Numero rotulo="Em mão agora" valor={livros(t.em_mao)} dica={kzTexto(t.valor_em_mao)} data-kpi="em-mao" />
            <Numero rotulo="Dinheiro entregue" valor={kzTexto(d.entregue)} dica={d.pago_ao_colportor ? `Pago ao colportor: ${kzTexto(d.pago_ao_colportor)}` : 'à livraria, no período'} data-kpi="entregue" />
            <Numero rotulo="Comissões" valor={kzTexto(d.comissoes)} dica={d.portes ? `Portes: ${kzTexto(d.portes)}` : 'no período'} data-kpi="comissoes" />
            <Numero rotulo="Saldo" valor={kzTexto(Math.abs(Number(d.saldo_fim || 0)))} dica={Number(d.saldo_fim) > 0 ? 'Deve à Livraria' : Number(d.saldo_fim) < 0 ? 'A Livraria deve' : 'Contas certas'} data-kpi="saldo" />
            <Numero rotulo="Encomendas do site" valor={t.encomendas || 0} dica="levantadas na loja" data-kpi="encomendas" />
          </div>

          <Seccao titulo="Livros" contagem={dados.livros.length} vazio="Sem livros neste período.">
            <ul className="divide-y">
              {dados.livros.map((b) => (
                <li key={b.book_id} className="px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-sm font-semibold">{b.title}</p>
                    <p className="shrink-0 text-sm font-bold tabular-nums">{b.em_mao} <span className="text-xs font-normal text-muted-foreground">em mão</span></p>
                  </div>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                    {b.book_code && <span>{b.book_code}</span>}
                    <span>Levantados {b.levantados}</span><span>Vendidos {b.vendidos}</span><span>Devolvidos {b.devolvidos}</span>
                    {b.comprados > 0 && <span>Comprados {b.comprados}</span>}
                    <span>{kzTexto(b.valor_em_mao)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </Seccao>

          {proprios && (
            <section className="overflow-hidden rounded-2xl border bg-card" data-levantamentos-proprios>
              <h3 className="flex items-center justify-between border-b px-4 py-3 text-sm font-bold">
                Livros próprios
                <span className="text-[11px] font-normal text-muted-foreground">comprados à livraria · desde o início</span>
              </h3>
              <div className="p-3"><ResumoDosProprios dados={proprios} /></div>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Seccao titulo="Guias" contagem={dados.guias.length} vazio="Sem guias neste período.">
              <ul className="divide-y">
                {dados.guias.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{g.number} <span className="font-normal text-muted-foreground">· {GUIA_TIPOS[g.kind] || g.kind}</span></p>
                      <p className="text-xs text-muted-foreground">{dataCurta(g.created)}{g.store ? ` · ${g.store}` : ''} · {livros(g.qtd)}</p>
                    </div>
                    <p className={cn('shrink-0 text-sm font-bold tabular-nums', Number(g.amount) < 0 && 'text-emerald-700 dark:text-emerald-300')}>{kzTexto(g.amount)}</p>
                  </li>
                ))}
              </ul>
            </Seccao>
            <Seccao titulo="Dinheiro" contagem={d.movimentos?.length || 0} vazio="Sem movimentos na conta neste período.">
              <ul className="divide-y">
                {(d.movimentos || []).map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{LEDGER_KINDS[m.kind] || m.kind}</p>
                      <p className="truncate text-xs text-muted-foreground">{[dataCurta(m.entry_date), m.description, m.reference].filter(Boolean).join(' · ')}</p>
                    </div>
                    <p className={cn('shrink-0 text-sm font-bold tabular-nums', Number(m.amount) < 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-foreground')}>
                      {Number(m.amount) < 0 ? '−' : '+'}{kzTexto(Math.abs(Number(m.amount)))}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
                Saldo no início: {kzTexto(d.saldo_inicio)} · no fim: <span className="font-semibold text-foreground">{saldoTexto(d.saldo_fim)}</span>
              </p>
            </Seccao>
          </div>

          <Seccao titulo="Encomendas do site levantadas na loja" contagem={dados.encomendas.length} vazio="Sem encomendas levantadas neste período.">
            <ul className="divide-y">
              {dados.encomendas.map((e) => (
                <li key={e.delivery_id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{e.order_number}</p>
                    <p className="text-xs text-muted-foreground">Levantada {dataCurta(e.picked_up_at)}{e.store ? ` · ${e.store}` : ''} · {ENTREGA_ESTADOS[e.status] || e.status}</p>
                  </div>
                  <p className="shrink-0 text-sm font-bold tabular-nums">{kzTexto(e.fee)}</p>
                </li>
              ))}
            </ul>
          </Seccao>
        </>
      )}
    </div>
  );
}
