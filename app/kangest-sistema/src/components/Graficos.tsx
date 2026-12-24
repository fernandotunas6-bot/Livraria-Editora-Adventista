// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { numero } from "@/lib/format";
import { cn } from "@/components/ui";

/**
 * Os gráficos dos painéis (o da loja e o da escola): a evolução com o período anterior, o anel e as colunas
 * agrupadas. Valores em cêntimos, como no BarChart. Marcas finas (linha de 2px, colunas ≤ 22px com o topo de 4px
 * arredondado e a base recta, 2px de ar entre fatias), grelha e eixos discretos, dica ao passar o rato (e com o
 * teclado) e a legenda sempre que há mais de uma série. As cores das categorias seguem a ordem fixa de
 * --color-serie-1…5 (index.css): uma 6.ª fatia junta-se em «Outros», nunca ganha uma cor nova.
 */

export const SERIES = ["var(--color-serie-1)", "var(--color-serie-2)", "var(--color-serie-3)", "var(--color-serie-4)", "var(--color-serie-5)"];

/** Escala «limpa» que começa no zero: 0 / 50 mil / 100 mil… */
export function escala(max: number, n = 4) {
  if (max <= 0) return [0, 1];
  const bruto = max / n;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? bruto;
  const out: number[] = [];
  for (let v = 0; v <= max + passo * 0.001; v += passo) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + passo);
  return out;
}

/** Montantes curtos para os eixos (em kwanzas, a partir de cêntimos). */
export const compacto = (centimos: number) => {
  const v = centimos / 100;
  const a = Math.abs(v);
  if (a >= 1e6) return `${numero(+(v / 1e6).toFixed(1), 1)} M`;
  if (a >= 1e4) return `${numero(+(v / 1e3).toFixed(0), 0)} mil`;
  return numero(v, 0);
};

function useLargura(ref: RefObject<HTMLDivElement | null>, inicial = 640) {
  const [largura, setLargura] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLargura(el.clientWidth));
    ro.observe(el);
    setLargura(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return Math.max(220, largura);
}

/** Um ponto da evolução: a chave longa (a dica), o rótulo curto (o eixo) e o valor. */
export interface PontoEvolucao {
  chave: string;
  rotulo: string;
  valor: number;
  /** o valor do mesmo ponto no período anterior (ex.: o mesmo dia do mês anterior) */
  anterior?: number;
}

/** Legenda em linha: a amostra da série e o nome (a identidade nunca fica só na cor). */
export function Legenda({ itens, className }: { itens: { nome: string; cor: string; tracejado?: boolean }[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-2", className)}>
      {itens.map((i) => (
        <span key={i.nome} className="inline-flex items-center gap-1.5">
          {i.tracejado ? (
            <svg width="16" height="6" aria-hidden>
              <line x1="0" x2="16" y1="3" y2="3" stroke={i.cor} strokeWidth="2" strokeDasharray="4 3" />
            </svg>
          ) : (
            <span className="h-2 w-3 rounded-sm" style={{ background: i.cor }} aria-hidden />
          )}
          {i.nome}
        </span>
      ))}
    </div>
  );
}

/**
 * A evolução de um valor ao longo do período, com o período anterior a tracejado (cinzento, para comparar sem
 * competir). Área suave por baixo da linha, guia vertical e dica com os dois valores.
 */
export function GraficoEvolucao({
  dados,
  formatar,
  altura = 240,
  ocultarEixo = false,
  nomeAtual = "Este período",
  nomeAnterior = "Período anterior",
}: {
  dados: PontoEvolucao[];
  formatar: (v: number) => string;
  altura?: number;
  ocultarEixo?: boolean;
  nomeAtual?: string;
  nomeAnterior?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const largura = useLargura(ref);
  const [hover, setHover] = useState<number | null>(null);
  const comAnterior = dados.some((d) => d.anterior !== undefined);
  const max = Math.max(0, ...dados.map((d) => Math.max(d.valor, d.anterior ?? 0)));
  const ys = useMemo(() => escala(max), [max]);
  const topo = ys[ys.length - 1] || 1;
  const m = { l: 52, r: 12, t: 12, b: 26 };
  const w = largura - m.l - m.r;
  const h = altura - m.t - m.b;
  const n = dados.length;
  const x = (i: number) => m.l + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => m.t + h - (Math.max(0, v) / topo) * h;
  const linha = (f: (d: PontoEvolucao) => number | undefined) =>
    dados
      .map((d, i) => [i, f(d)] as const)
      .filter(([, v]) => v !== undefined)
      .map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(v!).toFixed(1)}`)
      .join(" ");
  const caminho = linha((d) => d.valor);
  const area = n ? `${caminho} L${x(n - 1).toFixed(1)},${m.t + h} L${x(0).toFixed(1)},${m.t + h} Z` : "";
  // os rótulos do eixo: de tantos em tantos pontos, e o último sempre (sem encostar ao anterior)
  const rotulos = useMemo(() => {
    const passo = Math.max(1, Math.ceil(n / 8));
    const out: number[] = [];
    for (let i = 0; i < n; i += passo) out.push(i);
    if (n > 1 && out[out.length - 1] !== n - 1) {
      // o último encosta à direita e o anterior está ao centro do seu ponto: têm de caber os dois (cerca de 6,5 px por letra)
      const anterior = out[out.length - 1];
      const letras = (i: number) => (dados[i]?.rotulo.length ?? 0) * 6.5;
      if (anterior > 0 && ((n - 1 - anterior) / (n - 1)) * w < letras(n - 1) + letras(anterior) / 2 + 10) out.pop();
      out.push(n - 1);
    }
    return new Set(out);
  }, [n, w, dados]);
  const id = useMemo(() => `ev-${Math.random().toString(36).slice(2, 8)}`, []);

  const mover = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !n) return;
    const px = clientX - r.left;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / Math.max(1, w)) * (n - 1)))));
  };

  return (
    <div>
      {comAnterior && (
        <Legenda
          className="mb-2"
          itens={[
            { nome: nomeAtual, cor: "var(--color-chart)" },
            { nome: nomeAnterior, cor: "var(--color-ink-3)", tracejado: true },
          ]}
        />
      )}
      <div ref={ref} className="relative w-full" onPointerMove={(e) => mover(e.clientX)} onPointerLeave={() => setHover(null)}>
        <svg width="100%" height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Gráfico da evolução no período">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-chart)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--color-chart)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ys.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={m.l + w} y1={y(t)} y2={y(t)} stroke="var(--color-grid)" strokeWidth={1} />
              <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-ink-3 text-[11px]">
                {ocultarEixo && t > 0 ? "•••" : compacto(t)}
              </text>
            </g>
          ))}
          {comAnterior && <path d={linha((d) => d.anterior)} fill="none" stroke="var(--color-ink-3)" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="4 4" />}
          {area && <path d={area} fill={`url(#${id})`} />}
          <path d={caminho} fill="none" stroke="var(--color-chart)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {dados.map((d, i) =>
            rotulos.has(i) ? (
              <text key={d.chave} x={x(i)} y={altura - 8} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} className="num fill-ink-3 text-[11px]">
                {d.rotulo}
              </text>
            ) : null,
          )}
          <line x1={m.l} x2={m.l + w} y1={m.t + h} y2={m.t + h} stroke="var(--color-line-strong)" strokeWidth={1} />
          {hover !== null && dados[hover] && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + h} stroke="var(--color-line-strong)" strokeWidth={1} />
              {dados[hover].anterior !== undefined && (
                <circle cx={x(hover)} cy={y(dados[hover].anterior!)} r={4} fill="var(--color-surface)" stroke="var(--color-ink-3)" strokeWidth={2} />
              )}
              <circle cx={x(hover)} cy={y(dados[hover].valor)} r={5} fill="var(--color-chart)" stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hover !== null && dados[hover] && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-lg border border-line bg-surface px-3 py-2 shadow-pop"
            style={x(hover) > largura / 2 ? { right: largura - x(hover) + 12 } : { left: x(hover) + 12 }}
          >
            <div className="text-[12px] text-ink-3">{dados[hover].chave}</div>
            <div className="num mt-0.5 font-semibold text-ink">{formatar(dados[hover].valor)}</div>
            {dados[hover].anterior !== undefined && (
              <div className="num text-[12px] text-ink-3">
                {nomeAnterior}: {formatar(dados[hover].anterior!)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Junta o que passa das cinco fatias em «Outros» (nunca uma 6.ª cor). */
export function ate5<T extends { nome: string; valor: number }>(fatias: T[]): { nome: string; valor: number }[] {
  const ordem = [...fatias].filter((f) => f.valor > 0).sort((a, b) => b.valor - a.valor);
  if (ordem.length <= 5) return ordem;
  return [...ordem.slice(0, 4), { nome: "Outros", valor: ordem.slice(4).reduce((s, f) => s + f.valor, 0) }];
}

/**
 * O anel: a parte de cada categoria no total, com o total ao centro e a legenda ao lado (nome, valor e %), que
 * é o que se lê; o anel dá a proporção de relance. Entre fatias, 2px da cor da superfície.
 */
export function Rosca({
  fatias,
  formatar,
  rotuloCentro = "Total",
  vazio = "Sem valores no período.",
  moeda = true,
}: {
  fatias: { nome: string; valor: number }[];
  formatar: (v: number) => string;
  rotuloCentro?: string;
  vazio?: string;
  /** valores em cêntimos (o centro mostra «1,8 M Kz»); sem isto, o centro usa `formatar` */
  moeda?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const lista = ate5(fatias);
  const total = lista.reduce((s, f) => s + f.valor, 0);
  if (!total) return <p className="py-10 text-center text-[13px] text-ink-3">{vazio}</p>;
  // ao centro cabe pouco: o valor curto, salvo com «Ocultar valores» (aí vale o que `formatar` esconde)
  const curto = (v: number) => {
    const f = formatar(v);
    return !moeda || f.includes("•") ? f : `${compacto(v)} Kz`;
  };
  const R = 70;
  const esp = 18;
  const c = 2 * Math.PI * R;
  let acum = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative shrink-0">
        <svg width={164} height={164} viewBox="0 0 180 180" role="img" aria-label={`Anel: ${lista.map((f) => `${f.nome} ${Math.round((f.valor / total) * 100)}%`).join(", ")}`}>
          <circle cx={90} cy={90} r={R} fill="none" stroke="var(--color-sunken)" strokeWidth={esp} />
          {lista.map((f, i) => {
            const parte = (f.valor / total) * c;
            const inicio = acum;
            acum += parte;
            return (
              <circle
                key={f.nome}
                cx={90}
                cy={90}
                r={R}
                fill="none"
                stroke={SERIES[i]}
                strokeWidth={hover === i ? esp + 4 : esp}
                strokeDasharray={`${Math.max(0, parte - (lista.length > 1 ? 2 : 0))} ${c}`}
                strokeDashoffset={-inicio}
                transform="rotate(-90 90 90)"
                tabIndex={0}
                aria-label={`${f.nome}: ${formatar(f.valor)}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none transition-[stroke-width] duration-150"
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="text-[11.5px] text-ink-3">{hover !== null ? lista[hover].nome : rotuloCentro}</div>
            <div className="num max-w-[112px] truncate text-[15px] font-semibold text-ink">{curto(hover !== null ? lista[hover].valor : total)}</div>
          </div>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-2.5">
        {lista.map((f, i) => (
          <li
            key={f.nome}
            className={cn("rounded-md text-[13px] transition-opacity", hover !== null && hover !== i && "opacity-60")}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <div className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: SERIES[i] }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-ink-2" title={f.nome}>
                {f.nome}
              </span>
              <span className="num text-[12px] text-ink-3">{Math.round((f.valor / total) * 100)}%</span>
            </div>
            <div className="num pl-[18px] font-medium text-ink">{formatar(f.valor)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Colunas agrupadas: duas ou três medidas lado a lado por categoria (ex.: a receita e o lucro de cada artigo), com
 * a legenda por cima. Rótulos do eixo curtos; o nome inteiro vai na dica.
 */
export function ColunasAgrupadas({
  grupos,
  series,
  formatar,
  altura = 240,
  ocultarEixo = false,
}: {
  grupos: { chave: string; rotulo: string; valores: number[] }[];
  series: string[];
  formatar: (v: number) => string;
  altura?: number;
  ocultarEixo?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const largura = useLargura(ref);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(0, ...grupos.flatMap((g) => g.valores));
  const ys = useMemo(() => escala(max), [max]);
  const topo = ys[ys.length - 1] || 1;
  const m = { l: 52, r: 8, t: 10, b: 30 };
  const w = largura - m.l - m.r;
  const h = altura - m.t - m.b;
  const banda = w / Math.max(1, grupos.length);
  const bw = Math.min(22, Math.max(3, (banda - 10) / series.length - 2));
  const y = (v: number) => m.t + h - (Math.max(0, v) / topo) * h;
  const maxChars = Math.max(4, Math.floor(banda / 6.2));
  const curto = (t: string) => (t.length > maxChars ? t.slice(0, maxChars - 1) + "…" : t);
  return (
    <div>
      {series.length > 1 && <Legenda className="mb-2" itens={series.map((s, i) => ({ nome: s, cor: SERIES[i] }))} />}
      <div ref={ref} className="relative w-full">
        <svg width="100%" height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Gráfico de colunas agrupadas">
          {ys.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={m.l + w} y1={y(t)} y2={y(t)} stroke="var(--color-grid)" strokeWidth={1} />
              <text x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="num fill-ink-3 text-[11px]">
                {ocultarEixo && t > 0 ? "•••" : compacto(t)}
              </text>
            </g>
          ))}
          {grupos.map((g, gi) => {
            const largo = series.length * bw + (series.length - 1) * 2;
            const x0 = m.l + gi * banda + (banda - largo) / 2;
            return (
              <g key={g.chave} opacity={hover === null || hover === gi ? 1 : 0.5}>
                {g.valores.map((v, si) => {
                  const x = x0 + si * (bw + 2);
                  const top = y(v);
                  const hb = m.t + h - top;
                  if (hb <= 0) return null;
                  const r = Math.min(4, hb, bw / 2);
                  return (
                    <path
                      key={si}
                      d={`M${x},${m.t + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${m.t + h} Z`}
                      fill={SERIES[si]}
                    />
                  );
                })}
                <rect
                  x={m.l + gi * banda}
                  y={m.t}
                  width={banda}
                  height={h}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${g.chave}: ${g.valores.map((v, i) => `${series[i]} ${formatar(v)}`).join(", ")}`}
                  onPointerEnter={() => setHover(gi)}
                  onPointerLeave={() => setHover(null)}
                  onFocus={() => setHover(gi)}
                  onBlur={() => setHover(null)}
                  className="outline-none"
                />
                <text x={m.l + gi * banda + banda / 2} y={altura - 10} textAnchor="middle" className="fill-ink-3 text-[11px]">
                  {curto(g.rotulo)}
                </text>
              </g>
            );
          })}
          <line x1={m.l} x2={m.l + w} y1={m.t + h} y2={m.t + h} stroke="var(--color-line-strong)" strokeWidth={1} />
        </svg>
        {hover !== null && grupos[hover] && (
          <div
            className="pointer-events-none absolute top-1 z-10 max-w-[260px] rounded-lg border border-line bg-surface px-3 py-2 shadow-pop"
            style={m.l + hover * banda + banda / 2 > largura / 2 ? { right: largura - (m.l + hover * banda) + 6 } : { left: m.l + (hover + 1) * banda + 6 }}
          >
            <div className="text-[12.5px] font-medium text-ink">{grupos[hover].chave}</div>
            {grupos[hover].valores.map((v, i) => (
              <div key={i} className="mt-0.5 flex items-center gap-2 text-[12px] text-ink-2">
                <span className="size-2 rounded-sm" style={{ background: SERIES[i] }} aria-hidden />
                <span className="flex-1">{series[i]}</span>
                <span className="num font-medium text-ink">{formatar(v)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** A barra fininha da parte de um valor no total (nas tabelas de classificação). */
export function BarraParte({ parte, className }: { parte: number; className?: string }) {
  return (
    <span className={cn("block h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)}>
      <span className="block h-full rounded-full bg-chart" style={{ width: `${Math.max(parte > 0 ? 3 : 0, Math.min(100, parte * 100))}%` }} />
    </span>
  );
}
