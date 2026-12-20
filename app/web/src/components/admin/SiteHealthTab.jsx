// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Activity, Bug, Monitor, RefreshCw, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';
import {
  METRICS, MOMENTOS, TIPOS, conselho, errorWhere, formatMetric, pageName, partesDaCausa, rating, vitalsTable,
} from '@/lib/siteHealth';
import SaudeEcossistema from '@/components/admin/SaudeEcossistema';
import { AreaCarregando } from '@/components/ui/carregando';

const RATING_STYLE = {
  good: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  needs: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  poor: 'bg-red-50 text-red-800 ring-red-600/20',
};
const RATING_LABEL = { good: 'bom', needs: 'a melhorar', poor: 'mau' };

const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' });
};

// A função ainda não existe: a migração saude_do_site não foi aplicada.
const missingFunction = (e) => e?.code === 'PGRST202' || /could not find the function/i.test(e?.message || '');

function MetricCell({ name, metric, selected, onSelect }) {
  if (!metric) return <td className="px-3 py-2 text-center text-muted-foreground">—</td>;
  const r = rating(name, metric.p75);
  return (
    <td className="px-3 py-2 text-center">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`${formatMetric(name, metric.p75)}: ver o que pesa`}
        className={`rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'ring-2 ring-primary' : ''}`}
      >
        <span
          className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${RATING_STYLE[r] || ''}`}
          title={`p75 ${formatMetric(name, metric.p75)} · mediana ${formatMetric(name, metric.median)} · ${metric.samples} medições · carregue para ver o que pesa`}
        >
          {formatMetric(name, metric.p75)}
          <span className="sr-only"> ({RATING_LABEL[r]}; mediana {formatMetric(name, metric.median)}; {metric.samples} medições)</span>
        </span>
      </button>
    </td>
  );
}

const CORES_DAS_PARTES = ['bg-sky-500', 'bg-amber-500', 'bg-violet-500', 'bg-rose-500', 'bg-emerald-500'];

/**
 * O que pesa numa métrica de uma página: as medições juntas pelo elemento (public.site_health_causas), com as partes
 * do tempo numa barra e o conselho para a parte maior. As medições de antes de 29/11 não trazem a causa.
 */
function CausasDaMetrica({ days, device, page, name, onClose }) {
  const [linhas, setLinhas] = useState(null);
  const [aviso, setAviso] = useState('');
  const metrica = METRICS.find((m) => m.name === name);

  useEffect(() => {
    let vivo = true;
    setLinhas(null);
    setAviso('');
    supabase.rpc('site_health_causas', { p_days: days, p_page: page, p_device: device, p_name: name }).then(({ data, error }) => {
      if (!vivo) return;
      if (error) {
        setAviso(missingFunction(error)
          ? 'A causa de cada métrica ainda não está nesta base de dados: falta aplicar a migração 20261129090000_saude_com_a_causa.'
          : error.message || 'Não foi possível ver o que pesa.');
        setLinhas([]);
        return;
      }
      setLinhas(data || []);
    });
    return () => { vivo = false; };
  }, [days, device, page, name]);

  return (
    <section aria-labelledby="saude-causas" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h4 id="saude-causas" className="text-sm font-semibold">
          O que pesa: {metrica?.label || name} em {pageName(page)}, {device === 'mobile' ? 'no telemóvel' : 'no computador'}
        </h4>
        <Button variant="ghost" size="sm" className="h-8" onClick={onClose} aria-label="Fechar o que pesa">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {aviso && <p className="text-sm text-muted-foreground">{aviso}</p>}
      {linhas === null ? (
        <AreaCarregando texto="A juntar as medições…" />
      ) : !linhas.length ? (
        !aviso && <p className="text-sm text-muted-foreground">Sem medições desta métrica neste período.</p>
      ) : (
        <ol className="space-y-3">
          {linhas.map((l) => {
            const partes = partesDaCausa(name, l.partes);
            const total = partes.reduce((s, p) => s + p.ms, 0);
            const dica = conselho(name, l.partes);
            const extra = [
              l.pagina && l.pagina !== page ? `na página ${pageName(l.pagina)}${pageName(l.pagina) !== l.pagina ? ` (${l.pagina})` : ''}` : '',
              TIPOS[l.tipo], MOMENTOS[l.momento],
            ].filter(Boolean).join(' · ');
            return (
              <li key={l.alvo || '-'} className="space-y-1.5 rounded-lg border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 flex-1 break-all font-mono text-xs">
                    {l.alvo || <span className="font-sans italic text-muted-foreground">sem elemento (medições de antes de 29/11)</span>}
                  </p>
                  <p className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    p75 <strong className="text-foreground">{formatMetric(name, Number(l.p75))}</strong> · {l.amostras} {Number(l.amostras) === 1 ? 'medição' : 'medições'}
                  </p>
                </div>
                {extra && <p className="text-xs text-muted-foreground">{extra}</p>}
                {total > 0 && (
                  <>
                    <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                      {partes.map((p, i) => (
                        <div key={p.chave} className={CORES_DAS_PARTES[i % CORES_DAS_PARTES.length]} style={{ width: `${(p.ms / total) * 100}%` }} />
                      ))}
                    </div>
                    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Partes do tempo (medianas)">
                      {partes.map((p, i) => (
                        <li key={p.chave} className="flex items-center gap-1.5">
                          <span className={`inline-block h-2 w-2 rounded-full ${CORES_DAS_PARTES[i % CORES_DAS_PARTES.length]}`} aria-hidden="true" />
                          {p.nome}: <span className="tabular-nums">{formatMetric(name, p.ms)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {dica && (total > 0 || (name === 'CLS' && l.alvo)) && <p className="text-xs">{dica}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/**
 * Painel → Sistema → Saúde do site (quem gere as configurações).
 *
 * As Core Web Vitals medidas nos aparelhos de quem visita (p75 por página, telemóvel e computador
 * à parte) e os erros de JavaScript agrupados pela mensagem. Os números chegam pelo
 * lib/telemetry.js e guardam-se 30 dias (migração 20261111090000_saude_do_site).
 */
export default function SiteHealthTab() {
  const [days, setDays] = useState(7);
  const [device, setDevice] = useState('mobile');
  const [vitals, setVitals] = useState([]);
  const [errors, setErrors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [causa, setCausa] = useState(null);
  const daysId = useId();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [v, e] = await Promise.all([
        supabase.rpc('site_health_vitals', { p_days: days }),
        supabase.rpc('site_health_errors', { p_days: days }),
      ]);
      const failed = v.error || e.error;
      if (failed) throw failed;
      setVitals(v.data || []);
      setErrors(e.data || []);
      setMissing(false);
    } catch (err) {
      if (missingFunction(err)) setMissing(true);
      else setError(err.message || 'Não foi possível carregar a saúde do site.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setCausa(null); }, [device, days]);

  const table = useMemo(() => vitalsTable(vitals, device), [vitals, device]);
  const hasOther = useMemo(() => vitals.some((r) => r.device !== device), [vitals, device]);

  return (
    <div className="space-y-6">
      <SaudeEcossistema />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
          <p className="flex items-start gap-2">
            <Activity className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Medido nos telemóveis e computadores de quem visita a loja. Cada número é o <strong>p75</strong>: três em cada
              quatro visitas foram tão rápidas ou mais. Verde está bem, âmbar precisa de melhorar, vermelho está mal (os
              limites da Google). Passe o rato por cima para ver a mediana e quantas medições há, e carregue num número para
              ver o que pesa: o elemento e onde vai o tempo.
            </span>
          </p>
          <p className="mt-1 pl-6">Sem dados pessoais; guarda-se 30 dias.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label htmlFor={daysId} className="text-xs font-medium text-muted-foreground">Período</label>
            <select
              id={daysId}
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value={1}>Últimas 24 horas</option>
              <option value={7}>Últimos 7 dias</option>
              <option value={30}>Últimos 30 dias</option>
            </select>
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="h-9">
            <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Actualizar
          </Button>
        </div>
      </div>

      {missing && (
        <p className="rounded-xl border bg-muted/40 p-4 text-sm">
          A saúde do site ainda não está activa nesta base de dados: falta aplicar a migração
          <code className="mx-1">20261111090000_saude_do_site</code>.
        </p>
      )}
      {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>}

      {loading && !vitals.length && !errors.length ? (
        <AreaCarregando texto="A medir a saúde do site…" />
      ) : !missing && !error && (
        <>
          <section aria-labelledby="saude-velocidade" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="saude-velocidade" className="text-base font-semibold">Velocidade por página</h3>
              <div className="flex overflow-hidden rounded-lg border" role="group" aria-label="Aparelho">
                {[['mobile', 'Telemóvel', Smartphone], ['desktop', 'Computador', Monitor]].map(([value, label, Icon]) => (
                  <Button
                    key={value}
                    variant={device === value ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-9 rounded-none"
                    aria-pressed={device === value}
                    onClick={() => setDevice(value)}
                  >
                    <Icon className="mr-1.5 h-4 w-4" aria-hidden="true" /> {label}
                  </Button>
                ))}
              </div>
            </div>
            {table.length === 0 ? (
              <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
                {hasOther
                  ? `Ainda não há medições ${device === 'mobile' ? 'no telemóvel' : 'no computador'} neste período.`
                  : 'Ainda não há medições neste período. Chegam à medida que as pessoas visitam a loja.'}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[640px] text-sm">
                  <caption className="sr-only">p75 de cada métrica por página, {device === 'mobile' ? 'no telemóvel' : 'no computador'}</caption>
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium">Página</th>
                      {METRICS.map((m) => (
                        <th key={m.name} scope="col" className="px-3 py-2 text-center font-medium" title={m.hint}>{m.label}</th>
                      ))}
                      <th scope="col" className="px-3 py-2 text-right font-medium">Visitas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.map((row) => (
                      <tr key={row.page} className={`border-t ${row.page === '*' ? 'bg-muted/20 font-medium' : ''}`}>
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          {pageName(row.page)}
                          {row.page !== '*' && pageName(row.page) !== row.page && (
                            <span className="ml-1.5 text-xs font-normal text-muted-foreground">{row.page}</span>
                          )}
                        </th>
                        {METRICS.map((m) => (
                          <MetricCell
                            key={m.name}
                            name={m.name}
                            metric={row.metrics[m.name]}
                            selected={causa?.page === row.page && causa?.name === m.name}
                            onSelect={() => setCausa((c) => (c?.page === row.page && c?.name === m.name ? null : { page: row.page, name: m.name }))}
                          />
                        ))}
                        <td className="px-3 py-2 text-right tabular-nums">{row.visits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {causa && (
              <CausasDaMetrica days={days} device={device} page={causa.page} name={causa.name} onClose={() => setCausa(null)} />
            )}
          </section>

          <section aria-labelledby="saude-erros" className="space-y-3">
            <h3 id="saude-erros" className="flex items-center gap-2 text-base font-semibold">
              <Bug className="h-4 w-4 text-primary" aria-hidden="true" /> Erros no navegador
            </h3>
            {errors.length === 0 ? (
              <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">Nenhum erro neste período.</p>
            ) : (
              <ul className="space-y-2">
                {errors.map((e) => {
                  const where = errorWhere(e.sample);
                  return (
                    <li key={e.message} className="rounded-xl border bg-card p-3">
                      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                        <p className="min-w-0 flex-1 wrap-break-word font-mono text-sm">{e.message}</p>
                        <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">
                          {e.occurrences} {Number(e.occurrences) === 1 ? 'vez' : 'vezes'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Última vez {when(e.last_seen)}
                        {e.last_version ? ` · versão ${e.last_version}` : ''}
                        {e.devices?.length ? ` · ${e.devices.map((d) => (d === 'desktop' ? 'computador' : 'telemóvel')).join(' e ')}` : ''}
                        {e.pages?.length ? ` · ${e.pages.map(pageName).join(', ')}` : ''}
                      </p>
                      {(where || e.sample?.stack) && (
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer font-medium text-primary">Detalhe técnico</summary>
                          {where && <p className="mt-1 font-mono">{where}</p>}
                          {e.sample?.stack && (
                            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-2 font-mono">{e.sample.stack}</pre>
                          )}
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
