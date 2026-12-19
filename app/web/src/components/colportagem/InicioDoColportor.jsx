// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck, BookOpen, ChevronRight, Copy, Globe, MessageCircle, MessagesSquare, Pause, Play, Scale, Send, Timer,
  TrendingUp, Truck, Users, Wallet,
} from 'lucide-react';
import { myPhoto } from '@/lib/colporteurApi';
import { kz } from '@/lib/colporteurCommission';
import { somaDasSessoes } from '@/lib/colporteurMissoes';
import { weekStart } from '@/lib/colporteurReports';
import { getDeliveryStatusLabel, getPaymentStatusLabel } from '@/lib/orderUtils';
import {
  daSemanaPassada, kzCurto, pendenciasDoColportor, primeiroNome, saudacao, semanasDoPainel,
} from '@/lib/painelDoColportor';
import { comecar, emPausa, gravarSessao, lerSessao, msTrabalhados, relogio } from '@/lib/trabalhoColportor';
import { cn } from '@/lib/utils';
import GraficoDasSemanas from './GraficoDasSemanas';

const hojeEmAngola = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

const TONS = {
  vermelho: 'border-l-[#dc2626] bg-[#dc2626]/[0.06]',
  ambar: 'border-l-[#d97706] bg-[#d97706]/[0.07]',
  azul: 'border-l-primary bg-primary/[0.05]',
};

/** Quanto a semana de agora já leva da passada: uma barra fina (o mesmo azul, mais claro por baixo) e o número. */
function DaSemanaPassada({ atual, anterior }) {
  const pct = daSemanaPassada(atual, anterior);
  if (pct === null) return <span className="text-xs text-muted-foreground">{Number(atual) > 0 ? 'Primeira semana com números' : 'Ainda sem números'}</span>;
  const passou = pct >= 100;
  return (
    <span className="block" data-da-semana-passada={pct}>
      <span className="block h-1.5 overflow-hidden rounded-full bg-primary/15" aria-hidden="true">
        <span className={cn('block h-full rounded-full', passou ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-primary')} style={{ width: `${Math.min(100, pct)}%` }} />
      </span>
      <span className={cn('mt-1 block text-xs', passou ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>
        {passou ? `Já passou a semana passada (${pct}%)` : `${pct}% da semana passada`}
      </span>
    </span>
  );
}

function Indicador({ icone: Icone, rotulo, valor, rodape, onClick, dados }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined} onClick={onClick} data-indicador={dados}
      className={cn('flex min-w-0 flex-col rounded-2xl border border-border bg-card p-3.5 text-left', onClick && 'control-press transition-colors hover:bg-muted/40')}
    >
      <span className="flex items-start gap-2 text-xs leading-tight text-muted-foreground">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icone className="h-4 w-4" aria-hidden="true" /></span>
        <span className="min-w-0 pt-0.5">{rotulo}</span>
      </span>
      <span className="mt-2 truncate text-xl font-bold tracking-tight">{valor}</span>
      <span className="mt-1.5 min-h-4">{rodape}</span>
    </Tag>
  );
}

/** O trabalho do dia, no topo: o relógio se já começou, ou «Começar» com um toque. */
function CartaoDoTrabalho({ me, sessoes, onIr }) {
  const [sessao, setSessao] = useState(() => lerSessao(me.id));
  const [agora, setAgora] = useState(Date.now());
  const pausa = emPausa(sessao);
  useEffect(() => {
    if (!sessao || pausa) return undefined;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sessao, pausa]);
  const semana = somaDasSessoes(sessoes, weekStart(hojeEmAngola()));
  const comecarJa = () => {
    const nova = comecar();
    gravarSessao(me.id, nova);
    setSessao(nova);
    onIr('trabalho');
  };
  return (
    <div className="mt-5 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-3 backdrop-blur-xs" data-cartao-trabalho={sessao ? (pausa ? 'pausa' : 'a-correr') : 'parado'}>
      <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', sessao && !pausa ? 'bg-emerald-400/90 text-emerald-950' : 'bg-white/15')}>
        {sessao && pausa ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Timer className={cn('h-5 w-5', sessao && 'animate-pulse')} aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        {sessao ? (
          <>
            <p className="text-xs text-white/75">{pausa ? 'Em pausa' : 'A trabalhar'}</p>
            <p className="font-mono text-lg font-semibold tabular-nums">{relogio(msTrabalhados(sessao, agora))}</p>
          </>
        ) : (
          <>
            <p className="font-semibold leading-tight">Pronto para começar?</p>
            <p className="text-xs text-white/75">
              {semana.sessoes ? `Esta semana: ${semana.hours.toLocaleString('pt-AO')} h em ${semana.dias} ${semana.dias === 1 ? 'dia' : 'dias'}` : 'O tempo conta mesmo sem Internet.'}
            </p>
          </>
        )}
      </div>
      {sessao ? (
        <button type="button" onClick={() => onIr('trabalho')} className="control-press shrink-0 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-[hsl(216_55%_20%)]">Abrir</button>
      ) : (
        <button type="button" onClick={comecarJa} className="control-press inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-sm font-semibold text-[hsl(216_55%_20%)]" data-comecar>
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />Começar
        </button>
      )}
    </div>
  );
}

/**
 * «Início»: o que o colportor precisa de ver primeiro. O trabalho do dia, as vendas e as horas da semana contra a
 * anterior, o que falta fazer, os atalhos, as últimas 8 semanas e o link de vendas. Os números vêm do que a área já
 * carregou (lib/painelDoColportor.js).
 */
export default function InicioDoColportor({
  me, ov, reports = [], books = [], sessoes = [], rascunho = null, siteSales = [], naoLidas = 0, link = '', shareText = '', onIr, onCopiar,
  pontos = null, propriosEmMao = 0,
}) {
  const [foto, setFoto] = useState(null);
  useEffect(() => {
    let vivo = true;
    myPhoto(me.id).then((p) => { if (vivo) setFoto(p || ''); }).catch(() => { if (vivo) setFoto(null); });
    return () => { vivo = false; };
  }, [me.id]);
  const hoje = hojeEmAngola();
  const semanas = useMemo(
    () => semanasDoPainel({ reports, sessoes, siteSales, books, rascunho, hoje }),
    [reports, sessoes, siteSales, books, rascunho, hoje],
  );
  const esta = semanas.at(-1) || { vendas: 0, site: 0, horas: 0 };
  const passada = semanas.at(-2) || { vendas: 0, site: 0, horas: 0 };
  const pendencias = useMemo(() => {
    const p = pendenciasDoColportor({ reports, hoje, naoLidas });
    if (foto === '') p.push({ id: 'fotografia', tom: 'azul', separador: 'perfil', titulo: 'Ponha a sua fotografia', texto: 'Sai no seu cartão de colportor e na verificação do cartão.' });
    return p;
  }, [reports, hoje, naoLidas, foto]);
  const balance = Number(ov?.balance || 0);
  const livros = (ov?.in_hand || []).reduce((t, b) => t + Number(b.qty || 0), 0);
  const nome = primeiroNome(me.full_name);
  const iniciais = String(me.full_name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  const atalhos = [
    { id: 'relatorio', icone: Send, rotulo: 'Registar vendas', ajuda: 'no relatório da semana' },
    { id: 'entregas', icone: Truck, rotulo: 'Entregas', ajuda: 'do site, perto de si' },
    { id: 'conversas', icone: MessagesSquare, rotulo: 'Conversas', ajuda: naoLidas ? `${naoLidas} por ler` : 'grupo e livraria', contador: naoLidas },
    { id: 'livros', icone: BookOpen, rotulo: 'Os meus livros', ajuda: propriosEmMao ? `${livros} à consignação · ${propriosEmMao} seus` : `${livros} à consignação` },
    { id: 'grupos', icone: Users, rotulo: 'Grupos', ajuda: 'campanhas e colegas' },
    { id: 'conta', icone: Scale, rotulo: 'Conta', ajuda: 'o que deve e lhe devem' },
  ];

  return (
    <div className="space-y-4" data-inicio-do-colportor>
      {/* O cabeçalho: quem é, o código e o trabalho do dia. */}
      <section className="relative overflow-hidden rounded-3xl bg-[linear-gradient(150deg,hsl(216_55%_16%)_0%,hsl(216_55%_26%)_55%,hsl(191_87%_30%)_100%)] p-5 text-white shadow-lg shadow-primary/10">
        <span className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#22d3ee]/20 blur-3xl" aria-hidden="true" />
        <div className="relative flex items-center gap-3.5">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/15 text-lg font-bold ring-2 ring-white/25">
            {foto ? <img src={foto} alt="" className="h-full w-full object-cover" /> : iniciais || <BadgeCheck className="h-6 w-6" aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <p className="text-sm text-white/75">{saudacao()},</p>
            <h2 className="truncate text-2xl font-bold leading-tight tracking-tight">{nome || 'colportor'}</h2>
            {me.code && (
              <button type="button" onClick={() => onCopiar?.(me.code, 'Código')} className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2 py-0.5 font-mono text-xs font-semibold" title="Copiar o código">
                {me.code}<Copy className="h-3 w-3 opacity-70" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <div className="relative"><CartaoDoTrabalho me={me} sessoes={sessoes} onIr={onIr} /></div>
      </section>

      {/* A semana em números, contra a anterior. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Indicador dados="vendas" icone={TrendingUp} rotulo="Vendas da semana" valor={kzCurto(esta.vendas + esta.site)} rodape={<DaSemanaPassada atual={esta.vendas + esta.site} anterior={passada.vendas + passada.site} />} onClick={() => onIr('relatorio')} />
        <Indicador dados="horas" icone={Timer} rotulo="Horas da semana" valor={`${Number(esta.horas || 0).toLocaleString('pt-AO')} h`} rodape={<DaSemanaPassada atual={esta.horas} anterior={passada.horas} />} onClick={() => onIr('trabalho')} />
        <Indicador dados="comissao" icone={Wallet} rotulo="Comissão do ano" valor={kzCurto(ov?.year_commission)} rodape={<span className="text-xs text-muted-foreground">{Number(ov?.year_hours || 0).toLocaleString('pt-AO')} h validadas</span>} onClick={() => onIr('historico')} />
        <Indicador
          dados="saldo" icone={Scale} rotulo={balance > 0 ? 'Deve à Livraria' : balance < 0 ? 'A Livraria deve-lhe' : 'Conta corrente'}
          valor={balance ? kzCurto(Math.abs(balance)) : 'Em dia'} rodape={<span className="text-xs text-muted-foreground">{kzCurto(ov?.in_hand_value)} em livros</span>} onClick={() => onIr('conta')}
        />
      </div>

      {/* Os pontos do mês, as estrelas e o lugar (o separador «Pontos»). */}
      {pontos}

      {pendencias.length > 0 && (
        <section aria-labelledby="por-fazer" className="space-y-2">
          <h3 id="por-fazer" className="px-1 text-sm font-semibold">Por fazer</h3>
          <ul className="space-y-2">
            {pendencias.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onIr(p.separador, p.semana)} className={cn('control-press flex w-full items-center gap-3 rounded-xl border border-l-4 border-border p-3 text-left', TONS[p.tom])} data-pendencia={p.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug">{p.titulo}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{p.texto}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="atalhos">
        <h3 id="atalhos" className="sr-only">Atalhos</h3>
        <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
          {atalhos.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onIr(a.id)} className="control-press relative flex h-full w-full flex-col items-center gap-1.5 rounded-2xl border border-border bg-card px-2 py-3 text-center transition-colors hover:bg-muted/40" data-atalho={a.id}>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><a.icone className="h-5 w-5" aria-hidden="true" /></span>
                <span className="text-xs font-semibold leading-tight">{a.rotulo}</span>
                <span className="text-[10px] leading-tight text-muted-foreground">{a.ajuda}</span>
                {a.contador > 0 && <span className="absolute right-2 top-2 min-w-[1.1rem] rounded-full bg-[#dc2626] px-1 text-center text-[10px] font-bold leading-[1.1rem] text-white tabular-nums">{a.contador > 99 ? '99+' : a.contador}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <GraficoDasSemanas semanas={semanas} />

      {link && (
        <section className="rounded-2xl border border-border bg-card p-4" aria-labelledby="link-de-vendas" data-link-de-vendas>
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E]"><Globe className="h-5 w-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <h3 id="link-de-vendas" className="text-base font-semibold leading-snug">Venda também pelo site</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Quem comprar por este link (ou escrever {me.code} no checkout) conta para si: ganha a sua percentagem quando a encomenda for paga e entregue.</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => onCopiar?.(link, 'Link')} className="control-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-sm font-medium hover:bg-muted/50"><Copy className="h-4 w-4" aria-hidden="true" />Copiar o link</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="control-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2.5 text-sm font-semibold text-[#0b3d2c]"><MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp</a>
          </div>
          {siteSales.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <div className="mb-1 flex items-center justify-between">
                <p className="text-xs font-medium text-muted-foreground">Últimas encomendas com o seu código</p>
                <button type="button" onClick={() => onIr('site')} className="text-xs font-medium text-primary hover:underline">Ver todas</button>
              </div>
              <ul className="divide-y divide-border text-sm">
                {siteSales.slice(0, 3).map((s) => (
                  <li key={s.order_id} className="flex items-center justify-between gap-2 py-2">
                    <span className="min-w-0">
                      <span className="font-medium">{s.order_number}</span>
                      <span className="block truncate text-xs text-muted-foreground">{getPaymentStatusLabel(s.payment_status)} · {getDeliveryStatusLabel(s.delivery_status)}</span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block font-semibold">{kz(s.products_value)}</span>
                      {Number(s.commission) > 0 && <span className="block text-xs text-emerald-700 dark:text-emerald-400">+{kz(s.commission)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
