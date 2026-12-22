// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { AdminViewNav, useReportViewBadges, useSectionView } from '@/components/admin/shell/AdminViewNav';
import { useSignal } from '@/hooks/useSignal';
import { useUmaDeCadaVez } from '@/hooks/useUmaDeCadaVez';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { indexRegistry, loadRegistry } from '@/lib/churchRegistryApi';
import {
  loadBooksForColportage, loadColporteurAdmin, loadDeliveriesBoard, loadMissoesPainel, loadOperations, minhasMissoes,
} from '@/lib/colporteurApi';
import { Spinner } from '@/components/admin/igreja/registryUi';
import ColporteursPanel from './ColporteursPanel';
import CommissionPanel from './CommissionPanel';
import { LinksPanel, SettingsPanel } from './SettingsPanel';
import ReportsPanel from './ReportsPanel';
import InterestsPanel from './InterestsPanel';
import GuidesPanel from './GuidesPanel';
import { AccountsPanel, ReclassPanel } from './AccountsPanel';
import SummaryPanel from './SummaryPanel';
import DeliveriesPanel, { countToPrepare } from './DeliveriesPanel';
import ReviewsPanel from './ReviewsPanel';
import MissoesPanel from './MissoesPanel';
import CampanhasPanel from './CampanhasPanel';
import LevantamentosPanel from './LevantamentosPanel';
import PontuacaoPanel from './PontuacaoPanel';
import ConversasColportagem from '@/components/colportagem/ConversasColportagem';
import { carregarConversas, totalNaoLidas } from '@/lib/colportagemComunidade';
import { carregarPedidos } from '@/lib/balcaoColportor';
import VendasEmMao from './VendasEmMao';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';

const EMPTY_REG = { fields: [], districts: [], churches: [], pastors: [], assignments: [], provinces: [], municipalities: [] };

/** Colportagem: candidaturas, colportores, percentagens, definições e links de candidatura. */
export default function ColportagemTab() {
  const { toast } = useToast();
  const auth = useAuth() || {};
  // A equipa de uma missão (sem «Colportagem»): só os seus colportores e os relatórios deles, para confirmar ou devolver.
  const soMissao = !!auth.hasPermission && !auth.isAdmin && !auth.hasPermission('manage_colporteurs') && auth.hasPermission('colportagem_missao');
  // A equipa de cada missão (o painel das Missões; para a livraria saber que relatórios esperam pela missão), ou as
  // missões da própria pessoa.
  const [missoes, setMissoes] = useState({ painel: null, minhas: [] });
  // A conversa aberta na vista Conversas, e o número das por ler na vista.
  const [conversa, abrirConversa] = useState(null);
  const [conversasPorLer, setConversasPorLer] = useState(0);
  useEffect(() => {
    let vivo = true;
    carregarConversas().then((l) => { if (vivo) setConversasPorLer(totalNaoLidas(l)); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const [data, setData] = useState(null);
  const [reg, setReg] = useState(EMPTY_REG);
  const [error, setError] = useState('');
  // Guias, relatórios e contas (migração 20261107102000). Se faltar, o resto funciona na mesma.
  const [ops, setOps] = useState(null);
  const [opsError, setOpsError] = useState('');
  const [books, setBooks] = useState([]);
  // As vistas (Resumo, Candidaturas, Contas…) vêm do registo do painel e a aberta do endereço
  // (/admin?tab=colportagem&vista=contas). Sem escolha: abre nas candidaturas quando há alguma
  // por decidir, senão no resumo.
  const sv = useSectionView('colportagem');

  const reload = useCallback(async () => {
    try {
      // as missões vêm à parte: sem elas (ou sem a migração), o resto abre na mesma
      (soMissao ? minhasMissoes().then((minhas) => ({ painel: null, minhas })) : loadMissoesPainel().then((painel) => ({ painel, minhas: [] })))
        .then(setMissoes)
        .catch(() => {});
      const [d, r] = await Promise.all([loadColporteurAdmin(), loadRegistry()]);
      setData(d);
      setReg(r);
      setError('');
      try {
        const [o, b] = await Promise.all([loadOperations({ missao: soMissao }), loadBooksForColportage()]);
        setOps(o);
        setBooks(b);
        setOpsError('');
      } catch (err) {
        setOpsError(err.message);
      }
    } catch (err) {
      setError(err.message);
    }
  }, [soMissao]);
  useEffect(() => { reload(); }, [reload]);

  // O número na vista Entregas: os livros por preparar na loja, que pedem acção da equipa.
  const [toPrepare, setToPrepare] = useState(0);
  const loadToPrepare = useCallback(async () => {
    if (soMissao) return;
    try {
      setToPrepare(countToPrepare((await loadDeliveriesBoard(7)).active));
    } catch { /* o número é só uma ajuda: sem ele, a vista abre na mesma */ }
  }, [soMissao]);
  useEffect(() => { loadToPrepare(); }, [loadToPrepare]);
  useSignal('painel', ['entregas'], () => { loadToPrepare(); });

  // Os livros que os colportores pediram à livraria (vista Guias): por tratar pedem acção da equipa.
  const [pedidos, setPedidos] = useState([]);
  const lerPedidos = useCallback(async () => {
    if (soMissao) return;
    try { setPedidos(await carregarPedidos()); } catch { /* sem eles, as guias abrem na mesma */ }
  }, [soMissao]);
  useEffect(() => { lerPedidos(); }, [lerPedidos]);
  useSignal('painel', ['colportor_pedidos'], () => { lerPedidos(); });

  const umaDeCadaVez = useUmaDeCadaVez();
  const run = useCallback(async (fn, success) => {
    try {
      const out = await umaDeCadaVez(fn);
      toast({ title: typeof out === 'string' ? out : (success || 'Feito.') });
      await Promise.all([reload(), lerPedidos()]);
    } catch (err) {
      toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' });
    }
  }, [toast, reload, lerPedidos, umaDeCadaVez]);

  const idx = useMemo(() => indexRegistry(reg), [reg]);
  const pending = (data?.colporteurs || []).filter((c) => c.status === 'candidatura' || c.status === 'em_analise').length;
  const active = (data?.colporteurs || []).filter((c) => c.status === 'activo').length;
  // Para a missão, o que pede acção são os enviados ainda por confirmar.
  const toValidate = ops ? ops.reports.filter((r) => r.status === 'enviado' && (!soMissao || !r.missao_confirmado_em)).length : 0;
  const { explicit, view: currentView, setView } = sv;
  useEffect(() => {
    if (data && !explicit && pending > 0 && currentView === 'resumo') setView('candidaturas', { replace: true });
  }, [data, explicit, pending, currentView, setView]);
  // Os números das vistas: o que pede acção (também na barra lateral) e os colportores activos.
  const viewBadges = {
    candidaturas: { count: pending, tone: 'warning' },
    relatorios: { count: toValidate, tone: 'warning' },
    entregas: { count: toPrepare, tone: 'warning' },
    conversas: { count: conversasPorLer, tone: 'warning' },
    guias: { count: pedidos.filter((p) => p.estado === 'enviado').length, tone: 'warning' },
    colportores: { count: active, tone: 'count' },
  };
  useReportViewBadges(sv, viewBadges);
  if (error) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-sm">
        <p className="font-semibold">Não foi possível abrir a colportagem.</p>
        <p className="mt-1 text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={reload}><RefreshCw className="h-4 w-4" />Tentar de novo</Button>
      </div>
    );
  }
  if (!data) return <Spinner />;

  const props = { data, reg, idx, run, soMissao };
  const equipaDasMissoes = missoes.painel?.equipa || [];
  const opsProps = { data, ops, books, run, soMissao, idx, equipaDasMissoes };
  const needsOps = (node) => (ops ? node : (
    <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{opsError || 'A carregar…'}</p>
  ));
  const view = !explicit && pending > 0 && currentView === 'resumo' ? 'candidaturas' : currentView;
  return (
    <div>
      {/* Título e descrição no cabeçalho do painel (lib/adminSections.js); aqui os números e as acções. */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        {soMissao ? (
          <p className="text-sm text-muted-foreground">
            {missoes.minhas.length
              ? <><strong className="font-semibold text-foreground">{missoes.minhas.map((m) => idx.fieldName(m.field_id)).filter(Boolean).join(', ') || 'A sua missão'}</strong> · <strong className="font-semibold text-foreground">{active}</strong> colportores activos · <strong className="font-semibold text-foreground">{toValidate}</strong> relatórios por confirmar</>
              : 'Ainda não está em nenhuma missão: peça a quem gere a colportagem que o junte à sua (Colportagem → Missões).'}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground"><strong className="font-semibold text-foreground">{active}</strong> colportores activos · <strong className="font-semibold text-foreground">{pending}</strong> candidaturas por decidir</p>
        )}
        <AccoesDaSeccao><BotaoActualizar onClick={reload} /></AccoesDaSeccao>
      </div>
      <AdminViewNav state={sv} badges={viewBadges} />
      {view === 'resumo' && needsOps(<><SummaryPanel {...opsProps} reg={reg} idx={idx} />{!soMissao && <VendasEmMao colporteurs={data.colporteurs} />}</>)}
      {view === 'candidaturas' && <ColporteursPanel mode="candidaturas" {...props} />}
      {view === 'colportores' && <ColporteursPanel mode="colportores" {...props} />}
      {view === 'relatorios' && needsOps(<ReportsPanel {...opsProps} />)}
      {view === 'interessados' && needsOps(<InterestsPanel data={data} ops={ops} idx={idx} />)}
      {view === 'entregas' && <DeliveriesPanel onCount={setToPrepare} colporteurs={data.colporteurs} provinceName={idx.provinceName} />}
      {view === 'guias' && needsOps(<GuidesPanel {...opsProps} pedidos={pedidos} />)}
      {view === 'levantamentos' && <LevantamentosPanel />}
      {view === 'contas' && needsOps(<AccountsPanel {...opsProps} />)}
      {view === 'reclassificacao' && needsOps(<ReclassPanel {...opsProps} />)}
      {view === 'avaliacoes' && <ReviewsPanel data={data} run={run} />}
      {view === 'pontuacao' && <PontuacaoPanel soMissao={soMissao} />}
      {view === 'percentagens' && <CommissionPanel data={data} run={run} />}
      {view === 'links' && <LinksPanel reg={reg} idx={idx} />}
      {view === 'definicoes' && <SettingsPanel data={data} run={run} />}
      {view === 'missoes' && <MissoesPanel data={data} idx={idx} reg={reg} painel={missoes.painel} run={run} />}
      {view === 'campanhas' && <CampanhasPanel data={data} idx={idx} reg={reg} run={run} soMissao={soMissao} minhasMissoes={missoes.minhas.map((m) => m.field_id)} />}
      {view === 'conversas' && <ConversasColportagem modo="equipa" aberta={conversa} onAbrir={abrirConversa} onNaoLidas={setConversasPorLer} />}
    </div>
  );
}
