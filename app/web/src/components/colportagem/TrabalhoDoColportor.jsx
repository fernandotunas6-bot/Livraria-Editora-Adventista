// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CloudOff, Minus, Pause, Play, Plus, Square, Timer, Trash2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { deleteWorkSession, loadMyWorkSessions, saveWorkSession } from '@/lib/colporteurApi';
import { duracao, semanaDaSessao, somaDasSessoes } from '@/lib/colporteurMissoes';
import { weekLabel, weekStart } from '@/lib/colporteurReports';
import {
  CONTADORES, comecar, contar, continuar, emPausa, enviarFila, gravarFila, gravarSessao, lerFila, lerSessao, msTrabalhados, pausar,
  porNaFila, relogio, sessaoAMao, terminar,
} from '@/lib/trabalhoColportor';
import { eAppNativa } from '@/lib/nativeApp';
import { abrirNoColportor, definirAbrirNoColportor } from '@/lib/versaoNativa';
import { useModoColportor } from '@/hooks/useModoColportor';

const hojeEmAngola = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const horaDeAngola = (iso) => new Date(Date.parse(iso) + 3600000).toISOString().slice(11, 16);
const diaDeAngola = (iso) => {
  const d = new Date(Date.parse(iso) + 3600000).toISOString().slice(0, 10);
  return `${d.slice(8, 10)}/${d.slice(5, 7)}`;
};

/**
 * «Trabalho»: o colportor começa o dia com um toque, vai registando o que faz, e no fim as horas e os números vão para o
 * relatório da semana. Funciona sem Internet: a sessão vive no telemóvel e segue quando a ligação voltar.
 */
export default function TrabalhoDoColportor({ me, onSessoes }) {
  const { toast } = useToast();
  const [sessao, setSessao] = useState(() => lerSessao(me.id));
  const [fila, setFila] = useState(() => lerFila(me.id));
  const [enviadas, setEnviadas] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const [aMao, setAMao] = useState(null);
  const [aEnviar, setAEnviar] = useState(false);
  const [abrirAqui, setAbrirAqui] = useState(() => abrirNoColportor());
  // No modo colportor a app abre sempre aqui: a escolha só é para quem também é da equipa.
  const modoColportor = useModoColportor();

  // o relógio anda de segundo a segundo enquanto há trabalho a correr
  useEffect(() => {
    if (!sessao || emPausa(sessao)) return undefined;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sessao]);

  const mudarSessao = (s) => { setSessao(s); gravarSessao(me.id, s); setAgora(Date.now()); };
  const mudarFila = (f) => { setFila(f); gravarFila(me.id, f); };

  const carregar = useCallback(async () => {
    try {
      const s = await loadMyWorkSessions();
      setEnviadas(s);
      onSessoes?.(s);
    } catch {
      setEnviadas((x) => x || []);
    }
  }, [onSessoes]);

  // envia o que está na fila (ao abrir, quando a Internet volta, e depois de terminar)
  const despachar = useCallback(async () => {
    const atual = lerFila(me.id);
    if (!atual.length) return;
    setAEnviar(true);
    const r = await enviarFila(atual, saveWorkSession);
    setAEnviar(false);
    mudarFila(r.fila);
    if (r.enviadas) await carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mudarFila só escreve o estado e o telemóvel
  }, [me.id, carregar]);

  useEffect(() => { carregar().then(despachar); }, [carregar, despachar]);
  useEffect(() => {
    const online = () => { despachar(); };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [despachar]);

  const fechar = () => {
    const pronta = terminar(sessao, Date.now());
    mudarSessao(null);
    mudarFila(porNaFila(lerFila(me.id), pronta));
    toast({ title: `Trabalho registado: ${duracao(pronta.minutes)}.`, description: navigator.onLine === false ? 'Segue para a livraria quando houver Internet.' : undefined });
    despachar();
  };

  const gravarAMao = () => {
    const r = sessaoAMao(aMao);
    if (r.erro) { toast({ variant: 'destructive', title: r.erro }); return; }
    mudarFila(porNaFila(lerFila(me.id), r.sessao));
    setAMao(null);
    toast({ title: `Registado: ${duracao(r.sessao.minutes)} a ${diaDeAngola(r.sessao.started_at)}.` });
    despachar();
  };

  const apagar = async (s) => {
    if (fila.some((x) => x.client_id === s.client_id)) {
      mudarFila(fila.filter((x) => x.client_id !== s.client_id));
      return;
    }
    try {
      await deleteWorkSession(s.client_id);
      await carregar();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível apagar', description: err.message });
    }
  };

  const semana = weekStart(hojeEmAngola());
  const todas = useMemo(() => {
    const porId = new Map((enviadas || []).map((s) => [s.client_id, { ...s, naFila: false }]));
    for (const s of fila) porId.set(s.client_id, { ...s, naFila: true });
    return [...porId.values()].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
  }, [enviadas, fila]);
  const daSemana = todas.filter((s) => semanaDaSessao(s) === semana);
  const soma = somaDasSessoes(todas, semana);
  const pausado = emPausa(sessao);

  return (
    <div className="space-y-5">
      {/* o trabalho a correr */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-live="polite">
        {!sessao ? (
          <div className="flex flex-col items-center gap-3 pt-4 text-center">
            <Timer className="h-10 w-10 text-primary" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">Ao sair para o trabalho, carregue em «Começar». O tempo conta mesmo com a aplicação fechada ou sem Internet.</p>
            <Button size="lg" className="h-14 w-full max-w-xs text-base" onClick={() => mudarSessao(comecar())}>
              <Play className="h-5 w-5" />Começar o trabalho
            </Button>
            <Button variant="link" size="sm" className="mx-auto" onClick={() => setAMao({ dia: hojeEmAngola(), inicio: '08:00', fim: '12:00', contadores: {}, place: '' })}>
              Esqueci-me de começar: registar à mão
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">{pausado ? 'Em pausa' : 'A trabalhar'} desde as {horaDeAngola(new Date(sessao.inicio).toISOString())}</p>
              <p className="font-mono text-5xl font-bold tabular-nums" data-relogio="">{relogio(msTrabalhados(sessao, agora))}</p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {CONTADORES.map(([k, label, dica]) => (
                <div key={k} className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{label}</span>
                    {dica && <span className="block text-xs text-muted-foreground">{dica}</span>}
                  </span>
                  <span className="flex items-center gap-1">
                    <Button type="button" size="icon" variant="outline" className="h-10 w-10" aria-label={`Menos ${label.toLowerCase()}`} onClick={() => mudarSessao(contar(sessao, k, -1))}><Minus className="h-4 w-4" /></Button>
                    <span className="w-9 text-center text-xl font-bold tabular-nums" data-contador={k}>{sessao.contadores[k]}</span>
                    <Button type="button" size="icon" className="h-10 w-10" aria-label={`Mais ${label.toLowerCase()}`} onClick={() => mudarSessao(contar(sessao, k, 1))}><Plus className="h-4 w-4" /></Button>
                  </span>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trabalho-local">Onde está a trabalhar (opcional)</Label>
              <Input id="trabalho-local" value={sessao.place} maxLength={120} placeholder="Bairro, rua, mercado…" onChange={(e) => mudarSessao({ ...sessao, place: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {pausado
                ? <Button size="lg" variant="outline" className="h-12" onClick={() => mudarSessao(continuar(sessao))}><Play className="h-4 w-4" />Continuar</Button>
                : <Button size="lg" variant="outline" className="h-12" onClick={() => mudarSessao(pausar(sessao))}><Pause className="h-4 w-4" />Pausa</Button>}
              <Button size="lg" className="h-12" onClick={fechar}><Square className="h-4 w-4" />Terminar</Button>
            </div>
          </div>
        )}
      </section>

      {/* à mão */}
      {aMao && (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <h2 className="font-semibold">Registar trabalho à mão</h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1"><Label htmlFor="mao-dia" className="text-xs">Dia</Label><Input id="mao-dia" type="date" value={aMao.dia} max={hojeEmAngola()} onChange={(e) => setAMao({ ...aMao, dia: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="mao-inicio" className="text-xs">Início</Label><Input id="mao-inicio" type="time" value={aMao.inicio} onChange={(e) => setAMao({ ...aMao, inicio: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="mao-fim" className="text-xs">Fim</Label><Input id="mao-fim" type="time" value={aMao.fim} onChange={(e) => setAMao({ ...aMao, fim: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {CONTADORES.map(([k, label]) => (
              <div key={k} className="space-y-1">
                <Label htmlFor={`mao-${k}`} className="text-xs">{label}</Label>
                <Input id={`mao-${k}`} type="number" inputMode="numeric" min={0} value={aMao.contadores[k] ?? ''} onChange={(e) => setAMao({ ...aMao, contadores: { ...aMao.contadores, [k]: e.target.value } })} />
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={gravarAMao}>Registar</Button>
            <Button variant="outline" onClick={() => setAMao(null)}>Cancelar</Button>
          </div>
        </section>
      )}

      {/* a fila */}
      {fila.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/40">
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {fila.length} {fila.length === 1 ? 'sessão está' : 'sessões estão'} no telemóvel {aEnviar ? 'a seguir para a livraria…' : 'à espera de Internet.'}
            {' '}Seguem sozinhas quando a ligação voltar.
            {!aEnviar && <Button variant="link" size="sm" className="h-auto p-0 pl-1" onClick={despachar}>Enviar agora</Button>}
          </span>
        </p>
      )}

      {/* a semana */}
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Esta semana ({weekLabel(semana)})</h2>
          <p className="text-sm text-muted-foreground">{duracao(soma.minutos)} · {soma.visits} visitas · {soma.prayers} orações · {soma.bible_studies} estudos</p>
        </div>
        {daSemana.length === 0 ? (
          <p className="text-sm text-muted-foreground">{enviadas === null ? 'A carregar…' : 'Ainda sem trabalho registado esta semana.'}</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {daSemana.map((s) => (
              <li key={s.client_id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{diaDeAngola(s.started_at)} · {horaDeAngola(s.started_at)}–{horaDeAngola(s.ended_at)}</span>
                  <span className="text-muted-foreground"> · {duracao(s.minutes)}{s.visits ? ` · ${s.visits} visitas` : ''}{s.source === 'manual' ? ' · à mão' : ''}</span>
                  {s.place && <span className="block truncate text-xs text-muted-foreground">{s.place}</span>}
                  {s.naFila && <span className="block text-xs text-amber-700 dark:text-amber-400">{s.erro ? `Recusada: ${s.erro}` : 'No telemóvel, por enviar'}</span>}
                </span>
                <Button type="button" size="icon" variant="ghost" aria-label="Apagar esta sessão" onClick={() => apagar(s)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">No separador «Relatório da semana», carregue em «Usar o que contei» para passar estas horas e estes números para o relatório da semana.</p>
      </section>

      {eAppNativa() && !modoColportor && (
        <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={abrirAqui} onChange={(e) => { setAbrirAqui(e.target.checked); definirAbrirNoColportor(e.target.checked); }} />
          <span>Abrir a aplicação aqui<span className="block text-xs text-muted-foreground">Ao abrir a aplicação, começa no Trabalho em vez da loja.</span></span>
        </label>
      )}
    </div>
  );
}
