// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { usePerguntaActual } from '@/hooks/usePerguntaActual';
import { ArrowLeft, Download, FileText, Loader2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { CodeChip } from '@/components/admin/users/userFormat';
import { DataTable, NativeSelect, Toolbar } from '@/components/admin/igreja/registryUi';
import Levantamentos, { PeriodoChips } from '@/components/colportagem/Levantamentos';
import { downloadCsv } from '@/lib/churchRegistryApi';
import { usePapel } from '@/hooks/usePapel';
import {
  kzTexto, linhasDoResumo, loadLevantamentosResumo, periodo, periodoTexto, resumoDosLevantamentosPapel, saldoTexto, totaisDoResumo,
} from '@/lib/colporteurLevantamentos';

/**
 * Painel → Colportagem → Levantamentos: uma linha por colportor com os livros que levantou, vendeu, devolveu e tem em
 * mão, o dinheiro entregue, as comissões, o saldo e as encomendas levantadas na loja; abrir uma linha mostra o
 * relatório desse colportor, para imprimir e assinar.
 */
export default function LevantamentosPanel() {
  const [periodoId, setPeriodoId] = useState('mes');
  const [loja, setLoja] = useState('');
  const [resumo, setResumo] = useState(null);
  const [erro, setErro] = useState('');
  const [aCarregar, setACarregar] = useState(true);
  const [aberto, setAberto] = useState(null);

  const perguntar = usePerguntaActual(periodoId);
  const carregar = useCallback(async () => {
    const vale = perguntar();
    setACarregar(true);
    setErro('');
    try {
      const p = periodo(periodoId);
      const r = await loadLevantamentosResumo({ desde: p.desde, ate: p.ate });
      if (vale()) setResumo(r);
    } catch (e) {
      if (vale()) setErro(e.message);
    } finally {
      if (vale()) setACarregar(false);
    }
  }, [periodoId, perguntar]);
  useEffect(() => { carregar(); }, [carregar]);

  const lojas = useMemo(() => [...new Set((resumo?.linhas || []).map((r) => r.store).filter(Boolean))].sort(), [resumo]);
  const linhas = useMemo(() => (resumo?.linhas || []).filter((r) => !loja || r.store === loja), [resumo, loja]);
  const t = totaisDoResumo(linhas);

  if (aberto) {
    return (
      <div className="space-y-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => setAberto(null)}><ArrowLeft className="h-4 w-4" aria-hidden="true" />Todos os colportores</Button>
        <Levantamentos colporteurId={aberto.colporteur_id} titulo={aberto.name} />
      </div>
    );
  }

  const { abrir, aAbrir } = usePapel();
  const exportar = () => {
    const { cab, linhas: rows } = linhasDoResumo(linhas);
    downloadCsv('levantamentos-por-colportor', cab, rows);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-bold">Levantamentos por colportor</h3>
        <p className="text-sm text-muted-foreground">
          Os livros que cada colportor levantou na loja, vendeu, devolveu e ainda tem, o dinheiro que entregou e as encomendas
          do site que levantou para entregar. Abra um colportor para ter o relatório dele em PDF, com as assinaturas.
        </p>
      </div>
      <Toolbar>
        <PeriodoChips value={periodoId} onChange={setPeriodoId} />
        {lojas.length > 1 && (
          <NativeSelect value={loja} onChange={(e) => setLoja(e.target.value)} aria-label="Loja">
            <option value="">Todas as lojas</option>
            {lojas.map((l) => <option key={l} value={l}>{l}</option>)}
          </NativeSelect>
        )}
        <div className="ml-auto flex gap-1.5">
          <Button variant="outline" size="sm" disabled={!resumo || aAbrir} onClick={() => abrir(resumoDosLevantamentosPapel({ ...resumo, linhas }, { loja }))}><FileText className="h-4 w-4" aria-hidden="true" />PDF</Button>
          <Button variant="outline" size="sm" disabled={!resumo} onClick={exportar}><Download className="h-4 w-4" aria-hidden="true" />Excel</Button>
        </div>
      </Toolbar>
      <p className="text-xs text-muted-foreground">{periodoTexto(resumo?.periodo || periodo(periodoId))}</p>
      {erro && <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{erro}</p>}
      {aCarregar && !resumo ? (
        <div className="flex justify-center py-10" role="status" aria-label="A carregar"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" /></div>
      ) : (
        <DataTable
          count={linhas.length}
          empty="Sem colportores neste período."
          head={['Colportor', 'Loja', 'Guias', 'Levantados', 'Vendidos', 'Devolvidos', 'Em mão', 'Entregue', 'Comissões', 'Saldo', 'Encomendas', '']}
        >
          {linhas.map((r) => (
            <tr key={r.colporteur_id} className="border-b last:border-0 hover:bg-muted/40">
              <td className="px-3 py-2"><CodeChip code={r.code} /> <span className="font-medium">{r.name}</span></td>
              <td className="px-3 py-2 text-muted-foreground">{r.store || '—'}</td>
              <td className="px-3 py-2 tabular-nums">{r.guias}</td>
              <td className="px-3 py-2 tabular-nums">{r.levantados}</td>
              <td className="px-3 py-2 tabular-nums">{r.vendidos}</td>
              <td className="px-3 py-2 tabular-nums">{r.devolvidos}</td>
              <td className="px-3 py-2 tabular-nums">{r.em_mao} <span className="text-xs text-muted-foreground">{kzTexto(r.valor_em_mao)}</span></td>
              <td className="px-3 py-2 tabular-nums">{kzTexto(r.entregue)}</td>
              <td className="px-3 py-2 tabular-nums">{kzTexto(r.comissoes)}</td>
              <td className="px-3 py-2 tabular-nums" title={saldoTexto(r.saldo)}>{kzTexto(r.saldo)}</td>
              <td className="px-3 py-2 tabular-nums">{r.encomendas}</td>
              <td className="px-3 py-2 text-right"><Button type="button" variant="ghost" size="sm" onClick={() => setAberto(r)}>Abrir</Button></td>
            </tr>
          ))}
          {linhas.length > 0 && (
            <tr className="border-t-2 font-semibold">
              <td className="px-3 py-2" colSpan={2}>Total</td>
              <td className="px-3 py-2 tabular-nums">{t.guias}</td>
              <td className="px-3 py-2 tabular-nums">{t.levantados}</td>
              <td className="px-3 py-2 tabular-nums">{t.vendidos}</td>
              <td className="px-3 py-2 tabular-nums">{t.devolvidos}</td>
              <td className="px-3 py-2 tabular-nums">{t.em_mao} <span className="text-xs font-normal text-muted-foreground">{kzTexto(t.valor_em_mao)}</span></td>
              <td className="px-3 py-2 tabular-nums">{kzTexto(t.entregue)}</td>
              <td className="px-3 py-2 tabular-nums">{kzTexto(t.comissoes)}</td>
              <td className="px-3 py-2 tabular-nums">{kzTexto(t.saldo)}</td>
              <td className="px-3 py-2 tabular-nums">{t.encomendas}</td>
              <td />
            </tr>
          )}
        </DataTable>
      )}
    </div>
  );
}
