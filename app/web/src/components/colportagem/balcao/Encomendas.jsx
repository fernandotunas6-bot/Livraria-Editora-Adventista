// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, Loader2, MapPin, MessageCircle, PackagePlus, Pencil, Plus, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/admin/igreja/registryUi';
import { useToast } from '@/hooks/use-toast';
import { carrinhoDaEncomenda, diaDe, faltasDasEncomendas, novoId, prontidao, totalDasLinhas, whatsapp } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { cn } from '@/lib/utils';
import { Campo, EscolherCliente, Folha, LivrosDoCatalogo, Topo, Vazio, clienteDoCorpo } from './pecas';

const dataCurta = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' });

/** Anotar (ou mudar) o que um cliente encomendou. */
export function FolhaDaEncomenda({ encomenda = null, cliente = null, balcao, catalogo, onFechar }) {
  const { toast } = useToast();
  const [id] = useState(() => encomenda?.id || novoId());
  const [quem, setQuem] = useState(() => (encomenda ? balcao.clientes.find((c) => c.id === encomenda.cliente_id) || null : cliente));
  const [linhas, setLinhas] = useState(encomenda?.linhas || []);
  const [para, setPara] = useState(encomenda?.para || '');
  const [notas, setNotas] = useState(encomenda?.notas || '');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const gravar = async () => {
    const doCliente = clienteDoCorpo(quem);
    if (!doCliente.cliente_id && !doCliente.cliente) { setErro('Escolha o cliente ou escreva o nome.'); return; }
    if (!linhas.length) { setErro('Escolha pelo menos um livro.'); return; }
    setBusy(true);
    setErro('');
    try {
      const r = await balcao.gravar('encomenda', { id, ...doCliente, linhas, para: para || null, notas: notas.trim() });
      toast({ title: encomenda ? 'Encomenda mudada.' : 'Encomenda anotada.', description: r.enviado ? undefined : 'Guardada neste telemóvel; segue quando houver Internet.' });
      onFechar();
    } catch (err) {
      setErro(err.message);
      setBusy(false);
    }
  };
  return (
    <Folha
      aberta onFechar={onFechar} titulo={encomenda ? 'Mudar a encomenda' : 'Nova encomenda'} dados="encomenda"
      rodape={<>{erro && <p className="mb-2 text-sm text-destructive" role="alert">{erro}</p>}<Button className="h-11 w-full" disabled={busy} onClick={gravar}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar{linhas.length ? ` · ${kz(totalDasLinhas(linhas))}` : ''}</Button></>}
    >
      <div className="space-y-5">
        <section className="space-y-2"><p className="text-sm font-medium">Cliente</p><EscolherCliente clientes={balcao.clientes} valor={quem} onMudar={setQuem} obrigatorio /></section>
        <section className="space-y-2"><p className="text-sm font-medium">Livros</p><LivrosDoCatalogo livros={catalogo} linhas={linhas} onMudar={setLinhas} /></section>
        <Campo label="Entregar até (opcional)" htmlFor="be-para"><Input id="be-para" type="date" min={diaDe(Date.now())} value={para} onChange={(e) => setPara(e.target.value)} className="h-11" /></Campo>
        <Campo label="Nota (opcional)" htmlFor="be-notas"><Input id="be-notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={500} placeholder="Onde entregar, a que horas…" /></Campo>
      </div>
    </Folha>
  );
}

function Encomenda({ e, balcao, onEntregar, onMudar }) {
  const { toast } = useToast();
  const [aCancelar, setACancelar] = useState(false);
  const { pronta, linhas } = prontidao(e.linhas, balcao.livros);
  const atrasada = e.para && e.para < diaDe(Date.now());
  const algum = linhas.some((l) => l.tem > 0);
  const cancelar = async () => {
    try {
      if (e.porEnviar) balcao.descartar('encomenda', e.id);
      else await balcao.cancelarEncomenda(e.id);
      toast({ title: 'Encomenda cancelada.' });
    } catch (err) {
      toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' });
    }
  };
  return (
    <li className="rounded-2xl border border-border bg-card p-4" data-encomenda={e.id} data-pronta={pronta}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{e.cliente || 'Cliente apagado'}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            {e.para && <span className={cn('inline-flex items-center gap-1', atrasada && 'font-semibold text-amber-700 dark:text-amber-300')}><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{atrasada ? 'era para' : 'até'} {dataCurta(e.para)}</span>}
            {e.bairro && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{e.bairro}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right"><p className="font-semibold tabular-nums">{kz(e.total)}</p>{e.erro ? <Pill tone="red">por corrigir</Pill> : e.porEnviar ? <Pill tone="amber">por enviar</Pill> : pronta ? <Pill tone="green">pronta</Pill> : null}</div>
      </div>
      <ul className="mt-3 space-y-1 text-sm">
        {linhas.map((l) => (
          <li key={l.book_id} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{l.qty} × {l.title}</span>
            {l.falta > 0 && <span className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-300">{l.tem > 0 ? `falta ${l.falta}` : 'não tem'}</span>}
          </li>
        ))}
      </ul>
      {e.notas && <p className="mt-2 text-sm text-muted-foreground">{e.notas}</p>}
      {e.erro && <p className="mt-2 text-sm text-destructive" role="alert">{e.erro}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={pronta ? 'default' : 'outline'} className="h-10 sm:h-9" disabled={!algum} onClick={() => onEntregar(e)}>{pronta ? 'Entregar' : 'Entregar o que tem'}</Button>
        {e.telefone && <Button asChild size="icon" variant="ghost" className="h-10 w-10 sm:h-9 sm:w-9"><a href={whatsapp(e.telefone, `Olá ${String(e.cliente || '').split(' ')[0]}, sobre a sua encomenda de livros da Livraria Adventista: `)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${e.cliente}`}><MessageCircle className="h-4 w-4" /></a></Button>}
        <Button size="icon" variant="ghost" className="h-10 w-10 sm:h-9 sm:w-9" aria-label="Mudar a encomenda" onClick={() => onMudar(e)}><Pencil className="h-4 w-4" /></Button>
        <span className="ml-auto text-sm">
          {aCancelar ? <span className="inline-flex items-center gap-1">Cancelar? <Button size="sm" variant="ghost" className="text-destructive" onClick={cancelar}>Sim</Button><Button size="sm" variant="ghost" onClick={() => setACancelar(false)}>Não</Button></span>
            : <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setACancelar(true)}>Cancelar</Button>}
        </span>
      </div>
    </li>
  );
}

/** «Encomendas dos clientes»: o que há para entregar, o que falta, e um toque para o pedir à livraria. */
export default function Encomendas({ balcao, catalogo, setVenda, setPedido, onIr }) {
  const [folha, setFolha] = useState(null);
  const [verFechadas, setVerFechadas] = useState(false);
  const abertas = balcao.encomendas.filter((e) => e.estado === 'aberta');
  const fechadas = balcao.encomendas.filter((e) => e.estado !== 'aberta');
  const faltas = useMemo(() => faltasDasEncomendas(balcao.encomendas, balcao.livros), [balcao.encomendas, balcao.livros]);
  const n = faltas.reduce((t, l) => t + l.falta, 0);
  const entregar = (e) => {
    const { carrinho, falta } = carrinhoDaEncomenda(e.linhas, balcao.livros);
    setVenda({ linhas: carrinho, encomenda: e, falta, cliente: balcao.clientes.find((c) => c.id === e.cliente_id) || null });
    onIr('vender');
  };
  const nova = <Button className="h-10" onClick={() => setFolha({})}><Plus className="mr-1.5 h-4 w-4" />Nova encomenda</Button>;
  return (
    <div data-encomendas>
      {abertas.length === 0 ? (
        <Vazio icone={ShoppingBag} titulo="Sem encomendas por entregar" texto="Quando um cliente lhe pedir livros que não tem consigo, anote aqui: vê o que falta e pede-o à livraria.">{nova}</Vazio>
      ) : (
        <>
          <Topo titulo={`${abertas.length} por entregar`} texto={kz(abertas.reduce((t, e) => t + Number(e.total), 0))}>{nova}</Topo>
          {n > 0 && (
            <button
              type="button" data-faltas={n}
              onClick={() => { setPedido({ tipo: 'entrega', notas: '', linhas: faltas.map((l) => ({ book_id: l.book_id, title: l.title, book_code: l.book_code, unit_price: l.unit_price, qty: l.falta })) }); onIr('pedir'); }}
              className="mb-4 flex w-full items-center gap-3 rounded-xl bg-primary/5 px-4 py-3 text-left text-sm hover:bg-primary/10"
            >
              <PackagePlus className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">{n === 1 ? 'Falta 1 livro' : `Faltam ${n} livros`} para estas encomendas</span>
              <span className="shrink-0 font-semibold text-primary">Pedir à livraria</span>
            </button>
          )}
          <ul className="space-y-3">{abertas.map((e) => <Encomenda key={e.id} e={e} balcao={balcao} onEntregar={entregar} onMudar={(x) => setFolha({ encomenda: x })} />)}</ul>
        </>
      )}
      {fechadas.length > 0 && (
        <div className="mt-6">
          <button type="button" aria-expanded={verFechadas} onClick={() => setVerFechadas(!verFechadas)} className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">Fechadas nos últimos 30 dias ({fechadas.length})<ChevronDown className={cn('h-4 w-4 transition-transform', verFechadas && 'rotate-180')} aria-hidden="true" /></button>
          {verFechadas && (
            <ul className="mt-2 divide-y divide-border text-sm">
              {fechadas.map((e) => <li key={e.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{e.cliente || 'Cliente apagado'} · {e.linhas.map((l) => l.title).join(', ')}</span><Pill tone={e.estado === 'entregue' ? 'green' : 'muted'}>{e.estado}</Pill></li>)}
            </ul>
          )}
        </div>
      )}
      {folha && <FolhaDaEncomenda encomenda={folha.encomenda} balcao={balcao} catalogo={catalogo} onFechar={() => setFolha(null)} />}
    </div>
  );
}
