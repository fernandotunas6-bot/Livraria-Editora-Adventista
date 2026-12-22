// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { ChevronRight, Copy, Loader2, MessageCircle, Receipt, Star, Undo2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import { Pill } from '@/components/admin/igreja/registryUi';
import { useToast } from '@/hooks/use-toast';
import {
  METODOS, chaveDaLinha, ligacaoDoRecibo, livrosDasLinhas, nomeDoDia, nomeDoMetodo, numeroDaVenda, textoDoRecibo, vendasPorDia, whatsapp,
} from '@/lib/balcaoColportor';
import { kzCurto } from '@/lib/painelDoColportor';
import { kz } from '@/lib/colporteurCommission';
import { weekLabel } from '@/lib/colporteurReports';
import { cn } from '@/lib/utils';
import { lerKz } from '@/lib/valorKz';
import { Folha, Lista, Opcoes, Vazio } from './pecas';

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-AO', { hour: '2-digit', minute: '2-digit' });
const deve = (v) => (v.estado === 'feita' ? Math.max(0, Number(v.total) - Number(v.pago)) : 0);

/** O estado de uma venda, só quando há alguma coisa a dizer: uma venda paga e enviada não leva etiqueta. */
export function EstadoDaVenda({ venda }) {
  if (venda.erro) return <Pill tone="red">por corrigir</Pill>;
  if (venda.porEnviar) return <Pill tone="amber">por enviar</Pill>;
  if (venda.estado === 'anulada') return <Pill>anulada</Pill>;
  if (deve(venda) > 0) return <Pill tone="amber">deve {kz(deve(venda))}</Pill>;
  if (venda.estrelas) return <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />{venda.estrelas}</span>;
  return null;
}

/** Uma venda aberta: os livros, os pagamentos, o recibo, receber o que falta e anular. */
export function FolhaDaVenda({ venda, balcao, me, onFechar }) {
  const { toast } = useToast();
  const [valor, setValor] = useState('');
  const [metodo, setMetodo] = useState('numerario');
  const [aAnular, setAAnular] = useState(false);
  const [busy, setBusy] = useState(false);
  const falta = deve(venda);
  const aReceber = lerKz(valor) ?? falta; // sem nada escrito, recebe-se tudo o que falta
  const fazer = async (fn, dito, fechar = false) => {
    setBusy(true);
    try {
      await fn();
      toast({ title: dito });
      if (fechar) onFechar();
    } catch (err) {
      toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  const link = ligacaoDoRecibo(venda.recibo);
  return (
    <Folha
      aberta onFechar={onFechar} titulo={numeroDaVenda(venda.numero)} dados="venda"
      descricao={`${nomeDoDia(new Date(Date.parse(venda.vendida_em) + 3600000).toISOString().slice(0, 10))}, ${hora(venda.vendida_em)}${venda.cliente ? ` · ${venda.cliente}` : ''}`}
    >
      <div className="space-y-5">
        {venda.erro && (
          <div className="rounded-xl bg-destructive/10 p-3 text-sm" role="alert">
            <p className="font-medium text-destructive">A livraria não aceitou esta venda</p>
            <p className="mt-0.5">{venda.erro}</p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" onClick={() => fazer(() => balcao.enviar(), 'Enviada outra vez.', true)} disabled={busy}>Tentar outra vez</Button>
              <Button size="sm" variant="outline" onClick={() => { balcao.descartar('venda', venda.id); onFechar(); }}>Apagar a venda</Button>
            </div>
          </div>
        )}
        <Lista>
          {venda.linhas.map((l) => (
            <li key={chaveDaLinha(l)} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="line-clamp-2 font-medium leading-snug">{l.title}</span><span className="text-xs text-muted-foreground">{l.qty} × {kz(l.unit_price)}{l.source === 'proprio' ? ' · livro seu' : ''}</span></span>
              <span className="shrink-0 font-semibold tabular-nums">{kz(l.qty * l.unit_price)}</span>
            </li>
          ))}
          <li className="flex justify-between bg-muted/40 px-3 py-2.5 text-sm font-semibold"><span>Total</span><span className="tabular-nums">{kz(venda.total)}</span></li>
        </Lista>
        {(venda.recebimentos || []).length > 0 && (
          <dl className="space-y-1 text-sm">
            {venda.recebimentos.map((r, i) => (
              <div key={i} className="flex justify-between"><dt className="text-muted-foreground">{nomeDoMetodo(r.metodo)}, {new Date(r.em).toLocaleDateString('pt-AO')}</dt><dd className="tabular-nums">{kz(r.valor)}</dd></div>
            ))}
          </dl>
        )}
        {venda.notas && <p className="text-sm text-muted-foreground">{venda.notas}</p>}
        {venda.comentario && <p className="rounded-xl bg-muted/50 p-3 text-sm">«{venda.comentario}»</p>}

        {falta > 0 && !venda.porEnviar && (
          <section className="space-y-3 rounded-2xl border border-border p-3" aria-label="Receber o que falta" data-receber>
            <p className="text-sm font-medium">Falta receber {kz(falta)}</p>
            <Opcoes rotulo="Como pagou" valor={metodo} onMudar={setMetodo} opcoes={METODOS} />
            <div className="flex gap-2">
              <Input inputMode="decimal" className="h-11" aria-label="Quanto recebeu" placeholder={String(falta)} value={valor} onChange={(e) => setValor(e.target.value)} />
              <Button className="h-11 shrink-0" disabled={busy || !(aReceber > 0)} onClick={() => fazer(() => balcao.receber(venda.id, aReceber, metodo), 'Pagamento registado.')}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Receber</Button>
            </div>
          </section>
        )}

        {venda.estado === 'feita' && link && (
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className="h-11"><a href={whatsapp(venda.telefone, textoDoRecibo(venda, me))} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />Recibo</a></Button>
            <Button variant="outline" className="h-11" onClick={async () => { try { await navigator.clipboard.writeText(link); toast({ title: 'Ligação do recibo copiada.' }); } catch { /* sem área de transferência */ } }}><Copy className="h-4 w-4" />Copiar ligação</Button>
          </div>
        )}
        {venda.estado === 'feita' && !venda.porEnviar && (
          <div className="border-t border-border pt-3 text-sm">
            <p className="text-xs text-muted-foreground">Entra no relatório de {weekLabel(venda.semana)}.</p>
            {aAnular ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span>Os livros voltam a estar para vender.</span>
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => fazer(() => balcao.anular(venda.id), 'Venda anulada.', true)}>Anular a venda</Button>
                <Button size="sm" variant="ghost" onClick={() => setAAnular(false)}>Não</Button>
              </div>
            ) : <button type="button" className="mt-2 inline-flex items-center gap-1.5 font-medium text-destructive hover:underline" onClick={() => setAAnular(true)}><Undo2 className="h-4 w-4" aria-hidden="true" />Anular…</button>}
          </div>
        )}
      </div>
    </Folha>
  );
}

/** «Vendas»: quanto vendeu, o que falta receber e as vendas por dia. */
export default function Vendas({ balcao, me, onIr }) {
  const [filtro, setFiltro] = useState('todas');
  const [aberta, setAberta] = useState(null);
  const porReceber = balcao.vendas.filter((v) => deve(v) > 0);
  const dias = useMemo(() => vendasPorDia(filtro === 'receber' ? balcao.vendas.filter((v) => deve(v) > 0) : balcao.vendas), [balcao.vendas, filtro]);
  const venda = balcao.vendas.find((v) => v.id === aberta);
  const r = balcao.resumo || {};
  if (!balcao.vendas.length) {
    return <Vazio icone={Receipt} titulo="Ainda não registou vendas" texto="Registe cada venda na hora: fica com o recibo, a lista dos clientes e o relatório da semana quase feito."><Button onClick={() => onIr('vender')}>Nova venda</Button></Vazio>;
  }
  return (
    <div className="space-y-5" data-vendas>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4">
        {[['Hoje', r.hoje], ['Esta semana', r.semana], ['Este mês', r.mes], ['Por receber', r.por_receber]].map(([rotulo, valor]) => (
          <div key={rotulo} className="bg-card px-4 py-3"><dt className="text-xs text-muted-foreground">{rotulo}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums" data-resumo={rotulo}>{kzCurto(valor)}</dd></div>
        ))}
      </dl>
      {porReceber.length > 0 && (
        <div className="flex gap-2">
          <FilterChip active={filtro === 'todas'} onClick={() => setFiltro('todas')}>Todas</FilterChip>
          <FilterChip active={filtro === 'receber'} onClick={() => setFiltro('receber')}>Por receber ({porReceber.length})</FilterChip>
        </div>
      )}
      {dias.map((d) => (
        <section key={d.dia} aria-label={nomeDoDia(d.dia)}>
          <div className="mb-1.5 flex items-baseline justify-between px-1 text-sm"><h3 className="text-sm font-semibold">{nomeDoDia(d.dia)}</h3><span className="text-muted-foreground tabular-nums">{kz(d.total)}</span></div>
          <Lista>
            {d.vendas.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => setAberta(v.id)} className={cn('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40', v.estado === 'anulada' && 'opacity-60')} data-venda={v.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{v.cliente || v.linhas.map((l) => l.title).join(', ')}</span>
                    <span className="block truncate text-xs text-muted-foreground">{hora(v.vendida_em)} · {livrosDasLinhas(v.linhas)} {livrosDasLinhas(v.linhas) === 1 ? 'livro' : 'livros'}{v.cliente ? ` · ${v.linhas[0]?.title}` : ''}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1"><span className={cn('text-sm font-semibold tabular-nums', v.estado === 'anulada' && 'line-through')}>{kz(v.total)}</span><EstadoDaVenda venda={v} /></span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </Lista>
        </section>
      ))}
      {venda && <FolhaDaVenda key={venda.id} venda={venda} balcao={balcao} me={me} onFechar={() => setAberta(null)} />}
    </div>
  );
}
