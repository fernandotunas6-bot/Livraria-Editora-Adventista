// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Loader2, Plus } from '@/icones';
import { BookPicker } from '@/components/community/PostComposer';
import { AdminViewNav, useSectionView } from '@/components/admin/shell/AdminViewNav';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';
import { AreaCarregando } from '@/components/ui/carregando';
import { Button } from '@/components/ui/button';
import { CampoKz } from '@/components/ui/campo-kz';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { diaPorExtenso, frasesDasRegras, kwanzas } from '@/lib/casa';
import {
  anularVale, definirEdicaoSeguinte, gravarMomento, gravarRegras, listarProcurados, listarVales, oferecerVale, painelDaCasa, responderProcurado,
} from '@/lib/casaPainel';

/** Corre uma acção, diz o que aconteceu e devolve se correu bem. */
function useAccao() {
  const { toast } = useToast();
  const [ocupado, setOcupado] = useState(false);
  const agir = useCallback(async (fn, dito) => {
    setOcupado(true);
    try {
      const r = await fn();
      toast({ title: typeof dito === 'function' ? dito(r) : dito });
      return true;
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
      return false;
    } finally { setOcupado(false); }
  }, [toast]);
  return [agir, ocupado];
}

const REGRAS = [
  { id: 'compras', nome: 'Um vale a cada tantas compras', nota: 'Conta todas as compras pagas da conta. O vale sai na próxima que fizer a conta certa.', campos: ['cada', 'valor', 'minimo', 'dias'] },
  { id: 'amigo', nome: 'Trazer um amigo', nota: 'O vale de quem convida só sai quando o amigo paga a primeira compra.', campos: ['valor', 'valor_amigo', 'minimo', 'dias'] },
  { id: 'regresso', nome: 'Vale de regresso', nota: 'Vai na mensagem a quem já não compra há algum tempo.', campos: ['valor', 'minimo', 'dias'] },
];
const CAMPOS = { cada: 'A cada quantas compras', valor: 'Valor do vale (Kz)', valor_amigo: 'Vale para o amigo (Kz)', minimo: 'Compra mínima (Kz)', dias: 'Validade (dias)' };

function Regras({ dados, recarregar }) {
  const [f, setF] = useState(dados.regras);
  const [agir, ocupado] = useAccao();
  useEffect(() => setF(dados.regras), [dados.regras]);
  const mudar = (id, k, v) => setF((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const gravar = async (e) => { e.preventDefault(); if (await agir(() => gravarRegras(f), 'Regras gravadas')) recarregar(); };
  const { vales, amigos } = dados;
  return (
    <form onSubmit={gravar} className="space-y-5">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        {[['Vales por usar', vales.activos, kwanzas(vales.activos_valor)], ['Usados em 30 dias', vales.usados, kwanzas(vales.usados_valor)], ['Amigos que vieram', amigos.vieram, 'pelos convites'], ['Amigos que compraram', amigos.compraram, 'primeira compra paga']].map(([t, n, nota]) => (
          <div key={t} className="bg-card p-4"><dt className="text-xs text-muted-foreground">{t}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{n}</dd><dd className="text-xs text-muted-foreground">{nota}</dd></div>
        ))}
      </dl>
      <div className="divide-y rounded-xl border bg-card">
        {REGRAS.map((r) => {
          const v = f[r.id];
          const frase = v.ligado && Number(v.valor) > 0 ? frasesDasRegras({ [r.id]: v })[0]?.texto : '';
          return (
            <div key={r.id} className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <Label htmlFor={`regra-${r.id}`} className="cursor-pointer font-normal"><span className="block font-semibold">{r.nome}</span><span className="block text-sm text-muted-foreground">{r.nota}</span></Label>
                <Switch id={`regra-${r.id}`} checked={v.ligado} onCheckedChange={(x) => mudar(r.id, 'ligado', x)} />
              </div>
              {v.ligado && (
                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {r.campos.map((k) => {
                    const Campo = k === 'cada' || k === 'dias' ? Input : CampoKz;
                    return (
                      <div key={k} className="space-y-1.5">
                        <Label htmlFor={`${r.id}-${k}`} className="text-xs">{CAMPOS[k]}</Label>
                        <Campo id={`${r.id}-${k}`} {...(Campo === Input ? { type: 'number', min: k === 'dias' ? 7 : 2, max: k === 'dias' ? 365 : 100 } : {})} required={k === 'valor'} value={v[k]} onChange={(e) => mudar(r.id, k, e.target.value)} />
                      </div>
                    );
                  })}
                </div>
              )}
              {frase && <p className="mt-3 rounded-lg bg-muted/50 px-3 py-2 text-sm"><span className="text-muted-foreground">O cliente lê:</span> {frase}</p>}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={ocupado}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Gravar as regras</Button>
        <p className="text-sm text-muted-foreground">O que ligar aparece logo na <Link to="/cliente-da-casa" className="font-medium text-primary hover:underline">página do Cliente da casa</Link>. Desligar não tira os vales já dados.</p>
      </div>
    </form>
  );
}

const NOMES = {
  continua: 'Receber sempre: está na hora', desejos: 'Um desejo entrou em promoção', seguidos: 'Chegou um livro do autor que segue', procurado: 'Resposta ao livro procurado',
  vale: 'Recebeu um vale', 'vale-caduca': 'O vale está a acabar', carrinho: 'Carrinho por acabar', entregue: 'Pedir opinião depois da entrega', regresso: 'Já não compra há algum tempo', aniversario: 'Aniversário da primeira compra',
};
const ESPERA = { carrinho: 'Dias parado até avisar', entregue: 'Dias depois da entrega', regresso: 'Dias sem comprar', 'vale-caduca': 'Dias antes de acabar' };
const VARIAVEIS = { continua: '{nome} {livro}', desejos: '{nome} {livro} {valor}', seguidos: '{nome} {autor} {livro}', procurado: '{nome} {resposta}', vale: '{nome} {valor} {motivo} {data}', 'vale-caduca': '{nome} {valor} {data}', carrinho: '{nome} {livro}', entregue: '{nome} {livro}', regresso: '{nome} {oferta}', aniversario: '{nome} {anos}' };

function Momento({ m, recarregar }) {
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(m);
  const [agir, ocupado] = useAccao();
  useEffect(() => setF(m), [m]);
  const canais = ['a conta e o telemóvel', m.email && 'email', m.whatsapp && 'WhatsApp', m.sms && 'SMS'].filter(Boolean).join(', ');
  return (
    <li className="p-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${aberto ? 'rotate-180' : ''}`} aria-hidden="true" />
          <span className="min-w-0"><span className="block text-sm font-medium">{NOMES[m.id] || m.titulo}</span><span className="block text-xs text-muted-foreground">Vai para {canais} · {m.enviadas} em 30 dias</span></span>
        </button>
        <Switch checked={m.ligado} disabled={ocupado} aria-label={`Ligar «${NOMES[m.id] || m.titulo}»`} onCheckedChange={async (v) => { if (await agir(() => gravarMomento(m.id, { ligado: v }), v ? 'Mensagem ligada' : 'Mensagem desligada')) recarregar(); }} />
      </div>
      {aberto && (
        <form className="mt-4 space-y-3 sm:pl-7" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => gravarMomento(m.id, { titulo: f.titulo, texto: f.texto, email: f.email, whatsapp: f.whatsapp, sms: f.sms, espera: Number(f.espera) }), 'Mensagem gravada')) recarregar(); }}>
          <div className="space-y-1.5"><Label htmlFor={`${m.id}-titulo`}>Título</Label><Input id={`${m.id}-titulo`} required maxLength={120} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor={`${m.id}-texto`}>Texto</Label><Textarea id={`${m.id}-texto`} required rows={3} maxLength={400} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /><p className="text-xs text-muted-foreground">O sistema preenche: <span className="font-mono">{VARIAVEIS[m.id]}</span></p></div>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            {[['email', 'Email'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']].map(([k, nome]) => (
              <label key={k} htmlFor={`${m.id}-${k}`} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm"><Switch id={`${m.id}-${k}`} checked={f[k]} onCheckedChange={(v) => setF({ ...f, [k]: v })} /> {nome}</label>
            ))}
            {ESPERA[m.id] && <div className="space-y-1.5"><Label htmlFor={`${m.id}-espera`} className="text-xs">{ESPERA[m.id]}</Label><Input id={`${m.id}-espera`} type="number" min={1} max={365} value={f.espera} onChange={(e) => setF({ ...f, espera: e.target.value })} className="h-9 w-24" /></div>}
            <Button type="submit" size="sm" disabled={ocupado} className="ml-auto">Gravar</Button>
          </div>
        </form>
      )}
    </li>
  );
}

function Mensagens({ dados, recarregar }) {
  const grupo = (tipo, titulo, nota) => (
    <section aria-label={titulo}>
      <h2 className="font-semibold">{titulo}</h2>
      <p className="mb-3 text-sm text-muted-foreground">{nota}</p>
      <ul className="divide-y rounded-xl border bg-card">{dados.momentos.filter((m) => m.tipo === tipo).map((m) => <Momento key={m.id} m={m} recarregar={recarregar} />)}</ul>
    </section>
  );
  return (
    <div className="space-y-8">
      {grupo('pedido', 'O que o cliente pediu', 'Saem quando acontece: o cliente seguiu, guardou, combinou ou recebeu alguma coisa.')}
      {grupo('relacao', 'Para manter o contacto', 'No máximo uma por semana a cada cliente, às 9h20, e só a quem não as desligou. SMS e WhatsApp só a quem os escolheu na conta.')}
    </div>
  );
}

function EdicaoSeguinte({ c, onFechar, recarregar }) {
  const [livro, setLivro] = useState(c.seguinte ? { id: c.seguinte, title: c.seguinte_titulo } : null);
  const [agir, ocupado] = useAccao();
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Edição seguinte</DialogTitle><DialogDescription>Quem recebe sempre «{c.titulo}» passa a ser lembrado desta. É para a lição de cada trimestre e as revistas.</DialogDescription></DialogHeader>
        <BookPicker value={livro} onChange={setLivro} label="A edição nova" />
        <DialogFooter><Button disabled={ocupado} onClick={async () => { if (await agir(() => definirEdicaoSeguinte(c.livro, livro?.id), livro ? 'Edição seguinte gravada' : 'Edição seguinte retirada')) { onFechar(); recarregar(); } }}>Gravar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Repor({ dados, recarregar }) {
  const [editar, setEditar] = useState(null);
  return (
    <div className="space-y-8">
      <section>
        <h2 className="font-semibold">O que os clientes recebem sempre</h2>
        <p className="mb-3 text-sm text-muted-foreground">Serve para prever o que encomendar. Numa publicação que muda de edição, diga qual é a seguinte.</p>
        {dados.continuas.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Ainda ninguém combinou receber um livro sempre.</p> : (
          <ul className="divide-y rounded-xl border bg-card">
            {dados.continuas.map((c) => (
              <li key={c.livro} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{c.titulo}</p>
                  <p className="text-xs text-muted-foreground">{c.pessoas} {c.pessoas === 1 ? 'pessoa' : 'pessoas'} · {c.unidades} {Number(c.unidades) === 1 ? 'exemplar' : 'exemplares'} de cada vez · próxima a {diaPorExtenso(c.proxima)} · {c.activo ? `${c.stock ?? 0} em stock` : 'fora de venda'}</p>
                  {c.seguinte && <p className="mt-0.5 flex items-center gap-1 text-xs"><ArrowRight className="h-3 w-3" aria-hidden="true" /> Passa para «{c.seguinte_titulo}»</p>}
                </div>
                <Button size="sm" variant="outline" onClick={() => setEditar(c)}>Edição seguinte</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dados.seguidos.length > 0 && (
        <section>
          <h2 className="font-semibold">O que mais seguem</h2>
          <ul className="mt-3 flex flex-wrap gap-2">{dados.seguidos.map((s) => <li key={`${s.tipo}${s.valor}`} className="rounded-full border bg-card px-3 py-1.5 text-sm">{s.valor} <span className="tabular-nums text-muted-foreground">{s.pessoas}</span></li>)}</ul>
        </section>
      )}
      {editar && <EdicaoSeguinte c={editar} onFechar={() => setEditar(null)} recarregar={recarregar} />}
    </div>
  );
}

/** Uma lista que se lê sozinha por estado. */
function useLista(ler, estado) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const recarregar = useCallback(() => ler(estado).then((l) => { setLista(l); setErro(''); }).catch((e) => { setLista([]); setErro(e.message); }), [ler, estado]);
  useEffect(() => { setLista(null); recarregar(); }, [recarregar]);
  return { lista, erro, recarregar };
}

function Resposta({ p, onFechar, recarregar }) {
  const [livro, setLivro] = useState(null);
  const [resposta, setResposta] = useState('');
  const [agir, ocupado] = useAccao();
  const dar = async (estado) => { if (await agir(() => responderProcurado({ id: p.id, estado, livro: livro?.id, resposta }), 'O cliente foi avisado')) { onFechar(); recarregar(); } };
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{p.titulo}</DialogTitle><DialogDescription>{[p.autor, p.nota].filter(Boolean).join(' · ') || 'Sem mais pormenores.'}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <BookPicker value={livro} onChange={setLivro} label="Se já está à venda no site, escolha-o" />
          <div className="space-y-1.5"><Label htmlFor="resposta-procura">O que dizer ao cliente (opcional)</Label><Textarea id="resposta-procura" rows={3} maxLength={400} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Chega na próxima semana, a 8 500 Kz. Quer que guardemos um?" /></div>
        </div>
        <DialogFooter className="gap-2"><Button variant="outline" disabled={ocupado} onClick={() => dar('sem')}>Não conseguimos</Button><Button disabled={ocupado} onClick={() => dar('encontrado')}>Encontrámos</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Procurados() {
  const [estado, setEstado] = useState('procura');
  const [abrir, setAbrir] = useState(null);
  const { lista, erro, recarregar } = useLista(listarProcurados, estado);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">{[['procura', 'Por responder'], ['todos', 'Todos']].map(([id, n]) => <FilterChip key={id} active={estado === id} onClick={() => setEstado(id)}>{n}</FilterChip>)}</div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {!lista ? <AreaCarregando /> : lista.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum pedido {estado === 'procura' ? 'à espera' : 'ainda'}.</p> : (
        <ul className="divide-y rounded-xl border bg-card">
          {lista.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{p.titulo}{p.autor && <span className="font-normal text-muted-foreground">, {p.autor}</span>}</p>
                {p.nota && <p className="text-sm">{p.nota}</p>}
                <p className="text-xs text-muted-foreground">{p.nome || 'Cliente'} · {[p.telefone, p.email].filter(Boolean).join(' · ')} · {diaPorExtenso(p.criado)}</p>
                {p.estado !== 'procura' && <p className="mt-1 text-xs text-muted-foreground">Resposta: {p.resposta}</p>}
              </div>
              {p.estado === 'procura' && <Button size="sm" onClick={() => setAbrir(p)}>Responder</Button>}
            </li>
          ))}
        </ul>
      )}
      {abrir && <Resposta p={abrir} onFechar={() => setAbrir(null)} recarregar={recarregar} />}
    </div>
  );
}

const ESTADO_DO_VALE = { activo: 'Por usar', usado: 'Usado', expirado: 'Acabou', anulado: 'Anulado' };

function OferecerVale({ onFechar, recarregar }) {
  const [f, setF] = useState({ cliente: '', valor: '', minimo: '', dias: 60, motivo: '' });
  const [agir, ocupado] = useAccao();
  const campo = (k) => ({ id: `vale-${k}`, value: f[k], onChange: (e) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Oferecer um vale</DialogTitle><DialogDescription>O cliente é avisado logo e usa-o no carrinho.</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => oferecerVale(f), (r) => `Vale dado a ${r?.nome || 'o cliente'}`)) { onFechar(); recarregar(); } }}>
          <div className="space-y-1.5"><Label htmlFor="vale-cliente">Email, telefone ou código do cliente</Label><Input {...campo('cliente')} required autoComplete="off" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="vale-valor">Valor (Kz)</Label><CampoKz {...campo('valor')} required /></div>
            <div className="space-y-1.5"><Label htmlFor="vale-minimo">Compra mínima (Kz)</Label><CampoKz {...campo('minimo')} placeholder="Sem mínimo" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="vale-motivo">Porque o recebe</Label><Input {...campo('motivo')} required minLength={3} maxLength={200} placeholder="Pela demora na sua última encomenda." /></div>
          <div className="w-32 space-y-1.5"><Label htmlFor="vale-dias">Validade (dias)</Label><Input {...campo('dias')} type="number" min={1} max={365} required /></div>
          <DialogFooter><Button type="submit" disabled={ocupado}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Oferecer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Vales() {
  const [estado, setEstado] = useState('activo');
  const [novo, setNovo] = useState(false);
  const [agir, ocupado] = useAccao();
  const { lista, erro, recarregar } = useLista(listarVales, estado);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">{[['activo', 'Por usar'], ['usado', 'Usados'], ['todos', 'Todos']].map(([id, n]) => <FilterChip key={id} active={estado === id} onClick={() => setEstado(id)}>{n}</FilterChip>)}</div>
        <Button size="sm" onClick={() => setNovo(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Oferecer um vale</Button>
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      {!lista ? <AreaCarregando /> : lista.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum vale aqui.</p> : (
        <ul className="divide-y rounded-xl border bg-card">
          {lista.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
              <p className="w-28 shrink-0 font-semibold tabular-nums">{kwanzas(v.valor)}</p>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{v.nome || v.email || 'Cliente'}</p>
                <p className="text-xs text-muted-foreground">{v.motivo} · {v.estado === 'usado' ? `usado na encomenda ${v.encomenda || ''}` : `até ${diaPorExtenso(v.valido_ate)}`}{Number(v.minimo) > 0 ? ` · mínimo ${kwanzas(v.minimo)}` : ''}</p>
              </div>
              <span className="text-xs text-muted-foreground">{ESTADO_DO_VALE[v.estado] || v.estado}</span>
              {v.estado === 'activo' && <Button size="sm" variant="ghost" className="text-destructive" disabled={ocupado} onClick={async () => { if (window.confirm(`Anular o vale de ${kwanzas(v.valor)} de ${v.nome || v.email}?`) && await agir(() => anularVale(v.id), 'Vale anulado')) recarregar(); }}>Anular</Button>}
            </li>
          ))}
        </ul>
      )}
      {novo && <OferecerVale onFechar={() => setNovo(false)} recarregar={recarregar} />}
    </div>
  );
}

/** Painel → Clientes → Cliente da casa: as regras dos vales, as mensagens automáticas e o que os clientes pedem. */
export default function CasaTab({ perms }) {
  const sv = useSectionView('casa', { perms });
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const doPainel = ['regras', 'mensagens', 'repor'].includes(sv.view);
  const recarregar = useCallback(() => painelDaCasa().then((d) => { setDados(d); setErro(''); }).catch((e) => setErro(e.message)), []);
  useEffect(() => { if (doPainel) recarregar(); }, [doPainel, recarregar]);
  const Vista = { regras: Regras, mensagens: Mensagens, repor: Repor }[sv.view];
  return (
    <div className="space-y-6">
      <AdminViewNav state={sv} className="mb-0" />
      {doPainel && <AccoesDaSeccao><BotaoActualizar onClick={recarregar} /></AccoesDaSeccao>}
      {doPainel && (erro ? <p className="rounded-xl border p-6 text-sm text-muted-foreground">{erro} <Button size="sm" variant="link" onClick={recarregar}>Tentar outra vez</Button></p>
        : dados ? <Vista dados={dados} recarregar={recarregar} /> : <AreaCarregando />)}
      {sv.view === 'procurados' && <Procurados />}
      {sv.view === 'vales' && <Vales />}
    </div>
  );
}
