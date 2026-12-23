// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Loader2, X } from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import { listarLivros } from '@/lib/biblioteca';
import { contarDias, dataFinal, dataPorExtenso, DIAS, hojeEmLuanda, somarDias, TODOS_OS_DIAS } from '@/lib/planoDeLeitura';

function EscolherLivro({ estante, onEscolher }) {
  const [q, setQ] = useState('');
  const [livros, setLivros] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setLivros([]); return undefined; }
    let vivo = true;
    const t = setTimeout(() => listarLivros({ q: q.trim() }, { limite: 6 }).then((r) => { if (vivo) setLivros(r.livros); }).catch(() => {}), 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [q]);
  const lista = q.trim().length < 2 ? (estante || []).slice(0, 4).map((r) => ({ ...r.livro, pages: r.total || r.livro.pages, pagina: r.finished_at ? 0 : r.page })) : livros;
  return (
    <div className="space-y-2">
      <Label htmlFor="plano-livro">Livro</Label>
      <Input id="plano-livro" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar na Biblioteca" autoComplete="off" />
      {lista.length > 0 && (
        <ul className="divide-y divide-editorial-filete rounded-lg border border-editorial-filete" aria-label={q ? 'Livros encontrados' : 'Na sua estante'}>
          {lista.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => onEscolher(l)} className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-editorial-tela">
                <CapaTipografica livro={l} mini className="w-6 shrink-0" />
                <span className="min-w-0"><span className="block truncate font-medium text-editorial-tinta">{l.title}</span>{l.author && <span className="block truncate text-xs text-editorial-tinta-suave">{l.author}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const OPCOES = [{ id: 'livro', nome: 'Um livro' }, { id: 'licao', nome: 'A lição' }, { id: 'proprio', nome: 'Outra leitura' }];

/**
 * Criar um plano: o que ler, quanto por dia (ou até quando), em que dias e a que hora lembrar. `inicial`: `{ kind, livro }`.
 * `trimestre`: o da lição, à parte porque chega da rede depois de a janela abrir e não pode apagar o que já se escreveu.
 * `onCriar(plano)` devolve `''` ou a mensagem de erro.
 */
export default function PlanoDialog({ aberto, onFechar, inicial, trimestre = null, estante, onCriar }) {
  const hoje = hojeEmLuanda();
  const [tipo, setTipo] = useState('livro');
  const [livro, setLivro] = useState(null);
  const [titulo, setTitulo] = useState('');
  const [paginas, setPaginas] = useState('');
  const [lidas, setLidas] = useState(0);
  const [modo, setModo] = useState('ritmo');
  const [porDia, setPorDia] = useState(10);
  const [fim, setFim] = useState(somarDias(hoje, 30));
  const [semana, setSemana] = useState(TODOS_OS_DIAS);
  const [hora, setHora] = useState('06:00');
  const [lembrar, setLembrar] = useState(true);
  const [erro, setErro] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  const escolher = (l) => { setLivro(l); setPaginas(l.pages ? String(l.pages) : ''); setLidas(l.pagina > 1 ? l.pagina - 1 : 0); };
  useEffect(() => {
    if (!aberto) return;
    setErro('');
    setTipo(inicial?.kind || 'livro');
    setTitulo('');
    if (inicial?.livro) escolher(inicial.livro); else { setLivro(null); setPaginas(''); setLidas(0); }
    if (inicial?.kind === 'licao') setPorDia(15); else setPorDia(10);
  }, [aberto, inicial]);

  const emMinutos = tipo !== 'livro';
  const total = Number(paginas) || 0;
  const falta = Math.max(total - lidas, 0);
  const contas = useMemo(() => {
    if (!semana.length) return null;
    if (tipo === 'licao') return { fim: trimestre?.ate || somarDias(hoje, 90), porDia };
    if (emMinutos) return { fim, porDia };
    if (!falta) return null;
    if (modo === 'data') { const n = fim >= hoje ? contarDias(hoje, fim, semana) : 0; return n ? { fim, porDia: Math.ceil(falta / n) } : null; }
    return { fim: dataFinal({ paginas: falta, porDia: Math.max(Number(porDia) || 1, 1), inicio: hoje, semana }), porDia };
  }, [semana, tipo, trimestre, hoje, porDia, emMinutos, fim, falta, modo]);

  const mudarDia = (n) => setSemana((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n].sort()));
  const nome = tipo === 'livro' ? livro?.title : tipo === 'licao' ? `Lição da Escola Sabatina${trimestre ? `: ${trimestre.title}` : ''}` : titulo.trim();

  const criar = async (e) => {
    e.preventDefault();
    if (!nome) { setErro(tipo === 'livro' ? 'Escolha o livro.' : 'Diga o que vai ler.'); return; }
    if (tipo === 'livro' && !total) { setErro('Diga quantas páginas tem o livro.'); return; }
    if (!semana.length) { setErro('Escolha pelo menos um dia da semana.'); return; }
    if (!contas) { setErro(falta ? 'Escolha uma data mais à frente.' : 'Já leu todas as páginas deste livro.'); return; }
    setAGuardar(true);
    setErro(await onCriar({
      kind: tipo, title: nome.slice(0, 200), download_id: tipo === 'livro' ? livro.id : null, unit: emMinutos ? 'minutos' : 'paginas',
      total: emMinutos ? Math.max(Number(porDia) || 15, 1) : total, progress: emMinutos ? 0 : lidas, weekdays: semana, start_date: hoje, end_date: contas.fim, remind_at: lembrar ? hora : null,
    }) || '');
    setAGuardar(false);
  };
  const escolha = (activo) => `flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md px-2 text-center text-sm font-medium focus-within:ring-2 focus-within:ring-editorial-petroleo ${activo ? 'bg-editorial-papel text-editorial-tinta shadow-xs' : 'text-editorial-tinta-suave'}`;

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto bg-editorial-papel sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl text-editorial-tinta">Novo plano de leitura</DialogTitle>
          <DialogDescription>Dividimos a leitura pelos dias. Se falhar um, o plano refaz-se sozinho.</DialogDescription>
        </DialogHeader>
        <form onSubmit={criar} className="space-y-5" noValidate>
          <fieldset className="flex gap-1 rounded-lg bg-editorial-tela p-1">
            <legend className="sr-only">O que vai ler</legend>
            {OPCOES.map((o) => <label key={o.id} className={escolha(tipo === o.id)}><input type="radio" name="tipo-do-plano" className="sr-only" checked={tipo === o.id} onChange={() => { setTipo(o.id); setPorDia(o.id === 'livro' ? 10 : 15); }} />{o.nome}</label>)}
          </fieldset>

          {tipo === 'livro' && (livro ? (
            <div className="flex items-center gap-3 rounded-lg border border-editorial-filete p-3">
              <CapaTipografica livro={livro} mini className="w-9 shrink-0" />
              <p className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 block font-semibold text-editorial-tinta">{livro.title}</span>{lidas > 0 && <span className="text-xs text-editorial-tinta-suave">Continua a partir da página {lidas + 1}</span>}</p>
              <Button type="button" variant="ghost" size="icon" aria-label="Escolher outro livro" onClick={() => setLivro(null)}><X className="h-4 w-4" aria-hidden="true" /></Button>
            </div>
          ) : <EscolherLivro estante={estante} onEscolher={escolher} />)}
          {tipo === 'livro' && livro && !livro.pages && (
            <div className="space-y-2"><Label htmlFor="plano-paginas">Quantas páginas tem</Label><Input id="plano-paginas" type="number" inputMode="numeric" min={1} max={20000} value={paginas} onChange={(e) => setPaginas(e.target.value)} /><p className="text-xs text-editorial-tinta-suave">Vê-se no fundo do leitor, ao abrir o livro.</p></div>
          )}
          {tipo === 'licao' && <p className="flex items-start gap-3 rounded-lg border border-editorial-filete p-3 text-sm text-editorial-tinta"><BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-editorial-ouro" aria-hidden="true" /> {trimestre ? `${trimestre.title}, até ao fim do trimestre.` : 'Um pouco da lição em cada dia, até ao fim do trimestre.'}</p>}
          {tipo === 'proprio' && <div className="space-y-2"><Label htmlFor="plano-titulo">O que vai ler</Label><Input id="plano-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} placeholder="Bíblia, livro em papel, devocional…" /></div>}

          {tipo === 'livro' && (
            <fieldset className="space-y-3">
              <legend className="sr-only">Ritmo</legend>
              <div className="flex gap-1 rounded-lg bg-editorial-tela p-1">
                <label className={escolha(modo === 'ritmo')}><input type="radio" name="modo-do-plano" className="sr-only" checked={modo === 'ritmo'} onChange={() => setModo('ritmo')} />Páginas por dia</label>
                <label className={escolha(modo === 'data')}><input type="radio" name="modo-do-plano" className="sr-only" checked={modo === 'data'} onChange={() => setModo('data')} />Acabar numa data</label>
              </div>
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {(emMinutos || modo === 'ritmo') && <div className="space-y-2"><Label htmlFor="plano-dia">{emMinutos ? 'Minutos por dia' : 'Páginas por dia'}</Label><Input id="plano-dia" type="number" inputMode="numeric" min={1} max={500} value={porDia} onChange={(e) => setPorDia(e.target.value)} /></div>}
            {((tipo === 'livro' && modo === 'data') || tipo === 'proprio') && <div className="space-y-2"><Label htmlFor="plano-fim">Até</Label><Input id="plano-fim" type="date" min={hoje} max={somarDias(hoje, 1095)} value={fim} onChange={(e) => setFim(e.target.value)} /></div>}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-medium text-editorial-tinta">Dias de leitura</legend>
            <div className="flex justify-between gap-1">
              {DIAS.map((d) => (
                <label key={d.n} className={`grid h-11 w-11 cursor-pointer place-items-center rounded-full border text-sm font-semibold focus-within:ring-2 focus-within:ring-editorial-petroleo focus-within:ring-offset-2 ${semana.includes(d.n) ? 'border-editorial-petroleo bg-editorial-petroleo text-white' : 'border-editorial-filete text-editorial-tinta-suave'}`}>
                  <input type="checkbox" className="sr-only" checked={semana.includes(d.n)} onChange={() => mudarDia(d.n)} /><span aria-hidden="true">{d.letra}</span><span className="sr-only">{d.nome}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex min-h-11 flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-editorial-tinta"><input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} className="h-5 w-5 accent-editorial-petroleo" /> Lembrar-me às</label>
            <Input type="time" aria-label="Hora do lembrete" value={hora} disabled={!lembrar} onChange={(e) => setHora(e.target.value)} className="w-32" />
          </div>

          {contas && nome && (
            <p className="rounded-lg bg-editorial-tela p-3 text-sm text-editorial-tinta" aria-live="polite">
              {emMinutos ? <>{Number(porDia) || 15} minutos por dia, até <strong>{dataPorExtenso(contas.fim)}</strong>.</> : <>{contas.porDia} {Number(contas.porDia) === 1 ? 'página' : 'páginas'} por dia. Acaba a <strong>{dataPorExtenso(contas.fim)}</strong>.</>}
            </p>
          )}
          {erro && <p role="alert" className="text-sm font-medium text-destructive">{erro}</p>}
          <Button type="submit" size="lg" disabled={aGuardar} className="w-full bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90">{aGuardar && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Criar o plano</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
