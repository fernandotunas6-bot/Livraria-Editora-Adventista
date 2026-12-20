// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, BookOpen, ClipboardList, Globe, Home, IdCard, Loader2, MessagesSquare, PackageOpen, Printer, Scale, Send, Timer, Trophy, Truck, Users } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { accountTopic, subscribeSignal } from '@/lib/realtimeSignals';
import { loadBooksForColportage, loadMyOperations, loadMyWorkSessions, myPhoto, saveReport, setMyPhoto } from '@/lib/colporteurApi';
import { lerFila } from '@/lib/trabalhoColportor';
import { kz } from '@/lib/colporteurCommission';
import { LEDGER_KINDS, REPORT_STATUSES, ledgerWithBalance, recentWeeks, weekLabel } from '@/lib/colporteurReports';
import { documentHtml, openPrint, relatorioDoMesHtml, statementHtml } from '@/lib/colporteurPrint';
import { referralLink } from '@/lib/colporteurReferral';
import { DEFAULT_COLPORTEUR_VIEW, resolveColporteurView } from '@/lib/siteAreas';
import { getDeliveryStatusLabel, getPaymentStatusLabel } from '@/lib/orderUtils';
import { Pill } from '@/components/admin/igreja/registryUi';
import ConviteDaApp from '@/components/colportagem/ConviteDaApp';
import BarraDoColportor from './BarraDoColportor';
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
import { carregarConversas, totalNaoLidas } from '@/lib/colportagemComunidade';
import { carregarLivrosProprios, disponiveisNoRelatorio } from '@/lib/livrosProprios';
import { ResumoDosProprios } from './LivrosProprios';
import RelatoriosPorMes from './RelatoriosPorMes';
import PontuacaoDoColportor, { CartaoDosPontos } from './Pontuacao';

const DRAFT_KEY = (id) => `livraria_colportor_rascunho_${id}`;
const readDraft = (id) => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY(id)) || 'null'); } catch { return null; } };
const writeDraft = (id, v) => { try { localStorage.setItem(DRAFT_KEY(id), JSON.stringify(v)); } catch { /* sem armazenamento */ } };
const clearDraft = (id) => { try { localStorage.removeItem(DRAFT_KEY(id)); } catch { /* idem */ } };

/** A semana a preencher: a mais antiga das três últimas ainda sem relatório enviado. */
export function pickWeek(reports, weeks) {
  const of = (w) => reports.find((r) => r.week_start === w);
  return weeks.slice(0, 3).reverse().find((w) => !of(w) || ['rascunho', 'devolvido'].includes(of(w).status)) || weeks[0];
}

/**
 * O trabalho do colportor na sua área: livros que tem à consignação, o relatório semanal (com
 * rascunho guardado no telemóvel e na base de dados), os relatórios enviados e a conta corrente.
 */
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
  const abrirConversa = (id) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.set('tab', 'conversas');
    if (id) next.set('conversa', id);
    else next.delete('conversa');
    return next;
  });
  // As mensagens por ler, para o número no separador «Conversas».
  const [naoLidas, setNaoLidas] = useState(0);
  useEffect(() => {
    let vivo = true;
    carregarConversas().then((l) => { if (vivo) setNaoLidas(totalNaoLidas(l)); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const { toast } = useToast();
  const [ops, setOps] = useState(null);
  const [books, setBooks] = useState([]);
  // Os livros próprios (comprados à livraria): sem a migração 20261219130000, ficam de fora sem estragar o resto.
  const [proprios, setProprios] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  // A barra «Enviar relatório» fica presa ao fundo; publica a altura em `--barra-enviar` para o assistente e o
  // «voltar ao topo» subirem por cima dela em vez de taparem o botão (como `--barra-colportor`).
  const [barraEnviar, setBarraEnviar] = useState(null);
  useEffect(() => {
    if (!barraEnviar) return undefined;
    const raiz = document.documentElement;
    const medir = () => raiz.style.setProperty('--barra-enviar', `${barraEnviar.offsetHeight}px`);
    medir();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    ro?.observe(barraEnviar);
    return () => {
      ro?.disconnect();
      raiz.style.setProperty('--barra-enviar', '0px');
    };
  }, [barraEnviar]);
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
  const contaId = useAuth()?.user?.id;
  useEffect(() => {
    if (!contaId) return undefined;
    return subscribeSignal(accountTopic(contaId), 'avisos', () => { load(); });
  }, [contaId, load]);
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
      await load();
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
  const separador = 'rounded-full px-3.5 py-1.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm';

  return (
    <div className="space-y-4 pb-24 md:pb-0" data-area-do-colportor={tab}>
      {tab === 'inicio' && <ConviteDaApp />}

      <Tabs value={tab} onValueChange={changeTab}>
        {/* No computador, os separadores em cima; no telemóvel, a barra de baixo (BarraDoColportor). */}
        <TabsList className="mb-4 hidden h-auto w-full flex-wrap justify-start gap-1 rounded-2xl bg-muted/60 p-1.5 md:flex">
          <TabsTrigger value="inicio" className={separador}><Home className="mr-1.5 h-4 w-4" />Início</TabsTrigger>
          <TabsTrigger value="trabalho" className={separador}><Timer className="mr-1.5 h-4 w-4" />Trabalho</TabsTrigger>
          <TabsTrigger value="relatorio" className={separador}><Send className="mr-1.5 h-4 w-4" />Relatório</TabsTrigger>
          <TabsTrigger value="grupos" className={separador}><Users className="mr-1.5 h-4 w-4" />Grupos</TabsTrigger>
          <TabsTrigger value="conversas" className={separador}>
            <MessagesSquare className="mr-1.5 h-4 w-4" />Conversas
            {naoLidas > 0 && <span className="ml-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">{naoLidas}</span>}
          </TabsTrigger>
          <TabsTrigger value="pontos" className={separador}><Trophy className="mr-1.5 h-4 w-4" />Pontos</TabsTrigger>
          <TabsTrigger value="entregas" className={separador}><Truck className="mr-1.5 h-4 w-4" />Entregas</TabsTrigger>
          <TabsTrigger value="livros" className={separador}><BookOpen className="mr-1.5 h-4 w-4" />Livros ({livrosNaMao + propriosEmMao})</TabsTrigger>
          <TabsTrigger value="historico" className={separador}><ClipboardList className="mr-1.5 h-4 w-4" />Relatórios</TabsTrigger>
          <TabsTrigger value="levantamentos" className={separador}><PackageOpen className="mr-1.5 h-4 w-4" />Levantamentos</TabsTrigger>
          <TabsTrigger value="site" className={separador}><Globe className="mr-1.5 h-4 w-4" />No site ({siteSales.length})</TabsTrigger>
          <TabsTrigger value="conta" className={separador}><Scale className="mr-1.5 h-4 w-4" />Conta</TabsTrigger>
          <TabsTrigger value="perfil" className={separador}><IdCard className="mr-1.5 h-4 w-4" />Perfil</TabsTrigger>
        </TabsList>

        <TabsContent value="inicio" className="mt-0">
          <InicioDoColportor
            me={me} ov={ov} reports={ops.reports} books={books} sessoes={sessoesComFila} rascunho={form} siteSales={siteSales}
            naoLidas={naoLidas} link={link} shareText={shareText} onIr={irPara} onCopiar={copiar}
            pontos={<CartaoDosPontos onAbrir={() => irPara('pontos')} />} propriosEmMao={propriosEmMao}
          />
        </TabsContent>

        <TabsContent value="trabalho" className="mt-0 rounded-2xl border border-border bg-card p-4">
          <TrabalhoDoColportor me={me} onSessoes={setSessoes} />
        </TabsContent>

        <TabsContent value="relatorio" className="mt-0 rounded-2xl border border-border bg-card p-4">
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
                <Button className="min-w-40 flex-1 sm:flex-none" disabled={busy || !form.week_start} onClick={() => submit(true)}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enviar relatório</Button>
                <Button variant="outline" disabled={busy || !form.week_start} onClick={() => submit(false)}>Guardar rascunho</Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">O que escreve fica guardado neste telemóvel enquanto não envia. Depois de enviado, só a equipa o pode devolver para corrigir.</p>
            </>
          )}
        </TabsContent>

        <TabsContent value="grupos" className="mt-0 rounded-2xl border border-border bg-card p-4">
          <GruposDoColportor me={me} onConversa={abrirConversa} />
        </TabsContent>

        <TabsContent value="conversas" className="mt-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
          <ConversasColportagem modo="colportor" aberta={conversa} onAbrir={abrirConversa} onNaoLidas={setNaoLidas} />
        </TabsContent>

        <TabsContent value="pontos" className="mt-0">
          {tab === 'pontos' && <PontuacaoDoColportor />}
        </TabsContent>

        <TabsContent value="entregas" className="mt-0 rounded-2xl border border-border bg-card p-4">
          <ColporteurDeliveries onChanged={load} />
        </TabsContent>

        <TabsContent value="livros" className="mt-0 space-y-4">
          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="livros-consignacao" data-livros-consignacao>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 id="livros-consignacao" className="flex items-center gap-2 font-semibold"><BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />À consignação</h3>
              <span className="text-xs text-muted-foreground tabular-nums">{livrosNaMao} livros · {kz(ov.in_hand_value)}</span>
            </div>
            <p className="mb-2 text-xs text-muted-foreground">Da livraria: paga-os quando os vende, ou devolve-os.</p>
            {ov.in_hand.length === 0 ? <p className="text-sm text-muted-foreground">Não tem livros à consignação.</p> : (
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
                <h4 className="mb-2 mt-4 font-semibold">Guias</h4>
                <ul className="space-y-1 text-sm">
                  {ops.documents.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2">
                      <span>{d.number} · {new Date(d.created).toLocaleDateString('pt-AO')} · {kz(Math.abs(d.amount))}</span>
                      <Button size="sm" variant="ghost" aria-label={`Imprimir a guia ${d.number}`} onClick={() => openPrint(documentHtml({ doc: d, colporteur: me }))}><Printer className="h-4 w-4" /></Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="livros-proprios">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h3 id="livros-proprios" className="flex items-center gap-2 font-semibold"><BookMarked className="h-4 w-4 text-primary" aria-hidden="true" />Livros próprios</h3>
              {proprios && <span className="text-xs text-muted-foreground tabular-nums">{propriosEmMao} em mão</span>}
            </div>
            <p className="mb-3 text-xs text-muted-foreground">Os que comprou à livraria com desconto: já são seus. Os vendidos contam quando a equipa valida o relatório.</p>
            {proprios ? <ResumoDosProprios dados={proprios} />
              : <p className="text-sm text-muted-foreground">Os livros próprios ainda não estão disponíveis. Tente mais tarde.</p>}
          </section>
        </TabsContent>

        <TabsContent value="historico" className="mt-0 rounded-2xl border border-border bg-card p-4">
          <div className="mb-4 grid grid-cols-3 gap-2" data-ano-validado>
            {[['Horas', `${Number(ov.year_hours || 0).toLocaleString('pt-AO')} h`], ['Vendas', kz(ov.year_sales)], ['Comissão', kz(ov.year_commission)]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-muted/50 p-2.5">
                <p className="text-[11px] text-muted-foreground">{l}</p>
                <p className="break-words text-sm font-bold leading-tight tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          <p className="-mt-2 mb-3 text-[11px] text-muted-foreground">Este ano, nos relatórios validados pela livraria.</p>
          <RelatoriosPorMes
            reports={ops.reports} onAbrir={(semana) => irPara('relatorio', semana)}
            onImprimir={(mes) => {
              const estados = Object.fromEntries(Object.entries(REPORT_STATUSES).map(([k, v]) => [k, v.label]));
              if (!openPrint(relatorioDoMesHtml({ colporteur: me, mes, livros: books, estados }))) {
                toast({ title: 'O telemóvel bloqueou a janela', description: 'Permita as janelas deste site para imprimir.', variant: 'destructive' });
              }
            }}
          />
        </TabsContent>

        <TabsContent value="site" className="mt-0 rounded-2xl border border-border bg-card p-4">
          {siteSales.length === 0 ? <p className="text-sm text-muted-foreground">Ainda não há encomendas no site com o seu código. Partilhe o seu link de vendas: está no Início.</p> : (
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
        </TabsContent>

        <TabsContent value="levantamentos" className="mt-0">
          <Levantamentos titulo="Os meus levantamentos" />
        </TabsContent>

        <TabsContent value="conta" className="mt-0 rounded-2xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm">{balance > 0 ? `Deve ${kz(balance)} à Livraria (livros à consignação e vendas por pagar).` : balance < 0 ? `A Livraria deve-lhe ${kz(-balance)}.` : 'Contas certas.'}</p>
            <Button size="sm" variant="outline" onClick={() => openPrint(statementHtml({ colporteur: me, entries: ops.ledger, inHand: ov.in_hand }))}><Printer className="mr-1.5 h-4 w-4" />Extracto</Button>
          </div>
          <ul className="divide-y divide-border text-sm">
            {statement.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{e.entry_date} · {LEDGER_KINDS[e.kind]}{e.description ? ` · ${e.description}` : ''}</span>
                <span className="tabular-nums">{kz(e.amount)} <span className="text-muted-foreground">→ {kz(e.balance)}</span></span>
              </li>
            ))}
            {!statement.length && <li className="py-2 text-muted-foreground">Sem movimentos.</li>}
          </ul>
        </TabsContent>

        <TabsContent value="perfil" className="mt-0 space-y-4">
          <MinhaFotografia me={me} />
          {perfil}
        </TabsContent>
      </Tabs>

      <BarraDoColportor tab={tab} onTab={changeTab} naoLidas={naoLidas} contadores={{ livros: livrosNaMao + propriosEmMao, site: siteSales.length }} />
    </div>
  );
}
