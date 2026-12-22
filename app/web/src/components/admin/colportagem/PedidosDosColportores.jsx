// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CodeChip } from '@/components/admin/users/userFormat';
import { atenderPedido, recusarPedido } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { Pill } from '@/components/admin/igreja/registryUi';

const TIPO = { entrega: 'à consignação', compra: 'para comprar' };
const ESTADO = { atendido: ['green', 'atendido'], recusado: ['red', 'recusado'], cancelado: ['muted', 'cancelado'] };
const dia = (t) => new Date(t).toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' });

/** Um pedido por tratar: o que há em stock já vem na quantidade; muda-se antes de emitir a guia. */
function Pedido({ p, c, bookMap, run }) {
  const stockDe = (id) => Math.max(0, Math.floor(Number(bookMap.get(id)?.stock || 0)));
  const [qtd, setQtd] = useState(() => Object.fromEntries(p.linhas.map((l) => [l.book_id, Math.min(Number(l.qty), stockDe(l.book_id))])));
  const [recusa, setRecusa] = useState(null);
  const [aGravar, setAGravar] = useState(false);
  const linhas = p.linhas.map((l) => ({ book_id: l.book_id, qty: qtd[l.book_id] || 0 })).filter((l) => l.qty > 0);
  const total = p.linhas.reduce((t, l) => t + Number(l.unit_price || 0) * (qtd[l.book_id] || 0), 0);
  const fazer = async (fn, msg) => { setAGravar(true); await run(fn, msg); setAGravar(false); };
  return (
    <li className="p-4" data-pedido-do-colportor={p.id}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-semibold">{c?.full_name || 'Colportor'}</span> <CodeChip code={c?.code} />
        <span className="text-muted-foreground">{p.numero} · {dia(p.created)} · {TIPO[p.tipo] || p.tipo}</span>
      </p>
      {p.notas && <p className="mt-1 text-sm text-muted-foreground">«{p.notas}»</p>}
      <ul className="mt-2 space-y-1.5">
        {p.linhas.map((l) => {
          const stock = stockDe(l.book_id);
          return (
            <li key={l.book_id} className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{l.title}</span>
                <span className={stock < Number(l.qty) ? 'text-xs text-amber-700 dark:text-amber-300' : 'text-xs text-muted-foreground'}>pediu {l.qty} · há {stock}</span>
              </span>
              <Input
                type="number" min={0} max={stock} value={qtd[l.book_id]} aria-label={`Quantidade de ${l.title}`} className="h-9 w-20 text-right"
                onChange={(e) => setQtd({ ...qtd, [l.book_id]: Math.max(0, Math.min(stock, parseInt(e.target.value, 10) || 0)) })}
              />
            </li>
          );
        })}
      </ul>
      {recusa === null ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!linhas.length || aGravar} onClick={() => fazer(async () => { const r = await atenderPedido(p.id, linhas); return `Guia ${r.number} emitida.`; })}>
            Emitir guia
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRecusa('')}>Recusar</Button>
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">{linhas.length ? kz(total) : 'Sem stock para este pedido'}</span>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input className="h-9 min-w-52 flex-1" value={recusa} onChange={(e) => setRecusa(e.target.value)} maxLength={500} aria-label="Motivo da recusa" placeholder="Porquê? O colportor lê esta resposta." />
          <Button size="sm" variant="destructive" disabled={recusa.trim().length < 3 || aGravar} onClick={() => fazer(() => recusarPedido(p.id, recusa.trim()), 'Pedido recusado. O colportor foi avisado.')}>Recusar pedido</Button>
          <Button size="sm" variant="ghost" onClick={() => setRecusa(null)}>Voltar</Button>
        </div>
      )}
    </li>
  );
}

/** Os livros que os colportores pediram à livraria na área deles: atender emite a guia, recusar pede o motivo. */
export default function PedidosDosColportores({ pedidos, byId, bookMap, run }) {
  const porTratar = pedidos.filter((p) => p.estado === 'enviado');
  const tratados = pedidos.filter((p) => p.estado !== 'enviado');
  if (!pedidos.length) return null;
  return (
    <section aria-labelledby="pedidos-dos-colportores" className="rounded-xl border border-border" data-pedidos-dos-colportores={porTratar.length}>
      <h3 id="pedidos-dos-colportores" className="px-4 py-3 text-base font-semibold">
        Pedidos dos colportores <span className="ml-1 font-sans text-sm font-normal text-muted-foreground">{porTratar.length ? `${porTratar.length} por tratar` : 'nenhum por tratar'}</span>
      </h3>
      {porTratar.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {/* o mais antigo primeiro: é quem espera há mais tempo */}
          {[...porTratar].reverse().map((p) => <Pedido key={p.id} p={p} c={byId.get(p.colporteur_id)} bookMap={bookMap} run={run} />)}
        </ul>
      )}
      {tratados.length > 0 && (
        <details className="border-t border-border px-4 py-2">
          <summary className="cursor-pointer py-1 text-sm font-medium text-muted-foreground">Já tratados ({tratados.length})</summary>
          <ul className="divide-y divide-border text-sm">
            {tratados.slice(0, 30).map((p) => {
              const [tom, texto] = ESTADO[p.estado] || ['muted', p.estado];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1">
                    {byId.get(p.colporteur_id)?.full_name || 'Colportor'} <span className="text-muted-foreground">· {p.numero} · {p.linhas.reduce((t, l) => t + Number(l.qty), 0)} livros · {dia(p.created)}</span>
                    {p.resposta && <span className="block text-xs text-muted-foreground">«{p.resposta}»</span>}
                  </span>
                  <Pill tone={tom}>{texto}</Pill>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
