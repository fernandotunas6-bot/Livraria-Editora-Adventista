// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from '@/icones';
import { calendarioDoPlano, dataPorExtenso, DIAS, grelhaDoMes, mesSeguinte, nomeDoMes, textoDaParte } from '@/lib/planoDeLeitura';

/** O mês com as leituras: o que já se leu, o que está marcado e, ao tocar num dia, as partes desse dia. */
export default function CalendarioDeLeitura({ planos, hoje }) {
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [dia, setDia] = useState(hoje);
  const { lidos, marcados } = useMemo(() => {
    const l = new Map();
    const m = new Map();
    const juntar = (mapa, d, x) => mapa.set(d, [...(mapa.get(d) || []), x]);
    for (const p of planos) {
      for (const d of p.dias) juntar(l, d.day, { plano: p, texto: p.unit === 'minutos' ? `${d.amount} minutos` : `${d.amount} ${d.amount === 1 ? 'página' : 'páginas'}` });
      if (p.status !== 'activo') continue;
      const lidoHoje = p.dias.some((d) => d.day === hoje);
      for (const x of calendarioDoPlano(p, hoje)) if (!(lidoHoje && x.dia === hoje)) juntar(m, x.dia, { plano: p, texto: textoDaParte(x) });
    }
    return { lidos: l, marcados: m };
  }, [planos, hoje]);
  const doDia = [...(lidos.get(dia) || []).map((x) => ({ ...x, feito: true })), ...(marcados.get(dia) || [])];
  const botao = 'grid h-11 w-11 place-items-center rounded-full hover:bg-editorial-tela';
  return (
    <section aria-labelledby="calendario" className="rounded-2xl border border-editorial-filete bg-editorial-papel p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h2 id="calendario" className="text-lg font-semibold text-editorial-tinta" aria-live="polite">{nomeDoMes(mes)}</h2>
        <div className="flex">
          <button type="button" className={botao} aria-label="Mês anterior" onClick={() => setMes(mesSeguinte(mes, -1))}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" className={botao} aria-label="Mês seguinte" onClick={() => setMes(mesSeguinte(mes))}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </div>
      <table className="mt-2 w-full table-fixed text-center text-sm">
        <thead><tr>{DIAS.map((d) => <th key={d.n} scope="col" className="pb-1 text-xs font-medium text-editorial-tinta-suave"><span aria-hidden="true">{d.letra}</span><span className="sr-only">{d.nome}</span></th>)}</tr></thead>
        <tbody>
          {grelhaDoMes(mes).map((s, i) => (
            <tr key={i}>
              {s.map((d, j) => {
                const lido = d && lidos.has(d);
                const marcado = d && marcados.has(d);
                return (
                  <td key={d || `v${j}`} className="p-0.5">
                    {d && (
                      <button
                        type="button" onClick={() => setDia(d)} aria-pressed={dia === d} aria-current={d === hoje ? 'date' : undefined}
                        aria-label={`${dataPorExtenso(d)}${lido ? ', lido' : marcado ? ', com leitura marcada' : ''}`}
                        className={`relative mx-auto grid h-10 w-full max-w-11 place-items-center rounded-lg tabular-nums ${lido ? 'bg-editorial-petroleo font-semibold text-white' : d === hoje ? 'font-semibold text-editorial-petroleo ring-1 ring-editorial-petroleo' : 'text-editorial-tinta hover:bg-editorial-tela'} ${dia === d ? 'outline-2 outline-offset-1 outline-editorial-ouro' : ''}`}
                      >
                        {Number(d.slice(8))}
                        {marcado && !lido && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-editorial-ouro" aria-hidden="true" />}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 min-h-16 border-t border-editorial-filete pt-3 text-sm" aria-live="polite">
        <p className="font-semibold text-editorial-tinta first-letter:uppercase">{dataPorExtenso(dia)}</p>
        {doDia.length ? (
          <ul className="mt-1 space-y-1">
            {doDia.map((x, i) => <li key={i} className="flex gap-2 text-editorial-tinta-suave">{x.feito && <Check className="mt-0.5 h-4 w-4 shrink-0 text-editorial-petroleo" aria-label="Lido" />}<span className="min-w-0"><span className="text-editorial-tinta">{x.plano.title}</span>: {x.texto.toLowerCase()}</span></li>)}
          </ul>
        ) : <p className="mt-1 text-editorial-tinta-suave">Sem leituras.</p>}
      </div>
    </section>
  );
}
