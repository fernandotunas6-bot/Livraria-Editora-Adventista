// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Award, BookOpen, CalendarCheck, ChevronLeft, ChevronRight, Clock, Coins, Crown, Droplets, Loader2, Medal, Sparkles, Star,
  ThumbsUp, Trophy, Truck,
} from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { usePerguntaActual } from '@/hooks/usePerguntaActual';
import { useToast } from '@/hooks/use-toast';
import {
  CATEGORIAS, REGRAS, carregarClassificacao, insigniasGanhas, insigniasNovas, lugar, nomeDoNivel, nomeDoPeriodo,
  percentagemDaEstrela, periodoAo, progressoDasInsignias, proximaEstrela,
} from '@/lib/pontuacao';
import { cn } from '@/lib/utils';

const hojeEmAngola = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const pontosTexto = (n) => `${Number(n || 0).toLocaleString('pt-AO')} ${Number(n) === 1 ? 'ponto' : 'pontos'}`;
const iniciais = (nome) => String(nome || '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/** O ícone de cada família de insígnias. */
export const ICONE_DA_INSIGNIA = {
  horas: Clock, vendas: Coins, estudos: BookOpen, baptismos: Droplets, pontual: CalendarCheck, entregas: Truck, anos: Award, avaliacao: ThumbsUp,
};
/** A cor de cada nível (bronze, prata, ouro, diamante). */
const COR_DO_NIVEL = [
  'bg-muted text-muted-foreground',
  'bg-[#b45309]/15 text-[#92400e] dark:text-amber-300',
  'bg-slate-300/40 text-slate-700 dark:text-slate-200',
  'bg-amber-300/40 text-amber-800 dark:text-amber-200',
  'bg-cyan-300/30 text-cyan-800 dark:text-cyan-200',
];

/** 1 a 5 estrelas (as ganhas cheias). */
export function Estrelas({ n = 0, className, tamanho = 'h-4 w-4' }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)} role="img" aria-label={`${n} de 5 estrelas`} data-estrelas={n}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn(tamanho, i <= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} aria-hidden="true" />
      ))}
    </span>
  );
}

function Barra({ valor, className }) {
  return (
    <span className={cn('block h-1.5 overflow-hidden rounded-full bg-muted', className)} aria-hidden="true">
      <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(0, Math.min(100, valor))}%` }} />
    </span>
  );
}

/** Mês ou ano, e o anterior / o seguinte (o seguinte só até ao de agora). */
export function PeriodoDaPontuacao({ dados, periodo, onPeriodo, onPasso, aCarregar }) {
  const futuro = dados?.fim && dados.fim >= hojeEmAngola();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-periodo={periodo}>
      <div className="inline-flex rounded-full bg-muted p-1" role="radiogroup" aria-label="Período">
        {[['mes', 'Mês'], ['ano', 'Ano']].map(([id, rotulo]) => (
          <button
            key={id} type="button" role="radio" aria-checked={periodo === id} onClick={() => onPeriodo(id)}
            className={cn('rounded-full px-3.5 py-1 text-sm font-medium', periodo === id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={periodo === 'ano' ? 'Ano anterior' : 'Mês anterior'} disabled={!dados || aCarregar} onClick={() => onPasso(-1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span className="min-w-32 text-center text-sm font-semibold" data-nome-do-periodo>{dados ? nomeDoPeriodo(dados.inicio, periodo) : '…'}</span>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={periodo === 'ano' ? 'Ano seguinte' : 'Mês seguinte'} disabled={!dados || aCarregar || futuro} onClick={() => onPasso(1)}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/** De onde vêm os pontos: as cinco categorias, com os números e a parte de cada uma. */
export function DetalheDosPontos({ linha }) {
  const d = linha?.detalhe;
  if (!d) return null;
  const total = Math.max(1, Number(linha.pontos) || 0);
  return (
    <ul className="space-y-2.5" data-detalhe-dos-pontos>
      {CATEGORIAS.map((c) => {
        const x = d[c.id] || {};
        return (
          <li key={c.id} data-categoria={c.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{c.rotulo}</span>
              <span className="font-bold tabular-nums">{pontosTexto(x.pontos)}</span>
            </div>
            <Barra valor={((Number(x.pontos) || 0) / total) * 100} className="mt-1" />
            <p className="mt-0.5 text-xs text-muted-foreground">{c.explica(x)}</p>
          </li>
        );
      })}
    </ul>
  );
}

/** As insígnias: com os totais de sempre (o próprio), o caminho de cada uma; sem eles, só as ganhas. */
export function InsigniasDoColportor({ linha, metas }) {
  if (linha?.vida) {
    const lista = progressoDasInsignias(linha.vida, metas, linha.insignias);
    return (
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-insignias>
        {lista.map((i) => {
          const Icone = ICONE_DA_INSIGNIA[i.familia] || Medal;
          return (
            <li key={i.familia} className={cn('rounded-2xl border p-3', i.nivel === 0 && 'border-dashed')} data-insignia={i.familia} data-nivel={i.nivel}>
              <div className="flex items-center gap-2">
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', COR_DO_NIVEL[Math.min(i.nivel, 4)])}>
                  <Icone className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold leading-tight">{i.nome}</span>
                  <span className="block text-[11px] text-muted-foreground">{i.nivel ? nomeDoNivel(i.nivel) : 'Por ganhar'}</span>
                </span>
              </div>
              <Barra valor={i.percentagem} className="mt-2" />
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground tabular-nums">{i.texto}</p>
            </li>
          );
        })}
      </ul>
    );
  }
  const ganhas = insigniasGanhas(linha?.insignias, metas);
  if (!ganhas.length) return <p className="text-sm text-muted-foreground">Ainda sem insígnias.</p>;
  return (
    <ul className="flex flex-wrap gap-2" data-insignias>
      {ganhas.map((g) => {
        const Icone = ICONE_DA_INSIGNIA[g.familia] || Medal;
        return (
          <li key={g.familia} className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', COR_DO_NIVEL[Math.min(g.nivel, 4)])} data-insignia={g.familia} data-nivel={g.nivel}>
            <Icone className="h-3.5 w-3.5" aria-hidden="true" />{g.nome} · {g.grau}
          </li>
        );
      })}
    </ul>
  );
}

/** Uma linha da classificação: o lugar, a pessoa, as estrelas, as insígnias e os pontos. */
function LinhaDaClassificacao({ l, onEscolher }) {
  const nIns = Object.values(l.insignias || {}).filter((n) => Number(n) > 0).length;
  const topo = l.posicao <= 3 && Number(l.pontos) > 0;
  return (
    <li>
      <button
        type="button" onClick={() => onEscolher?.(l)} data-linha={l.id} data-eu={l.eu ? '' : undefined}
        className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40', l.eu && 'bg-primary/[0.06]')}
      >
        <span className={cn('w-9 shrink-0 text-center text-sm font-bold tabular-nums', topo ? 'text-amber-600 dark:text-amber-300' : 'text-muted-foreground')}>
          {topo && l.posicao === 1 ? <><Crown className="mx-auto h-4 w-4" aria-hidden="true" /><span className="sr-only">1.º</span></> : lugar(l.posicao)}
        </span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-bold">
          {l.foto ? <img src={l.foto} alt="" className="h-full w-full object-cover" loading="lazy" /> : iniciais(l.nome)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{l.nome}{l.eu && <span className="ml-1.5 rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">Você</span>}</span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Estrelas n={l.estrelas} tamanho="h-3 w-3" />
            {nIns > 0 && <span className="inline-flex items-center gap-0.5"><Medal className="h-3 w-3" aria-hidden="true" />{nIns}</span>}
            {(l.loja || l.missao) && <span className="truncate">{l.loja || l.missao}</span>}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm font-bold tabular-nums">{Number(l.pontos || 0).toLocaleString('pt-AO')}<span className="block text-[10px] font-normal text-muted-foreground">pontos</span></span>
      </button>
    </li>
  );
}

/** Os três primeiros do período (só com pontos), em pódio: o 2.º, o 1.º ao meio e o 3.º. */
export function Podio({ lista = [], onEscolher }) {
  const topo = lista.filter((l) => Number(l.pontos) > 0 && l.posicao <= 3).slice(0, 3);
  if (topo.length < 3) return null;
  const ordem = [topo[1], topo[0], topo[2]];
  const alturas = ['h-14', 'h-20', 'h-10'];
  const cores = ['bg-slate-300/60 dark:bg-slate-600/60', 'bg-amber-300/70 dark:bg-amber-500/40', 'bg-[#b45309]/25'];
  return (
    <ol className="grid grid-cols-3 items-end gap-2 px-3 pt-4" aria-label="Os três primeiros" data-podio>
      {ordem.map((l, i) => (
        <li key={l.id} className="text-center">
          <button type="button" onClick={() => onEscolher?.(l)} className="mx-auto flex w-full flex-col items-center gap-1" data-podio-lugar={l.posicao}>
            {l.posicao === 1 && <Crown className="h-5 w-5 text-amber-500" aria-hidden="true" />}
            <span className={cn('flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-muted text-sm font-bold ring-2', l.eu ? 'ring-primary' : 'ring-border')}>
              {l.foto ? <img src={l.foto} alt="" className="h-full w-full object-cover" loading="lazy" /> : iniciais(l.nome)}
            </span>
            <span className="line-clamp-1 text-xs font-semibold">{String(l.nome || '').split(/\s+/)[0]}{l.eu && ' (você)'}</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">{Number(l.pontos).toLocaleString('pt-AO')} pontos</span>
            <span className={cn('flex w-full items-start justify-center rounded-t-xl pt-1.5 text-sm font-bold', alturas[i], cores[i])}>{lugar(l.posicao)}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** A classificação de todos (o próprio fica marcado). */
export function ListaDaClassificacao({ lista = [], onEscolher }) {
  if (!lista.length) return <p className="px-3 py-6 text-center text-sm text-muted-foreground">Ainda não há colportores activos com código.</p>;
  return <ol className="divide-y" data-classificacao>{lista.map((l) => <LinhaDaClassificacao key={l.id} l={l} onEscolher={onEscolher} />)}</ol>;
}

/** Um colportor da classificação, aberto: estrelas, pontos, insígnias e (quando pode ver) de onde vêm. */
export function FichaDaPontuacao({ linha, dados, onFechar }) {
  return (
    <Dialog open={!!linha} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {linha && (
          <div className="space-y-4" data-ficha-da-pontuacao={linha.id}>
            <div>
              <DialogTitle>{linha.nome}</DialogTitle>
              <DialogDescription>
                {lugar(linha.posicao)} lugar · {pontosTexto(linha.pontos)} · {nomeDoPeriodo(dados?.inicio, dados?.periodo)}
              </DialogDescription>
            </div>
            <Estrelas n={linha.estrelas} tamanho="h-5 w-5" />
            {linha.detalhe ? <DetalheDosPontos linha={linha} /> : (
              <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">Os números de cada colportor ficam para ele e para a equipa.</p>
            )}
            <div>
              <h4 className="mb-2 text-sm font-semibold">Insígnias</h4>
              <InsigniasDoColportor linha={linha} metas={dados?.metas} />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Como se ganham os pontos e as estrelas (as regras em vigor, para todos verem). */
export function ComoSeGanham({ dados }) {
  const r = dados?.regras || {};
  const grupos = [...new Set(REGRAS.map((x) => x.grupo))];
  return (
    <details className="rounded-2xl border bg-card px-4 py-2" data-regras>
      <summary className="cursor-pointer py-1 text-sm font-semibold">Como se ganham pontos</summary>
      <div className="space-y-3 pb-2 pt-1 text-sm">
        {grupos.map((g) => (
          <div key={g}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
            <ul className="mt-1 space-y-0.5">
              {REGRAS.filter((x) => x.grupo === g).map((x) => (
                <li key={x.id} className="flex justify-between gap-3"><span>{x.rotulo}</span><span className="font-semibold tabular-nums">{pontosTexto(r[x.id])}</span></li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Estrelas do {dados?.periodo === 'ano' ? 'ano' : 'mês'}: {(dados?.limiares || []).map((l, i) => `${i + 1}.ª com ${Number(l).toLocaleString('pt-AO')}`).join(' · ')} pontos.
          Contam os relatórios validados (pela semana em que acabam), os enviados até terça-feira, o dinheiro entregue, as entregas feitas e as avaliações dos clientes.
        </p>
      </div>
    </details>
  );
}

/** Carrega a classificação do período escolhido (mês ou ano), com o anterior e o seguinte. */
export function useClassificacao() {
  const [periodo, setPeriodo] = useState('mes');
  const [ref, setRef] = useState(null);
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [aCarregar, setACarregar] = useState(true);
  const perguntar = usePerguntaActual(`${periodo}|${ref}`);
  const carregar = useCallback(async () => {
    const vale = perguntar();
    setACarregar(true);
    try {
      const r = await carregarClassificacao(periodo, ref);
      if (!vale()) return;
      setDados(r);
      setErro('');
    } catch (e) {
      if (vale()) setErro(e.message);
    } finally {
      if (vale()) setACarregar(false);
    }
  }, [periodo, ref, perguntar]);
  useEffect(() => { carregar(); }, [carregar]);
  return {
    periodo, dados, erro, aCarregar, carregar,
    mudarPeriodo: (p) => { setPeriodo(p); setRef(null); },
    passo: (n) => { if (dados?.inicio) setRef(periodoAo(dados.inicio, periodo, n)); },
  };
}

/** O cartão do próprio: os pontos, as estrelas, o lugar e quanto falta para a próxima estrela. */
function OsMeusPontos({ eu, dados, total }) {
  const p = proximaEstrela(eu.pontos, dados.limiares);
  return (
    <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(150deg,hsl(216_55%_16%)_0%,hsl(216_55%_26%)_55%,hsl(191_87%_30%)_100%)] p-5 text-white shadow-lg shadow-primary/10" data-meus-pontos>
      <span className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-amber-300/20 blur-3xl" aria-hidden="true" />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-white/75">Os seus pontos · {nomeDoPeriodo(dados.inicio, dados.periodo)}</p>
          <p className="mt-1 text-4xl font-bold tabular-nums leading-none">{Number(eu.pontos || 0).toLocaleString('pt-AO')}</p>
          <Estrelas n={eu.estrelas} tamanho="h-5 w-5" className="mt-2 [&_svg:not(.fill-amber-400)]:text-white/30" />
        </div>
        <div className="rounded-2xl bg-white/12 px-3 py-2 text-center" data-meu-lugar>
          <Trophy className="mx-auto h-5 w-5 text-amber-300" aria-hidden="true" />
          <p className="mt-1 text-lg font-bold leading-none tabular-nums">{lugar(eu.posicao)}</p>
          <p className="text-[11px] text-white/70">de {total}</p>
        </div>
      </div>
      <div className="relative mt-4">
        <span className="block h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
          <span className="block h-full rounded-full bg-amber-300" style={{ width: `${percentagemDaEstrela(eu.pontos, dados.limiares)}%` }} />
        </span>
        <p className="mt-1.5 text-xs text-white/80" data-proxima-estrela>
          {p.proxima === null ? 'Tem as 5 estrelas. Parabéns!' : `Faltam ${pontosTexto(p.faltam)} para a ${p.estrelas + 1}.ª estrela.`}
        </p>
      </div>
    </section>
  );
}

/**
 * O separador «Pontos» do colportor: os seus pontos do mês (ou do ano), as estrelas, de onde vêm, as insígnias e a
 * classificação de todos. Uma insígnia nova festeja-se uma vez (fica guardado no telemóvel).
 */
export default function PontuacaoDoColportor() {
  const { periodo, dados, erro, aCarregar, mudarPeriodo, passo } = useClassificacao();
  const [aberta, setAberta] = useState(null);
  const { toast } = useToast();
  const eu = dados?.eu || null;
  useEffect(() => {
    if (!eu?.id) return;
    for (const n of insigniasNovas(eu.id, eu.insignias)) {
      const g = insigniasGanhas({ [n.familia]: n.nivel }, dados.metas)[0];
      if (g) toast({ title: `Nova insígnia: ${g.nome} (${g.grau})`, description: `${g.titulo}. Continue assim!` });
    }
  }, [eu?.id, eu?.insignias, dados?.metas, toast]);

  if (erro && !dados) return <p className="rounded-2xl border p-4 text-sm text-muted-foreground" role="alert">{erro}</p>;
  if (!dados) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="A carregar os pontos" /></div>;
  const lista = dados.lista || [];
  return (
    <div className="space-y-4" data-pontuacao>
      <PeriodoDaPontuacao dados={dados} periodo={periodo} onPeriodo={mudarPeriodo} onPasso={passo} aCarregar={aCarregar} />
      {eu && <OsMeusPontos eu={eu} dados={dados} total={lista.length} />}
      {eu?.detalhe && (
        <section className="rounded-2xl border bg-card p-4" aria-labelledby="de-onde-vem">
          <h3 id="de-onde-vem" className="mb-3 flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />De onde vêm os pontos</h3>
          <DetalheDosPontos linha={eu} />
        </section>
      )}
      {eu && (
        <section className="rounded-2xl border bg-card p-4" aria-labelledby="as-insignias">
          <h3 id="as-insignias" className="mb-1 flex items-center gap-2 font-semibold"><Medal className="h-4 w-4 text-primary" aria-hidden="true" />As suas insígnias</h3>
          <p className="mb-3 text-xs text-muted-foreground">Contam desde que começou. Bronze, Prata, Ouro e Diamante.</p>
          <InsigniasDoColportor linha={eu} metas={dados.metas} />
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border bg-card" aria-labelledby="classificacao">
        <h3 id="classificacao" className="flex items-center justify-between border-b px-4 py-3 text-sm font-bold">
          <span className="flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />Classificação</span>
          <span className="text-xs font-normal text-muted-foreground">{lista.length} colportores</span>
        </h3>
        <Podio lista={lista} onEscolher={setAberta} />
        <ListaDaClassificacao lista={lista} onEscolher={setAberta} />
      </section>
      <ComoSeGanham dados={dados} />
      <FichaDaPontuacao linha={aberta} dados={dados} onFechar={() => setAberta(null)} />
    </div>
  );
}

/** No Início: as estrelas e os pontos do mês, e o lugar; toca para abrir o separador «Pontos». */
export function CartaoDosPontos({ onAbrir }) {
  const [dados, setDados] = useState(null);
  useEffect(() => {
    let vivo = true;
    carregarClassificacao('mes').then((d) => { if (vivo) setDados(d); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const eu = dados?.eu;
  if (!eu) return null;
  const p = proximaEstrela(eu.pontos, dados.limiares);
  const nIns = Object.values(eu.insignias || {}).filter((n) => Number(n) > 0).length;
  return (
    <button type="button" onClick={onAbrir} className="control-press flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/40" data-cartao-dos-pontos>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-600 dark:text-amber-300"><Trophy className="h-5 w-5" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
          {pontosTexto(eu.pontos)} este mês <Estrelas n={eu.estrelas} tamanho="h-3.5 w-3.5" />
        </span>
        <span className="block text-xs text-muted-foreground">
          {lugar(eu.posicao)} de {(dados.lista || []).length}
          {p.proxima !== null && ` · faltam ${p.faltam} para a ${p.estrelas + 1}.ª estrela`}
          {nIns > 0 && ` · ${nIns} ${nIns === 1 ? 'insígnia' : 'insígnias'}`}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}
