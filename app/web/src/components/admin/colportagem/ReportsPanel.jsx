// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, ImageIcon, PenLine, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CodeChip } from '@/components/admin/users/userFormat';
import { downloadCsv } from '@/lib/churchRegistryApi';
import {
  confirmarPelaMissao, devolverPelaMissao, reportPhotoUrls, returnReport, saveReport, validateReport,
} from '@/lib/colporteurApi';
import { duracao, esperaPelaMissao, estadoDaMissao, missaoDoColportor, somaDasSessoes } from '@/lib/colporteurMissoes';
import { kz } from '@/lib/colporteurCommission';
import { REPORT_STATUSES, missingReports, previewCommission, recentWeeks, weekLabel } from '@/lib/colporteurReports';
import ReportForm, { EMPTY_REPORT, reportPayload, reportToForm } from '@/components/colportagem/ReportForm';
import { DataTable, FormField, NativeSelect, Pill, Toolbar } from '@/components/admin/igreja/registryUi';

/**
 * Relatórios semanais: validar ou devolver, ver quem falta, lançar por um colportor. A equipa de uma missão
 * (`soMissao`) vê os dos seus colportores e confirma-os ou devolve-os; a livraria valida (migração
 * colportagem_missoes_horas_e_fotos).
 */
export default function ReportsPanel({ data, ops, books, run, soMissao = false, idx = null, equipaDasMissoes = [] }) {
  const weeks = useMemo(() => recentWeeks(12), []);
  const [week, setWeek] = useState('');
  const [status, setStatus] = useState('enviado');
  const [open, setOpen] = useState(null);
  const [reason, setReason] = useState('');
  const [entry, setEntry] = useState(null);
  const [nota, setNota] = useState('');
  const [fotos, setFotos] = useState({ id: null, urls: [] });
  const regra = data.settings?.missao_confirma_antes !== false;
  const missaoDe = (colporteurId) => (idx ? missaoDoColportor(byIdRef.current.get(colporteurId), idx) : '');
  const byId = useMemo(() => new Map(data.colporteurs.map((c) => [c.id, c])), [data.colporteurs]);
  const byIdRef = React.useRef(byId);
  byIdRef.current = byId;
  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const inHandOf = (id) => ops.overview.find((o) => o.colporteur_id === id)?.in_hand || [];

  const rows = ops.reports
    .filter((r) => (!week || r.week_start === week) && (status === 'all' || r.status === status))
    .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)));
  // As duas últimas semanas já fechadas (a corrente ainda não acabou).
  const missing = missingReports({ colporteurs: data.colporteurs, reports: ops.reports, weeks: weeks.slice(1, 3) });
  const preview = (r) => {
    if (r.status === 'validado') return { value: Number(r.sales_value), commission: Number(r.commission_value) };
    const c = byId.get(r.colporteur_id);
    return previewCommission({ report: r, colporteur: c, books: bookMap, rules: data.rules, overrides: data.overrides.filter((o) => o.colporteur_id === c?.id), basePct: data.settings.base_pct });
  };

  const exportCsv = () => downloadCsv('relatorios-colportores', ['Semana', 'Código', 'Colportor', 'Horas', 'Visitas', 'Orações', 'Literatura grátis', 'Estudos bíblicos', 'Interessados', 'Baptismos', 'Vendas (Kz)', 'Comissão (Kz)', 'Estado'],
    rows.map((r) => {
      const c = byId.get(r.colporteur_id);
      const p = preview(r);
      return [r.week_start, c?.code, c?.full_name, r.hours, r.visits, r.prayers, r.free_literature, r.bible_studies, r.interests, r.baptisms, p.value, p.commission, REPORT_STATUSES[r.status]?.label];
    }));

  const current = open && ops.reports.find((r) => r.id === open);
  const cur = current && byId.get(current.colporteur_id);
  const curPreview = current && preview(current);
  const curMissao = current ? missaoDe(current.colporteur_id) : '';
  const espera = current ? esperaPelaMissao({ report: current, missaoId: curMissao, equipa: equipaDasMissoes, regra }) : false;
  // as horas que o colportor contou na aplicação nessa semana
  const contadas = current ? somaDasSessoes((ops.workSessions || []).filter((x) => x.colporteur_id === current.colporteur_id), String(current.week_start)) : null;
  // as fotografias da folha em papel (endereços temporários do balde privado)
  const caminhos = current?.fotos || [];
  const chaveFotos = current ? `${current.id}:${caminhos.join('|')}` : '';
  useEffect(() => {
    let vivo = true;
    if (!chaveFotos || !caminhos.length) return undefined;
    reportPhotoUrls(caminhos).then((urls) => { if (vivo) setFotos({ id: chaveFotos, urls }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave já diz o relatório e as fotografias
  }, [chaveFotos]);
  const fotosUrls = fotos.id === chaveFotos ? fotos.urls : [];
  return (
    <div className="space-y-6">
      {missing.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <p className="mb-1 font-semibold">Sem relatório nas duas últimas semanas fechadas</p>
          <p>{missing.map(({ colporteur: c, weeks: w }) => `${c.code} ${c.full_name} (${w.map(weekLabel).join(', ')})`).join(' · ')}</p>
        </div>
      )}
      <Toolbar>
        <NativeSelect value={week} onChange={setWeek} className="w-auto">
          <option value="">Todas as semanas</option>
          {weeks.map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
        </NativeSelect>
        <NativeSelect value={status} onChange={setStatus} className="w-auto">
          <option value="enviado">Por validar</option>
          <option value="validado">Validados</option>
          <option value="devolvido">Devolvidos</option>
          <option value="rascunho">Rascunhos</option>
          <option value="all">Todos</option>
        </NativeSelect>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
          {!soMissao && <Button size="sm" onClick={() => setEntry({ colporteurId: '', form: { ...EMPTY_REPORT, week_start: weeks[1] } })}><PenLine className="mr-1.5 h-4 w-4" />Lançar por um colportor</Button>}
        </div>
      </Toolbar>
      <DataTable count={rows.length} head={['Semana', 'Colportor', 'Horas', 'Visitas', 'Estudos', 'Vendas', ...(soMissao ? [] : ['Comissão']), 'Estado', 'Missão']}
        empty="Nenhum relatório com estes filtros.">
        {rows.map((r) => {
          const c = byId.get(r.colporteur_id);
          const p = preview(r);
          const st = REPORT_STATUSES[r.status];
          return (
            <tr key={r.id} className="cursor-pointer hover:bg-muted/40" onClick={() => { setOpen(r.id); setReason(''); setNota(''); }}>
              <td className="px-3 py-2 whitespace-nowrap">{weekLabel(r.week_start)}</td>
              <td className="px-3 py-2"><CodeChip code={c?.code} /> {c?.full_name}</td>
              <td className="px-3 py-2 tabular-nums">{Number(r.hours)}</td>
              <td className="px-3 py-2 tabular-nums">{r.visits}</td>
              <td className="px-3 py-2 tabular-nums">{r.bible_studies}</td>
              <td className="px-3 py-2 tabular-nums">{kz(p.value)}</td>
              {!soMissao && <td className="px-3 py-2 tabular-nums">{kz(p.commission)}{r.status !== 'validado' && <span className="text-xs text-muted-foreground"> prev.</span>}</td>}
              <td className="px-3 py-2"><Pill tone={st.tone}>{st.label}</Pill>{r.fotos?.length > 0 && <ImageIcon className="ml-1 inline h-3.5 w-3.5 text-muted-foreground" aria-label="com fotografia da folha" />}</td>
              <td className="px-3 py-2">{(() => {
                const m = estadoDaMissao({ report: r, missaoId: missaoDe(r.colporteur_id), equipa: soMissao ? [{ field_id: missaoDe(r.colporteur_id) }] : equipaDasMissoes });
                return m ? <Pill tone={m.tone}>{m.label.replace(' pela missão', '')}</Pill> : <span className="text-muted-foreground">—</span>;
              })()}</td>
            </tr>
          );
        })}
      </DataTable>

      <Dialog open={!!current} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">{cur?.full_name} <CodeChip code={cur?.code} /> <Pill tone={REPORT_STATUSES[current.status].tone}>{REPORT_STATUSES[current.status].label}</Pill></DialogTitle>
                <DialogDescription>Semana de {weekLabel(current.week_start)}{current.submitted_at ? ` · enviado a ${new Date(current.submitted_at).toLocaleString('pt-AO')}` : ''}</DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {[['Horas', Number(current.hours)], ['Visitas', current.visits], ['Orações', current.prayers], ['Literatura', current.free_literature], ['Estudos', current.bible_studies], ['Interessados', current.interests], ['Baptismos', current.baptisms]].map(([l, n]) => (
                  <div key={l} className="rounded-lg bg-muted/50 p-2"><p className="text-xs text-muted-foreground">{l}</p><p className="text-lg font-bold tabular-nums">{n}</p></div>
                ))}
              </div>
              <DataTable head={['Livro', 'Origem', 'Qtd', 'Valor', '%']} empty="Sem vendas.">
                {(current.sales || []).map((s, i) => {
                  const b = bookMap.get(s.book_id);
                  const price = Number(s.unit_price ?? b?.price ?? 0);
                  return (
                    <tr key={i}>
                      <td className="px-3 py-1.5">{s.title || b?.title}</td>
                      <td className="px-3 py-1.5">{s.source === 'proprio' ? 'stock próprio' : 'consignação'}</td>
                      <td className="px-3 py-1.5 tabular-nums">{s.qty}</td>
                      <td className="px-3 py-1.5 tabular-nums">{kz(price * s.qty)}</td>
                      <td className="px-3 py-1.5 tabular-nums">{s.pct != null ? `${Number(s.pct)}%` : '—'}</td>
                    </tr>
                  );
                })}
              </DataTable>
              <p className="text-sm">Vendas {kz(curPreview.value)}{!soMissao && <> · comissão {kz(curPreview.commission)}{current.status !== 'validado' && ' (prevista; a final é calculada ao validar)'}</>}</p>
              {contadas?.sessoes > 0 && (
                <p className="flex items-start gap-1.5 rounded-lg bg-muted/50 p-2 text-sm">
                  <Timer className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>Contou na aplicação {duracao(contadas.minutos)} em {contadas.sessoes} {contadas.sessoes === 1 ? 'sessão' : 'sessões'} ({contadas.dias} {contadas.dias === 1 ? 'dia' : 'dias'}): {contadas.visits} visitas, {contadas.prayers} orações, {contadas.bible_studies} estudos.</span>
                </p>
              )}
              {caminhos.length > 0 && (
                <div>
                  <p className="mb-1 text-sm font-semibold">A folha em papel</p>
                  <div className="flex flex-wrap gap-2">
                    {fotosUrls.length
                      ? fotosUrls.map((u, i) => (
                        <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block">
                          <img src={u} alt={`Folha do relatório, fotografia ${i + 1}`} className="h-32 w-24 rounded-md border border-border object-cover" />
                        </a>
                      ))
                      : <span className="text-xs text-muted-foreground">A carregar as fotografias…</span>}
                  </div>
                </div>
              )}
              {current.missao_confirmado_em && (
                <p className="flex items-start gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Confirmado pela missão ({idx?.fieldName(curMissao) || 'missão'}) a {new Date(current.missao_confirmado_em).toLocaleString('pt-AO')}{current.missao_nota ? `: ${current.missao_nota}` : '.'}</span>
                </p>
              )}
              {(current.interest_contacts || []).length > 0 && (
                <div className="text-sm">
                  <p className="font-semibold">Interessados para o pastor</p>
                  <ul className="list-disc pl-5">{current.interest_contacts.map((c, i) => <li key={i}>{c.name}{c.phone ? ` · ${c.phone}` : ''}{c.place ? ` · ${c.place}` : ''}{c.request ? ` — ${c.request}` : ''}</li>)}</ul>
                </div>
              )}
              {current.notes && <p className="rounded-lg bg-muted/50 p-3 text-sm">{current.notes}</p>}
              {current.return_reason && current.status === 'devolvido' && <p className="text-sm text-destructive">Devolvido: {current.return_reason}</p>}
              {current.status === 'enviado' && soMissao && (
                <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-end">
                  {!current.missao_confirmado_em && (
                    <FormField label="Nota (opcional)" className="flex-1"><Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Por exemplo: conferido com o pastor" maxLength={500} /></FormField>
                  )}
                  <FormField label="Devolver para corrigir" className="flex-1"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="O que o colportor tem de corrigir" maxLength={500} /></FormField>
                  <Button variant="outline" onClick={() => run(async () => { await devolverPelaMissao(current.id, reason); setOpen(null); }, 'Relatório devolvido ao colportor.')}>Devolver</Button>
                  {!current.missao_confirmado_em && (
                    <Button onClick={() => run(async () => { await confirmarPelaMissao(current.id, nota); setOpen(null); }, 'Confirmado. A livraria já o pode validar.')}>Confirmar</Button>
                  )}
                </DialogFooter>
              )}
              {current.status === 'enviado' && !soMissao && (
                <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-end">
                  <FormField label="Devolver para corrigir" className="flex-1"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="O que o colportor tem de corrigir" maxLength={500} /></FormField>
                  <Button variant="outline" onClick={() => run(async () => { await returnReport(current.id, reason); setOpen(null); }, 'Relatório devolvido ao colportor.')}>Devolver</Button>
                  <Button disabled={espera} title={espera ? `À espera da confirmação da ${idx?.fieldName(curMissao) || 'missão'}` : undefined} onClick={() => run(async () => {
                    const r = await validateReport(current.id);
                    setOpen(null);
                    return `Validado: vendas ${kz(r.sales_value)}, comissão ${kz(r.commission)}.`;
                  })}>{espera ? 'À espera da missão' : 'Validar'}</Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!entry} onOpenChange={(o) => !o && setEntry(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lançar relatório</DialogTitle>
            <DialogDescription>Para colportores sem telemóvel: a equipa preenche e envia por eles.</DialogDescription>
          </DialogHeader>
          {entry && (
            <div className="space-y-4">
              <FormField label="Colportor">
                <NativeSelect value={entry.colporteurId} onChange={(v) => {
                  const existing = ops.reports.find((r) => r.colporteur_id === v && r.week_start === entry.form.week_start);
                  setEntry({ colporteurId: v, form: existing ? reportToForm(existing) : { ...EMPTY_REPORT, week_start: entry.form.week_start } });
                }}>
                  <option value="">— escolher —</option>
                  {data.colporteurs.filter((c) => c.status === 'activo').sort((a, b) => a.full_name.localeCompare(b.full_name)).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.full_name}</option>)}
                </NativeSelect>
              </FormField>
              {entry.colporteurId && (
                <ReportForm value={entry.form} onChange={(form) => setEntry({ ...entry, form })} inHand={inHandOf(entry.colporteurId)} books={books} weeks={weeks} />
              )}
            </div>
          )}
          <DialogFooter>
            <Button disabled={!entry?.colporteurId || !entry?.form.week_start} onClick={() => run(async () => {
              await saveReport(reportPayload(entry.form), true, entry.colporteurId);
              setEntry(null);
            }, 'Relatório lançado. Fica por validar.')}>Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
