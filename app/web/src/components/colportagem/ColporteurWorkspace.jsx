// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, BookOpen, Copy, FileText, Loader2, PackagePlus } from '@/icones';
import { useSearchParams } from 'react-router-dom';
import SeccaoSegura from '@/components/SeccaoSegura';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { accountTopic, subscribeSignal } from '@/lib/realtimeSignals';
import { loadBooksForColportage, loadMyOperations, loadMyWorkSessions, myPhoto, saveReport, setMyPhoto } from '@/lib/colporteurApi';
import { lerFila } from '@/lib/trabalhoColportor';
import { kz } from '@/lib/colporteurCommission';
import { cn } from '@/lib/utils';
import { LEDGER_KINDS, REPORT_STATUSES, ledgerWithBalance, recentWeeks, weekLabel } from '@/lib/colporteurReports';
import { usePapel } from '@/hooks/usePapel';
import { useAlturaDaBarra } from '@/hooks/useAlturaDaBarra';
import { extractoPapel, guiaPapel, mesPapel } from '@/lib/colporteurPrint';
import { referralLink } from '@/lib/colporteurReferral';
import { DEFAULT_COLPORTEUR_VIEW, resolveColporteurView } from '@/lib/siteAreas';
import { getDeliveryStatusLabel, getPaymentStatusLabel } from '@/lib/orderUtils';
import { Pill } from '@/components/admin/igreja/registryUi';
import ConviteDaApp from '@/components/colportagem/ConviteDaApp';
import { juntarAoRelatorio } from '@/lib/balcaoColportor';
import BarraDoColportor from './BarraDoColportor';
import { MenuDoColportor, VistasDaSeccao } from './NavegacaoDoColportor';
import useBalcao from './balcao/useBalcao';
import { AvisoDaFila } from './balcao/pecas';
import Vender, { VENDA_VAZIA } from './balcao/Vender';
import Vendas from './balcao/Vendas';
import Encomendas from './balcao/Encomendas';
import Clientes from './balcao/Clientes';
import PedirLivros, { PEDIDO_VAZIO } from './balcao/PedirLivros';
import Avaliacoes from './balcao/Avaliacoes';
import InicioDoColportor from './InicioDoColportor';
import ReportForm, { EMPTY_REPORT, reportPayload, reportToForm } from './ReportForm';
import ColporteurDeliveries from './ColporteurDeliveries';
import { criarCanalDasEntregas } from '@/lib/pushNotifications';
import FotografiaColportor from './FotografiaColportor';
import TrabalhoDoColportor from './TrabalhoDoColportor';
import RelatorioEmPapel from './RelatorioEmPapel';
import GruposDoColportor from './GruposDoColportor';
import ConversasColportagem from './ConversasColportagem';
import Levantamentos from './Levantamentos';
import { contarPorLer } from '@/lib/fontesDasConversas';
import { carregarLivrosProprios, disponiveisNoRelatorio } from '@/lib/livrosProprios';
import { Numero, ResumoDosProprios } from './LivrosProprios';
import RelatoriosPorMes from './RelatoriosPorMes';
import PontuacaoDoColportor, { CartaoDosPontos } from './Pontuacao';

const DRAFT_KEY = (id) => `livraria_colportor_rascunho_${id}`;
const readDraft = (id) => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY(id)) || 'null'); } catch { return null; } };
const writeDraft = (id, v) => { try { localStorage.setItem(DRAFT_KEY(id), JSON.stringify(v)); } catch { /* sem armazenamento */ } };
/** As vistas do balcão: precisam dos dados dele e mostram o que ainda não seguiu. */
const DO_BALCAO = ['vender', 'vendas', 'encomendas', 'clientes', 'pedir'];
const clearDraft = (id) => { try { localStorage.removeItem(DRAFT_KEY(id)); } catch { /* idem */ } };

/** A semana a preencher: a mais antiga das três últimas ainda sem relatório enviado. */
export function pickWeek(reports, weeks) {
  const of = (w) => reports.find((r) => r.week_start === w);
  return weeks.slice(0, 3).reverse().find((w) => !of(w) || ['rascunho', 'devolvido'].includes(of(w).status)) || weeks[0];
}

/**
 * A fotografia do próprio colportor (migração 20261130140000): carrega-a e troca-a aqui. Vai no cartão e na
 * verificação do cartão; na publicidade da livraria, só com a autorização dele, que a equipa marca.
 */
function MinhaFotografia({ me }) {
  const [photo, setPhoto] = useState(null);
  useEffect(() => {
    let vivo = true;
    myPhoto(me.id).then((p) => { if (vivo) setPhoto(p); }).catch(() => { if (vivo) setPhoto(''); });
    return () => { vivo = false; };
  }, [me.id]);
  if (photo === null) return null;
  return (
    <div className="rounded-2xl border border-border p-4" data-minha-fotografia="">
      <p className="mb-3 font-semibold">A sua fotografia</p>
      <FotografiaColportor
        colporteurId={me.id}
        nome={me.full_name}
        photo={photo}
        onGravar={async (url) => {
          const r = await setMyPhoto(url);
          setPhoto(r?.photo ?? url);
        }}
        ajuda={photo
          ? 'Sai no seu cartão de colportor e na verificação do cartão. Pode trocá-la quando quiser.'
          : 'Tipo passe: de frente, com o rosto descoberto e o fundo claro. Sai no seu cartão de colportor e na verificação do cartão.'}
      />
    </div>
  );
}

/** Uma vista antiga, dentro do seu cartão. As do balcão desenham-se sozinhas. */
const Cartao = ({ children, className }) => <div className={cn('rounded-2xl border border-border bg-card p-4', className)}>{children}</div>;

/**
 * O trabalho do colportor na sua área: vender, os clientes e as encomendas (o balcão), os livros, o relatório semanal (com
 * rascunho guardado no telemóvel e na base de dados), as conversas e a conta. A navegação vem de lib/siteAreas.js.
 */
export default function ColporteurWorkspace({ me, perfil = null }) {
  // Android: o canal «Ofertas de entrega» (em destaque, com som), para as ofertas que chegam com a app fechada.
  useEffect(() => { criarCanalDasEntregas(); }, []);
  // O separador fica no endereço (/colportor?tab=entregas): os avisos de entrega abrem-no
  // directamente, e recarregar ou voltar atrás mantém-no. As vistas vêm de lib/siteAreas.js.
  const [params, setParams] = useSearchParams();
  const tab = resolveColporteurView(params.get('tab'));
  // Uma entrada no histórico por separador: o «voltar» do telemóvel regressa ao anterior.
  const changeTab = (value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value === DEFAULT_COLPORTEUR_VIEW) next.delete('tab');
    else next.set('tab', value);
    if (value !== 'conversas') next.delete('conversa');
    if (value !== 'relatorio') next.delete('semana');
    return next;
  });
  // A conversa aberta fica no endereço (/colportor?tab=conversas&conversa=…): os avisos das mensagens abrem-na.
  const conversa = params.get('conversa') || null;
  const abrirConversa = (id, opcoes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.set('tab', 'conversas');
    if (id) next.set('conversa', id);
    else next.delete('conversa');
    return next;
  }, opcoes);
  // As mensagens por ler, para o número no separador «Conversas»: as da colportagem, as privadas da comunidade e as da livraria.
  const [naoLidas, setNaoLidas] = useState(0);
  const contaId = useAuth()?.user?.id;
  useEffect(() => {
    let vivo = true;
    contarPorLer(['colportagem', 'comunidade', 'livraria'], contaId).then((n) => { if (vivo) setNaoLidas(n); });
    return () => { vivo = false; };
  }, [contaId]);
  const { toast } = useToast();
  const { abrir, aAbrir } = usePapel();
  const [ops, setOps] = useState(null);
  const [books, setBooks] = useState([]);
  // Os livros próprios (comprados à livraria): sem a migração 20261219130000, ficam de fora sem estragar o resto.
  const [proprios, setProprios] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  // A barra «Enviar relatório» fica presa ao fundo: o assistente e o «voltar ao topo» sobem por cima dela.
  const setBarraEnviar = useAlturaDaBarra();
  const weeks = useMemo(() => recentWeeks(6), []);
  // As sessões de trabalho contadas na aplicação (as enviadas e as que esperam pela Internet), para o relatório.
  const [sessoes, setSessoes] = useState([]);
  useEffect(() => {
    let vivo = true;
    loadMyWorkSessions().then((x) => { if (vivo) setSessoes(x); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const sessoesComFila = useMemo(() => {
    const fila = lerFila(me.id);
    return [...sessoes.filter((x) => !fila.some((f) => f.client_id === x.client_id)), ...fila];
  }, [sessoes, me.id]);

  const load = useCallback(async () => {
    try {
      const [o, b, p] = await Promise.all([loadMyOperations(), loadBooksForColportage(), carregarLivrosProprios().catch(() => null)]);
      setOps(o);
      setBooks(b);
      setProprios(p);
      setError('');
      return o;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, []);

  // Uma guia nova ou um relatório validado chegam como aviso no canal da conta: os livros em mão, a conta e os relatórios
  // actualizam-se na hora, sem recarregar a página.
  const balcao = useBalcao(me.id, contaId);
  const { recarregar: recarregarBalcao } = balcao;
  // A venda e o pedido a meio ficam aqui: mudar de vista não os perde.
  const [venda, setVenda] = useState(VENDA_VAZIA);
  const [pedido, setPedido] = useState(PEDIDO_VAZIO);
  useEffect(() => {
    if (!contaId) return undefined;
    return subscribeSignal(accountTopic(contaId), 'avisos', () => { load(); recarregarBalcao(); });
  }, [contaId, load, recarregarBalcao]);
  // O aviso de um relatório devolvido abre /colportor?tab=relatorio&semana=AAAA-MM-DD: abre essa semana.
  const semanaPedida = /^\d{4}-\d{2}-\d{2}$/.test(params.get('semana') || '') ? params.get('semana') : '';

  useEffect(() => {
    load().then((o) => {
      if (!o) return;
      if (semanaPedida) {
        const pedida = o.reports.find((r) => r.week_start === semanaPedida);
        setForm(pedida ? reportToForm(pedida) : { ...EMPTY_REPORT, week_start: semanaPedida });
        return;
      }
      const local = readDraft(me.id);
      const status = (w) => o.reports.find((r) => r.week_start === w)?.status;
      if (local?.week_start && !['enviado', 'validado'].includes(status(local.week_start))) {
        setForm(local);
        return;
      }
      const target = pickWeek(o.reports, weeks);
      const existing = o.reports.find((r) => r.week_start === target);
      setForm(existing ? reportToForm(existing) : { ...EMPTY_REPORT, week_start: target });
    });
  }, [load, me.id, weeks, semanaPedida]);

  // As vendas registadas no balcão entram sozinhas no relatório da sua semana, enquanto não foi enviado.
  const semanaFechada = ['enviado', 'validado'].includes(ops?.reports.find((r) => r.week_start === form?.week_start)?.status);
  useEffect(() => {
    if (!form || !balcao.pronto || semanaFechada) return;
    const novo = juntarAoRelatorio(form, balcao.vendas, balcao.fresco);
    if (novo === form) return;
    setForm(novo);
    writeDraft(me.id, novo);
  }, [form, balcao.pronto, balcao.vendas, balcao.fresco, semanaFechada, me.id]);

  const change = (v) => {
    // Mudar de semana carrega o que já existe dessa semana.
    if (form && v.week_start !== form.week_start) {
      const existing = ops?.reports.find((r) => r.week_start === v.week_start);
      const next = existing ? reportToForm(existing) : { ...EMPTY_REPORT, week_start: v.week_start };
      setForm(next);
      writeDraft(me.id, next);
      return;
    }
    setForm(v);
    writeDraft(me.id, v);
  };

  const submit = async (send) => {
    setBusy(true);
    try {
      await saveReport(reportPayload(form), send);
      if (send) clearDraft(me.id);
      toast({ title: send ? 'Relatório enviado. A equipa vai validá-lo.' : 'Rascunho guardado.' });
      await Promise.all([load(), recarregarBalcao()]);
    } catch (err) {
      toast({ title: 'Não foi possível', description: err.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{error}</p>;
  if (!ops || !form) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const ov = ops.overview || { balance: 0, in_hand: [], in_hand_value: 0, year_hours: 0, year_sales: 0, year_commission: 0 };
  const current = ops.reports.find((r) => r.week_start === form.week_start);
  const locked = current && ['enviado', 'validado'].includes(current.status);
  const balance = Number(ov.balance || 0);
  const statement = ledgerWithBalance(ops.ledger).reverse();
  const link = me.code ? referralLink(me.code) : '';
  const siteSales = ov.site_sales || [];
  const copiar = async (texto, rotulo = 'Link') => {
    try { await navigator.clipboard.writeText(texto); toast({ title: `${rotulo} copiado.` }); } catch { /* sem acesso à área de transferência */ }
  };
  const shareText = `Encomende livros da Livraria Adventista com o meu código de colportor ${me.code}: ${link}`;
  // Do Início e da barra: muda de separador e, para o relatório de uma semana, abre essa semana.
  const irPara = (separador, semana) => {
    if (separador === 'relatorio' && semana && semana !== form.week_start) change({ ...form, week_start: semana });
    changeTab(separador);
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* sem janela */ }
  };
  const livrosNaMao = ov.in_hand.reduce((s, b) => s + b.qty, 0);
  const propriosEmMao = Number(proprios?.totais?.em_mao || 0);
  // No relatório: os livros próprios que comprou, com quantos pode pôr nesta semana.
  const disponiveis = disponiveisNoRelatorio(proprios?.livros, current);
  const ownBooks = (proprios?.livros || [])
    .filter((l) => (disponiveis.get(l.book_id) || 0) > 0 || form.sales.some((x) => x.source === 'proprio' && x.book_id === l.book_id))
    .map((l) => ({ ...l, disponivel: disponiveis.get(l.book_id) || 0 }));
  const abertas = balcao.encomendas.filter((e) => e.estado === 'aberta').length;
  const contadores = { encomendas: abertas, 'vista:encomendas': abertas, 'vista:pedir': balcao.pedidos.filter((p) => p.estado === 'enviado').length };
  const nav = { tab, onTab: (id) => irPara(id), naoLidas, contadores };
  const doBalcao = { balcao, catalogo: books, onIr: irPara };

  return (
    <div className="pb-24 md:grid md:grid-cols-[12.5rem_minmax(0,1fr)] md:gap-10 md:pb-0" data-area-do-colportor={tab}>
      <MenuDoColportor {...nav} />
      <div className="min-w-0">
        {tab === 'inicio' && <ConviteDaApp />}
        <VistasDaSeccao {...nav} />
        <SeccaoSegura>
        {DO_BALCAO.includes(tab) && (
          <>
            <AvisoDaFila balcao={balcao} />
            {!balcao.pronto && (balcao.erro ? <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{balcao.erro}</p>
              : <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>)}
            {balcao.pronto && tab === 'vender' && <Vender {...doBalcao} me={me} reports={ops.reports} venda={venda} setVenda={setVenda} />}
            {balcao.pronto && tab === 'vendas' && <Vendas {...doBalcao} me={me} />}
            {balcao.pronto && tab === 'encomendas' && <Encomendas {...doBalcao} setVenda={setVenda} setPedido={setPedido} />}
            {balcao.pronto && tab === 'clientes' && <Clientes {...doBalcao} setVenda={setVenda} />}
            {balcao.pronto && tab === 'pedir' && <PedirLivros {...doBalcao} pedido={pedido} setPedido={setPedido} />}
          </>
        )}
        {tab === 'avaliacoes' && <Avaliacoes />}

        {tab === 'inicio' && (
          <InicioDoColportor
            me={me} ov={ov} reports={ops.reports} books={books} sessoes={sessoesComFila} rascunho={form} siteSales={siteSales}
            naoLidas={naoLidas} link={link} shareText={shareText} onIr={irPara} onCopiar={copiar}
            pontos={<CartaoDosPontos onAbrir={() => irPara('pontos')} />} balcao={balcao}
          />
        )}

        {tab === 'trabalho' && (
          <TrabalhoDoColportor me={me} onSessoes={setSessoes} />
        )}

        {tab === 'relatorio' && (
          <Cartao>
            {current?.status === 'devolvido' && <p className="mb-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">A equipa devolveu este relatório: {current.return_reason}</p>}
            <RelatorioEmPapel
              me={me} semana={form.week_start} report={current} locked={!!locked} semanas={weeks} sessoes={sessoesComFila}
              form={form} onFormulario={change}
              onUsarContado={(c) => change({
                ...form, hours: String(c.hours), visits: String(c.visits), prayers: String(c.prayers),
                free_literature: String(c.free_literature), bible_studies: String(c.bible_studies), interests: String(c.interests),
              })}
              onMudarSemana={(w) => change({ ...form, week_start: w })}
              onFotos={load}
            />
            {locked ? (
              <div className="space-y-3">
                <p className="text-sm">O relatório da semana de {weekLabel(form.week_start)} está <Pill tone={REPORT_STATUSES[current.status].tone}>{REPORT_STATUSES[current.status].label.toLowerCase()}</Pill>.</p>
                <div className="flex flex-wrap gap-2">
                  {weeks.filter((w) => w !== form.week_start).slice(0, 3).map((w) => (
                    <Button key={w} size="sm" variant="outline" onClick={() => change({ ...form, week_start: w })}>Semana de {weekLabel(w)}</Button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <ReportForm value={form} onChange={change} inHand={ov.in_hand} books={books} ownBooks={ownBooks} weeks={weeks} />
                <div className="sticky z-10 -mx-4 mt-6 flex flex-wrap gap-2 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-xs" style={{ bottom: 'calc(var(--barra-colportor, 0px) + env(safe-area-inset-bottom, 0px))' }} ref={setBarraEnviar} data-enviar-relatorio>
                  <Button className="min-w-40 flex-1 sm:flex-none" disabled={busy || !form.week_start} onClick={() => submit(true)}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Enviar relatório</Button>
                  <Button variant="outline" disabled={busy || !form.week_start} onClick={() => submit(false)}>Guardar rascunho</Button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">O que escreve fica guardado neste telemóvel enquanto não envia. Depois de enviado, só a equipa o pode devolver para corrigir.</p>
              </>
            )}
          </Cartao>
        )}

        {tab === 'grupos' && (
          <GruposDoColportor me={me} onConversa={abrirConversa} />
        )}

        {tab === 'conversas' && (
          // No telemóvel, uma conversa aberta vai de um lado ao outro do ecrã.
          <Cartao className={cn('p-3 sm:p-4', conversa && 'max-md:-mx-4 max-md:rounded-none max-md:border-x-0 max-md:p-0')}>
            <ConversasColportagem modo="colportor" aberta={conversa} onAbrir={abrirConversa} onNaoLidas={setNaoLidas} />
          </Cartao>
        )}

        {tab === 'pontos' && (
          <PontuacaoDoColportor />
        )}

        {tab === 'entregas' && (
          <ColporteurDeliveries onChanged={load} />
        )}

        {tab === 'livros' && (
          <div className="space-y-4">
            <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="livros-consignacao" data-livros-consignacao>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h2 id="livros-consignacao" className="flex items-center gap-2 text-base font-semibold"><BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />À consignação</h2>
                <span className="text-xs text-muted-foreground tabular-nums">{livrosNaMao} livros · {kz(ov.in_hand_value)}</span>
              </div>
              <p className="mb-2 text-xs text-muted-foreground">Da livraria: paga-os quando os vende, ou devolve-os.</p>
              {ov.in_hand.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">Não tem livros à consignação.</p>
                  <Button size="sm" variant="outline" onClick={() => irPara('pedir')}><PackagePlus className="h-4 w-4" />Pedir à livraria</Button>
                </div>
              ) : (
                <ul className="divide-y divide-border text-sm">
                  {ov.in_hand.map((b) => (
                    <li key={b.book_id} className="flex justify-between gap-2 py-2">
                      <span><span className="font-medium">{b.title}</span><span className="block text-xs text-muted-foreground">{b.book_code} · {kz(b.unit_price)}</span></span>
                      <span className="font-bold tabular-nums">{b.qty}</span>
                    </li>
                  ))}
                </ul>
              )}
              {ops.documents.length > 0 && (
                <>
                  <h3 className="mb-2 mt-4 text-sm font-semibold">Guias</h3>
                  <ul className="space-y-1 text-sm">
                    {ops.documents.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2">
                        <span>{d.number} · {new Date(d.created).toLocaleDateString('pt-AO')} · {kz(Math.abs(d.amount))}</span>
                        <Button size="sm" variant="ghost" aria-label={`Guia ${d.number} em PDF`} disabled={aAbrir} onClick={() => abrir(guiaPapel({ doc: d, colporteur: me }))}><FileText className="h-4 w-4" /></Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="livros-proprios">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <h2 id="livros-proprios" className="flex items-center gap-2 text-base font-semibold"><BookMarked className="h-4 w-4 text-primary" aria-hidden="true" />Livros próprios</h2>
                {proprios && <span className="text-xs text-muted-foreground tabular-nums">{propriosEmMao} em mão</span>}
              </div>
              <p className="mb-3 text-xs text-muted-foreground">Os que comprou à livraria com desconto: já são seus. Os vendidos contam quando a equipa valida o relatório.</p>
              {proprios ? <ResumoDosProprios dados={proprios} />
                : <p className="text-sm text-muted-foreground">Os livros próprios ainda não estão disponíveis. Tente mais tarde.</p>}
            </section>
          </div>
        )}

        {tab === 'historico' && (
          <div className="space-y-4">
            <div>
              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-border bg-border" data-ano-validado>
                {[['Horas', `${Number(ov.year_hours || 0).toLocaleString('pt-AO')} h`], ['Vendas', kz(ov.year_sales)], ['Comissão', kz(ov.year_commission)]].map(([l, v]) => <Numero key={l} rotulo={l} valor={v} />)}
              </div>
              <p className="mt-1.5 px-1 text-xs text-muted-foreground">Este ano, nos relatórios validados pela livraria.</p>
            </div>
            <RelatoriosPorMes
              reports={ops.reports} onAbrir={(semana) => irPara('relatorio', semana)}
              onAbrirPapel={(mes) => abrir(mesPapel({ colporteur: me, mes, livros: books, estados: Object.fromEntries(Object.entries(REPORT_STATUSES).map(([k, v]) => [k, v.label])) }))}
            />
          </div>
        )}

        {tab === 'site' && (
          <Cartao>
            {siteSales.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">Ainda não há encomendas no site com o seu código. Partilhe o seu link de vendas.</p>
                {link && <Button size="sm" variant="outline" onClick={() => copiar(link)}><Copy className="h-4 w-4" />Copiar o link</Button>}
              </div>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {siteSales.map((s) => (
                  <li key={s.order_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-medium">{s.order_number}</span> · {new Date(s.created).toLocaleDateString('pt-AO')} · {kz(s.products_value)}
                      <span className="block text-xs text-muted-foreground">{getPaymentStatusLabel(s.payment_status)} · {getDeliveryStatusLabel(s.delivery_status)}</span>
                    </span>
                    <span className="tabular-nums">
                      {s.cancelled_commission ? <Pill tone="muted">anulada</Pill>
                        : Number(s.commission) > 0 ? <Pill tone="green">{kz(s.commission)}</Pill>
                          : Number(s.expected) > 0 ? <Pill tone="amber">prevista {kz(s.expected)}</Pill> : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        )}

        {tab === 'levantamentos' && (
          <Levantamentos titulo="Os meus levantamentos" />
        )}

        {tab === 'conta' && (
          <Cartao>
            <div className="mb-3 flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <p className="text-xs text-muted-foreground">{balance > 0 ? 'Deve à Livraria' : balance < 0 ? 'A Livraria deve-lhe' : 'Contas certas'}</p>
                <p className="text-xl font-bold tabular-nums leading-tight">{kz(Math.abs(balance))}</p>
                {balance > 0 && <p className="mt-0.5 text-xs text-muted-foreground">Livros à consignação e vendas por pagar.</p>}
              </div>
              <Button size="sm" variant="outline" disabled={aAbrir} onClick={() => abrir(extractoPapel({ colporteur: me, entries: ops.ledger, inHand: ov.in_hand }))}><FileText className="h-4 w-4" />Extracto</Button>
            </div>
            <ul className="divide-y divide-border text-sm">
              {statement.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="font-medium">{LEDGER_KINDS[e.kind] || e.kind}</span>
                    <span className="block break-words text-xs text-muted-foreground">{[String(e.entry_date || '').split('-').reverse().join('/'), e.description].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    <span className={cn('font-semibold', Number(e.amount) < 0 && 'text-emerald-700 dark:text-emerald-300')}>{Number(e.amount) < 0 ? '−' : '+'}{kz(Math.abs(Number(e.amount)))}</span>
                    <span className="block text-xs text-muted-foreground">saldo {kz(e.balance)}</span>
                  </span>
                </li>
              ))}
              {!statement.length && <li className="py-2 text-muted-foreground">Sem movimentos.</li>}
            </ul>
          </Cartao>
        )}

        {tab === 'perfil' && (
          <div className="space-y-4">
            <MinhaFotografia me={me} />
            {perfil}
          </div>
        )}
        </SeccaoSegura>
      </div>
      <BarraDoColportor {...nav} />
    </div>
  );
}
