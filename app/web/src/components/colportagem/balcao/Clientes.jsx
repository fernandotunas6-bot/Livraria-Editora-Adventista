// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { ChevronRight, Contact, Loader2, MessageCircle, Pencil, Phone, Plus, ShoppingBag, ShoppingBasket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Pill } from '@/components/admin/igreja/registryUi';
import { useToast } from '@/hooks/use-toast';
import { novoId, vendasPorDia, whatsapp } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { VENDA_VAZIA } from './Vender';
import { EstadoDaVenda } from './Vendas';
import { FolhaDaEncomenda } from './Encomendas';
import { Campo, Folha, Inicial, Lista, Procura, Topo, Vazio, contem } from './pecas';

function FormularioDoCliente({ cliente, balcao, onFechar }) {
  const { toast } = useToast();
  const [v, setV] = useState(() => ({ id: cliente?.id || novoId(), nome: cliente?.nome || '', telefone: cliente?.telefone || '', bairro: cliente?.bairro || '', notas: cliente?.notas || '' }));
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const gravar = async () => {
    if (v.nome.trim().length < 2) { setErro('Escreva o nome do cliente.'); return; }
    setBusy(true);
    try {
      const r = await balcao.gravar('cliente', { ...v, nome: v.nome.trim() });
      toast({ title: cliente ? 'Cliente mudado.' : 'Cliente guardado.', description: r.enviado ? undefined : 'Segue quando houver Internet.' });
      onFechar();
    } catch (err) {
      setErro(err.message);
      setBusy(false);
    }
  };
  return (
    <Folha
      aberta onFechar={onFechar} titulo={cliente ? 'Mudar o cliente' : 'Cliente novo'} descricao="Só você vê os seus clientes." dados="cliente-formulario"
      rodape={<>{erro && <p className="mb-2 text-sm text-destructive" role="alert">{erro}</p>}<Button className="h-11 w-full" disabled={busy} onClick={gravar}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar</Button></>}
    >
      <div className="space-y-4">
        <Campo label="Nome" htmlFor="bc-nome"><Input id="bc-nome" value={v.nome} onChange={set('nome')} maxLength={120} className="h-11" autoFocus /></Campo>
        <Campo label="Telefone" htmlFor="bc-tel"><Input id="bc-tel" value={v.telefone} onChange={set('telefone')} inputMode="tel" maxLength={20} className="h-11" placeholder="923 000 000" /></Campo>
        <Campo label="Bairro ou morada" htmlFor="bc-bairro"><Input id="bc-bairro" value={v.bairro} onChange={set('bairro')} maxLength={160} className="h-11" /></Campo>
        <Campo label="Notas" htmlFor="bc-notas"><Textarea id="bc-notas" value={v.notas} onChange={set('notas')} maxLength={500} rows={3} placeholder="O que gosta de ler, quando voltar…" /></Campo>
      </div>
    </Folha>
  );
}

function FichaDoCliente({ cliente: c, balcao, catalogo, setVenda, onIr, onMudar, onFechar }) {
  const { toast } = useToast();
  const [aApagar, setAApagar] = useState(false);
  const [aEncomendar, setAEncomendar] = useState(false);
  const vendas = vendasPorDia(balcao.vendas.filter((v) => v.cliente_id === c.id)).flatMap((d) => d.vendas);
  const apagar = async () => {
    try {
      await balcao.apagarCliente(c.id);
      toast({ title: 'Cliente apagado.' });
      onFechar();
    } catch (err) {
      toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' });
      setAApagar(false);
    }
  };
  if (aEncomendar) return <FolhaDaEncomenda cliente={c} balcao={balcao} catalogo={catalogo} onFechar={() => setAEncomendar(false)} />;
  return (
    <Folha aberta onFechar={onFechar} titulo={c.nome} descricao={[c.telefone, c.bairro].filter(Boolean).join(' · ') || 'Sem contacto'} dados="cliente">
      <div className="space-y-5">
        {c.telefone && (
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className="h-11"><a href={`tel:${c.telefone}`}><Phone className="mr-1.5 h-4 w-4" />Ligar</a></Button>
            <Button asChild variant="outline" className="h-11"><a href={whatsapp(c.telefone, `Olá ${c.nome.split(' ')[0]}, `)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" />WhatsApp</a></Button>
          </div>
        )}
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border bg-border text-center">
          {[['Compras', c.compras], ['Total', kz(c.total)], ['Deve', kz(c.deve)]].map(([r, v]) => <div key={r} className="bg-card px-2 py-3"><dt className="text-xs text-muted-foreground">{r}</dt><dd className="mt-0.5 text-sm font-bold tabular-nums">{v}</dd></div>)}
        </dl>
        {c.notas && <p className="whitespace-pre-line rounded-xl bg-muted/50 p-3 text-sm">{c.notas}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-11" onClick={() => { setVenda({ ...VENDA_VAZIA, cliente: c }); onIr('vender'); }}><ShoppingBasket className="mr-1.5 h-4 w-4" />Vender</Button>
          <Button className="h-11" variant="outline" onClick={() => setAEncomendar(true)}><ShoppingBag className="mr-1.5 h-4 w-4" />Encomenda</Button>
        </div>
        {vendas.length > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-semibold">O que comprou</h3>
            <ul className="divide-y divide-border text-sm">
              {vendas.slice(0, 20).map((v) => (
                <li key={v.id} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0"><span className="line-clamp-2">{v.linhas.map((l) => `${l.qty} × ${l.title}`).join(', ')}</span><span className="text-xs text-muted-foreground">{new Date(v.vendida_em).toLocaleDateString('pt-AO')}</span></span>
                  <span className="flex shrink-0 flex-col items-end gap-1 tabular-nums">{kz(v.total)}<EstadoDaVenda venda={v} /></span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
          <Button size="sm" variant="ghost" onClick={onMudar}><Pencil className="mr-1.5 h-4 w-4" />Mudar os dados</Button>
          {aApagar ? <span className="ml-auto inline-flex items-center gap-1">Apagar? <Button size="sm" variant="ghost" className="text-destructive" onClick={apagar}>Sim</Button><Button size="sm" variant="ghost" onClick={() => setAApagar(false)}>Não</Button></span>
            : <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setAApagar(true)}>Apagar</Button>}
        </div>
      </div>
    </Folha>
  );
}

/** «Clientes»: o registo do colportor. Só ele o vê, nem a equipa da livraria. */
export default function Clientes({ balcao, catalogo, setVenda, onIr }) {
  const [procura, setProcura] = useState('');
  const [soDevedores, setSoDevedores] = useState(false);
  const [folha, setFolha] = useState(null);
  const devedores = balcao.clientes.filter((c) => Number(c.deve) > 0);
  const lista = (soDevedores ? devedores : balcao.clientes).filter((c) => !procura.trim() || contem(`${c.nome} ${c.telefone} ${c.bairro}`, procura));
  const aberto = folha?.id ? balcao.clientes.find((c) => c.id === folha.id) : null;
  const novo = <Button className="h-10" onClick={() => setFolha({ novo: true })}><Plus className="mr-1.5 h-4 w-4" />Cliente novo</Button>;
  return (
    <div data-clientes>
      {balcao.clientes.length === 0 ? (
        <Vazio icone={Contact} titulo="Ainda não tem clientes" texto="Guarde o nome e o telefone de quem lhe compra: sabe o que já leu, o que encomendou e o que deve.">{novo}</Vazio>
      ) : (
        <>
          <Topo titulo={`${balcao.clientes.length} ${balcao.clientes.length === 1 ? 'cliente' : 'clientes'}`} texto="Só você os vê.">{novo}</Topo>
          <div className="space-y-3">
            <Procura valor={procura} onMudar={setProcura} placeholder="Procurar por nome, telefone ou bairro" />
            {devedores.length > 0 && <div className="flex gap-2"><FilterChip active={!soDevedores} onClick={() => setSoDevedores(false)}>Todos</FilterChip><FilterChip active={soDevedores} onClick={() => setSoDevedores(true)}>Com dívida ({devedores.length})</FilterChip></div>}
            {lista.length ? (
              <Lista>
                {lista.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => setFolha({ id: c.id })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40" data-cliente={c.id}>
                      <Inicial nome={c.nome} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.nome}</span><span className="block truncate text-xs text-muted-foreground">{[c.telefone, c.bairro].filter(Boolean).join(' · ') || 'Sem contacto'}</span></span>
                      {Number(c.deve) > 0 ? <Pill tone="amber">deve {kz(c.deve)}</Pill> : Number(c.total) > 0 && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{kz(c.total)}</span>}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </Lista>
            ) : <p className="py-6 text-center text-sm text-muted-foreground">Nenhum cliente com esse nome.</p>}
          </div>
        </>
      )}
      {(folha?.novo || folha?.mudar) && <FormularioDoCliente cliente={folha.mudar} balcao={balcao} onFechar={() => setFolha(null)} />}
      {aberto && <FichaDoCliente cliente={aberto} balcao={balcao} catalogo={catalogo} setVenda={setVenda} onIr={onIr} onMudar={() => setFolha({ mudar: aberto })} onFechar={() => setFolha(null)} />}
    </div>
  );
}
