import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { EyeOff, History, Loader2, NotebookPen } from '@/icones';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { FILTROS_HISTORICO, agruparPorDia, anotarEncomenda, filtrarHistorico, historicoDaEncomenda, porVer, tipoHistorico } from '@/lib/encomendaPagina';

const PONTO = {
  primary: 'bg-primary',
  ok: 'bg-emerald-500',
  danger: 'bg-destructive',
  warn: 'bg-amber-500',
  accent: 'bg-sky-500',
  neutral: 'bg-muted-foreground/40',
};
const QUEM = { equipa: 'equipa', cliente: 'cliente', sistema: 'automático', agendador: 'automático', login: 'automático', sql: 'base de dados' };

/**
 * A linha do tempo da encomenda (public.encomenda_historico): quem fez o quê, quando e porquê, os avisos que a equipa
 * viu e os que ninguém viu, os pagamentos, os pedidos de ajuda, as transferências e o KanGest. `versao` muda quando a
 * página faz alguma coisa, para a linha do tempo se ler outra vez.
 */
export default function HistoricoEncomenda({ orderId, versao = 0, podeAnotar = false, onErro, onLinhas }) {
  const [linhas, setLinhas] = useState(null);
  const [falhou, setFalhou] = useState('');
  const [filtro, setFiltro] = useState('tudo');
  const [nota, setNota] = useState('');
  const [aGravar, setAGravar] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const lidas = await historicoDaEncomenda(orderId);
      setLinhas(lidas);
      onLinhas?.(lidas);
      setFalhou('');
    } catch (e) {
      setFalhou(e.message || 'Não foi possível ler o histórico.');
      setLinhas([]);
    }
  }, [orderId, onLinhas]);
  useEffect(() => { carregar(); }, [carregar, versao]);

  const grupos = useMemo(() => agruparPorDia(filtrarHistorico(linhas || [], filtro)), [linhas, filtro]);
  const semVer = useMemo(() => porVer(linhas || []), [linhas]);

  async function anotar(e) {
    e.preventDefault();
    if (!nota.trim()) return;
    setAGravar(true);
    try {
      await anotarEncomenda(orderId, nota);
      setNota('');
      await carregar();
    } catch (err) {
      onErro?.(err.message);
    } finally {
      setAGravar(false);
    }
  }

  return (
    <section aria-labelledby="historico-titulo" className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="historico-titulo" className="flex items-center gap-2 text-sm font-semibold">
          <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> Histórico
        </h2>
        <div className="flex gap-1" role="group" aria-label="Filtrar o histórico">
          {FILTROS_HISTORICO.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={cn('rounded-full border px-2.5 py-1 text-xs transition-colors',
                filtro === f.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:text-foreground')}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
      </header>

      {semVer.length > 0 && (
        <p className="flex items-start gap-2 border-b bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-300">
          <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span><strong>Avisados e ainda sem ver:</strong> {semVer.join(', ')}.</span>
        </p>
      )}

      {podeAnotar && (
        <form onSubmit={anotar} className="space-y-2 border-b px-4 py-3">
          <Textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Anotar no histórico: o que o cliente disse, porque se decidiu assim…"
            rows={2}
            maxLength={600}
            aria-label="Nota para o histórico da encomenda"
            className="min-h-0 resize-none text-sm"
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="outline" disabled={!nota.trim() || aGravar}>
              {aGravar ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />}
              Anotar
            </Button>
          </div>
        </form>
      )}

      <div className="max-h-[38rem] overflow-y-auto px-4 py-3" aria-live="polite">
        {linhas === null && <p className="py-6 text-center text-sm text-muted-foreground">A ler o histórico…</p>}
        {falhou && <p className="py-3 text-sm text-destructive">{falhou}</p>}
        {linhas !== null && !falhou && grupos.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">Nada a mostrar com este filtro.</p>
        )}
        {grupos.map((g) => (
          <div key={g.dia} className="mb-3 last:mb-0">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g.rotulo}</p>
            <ol className="relative space-y-3 border-l pl-4">
              {g.linhas.map((l, i) => {
                const t = tipoHistorico(l.tipo);
                return (
                  <li key={`${l.at}-${i}`} className="relative">
                    <span className={cn('absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-card', PONTO[t.tom] || PONTO.neutral)} aria-hidden="true" />
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                      <time dateTime={l.at} className="tabular-nums">{new Date(l.at).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' })}</time>
                      <span className="rounded bg-muted px-1.5 py-px text-[10px] font-medium text-foreground/80">{t.rotulo}</span>
                      <span>
                        <strong className="font-medium text-foreground">{l.quem}</strong>
                        {QUEM[l.quem_tipo] && QUEM[l.quem_tipo] !== l.quem?.toLowerCase() ? ` · ${QUEM[l.quem_tipo]}` : ''}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm leading-snug">{l.resumo}</p>
                    {l.motivo && <p className="mt-0.5 text-xs italic text-muted-foreground">Motivo: {l.motivo}</p>}
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
