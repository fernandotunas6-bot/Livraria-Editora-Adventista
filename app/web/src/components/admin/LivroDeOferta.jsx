// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Gift, Pause, Pencil, Plus, Search, Send, Trash2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { AreaCarregando } from '@/components/ui/carregando';
import { listarLivros } from '@/lib/biblioteca';
import pb from '@/lib/dataClient';

const pedir = (rota, body) => pb.send(`/api/app/ofertas${rota}`, body ? { method: 'POST', body } : {});
const pessoas = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' }) : '');
const MENSAGEM = 'Queremos oferecer-lhe um livro.\n\nAbre logo no site, no telemóvel ou no computador. Também o pode descarregar em PDF, para ler sem internet ou partilhar com a família.';

/** Uma linha que diz em que ponto está a oferta. */
export function estadoDaOferta(o) {
  const falhas = o.falhados ? ` · ${o.falhados} não chegaram` : '';
  if (o.status === 'enviada') return `Enviada a ${pessoas(o.enviados)}${o.finished_at ? `, até ${dia(o.finished_at)}` : ''}${falhas}`;
  if (o.status === 'a_enviar') return `A enviar: ${o.enviados} de ${o.total}, até ${o.per_day} por dia${falhas}`;
  if (o.status === 'parada') return `Parada: ${o.enviados} de ${o.total} já receberam${falhas}`;
  return 'Por enviar';
}

function EscolherLivro({ livro, onEscolher }) {
  const [q, setQ] = useState('');
  const [achados, setAchados] = useState([]);
  const [aMudar, setAMudar] = useState(!livro);
  useEffect(() => {
    if (!aMudar) return undefined;
    let vivo = true;
    const t = setTimeout(() => {
      listarLivros({ q: q.trim(), area: q.trim() ? '' : 'ellen-white', lingua: q.trim() ? '' : 'pt' }, { limite: 6 })
        .then((r) => vivo && setAchados(r.livros)).catch(() => vivo && setAchados([]));
    }, q ? 300 : 0);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, aMudar]);
  if (!aMudar) {
    return (
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{livro.title}</p><p className="truncate text-sm text-muted-foreground">{livro.author}</p></div>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAMudar(true)}>Mudar</Button>
      </div>
    );
  }
  return (
    <div className="rounded-lg border">
      <label className="flex items-center gap-2 border-b px-3">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procurar na Biblioteca" aria-label="Procurar o livro" className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      <ul className="max-h-52 overflow-y-auto p-1">
        {achados.map((l) => (
          <li key={l.id}>
            <button type="button" onClick={() => { onEscolher(l); setAMudar(false); }} className="block w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
              <span className="block truncate font-medium">{l.title}</span><span className="block truncate text-xs text-muted-foreground">{l.author}</span>
            </button>
          </li>
        ))}
        {!achados.length && <li className="px-2 py-3 text-sm text-muted-foreground">Nenhum livro com esse nome.</li>}
      </ul>
    </div>
  );
}

function Editor({ oferta, publico, falta, onFechar, onGravada }) {
  const [f, setF] = useState(() => ({ subject: 'Um livro para si', message: MENSAGEM, audience: 'clientes', per_day: 250, livro: null, ...oferta }));
  const [email, setEmail] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const so = !!oferta.id && oferta.status !== 'rascunho'; // já começou: o email é igual para todos
  const corpo = { id: oferta.id, download_id: f.livro?.id || '', subject: f.subject, message: f.message, audience: f.audience, per_day: Number(f.per_day) };
  const pedido = useRef(corpo);
  pedido.current = corpo;

  useEffect(() => {
    if (!f.livro?.id) { setEmail(null); return undefined; }
    let vivo = true;
    const t = setTimeout(() => { pedir('/ver', pedido.current).then((r) => vivo && setEmail(r)).catch(() => {}); }, 500);
    return () => { vivo = false; clearTimeout(t); };
  }, [f.livro?.id, f.subject, f.message]);

  async function fazer(qual) {
    setOcupado(qual);
    try {
      if (qual === 'teste') {
        const r = await pedir('/teste', corpo);
        toast.success(`Teste enviado para ${r.para}.`);
      } else {
        await pedir('', corpo);
        toast.success('Oferta guardada.');
        onGravada();
      }
    } catch (e) { toast.error(e.message); } finally { setOcupado(''); }
  }
  const campo = (k) => ({ id: `oferta-${k}`, value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Livro de oferta</DialogTitle>
          <DialogDescription>Nada sai ao guardar. O envio aos clientes tem um botão próprio.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="space-y-4">
            {!so && (
              <>
                <EscolherLivro livro={f.livro} onEscolher={(livro) => setF({ ...f, livro })} />
                <div className="space-y-1.5"><Label htmlFor="oferta-subject">Assunto</Label><Input {...campo('subject')} maxLength={150} /></div>
                <div className="space-y-1.5"><Label htmlFor="oferta-message">Mensagem</Label><Textarea {...campo('message')} rows={7} maxLength={3000} /></div>
                <RadioGroup value={f.audience} onValueChange={(audience) => setF({ ...f, audience })} aria-label="Quem recebe" className="gap-0 divide-y rounded-lg border">
                  {[['clientes', 'Quem já comprou'], ['todos', 'Quem comprou, tem conta ou assinou a newsletter']].map(([id, nome]) => (
                    <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm">
                      <RadioGroupItem value={id} /><span className="flex-1">{nome}</span><span className="tabular-nums text-muted-foreground">{publico?.[id] ?? 0}</span>
                    </label>
                  ))}
                </RadioGroup>
              </>
            )}
            <div className="flex items-center gap-3 text-sm">
              <Label htmlFor="oferta-per_day">Até quantos por dia</Label>
              <Input {...campo('per_day')} type="number" min={1} max={20000} className="w-24" />
            </div>
          </div>
          <div className="min-h-64 overflow-hidden rounded-lg border bg-[#f6f1e6]">
            {email ? <iframe title="O email" srcDoc={email.html} sandbox="" className="block h-[440px] w-full lg:h-full lg:min-h-[480px]" />
              : <p className="grid h-full min-h-64 place-items-center px-6 text-center text-sm text-editorial-tinta-suave">{f.livro ? 'A preparar o email…' : 'Escolha um livro para ver o email.'}</p>}
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={!!ocupado || !!falta || !f.livro} onClick={() => fazer('teste')}>{ocupado === 'teste' ? 'A enviar…' : 'Enviar um teste para mim'}</Button>
          <Button type="button" disabled={!!ocupado || !f.livro} onClick={() => fazer('gravar')}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Oferecer por email um livro da Biblioteca (rotas /ofertas da Edge Function; docs/LIVRO-DE-OFERTA.md). */
export default function LivroDeOferta() {
  const [d, setD] = useState(null);
  const [erro, setErro] = useState('');
  const [editar, setEditar] = useState(null);
  const [confirmar, setConfirmar] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(() => pedir('').then((r) => { setD(r); setErro(''); }).catch((e) => setErro(e.message)), []);
  useEffect(() => { carregar(); }, [carregar]);
  const aEnviar = d?.ofertas.some((o) => o.status === 'a_enviar');
  useEffect(() => {
    if (!aEnviar) return undefined;
    const t = setInterval(carregar, 60_000);
    return () => clearInterval(t);
  }, [aEnviar, carregar]);

  async function agir(rota, o, dito) {
    setOcupado(true);
    try { await pedir(rota, { id: o.id }); toast.success(dito); setConfirmar(null); await carregar(); }
    catch (e) { toast.error(e.message); } finally { setOcupado(false); }
  }
  if (erro) return <p className="rounded-xl border p-6 text-sm text-muted-foreground">{erro} <Button size="sm" variant="link" onClick={carregar}>Tentar outra vez</Button></p>;
  if (!d) return <AreaCarregando texto="A carregar as ofertas…" />;
  const quantos = confirmar ? (confirmar.status === 'parada' ? confirmar.por_enviar : d.publico[confirmar.audience]) : 0;
  return (
    <section className="space-y-4" data-livro-de-oferta="">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">O livro chega por email com o nome da pessoa, abre no site e pode ser descarregado. Quem pediu para não receber fica de fora.</p>
        <Button size="sm" onClick={() => setEditar({})}><Plus className="h-4 w-4" /> Nova oferta</Button>
      </div>
      {d.falta && <p className="rounded-lg bg-estado-aviso-fundo px-3 py-2 text-sm text-estado-aviso" role="status">Ainda não é possível enviar. {d.falta}</p>}
      {d.ofertas.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border py-14 text-center text-muted-foreground"><Gift className="h-9 w-9 opacity-50" /><p>Ainda não ofereceu nenhum livro.</p></div>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {d.ofertas.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold">{o.livro?.title || 'O livro já não está na Biblioteca'}</p>
                <p className="truncate text-sm text-muted-foreground">{o.subject}</p>
                <p className="mt-1 text-sm tabular-nums">{estadoDaOferta(o)}</p>
                {o.status === 'a_enviar' && (
                  <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Emails enviados" aria-valuemin={0} aria-valuemax={o.total} aria-valuenow={o.enviados}>
                    <div className="h-full rounded-full bg-editorial-petroleo" style={{ width: `${o.total ? Math.round((o.enviados / o.total) * 100) : 0}%` }} />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {o.status === 'rascunho' && <Button size="icon" variant="ghost" aria-label="Apagar a oferta" disabled={ocupado} onClick={() => agir('/apagar', o, 'Oferta apagada.')}><Trash2 className="h-4 w-4" /></Button>}
                {o.status !== 'enviada' && <Button size="sm" variant="outline" onClick={() => setEditar(o)}><Pencil className="h-4 w-4" /> {o.status === 'rascunho' ? 'Ver e editar' : 'Limite por dia'}</Button>}
                {o.status === 'a_enviar' && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => agir('/parar', o, 'Envio parado.')}><Pause className="h-4 w-4" /> Parar</Button>}
                {['rascunho', 'parada'].includes(o.status) && <Button size="sm" disabled={!!d.falta || !o.livro} onClick={() => setConfirmar(o)}><Send className="h-4 w-4" /> {o.status === 'parada' ? 'Continuar' : 'Enviar aos clientes'}</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editar && <Editor oferta={editar} publico={d.publico} falta={d.falta} onFechar={() => setEditar(null)} onGravada={() => { setEditar(null); carregar(); }} />}
      <Dialog open={!!confirmar} onOpenChange={(v) => !v && setConfirmar(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enviar «{confirmar?.livro?.title}» a {pessoas(quantos)}?</DialogTitle>
            <DialogDescription>Sai aos poucos, até {confirmar?.per_day} por dia, entre as 8h e as 20h. Pode parar a meio, mas o que já saiu não volta atrás.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmar(null)}>Cancelar</Button>
            <Button disabled={ocupado} onClick={() => agir('/enviar', confirmar, 'O envio começou.')}>Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
