// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarDays, Check, Copy, Flame, Loader2, MoreVertical, Plus, RefreshCw, Undo2 } from '@/icones';
import { FaixaDaComunidade } from '@/components/biblioteca/AbasDaComunidade';
import CalendarioDeLeitura from '@/components/biblioteca/CalendarioDeLeitura';
import PaginaDaBiblioteca from '@/components/biblioteca/PaginaDaBiblioteca';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import CartaoDoLivro from '@/components/biblioteca/CartaoDoLivro';
import ContinuarALer from '@/components/biblioteca/ContinuarALer';
import PlanoDialog from '@/components/biblioteca/PlanoDialog';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useEstante } from '@/hooks/useEstante';
import { useToast } from '@/hooks/use-toast';
import { abrirLivro, caminhoDoLeitor, listarLivros } from '@/lib/biblioteca';
import { apagarPlano, carregarPlanos, criarPlano, enderecoDoCalendario, marcarLeitura, mudarPlano } from '@/lib/leitura';
import { chaveDaLicao, lerEdicao, licaoDaSemana, paraIso } from '@/lib/licaoSabatina';
import { copyText } from '@/lib/nativeShare';
import { calendarioDoPlano, dataCurta, diasSeguidos, hojeEmLuanda, ligacaoGoogle, parteDoDia, ritmo, textoDaParte } from '@/lib/planoDeLeitura';
import { pageTitle } from '@/lib/brand';

const CARTAO = 'rounded-2xl border border-editorial-filete bg-editorial-papel';
function textoDoRitmo(p, hoje) {
  const r = ritmo(p, hoje, p.dias.some((d) => d.day === hoje));
  if (r !== 'atrasado') return r === 'adiantado' ? 'Adiantado' : 'Em dia';
  const parte = calendarioDoPlano(p, hoje, 1)[0];
  return parte?.paginas ? `Refeito: ${parte.paginas} páginas por dia` : 'Em dia';
}

function Hoje({ planos, hoje, licao, onMarcar, aMarcar }) {
  const partes = planos.filter((p) => p.status !== 'pausado').map((p) => {
    const feito = p.dias.find((d) => d.day === hoje);
    return { p, feito, parte: feito ? null : p.status === 'activo' ? parteDoDia(p, hoje) : null };
  }).filter((x) => x.feito || x.parte);
  return (
    <section aria-labelledby="hoje" className={`${CARTAO} p-4 sm:p-5`}>
      <h2 id="hoje" className="text-lg font-semibold text-editorial-tinta">Hoje</h2>
      {!partes.length && <p className="mt-2 text-sm text-editorial-tinta-suave">Hoje não há leitura marcada.</p>}
      <ul className="mt-2 divide-y divide-editorial-filete">
        {partes.map(({ p, feito, parte }) => {
          const ler = p.livro ? `${caminhoDoLeitor(p.livro)}${parte?.de ? `?p=${parte.de}` : ''}` : p.kind === 'licao' ? licao : '';
          return (
            <li key={p.id} className="flex items-center gap-3 py-3 sm:gap-4">
              {p.livro ? <CapaTipografica livro={p.livro} mini className="w-10 shrink-0" /> : <span className="grid h-12 w-10 shrink-0 place-items-center rounded-md bg-editorial-tela"><BookOpen className="h-5 w-5 text-editorial-ouro" aria-hidden="true" /></span>}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold leading-snug text-editorial-tinta">{p.title}</p>
                <p className="text-sm text-editorial-tinta-suave">{feito ? `Lido: ${feito.amount} ${p.unit === 'minutos' ? 'minutos' : feito.amount === 1 ? 'página' : 'páginas'}` : textoDaParte(parte)}</p>
              </div>
              {feito ? (
                <Button type="button" variant="ghost" size="sm" disabled={aMarcar === p.id} onClick={() => onMarcar(p, true)}><Undo2 className="h-4 w-4" aria-hidden="true" /> Desfazer</Button>
              ) : (
                <span className="flex shrink-0 gap-1.5">
                  {ler && <Button asChild size="sm" className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90"><Link to={ler}>Ler</Link></Button>}
                  <Button type="button" size="sm" variant="outline" className="border-editorial-filete bg-editorial-papel" disabled={aMarcar === p.id} onClick={() => onMarcar(p)}>{aMarcar === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />} Já li</Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CartaoDoPlano({ p, hoje, onEstado, onApagar }) {
  const percento = p.unit === 'paginas' ? Math.min(100, Math.round((p.progress / p.total) * 100)) : null;
  const seguidos = diasSeguidos(p.dias.map((d) => d.day), p.weekdays, hoje);
  const estado = p.status === 'concluido' ? 'Concluído' : p.status === 'pausado' ? 'Em pausa' : textoDoRitmo(p, hoje);
  return (
    <li className={`${CARTAO} flex gap-4 p-4`}>
      {p.livro
        ? <CapaTipografica livro={p.livro} mini className="w-12 shrink-0 self-start" />
        : <span className="grid h-14 w-12 shrink-0 place-items-center self-start rounded-md bg-editorial-tela"><BookOpen className="h-5 w-5 text-editorial-ouro" aria-hidden="true" /></span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className="line-clamp-2 min-w-0 flex-1 font-sans text-base font-semibold leading-snug text-editorial-tinta">{p.title}</h3>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" aria-label={`Opções de ${p.title}`} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-editorial-tela"><MoreVertical className="h-5 w-5" aria-hidden="true" /></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {p.status === 'activo' && <DropdownMenuItem onSelect={() => onEstado(p, 'pausado')}>Pôr em pausa</DropdownMenuItem>}
              {p.status === 'pausado' && <DropdownMenuItem onSelect={() => onEstado(p, 'activo')}>Retomar</DropdownMenuItem>}
              {p.status !== 'concluido' && <DropdownMenuItem asChild><a href={ligacaoGoogle(p, window.location.origin)} target="_blank" rel="noopener noreferrer">Pôr no Google Calendar</a></DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => onApagar(p)} className="text-destructive">Apagar o plano</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <p className="mt-0.5 text-sm text-editorial-tinta-suave">{[estado, p.status !== 'concluido' && `até ${dataCurta(p.end_date)}`, p.remind_at && p.status === 'activo' && `lembrete às ${p.remind_at.slice(0, 5)}`].filter(Boolean).join(' · ')}</p>
        {percento !== null && (
          <div className="mt-2.5 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-editorial-filete" role="progressbar" aria-label={`Leitura de ${p.title}`} aria-valuenow={percento} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-editorial-petroleo" style={{ width: `${percento}%` }} /></div>
            <span className="text-xs tabular-nums text-editorial-tinta-suave">{p.progress} de {p.total}</span>
          </div>
        )}
        {seguidos > 1 && <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-editorial-ouro-texto"><Flame className="h-4 w-4" aria-hidden="true" /> {seguidos} dias seguidos</p>}
      </div>
    </li>
  );
}

function NoCalendario() {
  const { toast } = useToast();
  const [endereco, setEndereco] = useState(null);
  const [aPedir, setAPedir] = useState(false);
  const preparar = async (novo = false) => {
    setAPedir(true);
    try {
      setEndereco(await enderecoDoCalendario({ novo }));
      if (novo) toast({ title: 'Endereço novo pronto', description: 'O antigo deixou de funcionar.' });
    } catch (e) { toast({ variant: 'destructive', title: e.message }); } finally { setAPedir(false); }
  };
  return (
    <section aria-labelledby="no-calendario" className={`${CARTAO} p-4 sm:p-5`}>
      <h2 id="no-calendario" className="text-lg font-semibold text-editorial-tinta">No seu calendário</h2>
      <p className="mt-1 text-sm text-editorial-tinta-suave">As leituras aparecem no calendário do telemóvel ou do computador, e actualizam-se quando o plano muda.</p>
      {!endereco ? (
        <Button type="button" variant="outline" className="mt-3 border-editorial-filete bg-editorial-papel" disabled={aPedir} onClick={() => preparar()}>{aPedir ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CalendarDays className="h-4 w-4" aria-hidden="true" />} Ligar ao calendário</Button>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild variant="outline" className="border-editorial-filete bg-editorial-papel"><a href={endereco.google} target="_blank" rel="noopener noreferrer">Google</a></Button>
            <Button asChild variant="outline" className="border-editorial-filete bg-editorial-papel"><a href={endereco.webcal}>iPhone ou Outlook</a></Button>
            <Button type="button" variant="ghost" onClick={async () => { if (await copyText(endereco.https)) toast({ title: 'Endereço copiado' }); }}><Copy className="h-4 w-4" aria-hidden="true" /> Copiar</Button>
          </div>
          <p className="mt-3 text-xs text-editorial-tinta-suave">O endereço é só seu: quem o tiver vê os seus planos. <button type="button" className="font-semibold text-editorial-petroleo hover:underline" onClick={() => preparar(true)} disabled={aPedir}><RefreshCw className="mr-1 inline h-3 w-3" aria-hidden="true" />Trocar o endereço</button></p>
        </>
      )}
    </section>
  );
}

/** Livros da Biblioteca para quem ainda não tem um plano: a página tinha só o cartão, e nada por onde começar. */
function ParaComecar({ licao }) {
  const [livros, setLivros] = useState([]);
  useEffect(() => {
    let vivo = true;
    listarLivros({ tipo: 'livro', lingua: 'pt' }, { limite: 8 }).then((r) => { if (vivo) setLivros(r.livros); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  if (!livros.length) return null;
  return (
    <section aria-labelledby="para-comecar">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="para-comecar" className="text-xl font-semibold text-editorial-tinta">Livros para começar</h2>
        <p className="flex flex-wrap gap-x-5 text-sm font-semibold text-editorial-petroleo">
          {licao && <Link to={licao} className="inline-flex min-h-11 items-center hover:underline sm:min-h-0">A lição desta semana</Link>}
          <Link to="/biblioteca" className="inline-flex min-h-11 items-center hover:underline sm:min-h-0">Toda a Biblioteca</Link>
        </p>
      </div>
      <ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-8">{livros.map((l) => <CartaoDoLivro key={l.id} livro={l} />)}</ul>
    </section>
  );
}

/** Os planos de leitura: a parte de hoje, o calendário do mês e a ligação ao calendário do aparelho. */
export default function LeituraPage() {
  const { isAuthed, ready } = useAuth();
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const { estante, userId } = useEstante();
  const [planos, setPlanos] = useState(null);
  const [falhou, setFalhou] = useState(false);
  const [aMarcar, setAMarcar] = useState('');
  const [novo, setNovo] = useState(null);
  const [porApagar, setPorApagar] = useState(null);
  const [licao, setLicao] = useState(null);
  const hoje = hojeEmLuanda();

  const carregar = useCallback(async () => {
    if (!userId) return;
    setFalhou(false);
    try { setPlanos(await carregarPlanos()); } catch { setFalhou(true); }
  }, [userId]);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    let vivo = true;
    licaoDaSemana(lerEdicao(), hoje).then((d) => { if (vivo && d) setLicao({ ...d, ate: paraIso(d.trimestre.end_date) }); }).catch(() => {});
    return () => { vivo = false; };
  }, [hoje]);

  // `?livro=<slug>&paginas=<n>` (do leitor e da página do livro) e `?licao=1` abrem o plano já escolhido. Só depois de a estante
  // chegar, e uma vez: aberto antes, abria-se outra vez a seguir e perdia-se o que a pessoa já tinha escrito.
  const pedidoLivro = params.get('livro');
  const pedidoLicao = params.get('licao');
  useEffect(() => {
    if (!userId || !estante || (!pedidoLivro && !pedidoLicao)) return undefined;
    let vivo = true;
    (async () => {
      let livro = null;
      if (pedidoLivro) {
        livro = await abrirLivro(pedidoLivro).catch(() => null);
        const paginas = Number(params.get('paginas')) || 0;
        const naEstante = estante.find((r) => r.livro.id === livro?.id);
        if (livro) livro = { ...livro, pages: paginas || naEstante?.total || livro.pages, pagina: naEstante && !naEstante.finished_at ? naEstante.page : 0 };
      }
      if (!vivo) return;
      setNovo(pedidoLicao ? { kind: 'licao' } : { kind: 'livro', livro });
      setParams(new URLSearchParams(), { replace: true });
    })();
    return () => { vivo = false; };
  }, [userId, pedidoLivro, pedidoLicao, !estante]); // eslint-disable-line react-hooks/exhaustive-deps

  const trimestre = useMemo(() => (licao ? { title: licao.trimestre.title, ate: licao.ate } : null), [licao]);
  const criar = async (plano) => {
    try {
      await criarPlano(userId, plano);
      setNovo(null);
      toast({ title: 'Plano criado', description: plano.remind_at ? `Lembramos às ${plano.remind_at.slice(0, 5)}, nos dias de leitura.` : undefined });
      await carregar();
      return '';
    } catch (e) { return e.message; }
  };
  const marcar = async (p, desfazer = false) => {
    setAMarcar(p.id);
    try {
      const r = await marcarLeitura(p.id, { desfazer });
      await carregar();
      if (r?.status === 'concluido' && !desfazer) toast({ title: 'Acabou o plano', description: p.title });
    } catch (e) { toast({ variant: 'destructive', title: e.message }); } finally { setAMarcar(''); }
  };
  const mudarEstado = async (p, status) => { try { await mudarPlano(p.id, { status }); await carregar(); } catch (e) { toast({ variant: 'destructive', title: e.message }); } };
  const apagar = async () => { const p = porApagar; setPorApagar(null); try { await apagarPlano(p.id); setPlanos((l) => l.filter((x) => x.id !== p.id)); } catch (e) { toast({ variant: 'destructive', title: e.message }); } };

  const guardados = (estante || []).filter((r) => r.saved);
  const lidos = (estante || []).filter((r) => r.finished_at);
  const linkDaLicao = licao ? `/ler/${chaveDaLicao(licao.trimestre.id, licao.licao.id)}` : '';
  return (
    <>
      <Helmet>
        <title>{pageTitle('Planos de leitura')}</title>
        <meta name="description" content="Organize a leitura dos livros e da lição: a parte de cada dia, lembretes e ligação ao calendário do telemóvel." />
      </Helmet>
      <PaginaDaBiblioteca titulo="Planos de leitura">
        <FaixaDaComunidade titulo="Planos de leitura" texto="Uma parte por dia, no seu ritmo. Se falhar um dia, o plano refaz-se sozinho.">
          {/* Sem planos, o botão está no cartão «Que livro quer ler?»; enquanto carregam, fica o lugar dele. */}
          {isAuthed && planos?.length !== 0 && <Button type="button" onClick={() => setNovo({ kind: 'livro' })} className="mt-5 h-11 bg-[#e2c27d] px-5 font-semibold text-editorial-marinho hover:bg-[#ecd39b]"><Plus className="h-4 w-4" aria-hidden="true" /> Novo plano</Button>}
        </FaixaDaComunidade>
        <div className="container-custom space-y-10 py-8 sm:py-10">
          {ready && !isAuthed && (
            <div className={`${CARTAO} mx-auto max-w-xl p-8 text-center`}>
              <CalendarDays className="mx-auto h-9 w-9 text-editorial-ouro" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-semibold text-editorial-tinta">Comece um plano</h2>
              <p className="mt-2 text-sm text-editorial-tinta-suave">Com a sua conta, o plano fica guardado, lembra-o à hora que escolher e aparece no calendário do telemóvel.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={() => openAuth({ mode: 'login' })} className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90">Entrar</Button>
                <Button type="button" variant="outline" className="border-editorial-filete bg-editorial-papel" onClick={() => openAuth({ mode: 'signup' })}>Criar conta</Button>
              </div>
            </div>
          )}
          {userId && falhou && <div className="rounded-2xl border border-dashed border-editorial-filete p-8 text-center text-editorial-tinta-suave"><p>Não foi possível abrir os seus planos.</p><Button type="button" variant="outline" className="mt-4 border-editorial-filete bg-editorial-papel" onClick={carregar}>Tentar outra vez</Button></div>}
          {userId && !planos && !falhou && <div className="grid gap-6 lg:grid-cols-[1fr_22rem]"><Skeleton className="h-48 rounded-2xl" /><Skeleton className="h-80 rounded-2xl" /></div>}
          {planos?.length === 0 && (
            <div className={`${CARTAO} mx-auto max-w-xl p-8 text-center`}>
              <h2 className="text-xl font-semibold text-editorial-tinta">Que livro quer ler?</h2>
              <p className="mt-2 text-sm text-editorial-tinta-suave">Escolha um livro, a lição da Escola Sabatina ou outra leitura, e dividimo-la pelos dias.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={() => setNovo({ kind: 'livro' })} className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90"><Plus className="h-4 w-4" aria-hidden="true" /> Novo plano</Button>
                <Button type="button" variant="outline" className="border-editorial-filete bg-editorial-papel" onClick={() => setNovo({ kind: 'licao' })}>Estudar a lição</Button>
              </div>
            </div>
          )}
          {planos?.length > 0 && (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="min-w-0 space-y-6">
                <Hoje planos={planos} hoje={hoje} licao={linkDaLicao} onMarcar={marcar} aMarcar={aMarcar} />
                <section aria-labelledby="planos">
                  <h2 id="planos" className="text-lg font-semibold text-editorial-tinta">Os meus planos</h2>
                  <ul className="mt-3 space-y-3">{planos.map((p) => <CartaoDoPlano key={p.id} p={p} hoje={hoje} onEstado={mudarEstado} onApagar={setPorApagar} />)}</ul>
                </section>
              </div>
              <div className="min-w-0 space-y-6"><CalendarioDeLeitura planos={planos} hoje={hoje} /><NoCalendario /></div>
            </div>
          )}
          {((ready && !isAuthed) || planos?.length === 0) && <ParaComecar licao={linkDaLicao} />}
          <ContinuarALer estante={estante} max={6} />
          {guardados.length > 0 && <section aria-labelledby="guardados"><h2 id="guardados" className="mb-4 text-xl font-semibold text-editorial-tinta">Guardados</h2><ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-8">{guardados.slice(0, 16).map((r) => <CartaoDoLivro key={r.livro.id} livro={r.livro} />)}</ul></section>}
          {lidos.length > 0 && <section aria-labelledby="lidos"><h2 id="lidos" className="mb-4 text-xl font-semibold text-editorial-tinta">Já lidos</h2><ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-8">{lidos.slice(0, 16).map((r) => <CartaoDoLivro key={r.livro.id} livro={r.livro} />)}</ul></section>}
        </div>
      </PaginaDaBiblioteca>
      <PlanoDialog aberto={!!novo} onFechar={() => setNovo(null)} inicial={novo} trimestre={trimestre} estante={estante} onCriar={criar} />
      <AlertDialog open={!!porApagar} onOpenChange={(v) => { if (!v) setPorApagar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Apagar este plano?</AlertDialogTitle><AlertDialogDescription>«{porApagar?.title}» e os dias já marcados deixam de existir. O livro e as notas ficam.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={apagar} className="bg-destructive text-white hover:bg-destructive/90">Apagar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
