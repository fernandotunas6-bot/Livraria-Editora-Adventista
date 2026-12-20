// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React, { useMemo, useState } from 'react';
import { kz } from '@/lib/colporteurCommission';
import { weekLabel } from '@/lib/colporteurReports';
import { kzCurto } from '@/lib/painelDoColportor';
import { cn } from '@/lib/utils';

// As duas séries das vendas, com cores validadas para o modo claro (superfície branca) e o escuro (#1f1f1f): o azul da
// marca para os livros do relatório e o ciano para o site. O ciano fica abaixo de 3:1 no claro: a tabela dos números
// e a leitura da semana levam os valores em texto.
const SERIES = {
  vendas: { nome: 'Na rua (relatório)', cor: 'bg-[#2e65b8] dark:bg-[#4d79c9]' },
  site: { nome: 'No site (o seu código)', cor: 'bg-[#0ea6c8] dark:bg-[#16b0c9]' },
};
const ALTURA = 148;

/** Um máximo redondo para o eixo: 1, 2 ou 5 vezes uma potência de 10, acima do maior valor. */
export function maximoRedondo(valor) {
  const v = Math.max(0, Number(valor) || 0);
  if (!v) return 0;
  const base = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * base >= v) return m * base;
  return 10 * base;
}

const horas = (h) => `${Number(h || 0).toLocaleString('pt-AO', { maximumFractionDigits: 1 })} h`;

/**
 * As últimas semanas em colunas: as vendas (na rua e no site, empilhadas) ou as horas. Tocar numa coluna lê a semana
 * por cima do gráfico; a tabela dos números fica por baixo. `semanas` vem de painelDoColportor.semanasDoPainel.
 */
export default function GraficoDasSemanas({ semanas = [] }) {
  const [medida, setMedida] = useState('vendas');
  const [foco, setFoco] = useState(Math.max(0, semanas.length - 1));
  const valorDe = (s) => (medida === 'vendas' ? s.vendas + s.site : s.horas);
  const topo = useMemo(() => maximoRedondo(Math.max(0, ...semanas.map(valorDe))), [semanas, medida]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = semanas.reduce((t, s) => t + valorDe(s), 0);
  const escolhida = semanas[Math.min(foco, semanas.length - 1)];
  const eixo = (v) => (medida === 'vendas' ? kzCurto(v).replace(' Kz', '') : horas(v));
  if (!semanas.length) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-labelledby="grafico-semanas" data-grafico-semanas={medida}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="grafico-semanas" className="text-sm font-semibold">
            {medida === 'vendas' ? 'Vendas por semana' : 'Horas de trabalho por semana'}
          </h3>
          <p className="mt-0.5 text-2xl font-bold tracking-tight" data-total>
            {medida === 'vendas' ? kz(total) : horas(total)}
          </p>
          <p className="text-xs text-muted-foreground">nas últimas {semanas.length} semanas</p>
        </div>
        <div className="inline-flex rounded-lg bg-muted p-0.5" role="group" aria-label="O que o gráfico mostra">
          {[['vendas', 'Vendas'], ['horas', 'Horas']].map(([id, rotulo]) => (
            <button
              key={id} type="button" aria-pressed={medida === id} onClick={() => setMedida(id)}
              className={cn('rounded-md px-3 py-1.5 text-xs font-medium transition-colors', medida === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {/* A leitura da semana escolhida: o «tooltip» que também serve ao toque. */}
      <div className="mt-4 min-h-[2.75rem] rounded-xl bg-muted/50 px-3 py-2 text-xs" aria-live="polite" data-leitura>
        <p className="font-medium">Semana de {weekLabel(escolhida.semana)}</p>
        {medida === 'vendas' ? (
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><i className={cn('h-2 w-2 rounded-sm', SERIES.vendas.cor)} aria-hidden="true" />Na rua <b className="font-semibold text-foreground tabular-nums">{kz(escolhida.vendas)}</b></span>
            <span className="inline-flex items-center gap-1.5"><i className={cn('h-2 w-2 rounded-sm', SERIES.site.cor)} aria-hidden="true" />No site <b className="font-semibold text-foreground tabular-nums">{kz(escolhida.site)}</b></span>
          </p>
        ) : (
          <p className="mt-0.5 text-muted-foreground"><b className="font-semibold text-foreground tabular-nums">{horas(escolhida.horas)}</b> de trabalho</p>
        )}
      </div>

      <div className="mt-3 flex gap-2">
        {/* O eixo: três marcas redondas, à esquerda. */}
        <div className="relative w-12 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground" style={{ height: ALTURA }} aria-hidden="true">
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>{topo ? eixo(topo * f) : f === 0 ? '0' : ''}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: ALTURA }}>
            {[0, 0.5, 1].map((f) => <div key={f} className="absolute inset-x-0 h-px bg-border" style={{ top: `${f * 100}%` }} aria-hidden="true" />)}
            <div className="absolute inset-0 flex items-end">
              {semanas.map((s, i) => {
                const partes = medida === 'vendas' ? [['vendas', s.vendas], ['site', s.site]] : [['vendas', s.horas]];
                const visiveis = partes.filter(([, v]) => v > 0);
                const rotulo = medida === 'vendas'
                  ? `Semana de ${weekLabel(s.semana)}: na rua ${kz(s.vendas)}, no site ${kz(s.site)}`
                  : `Semana de ${weekLabel(s.semana)}: ${horas(s.horas)}`;
                return (
                  <button
                    key={s.semana} type="button" aria-label={rotulo} aria-pressed={i === foco}
                    onClick={() => setFoco(i)} onMouseEnter={() => setFoco(i)} onFocus={() => setFoco(i)}
                    className={cn('group flex h-full flex-1 flex-col items-center justify-end rounded-lg pt-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring', i === foco && 'bg-muted/70')}
                    data-coluna={s.semana}
                  >
                    {/* As partes empilhadas, com 2 px de superfície entre elas; o topo arredondado, a base direita. */}
                    <span className="flex w-full max-w-6 flex-col-reverse gap-[2px]">
                      {visiveis.map(([serie, v], k) => (
                        <span
                          key={serie}
                          className={cn('block w-full', SERIES[serie].cor, k === visiveis.length - 1 && 'rounded-t-[4px]')}
                          style={{ height: Math.max(2, topo ? (v / topo) * (ALTURA - 8) : 0) }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-1.5 flex text-[10px] tabular-nums text-muted-foreground" aria-hidden="true">
            {semanas.map((s, i) => <span key={s.semana} className={cn('flex-1 text-center', i === foco && 'font-semibold text-foreground')}>{s.rotulo}</span>)}
          </div>
        </div>
      </div>

      {medida === 'vendas' && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legenda">
          {Object.values(SERIES).map((s) => (
            <li key={s.nome} className="inline-flex items-center gap-1.5"><i className={cn('h-2.5 w-2.5 rounded-sm', s.cor)} aria-hidden="true" />{s.nome}</li>
          ))}
        </ul>
      )}

      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Ver os números</summary>
        <table className="mt-2 w-full tabular-nums" data-tabela-semanas>
          <thead>
            <tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Semana</th><th className="py-1 text-right font-medium">Horas</th><th className="py-1 text-right font-medium">Na rua</th><th className="py-1 text-right font-medium">No site</th></tr>
          </thead>
          <tbody>
            {[...semanas].reverse().map((s) => (
              <tr key={s.semana} className="border-t border-border"><td className="py-1">{weekLabel(s.semana)}</td><td className="py-1 text-right">{horas(s.horas)}</td><td className="py-1 text-right">{kz(s.vendas)}</td><td className="py-1 text-right">{kz(s.site)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
