// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { BookMarked, BookOpen, ChevronDown, FileText } from '@/icones';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/admin/igreja/registryUi';
import { kz } from '@/lib/colporteurCommission';
import { REPORT_STATUSES, weekLabel } from '@/lib/colporteurReports';
import { relatoriosPorMes, vendasDoRelatorio } from '@/lib/livrosProprios';

const n = (v) => Number(v || 0).toLocaleString('pt-AO');

function Vendas({ icone: Icone, rotulo, lado, ...rest }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2" {...rest}>
      <Icone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[11px] text-muted-foreground">{rotulo}</p>
        <p className="text-sm font-semibold tabular-nums">
          {n(lado.qtd)} {Number(lado.qtd) === 1 ? 'livro' : 'livros'}{lado.valor > 0 && <span className="font-normal text-muted-foreground"> · {kz(lado.valor)}</span>}
        </p>
      </div>
    </div>
  );
}

/**
 * Os relatórios do colportor arrumados por mês (o mês em que a semana acaba): os totais do mês, as vendas à
 * consignação e as dos livros próprios à parte, e as semanas. Tocar numa semana abre-a no separador «Relatório»;
 * «O mês em PDF» (com `onAbrirPapel`) abre o relatório do mês, para entregar à missão.
 */
export default function RelatoriosPorMes({ reports = [], onAbrir, onAbrirPapel }) {
  const meses = relatoriosPorMes(reports);
  if (!meses.length) return <p className="text-sm text-muted-foreground">Ainda não enviou relatórios.</p>;
  return (
    <div className="space-y-3" data-relatorios-por-mes>
      {meses.map((m, i) => {
        const t = m.totais;
        return (
          <details key={m.mes} open={i === 0} className="group overflow-hidden rounded-2xl border border-border bg-card" data-mes={m.mes}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-muted/30 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block font-semibold">{m.nome}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {m.relatorios.length} {m.relatorios.length === 1 ? 'semana' : 'semanas'} · {n(t.horas)} h · {n(t.visitas)} visitas
                  {t.porValidar > 0 && ` · ${t.porValidar} por validar`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {t.comissao > 0 && <span className="text-sm font-bold tabular-nums" data-comissao-do-mes>{kz(t.comissao)}</span>}
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </span>
            </summary>
            <div className="space-y-3 px-4 py-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Vendas icone={BookOpen} rotulo="À consignação" lado={t.consignacao} data-vendas-consignacao />
                <Vendas icone={BookMarked} rotulo="Livros próprios" lado={t.proprios} data-vendas-proprios />
              </div>
              {(t.estudos > 0 || t.baptismos > 0) && (
                <p className="text-xs text-muted-foreground">
                  {t.estudos > 0 && `${n(t.estudos)} ${t.estudos === 1 ? 'inscrição' : 'inscrições'} em estudos bíblicos`}{t.estudos > 0 && t.baptismos > 0 && ' · '}
                  {t.baptismos > 0 && `${n(t.baptismos)} ${t.baptismos === 1 ? 'baptismo' : 'baptismos'}`}
                </p>
              )}
              {onAbrirPapel && (
                <Button type="button" size="sm" variant="outline" onClick={() => onAbrirPapel(m)} data-papel-do-mes={m.mes}>
                  <FileText className="h-4 w-4" aria-hidden="true" />O mês em PDF
                </Button>
              )}
              <ul className="divide-y divide-border text-sm">
                {m.relatorios.map((r) => {
                  const v = vendasDoRelatorio(r);
                  const estado = REPORT_STATUSES[r.status] || { label: r.status, tone: 'muted' };
                  return (
                    <li key={r.id || r.week_start}>
                      <button
                        type="button"
                        className="flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left hover:text-primary"
                        onClick={() => onAbrir?.(r.week_start)}
                        data-semana={r.week_start}
                      >
                        <span className="min-w-0">
                          <span className="font-medium">Semana de {weekLabel(r.week_start)}</span>
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {n(r.hours)} h · {n(r.visits)} visitas
                            {v.consignacao > 0 && ` · ${v.consignacao} à consignação`}
                            {v.proprios > 0 && ` · ${v.proprios} ${v.proprios === 1 ? 'próprio' : 'próprios'}`}
                          </span>
                        </span>
                        <span className="flex items-center gap-2">
                          {r.status === 'validado' && <span className="tabular-nums">{kz(r.commission_value)}</span>}
                          <Pill tone={estado.tone}>{estado.label}</Pill>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </details>
        );
      })}
    </div>
  );
}
