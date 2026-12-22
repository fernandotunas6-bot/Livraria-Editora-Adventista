// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Printer, Sigma } from '@/icones';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PAGINAS, imprimirElemento } from '@/lib/imprimirElemento';
import KanGestFechoA4 from './KanGestFechoA4';
import KanGestFechosResumo, { periodoDosFechos } from './KanGestFechosResumo';
import { COLUNAS_DO_RESUMO, csvDoResumo, linhaDoResumo, resumirFechos } from '@/lib/kangestFechos';

// os valores do KanGest vêm em cêntimos de kwanza
const kz = (c) => `${(Number(c || 0) / 100).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Kz`;
const quando = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)} ${s.slice(11, 16)}` : '—');

/**
 * Os fechos de caixa (o Z) que os postos do KanGest mandaram (migração 20261125180000): o número, a loja, o posto,
 * quem fechou, o vendido, o esperado e o contado, e as vendas online à parte. Abrir um mostra o detalhe (os
 * pagamentos, os artigos e os documentos), sem os nomes dos clientes. Quem vê: quem vê os relatórios e o gerente da
 * loja (a regra está na base).
 */
export default function KanGestFechos({ lojas = [] }) {
  const [fechos, setFechos] = useState([]);
  const [loja, setLoja] = useState('');
  const [aberto, setAberto] = useState(null);
  const [erro, setErro] = useState('');
  // o arquivo dos fechos: por período (o dia do fecho); o relatório completo de um, em A4
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [completo, setCompleto] = useState(null);
  const folha = useRef(null);
  // o resumo dos fechos do período (os mesmos filtros): { carregando } · { erro } · { res }
  const [resumo, setResumo] = useState(null);
  const folhaResumo = useRef(null);

  useEffect(() => {
    let q = supabase.from('kangest_fechos')
      .select('id, store_id, numero_z, posto, aberta_em, fechada_em, operador, fechado_por, total_vendido, numerario_esperado, valor_contado, online_total, online_incluidas, reconstruido, selo, resumo, recebido_em')
      .order('fechada_em', { ascending: false })
      .limit(100);
    if (loja) q = q.eq('store_id', loja);
    if (de) q = q.gte('fechada_em', de);
    if (ate) q = q.lte('fechada_em', `${ate}T23:59:59`);
    let vivo = true; // a resposta de um filtro anterior não substitui a do actual
    q.then(({ data, error }) => {
      if (!vivo) return;
      setErro(error ? error.message : '');
      setFechos(data || []);
    });
    return () => { vivo = false; };
  }, [loja, de, ate]);

  const nomeDaLoja = (id) => lojas.find((l) => l.id === id)?.name || 'Sem loja';

  // todos os fechos do período (até 2000), só com as partes do resumo que a soma usa
  async function abrirResumo() {
    setResumo({ carregando: true });
    let q = supabase.from('kangest_fechos').select(COLUNAS_DO_RESUMO).order('fechada_em', { ascending: true }).limit(2000);
    if (loja) q = q.eq('store_id', loja);
    if (de) q = q.gte('fechada_em', de);
    if (ate) q = q.lte('fechada_em', `${ate}T23:59:59`);
    const { data, error } = await q;
    if (error) {
      setResumo({ erro: error.message });
      return;
    }
    setResumo({ res: resumirFechos((data || []).map(linhaDoResumo), nomeDaLoja), truncado: (data || []).length >= 2000 });
  }

  const nomeDoResumo = `Resumo dos fechos ${de || 'início'} a ${ate || 'hoje'}`;
  function descarregarCsv() {
    const url = URL.createObjectURL(new Blob([csvDoResumo(resumo.res)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nomeDoResumo}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="mt-8 rounded-2xl border border-border p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Fechos de caixa dos postos</h3>
          <p className="text-sm text-muted-foreground">
            O relatório Z de cada posto, como ficou arquivado no KanGest (sem os nomes dos clientes). Não se altera.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs text-muted-foreground">De
            <input type="date" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">Até
            <input type="date" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} />
          </label>
          <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja">
            <option value="">Todas as lojas</option>
            {lojas.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          <Button size="sm" variant="outline" className="h-9" onClick={abrirResumo} disabled={!fechos.length} title="Os fechos do período somados: vendas, pagamentos, sobras e faltas, por dia, por loja e por quem fechou">
            <Sigma className="h-4 w-4" aria-hidden="true" />Resumo do período
          </Button>
        </div>
      </div>
      {erro && <p className="mb-2 text-sm text-destructive">{erro}</p>}
      {!fechos.length && !erro && <p className="py-4 text-sm text-muted-foreground">Ainda não chegou nenhum fecho de caixa dos postos.</p>}
      <div className="space-y-2">
        {fechos.map((f) => {
          const dif = Number(f.valor_contado) - Number(f.numerario_esperado);
          const r = f.resumo || {};
          return (
            <div key={f.id} className="rounded-xl border border-border p-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="font-semibold">Z n.º {f.numero_z ?? '—'}</span>
                <span>{nomeDaLoja(f.store_id)} · {f.posto || 'Posto'}</span>
                <span className="text-muted-foreground">{quando(f.fechada_em)} · {f.fechado_por || f.operador}</span>
                <span className="ml-auto font-medium">{kz(f.total_vendido)}</span>
                {dif !== 0 && <Badge variant={dif < 0 ? 'destructive' : 'secondary'}>{dif < 0 ? 'Falta' : 'Sobra'} {kz(Math.abs(dif))}</Badge>}
                {f.online_incluidas && Number(f.online_total) !== 0 && <Badge variant="outline">Online {kz(f.online_total)}</Badge>}
                {f.reconstruido && <Badge variant="outline">Reconstruído</Badge>}
                <Button size="sm" variant="ghost" onClick={() => setAberto(aberto === f.id ? null : f.id)}>{aberto === f.id ? 'Fechar' : 'Ver'}</Button>
                <Button size="sm" variant="outline" onClick={() => setCompleto(f)}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Relatório completo</Button>
              </div>
              {aberto === f.id && (
                <div className="mt-3 grid gap-4 text-sm md:grid-cols-2">
                  <div>
                    <div className="mb-1 font-medium">Pagamentos</div>
                    {(r.por_modo || []).filter((m) => Number(m.total) !== 0).map((m) => (
                      <div key={m.codigo || m.descricao} className="flex justify-between"><span>{m.descricao}</span><span>{kz(m.total)}</span></div>
                    ))}
                    <div className="mt-1 flex justify-between border-t border-border pt-1"><span>Esperado na gaveta</span><span>{kz(f.numerario_esperado)}</span></div>
                    <div className="flex justify-between"><span>Contado</span><span>{kz(f.valor_contado)}</span></div>
                    <div className="mt-2 text-xs text-muted-foreground">Aberto a {quando(f.aberta_em)} por {f.operador || '—'} · selo {String(f.selo || '').slice(0, 16)}</div>
                  </div>
                  <div>
                    <div className="mb-1 font-medium">Artigos vendidos</div>
                    {(r.artigos || []).slice(0, 40).map((a, i) => (
                      <div key={`${a.referencia}-${i}`} className="flex justify-between gap-2"><span className="truncate">{Number(a.quantidade)} × {a.descricao}</span><span>{kz(a.total)}</span></div>
                    ))}
                    {!(r.artigos || []).length && <p className="text-muted-foreground">Sem artigos.</p>}
                    {r.online?.incluidas && (r.online?.quantidade || 0) > 0 && (
                      <div className="mt-3">
                        <div className="mb-1 font-medium">Vendas online (fora da gaveta)</div>
                        {(r.online.documentos || []).map((d) => (
                          <div key={`d${d.documento_id}`} className="flex justify-between"><span>{d.numero_doc}</span><span>{kz(d.total)}</span></div>
                        ))}
                        {(r.online.encomendas || []).map((d) => (
                          <div key={`e${d.encomenda_id}`} className="flex justify-between"><span>Encomenda {d.numero}{d.na_entrega ? ' (na entrega)' : ''}</span><span>{kz(d.total)}</span></div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Dialog open={!!resumo} onOpenChange={(v) => { if (!v) setResumo(null); }}>
        <DialogContent className="max-h-[92vh] max-w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
          <DialogHeader className="text-left">
            <DialogTitle>Resumo dos fechos de caixa</DialogTitle>
            <DialogDescription>{periodoDosFechos(de, ate)} · {loja ? nomeDaLoja(loja) : 'Todas as lojas'}</DialogDescription>
          </DialogHeader>
          {resumo?.carregando && <p className="py-6 text-center text-sm text-muted-foreground">A somar os fechos…</p>}
          {resumo?.erro && <p className="text-sm text-destructive">{resumo.erro}</p>}
          {resumo?.res && !resumo.res.fechos && <p className="py-6 text-center text-sm text-muted-foreground">Não há fechos neste período.</p>}
          {resumo?.res?.fechos > 0 && (
            <>
              {resumo.truncado && (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  O período tem mais de 2000 fechos: o resumo soma os primeiros 2000. Escolha um período mais curto.
                </p>
              )}
              {resumo.res.gaveta.sem_explicacao > 0 && (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  {resumo.res.gaveta.sem_explicacao} fecho(s) com diferença sem explicação.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => imprimirElemento(folhaResumo.current?.firstElementChild, { titulo: nomeDoResumo, pagina: PAGINAS.a4 })}>
                  <Printer className="h-4 w-4" aria-hidden="true" />Imprimir
                </Button>
                <Button size="sm" variant="outline" onClick={descarregarCsv}>
                  <Download className="h-4 w-4" aria-hidden="true" />Descarregar CSV (Excel)
                </Button>
              </div>
              <div className="overflow-x-auto rounded-lg bg-neutral-200 p-3 dark:bg-neutral-800" ref={folhaResumo}>
                <KanGestFechosResumo res={resumo.res} de={de} ate={ate} loja={loja ? nomeDaLoja(loja) : ''} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!completo} onOpenChange={(v) => { if (!v) setCompleto(null); }}>
        <DialogContent className="max-h-[92vh] max-w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-3xl lg:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Fecho de caixa (Z) n.º {completo?.numero_z ?? '—'}</DialogTitle>
            <DialogDescription>{completo ? `${nomeDaLoja(completo.store_id)} · ${completo.posto || 'Posto'} · ${quando(completo.fechada_em)}` : ''}</DialogDescription>
          </DialogHeader>
          {completo && (
            <>
              {!completo.resumo?.analise && (
                <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Este fecho veio de um KanGest antes da 1.4.11: não tem as análises (por tipo, por operador, por hora, por família e o IVA).
                </p>
              )}
              <div>
                <Button size="sm" onClick={() => imprimirElemento(folha.current?.firstElementChild, { titulo: `Fecho Z-${completo.numero_z ?? ''} ${completo.posto || ''} ${String(completo.fechada_em || '').slice(0, 10)}`, pagina: PAGINAS.a4 })}>
                  <Printer className="h-4 w-4" aria-hidden="true" />Imprimir
                </Button>
              </div>
              <div className="overflow-x-auto rounded-lg bg-neutral-200 p-3 dark:bg-neutral-800" ref={folha}>
                <KanGestFechoA4 f={completo} loja={nomeDaLoja(completo.store_id)} />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
