// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/admin/igreja/registryUi';
import { useToast } from '@/hooks/use-toast';
import { livrosDasLinhas, novoId, totalDasLinhas } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { Campo, Lista, LivrosDoCatalogo, Opcoes } from './pecas';

export const PEDIDO_VAZIO = { tipo: 'entrega', linhas: [], notas: '' };
export const ESTADOS_DO_PEDIDO = {
  enviado: { label: 'à espera', tone: 'amber' }, atendido: { label: 'atendido', tone: 'green' },
  recusado: { label: 'recusado', tone: 'red' }, cancelado: { label: 'cancelado', tone: 'muted' },
};

/** «Pedir à livraria»: os livros de que precisa. A equipa recebe um aviso, prepara a guia, e o estado muda aqui. */
export default function PedirLivros({ balcao, catalogo, pedido, setPedido }) {
  const { toast } = useToast();
  const [id, setId] = useState(novoId);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async () => {
    setBusy(true);
    setErro('');
    try {
      const r = await balcao.pedir({ id, ...pedido });
      toast({ title: `Pedido ${r.numero} enviado.`, description: 'A livraria foi avisada. Recebe um aviso quando a guia estiver pronta.' });
      setPedido(PEDIDO_VAZIO);
      setId(novoId());
    } catch (err) {
      setErro(err.message);
    } finally {
      setBusy(false);
    }
  };
  const cancelar = async (p) => {
    try { await balcao.cancelarPedido(p.id); toast({ title: `Pedido ${p.numero} cancelado.` }); }
    catch (err) { toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' }); }
  };
  const n = livrosDasLinhas(pedido.linhas);
  return (
    <div className="space-y-8" data-pedir-livros>
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4" aria-label="Novo pedido">
        <Opcoes
          rotulo="Como quer os livros" valor={pedido.tipo} onMudar={(tipo) => setPedido((p) => ({ ...p, tipo }))}
          opcoes={[{ id: 'entrega', label: 'À consignação' }, { id: 'compra', label: 'Comprar' }]}
        />
        <p className="-mt-2 text-xs text-muted-foreground">{pedido.tipo === 'entrega' ? 'Paga-os quando os vender, ou devolve-os.' : 'Compra-os com o seu desconto e ficam seus.'}</p>
        <LivrosDoCatalogo livros={catalogo} linhas={pedido.linhas} onMudar={(linhas) => setPedido((p) => ({ ...p, linhas }))} comStock />
        {n > 0 && (
          <>
            <Campo label="Nota para a livraria (opcional)" htmlFor="bp-notas"><Input id="bp-notas" value={pedido.notas} onChange={(e) => setPedido((p) => ({ ...p, notas: e.target.value }))} maxLength={500} placeholder="Quando passa a buscar…" /></Campo>
            {erro && <p className="text-sm text-destructive" role="alert">{erro}</p>}
            <Button className="h-11 w-full sm:w-auto" disabled={busy} onClick={enviar}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enviar pedido · {n} {n === 1 ? 'livro' : 'livros'}, {kz(totalDasLinhas(pedido.linhas))}</Button>
          </>
        )}
      </section>

      {balcao.pedidos.length > 0 && (
        <section aria-labelledby="os-meus-pedidos">
          <h3 id="os-meus-pedidos" className="mb-2 px-1 text-sm font-semibold">Os meus pedidos</h3>
          <Lista>
            {balcao.pedidos.map((p) => {
              const e = ESTADOS_DO_PEDIDO[p.estado] || ESTADOS_DO_PEDIDO.enviado;
              return (
                <li key={p.id} className="px-4 py-3" data-pedido={p.id}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-sm">
                      <span className="line-clamp-2 font-medium">{p.linhas.map((l) => `${l.qty} × ${l.title}`).join(', ')}</span>
                      <span className="text-xs text-muted-foreground">{p.numero} · {new Date(p.created).toLocaleDateString('pt-AO')} · {p.tipo === 'compra' ? 'para comprar' : 'à consignação'}{p.guia ? ` · guia ${p.guia}` : ''}</span>
                    </span>
                    <Pill tone={e.tone}>{e.label}</Pill>
                  </div>
                  {p.resposta && <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-sm">A livraria: «{p.resposta}»</p>}
                  {p.estado === 'enviado' && <button type="button" className="mt-1.5 text-sm font-medium text-muted-foreground hover:text-destructive" onClick={() => cancelar(p)}>Cancelar o pedido</button>}
                </li>
              );
            })}
          </Lista>
        </section>
      )}
    </div>
  );
}
