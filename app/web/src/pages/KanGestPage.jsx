// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { AlertTriangle, Apple, CheckCircle2, Download, GraduationCap, Loader2, LogIn, Monitor, ShieldAlert, ShieldCheck, Store } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import LogoKanGest from '@/components/LogoKanGest';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { pageTitle } from '@/lib/brand';
import { PERFIS_KANGEST, minhaAutorizacao, pedirAcesso } from '@/lib/kangestAutorizacao';
import { lerInstaladores, PASTA_ESCOLAS, sistemaDoAparelho, tamanhoLegivel } from '@/lib/kangestInstalador';
import { cn } from '@/lib/utils';

const PASSOS = [
  ['Descarregue e instale', 'No Windows ou no Mac.'],
  ['Escolha a sua organização', 'A livraria e a sua loja, a sua empresa ou a sua escola.'],
  ['Entre com a sua conta do site', 'A loja, os artigos e os clientes chegam sozinhos.'],
];

const doAparelho = (i, aqui) => (aqui === 'windows' && i.sistema.startsWith('windows')) || (aqui === 'mac' && i.sistema.startsWith('macos'));
const dia = (v) => (v ? new Date(v).toLocaleDateString('pt-PT', { timeZone: 'Africa/Luanda', dateStyle: 'long' }) : '');

function BotaoDescarregar({ i, destaque, nome = 'KanGest' }) {
  const Icone = i.sistema.startsWith('macos') ? Apple : Monitor;
  return (
    <a
      href={i.endereco}
      download={i.ficheiro}
      data-instalador={i.sistema}
      className={cn(
        'control-press flex min-h-14 items-center gap-3 rounded-xl px-4 py-2.5 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
        destaque ? 'bg-[#e09a2b] text-[#1d2422] hover:bg-[#eaa93f]' : 'border border-white/20 bg-white/5 text-white hover:bg-white/10',
      )}
    >
      <Icone className="h-6 w-6 shrink-0" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block font-semibold">{destaque ? `Descarregar para ${i.rotulo}` : i.rotulo}</span>
        <span className="block text-xs opacity-80">{[destaque && `${nome} ${i.versao}`, destaque ? i.detalhe : i.detalhe.split(' (')[0], tamanhoLegivel(i.tamanho)].filter(Boolean).join(' · ')}</span>
      </span>
      <Download className="h-5 w-5 shrink-0" />
    </a>
  );
}

/** O cartão da autorização: a saudação, o número e o que esta conta pode fazer. */
export function CartaoDaAutorizacao({ versao }) {
  const { ready, user } = useAuth();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [aPedir, setAPedir] = useState(false);
  const [pedido, setPedido] = useState(false);
  const quem = user?.id;

  const carregar = useCallback(async () => {
    setErro('');
    try {
      setDados(await minhaAutorizacao(versao));
    } catch (e) {
      setErro(e?.message || 'Não foi possível ler a sua autorização.');
    }
  }, [versao]);
  useEffect(() => {
    setDados(null);
    if (quem) carregar();
  }, [quem, carregar]);

  async function pedir() {
    setAPedir(true);
    try {
      const r = await pedirAcesso();
      setPedido(true);
      toast.success(r?.avisado ? 'Pedido enviado à equipa da livraria.' : 'O pedido já tinha sido enviado: a equipa vai responder.');
    } catch (e) {
      toast.error(e?.message || 'Não foi possível enviar o pedido.');
    } finally {
      setAPedir(false);
    }
  }

  const caixa = 'relative overflow-hidden rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-xl';
  if (!ready || (user && !dados && !erro)) {
    return <div className={cn(caixa, 'grid min-h-56 place-items-center')}><Loader2 className="h-7 w-7 animate-spin text-primary" aria-label="A carregar" /></div>;
  }
  if (!user) {
    return (
      <div className={caixa}>
        <h2 className="text-xl font-semibold">A sua autorização</h2>
        <p className="mt-2 text-sm text-muted-foreground">Entre com a sua conta: a autorização desta versão sai logo, com o seu nome.</p>
        <Button asChild className="mt-5 w-full"><Link to="/login?redirect=%2Fkangest"><LogIn className="h-4 w-4" />Entrar com a minha conta</Link></Button>
      </div>
    );
  }
  if (erro) {
    return (
      <div className={caixa} role="alert">
        <p className="text-sm">{erro}</p>
        <Button variant="outline" className="mt-4" onClick={carregar}>Tentar outra vez</Button>
      </div>
    );
  }

  const a = dados.autorizacao;
  const [saudacao, nome] = String(a.saudacao || 'Bem-vindo').split(', ');
  const revogada = a.estado === 'revogada';
  const pedida = pedido || !!a.pedido_em;
  return (
    <div className={caixa} data-autorizacao={a.estado}>
      <span className={cn('absolute inset-x-0 top-0 h-1', revogada ? 'bg-destructive' : 'bg-[#e09a2b]')} aria-hidden="true" />
      <p className="text-muted-foreground">{saudacao},</p>
      <h2 className="font-serif text-3xl font-semibold leading-tight">{nome || a.nome}</h2>
      <p className={cn('mt-4 flex items-center gap-2 text-sm font-medium', revogada ? 'text-destructive' : 'text-estado-ok')}>
        {revogada ? <ShieldAlert className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
        {revogada ? 'A autorização desta conta foi revogada' : `O KanGest${a.versao ? ` ${a.versao}` : ''} está autorizado em seu nome`}
      </p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-border pt-4 text-sm">
        <dt className="text-muted-foreground">Nome</dt><dd className="min-w-0 truncate font-medium">{a.nome}</dd>
        <dt className="text-muted-foreground">Número</dt><dd className="font-mono">{a.numero}</dd>
        <dt className="text-muted-foreground">Uso</dt><dd>{a.perfil ? `Livraria · ${PERFIS_KANGEST[a.perfil]}` : 'A sua empresa ou escola'}</dd>
        <dt className="text-muted-foreground">Desde</dt><dd>{dia(a.emitida_em)}</dd>
      </dl>
      {revogada && <p className="mt-4 text-sm text-muted-foreground">Fale com a direcção da livraria.</p>}
      {!revogada && dados.lojas?.length > 0 && (
        <p className="mt-4 flex gap-2 text-sm text-muted-foreground">
          <Store className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{dados.lojas.length === 1 ? dados.lojas[0].nome : `Pode ligar o KanGest em ${dados.lojas.length} lojas`}</span>
        </p>
      )}
      {!revogada && dados.faltam_dois_passos && (
        <p className="mt-4 rounded-lg bg-estado-aviso-fundo px-3 py-2 text-sm text-estado-aviso">
          Falta activar os dois passos na sua conta: sem eles, o KanGest da livraria não abre. <Link to="/profile" className="font-medium underline underline-offset-2">Activar agora</Link>
        </p>
      )}
      {!revogada && !dados.faltam_dois_passos && dados.motivo && <p className="mt-4 text-sm text-muted-foreground">{dados.motivo}</p>}
      {!revogada && !dados.faltam_dois_passos && (!a.perfil || dados.motivo) && (
        pedida ? (
          <p className="mt-4 flex items-center gap-2 text-sm" role="status"><CheckCircle2 className="h-4 w-4 text-estado-ok" />Acesso à livraria pedido. A equipa responde-lhe.</p>
        ) : (
          <Button variant="outline" className="mt-4 w-full" onClick={pedir} disabled={aPedir}>
            {aPedir && <Loader2 className="h-4 w-4 animate-spin" />}Trabalho na livraria: pedir acesso
          </Button>
        )
      )}
    </div>
  );
}

/**
 * A página do KanGest no site (pedido do dono a 22/12): quem a abre com a conta recebe a autorização desta versão em seu
 * nome, descarrega o programa e entra nele com a mesma conta. O instalador é o que o «publicar» pôs no site
 * (lib/kangestInstalador.js), o mesmo do painel.
 */
export default function KanGestPage() {
  const [carrinho, setCarrinho] = useState(false);
  const [lista, setLista] = useState(undefined);
  const [escolas, setEscolas] = useState(null);
  useEffect(() => {
    let vivo = true;
    lerInstaladores().then((l) => vivo && setLista(l), () => vivo && setLista(null));
    lerInstaladores(fetch, PASTA_ESCOLAS).then((l) => vivo && setEscolas(l), () => {});
    return () => { vivo = false; };
  }, []);
  const aqui = sistemaDoAparelho();
  const noTelemovel = !aqui;
  const principal = lista?.find((i) => doAparelho(i, aqui)) || lista?.[0];
  const outros = (lista || []).filter((i) => i !== principal);
  const versao = lista?.[0]?.versao || '';

  return (
    <>
      <Helmet>
        <title>{pageTitle('KanGest')}</title>
        <meta name="description" content="O KanGest, o programa de gestão e facturação ligado ao site da livraria: descarregue-o e entre com a sua conta." />
      </Helmet>
      <Header pinned onCartOpen={() => setCarrinho(true)} />
      <ShoppingCart isCartOpen={carrinho} setIsCartOpen={setCarrinho} />
      <main className="bg-background">
        <section className="relative overflow-hidden bg-[#0c4a44] text-white">
          <div className="kangest-aurora pointer-events-none absolute -inset-1/4" aria-hidden="true" />
          <div className="container relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 lg:grid-cols-[1.15fr_1fr] lg:py-20">
            <div>
              <LogoKanGest className="h-16 w-16 drop-shadow-lg" />
              <h1 className="mt-6 font-serif text-4xl font-semibold leading-tight sm:text-5xl">O site e a loja, no mesmo KanGest</h1>
              <p className="mt-4 max-w-xl text-lg text-white/80">Instale, escolha a organização e entre com a sua conta. Não começa do zero.</p>
              <div className="mt-8 max-w-md space-y-2.5">
                {lista === undefined && <p className="text-sm text-white/70">A procurar a versão mais recente…</p>}
                {lista === null && <p className="rounded-xl border border-white/20 px-4 py-3 text-sm text-white/80">O instalador ainda não está publicado. Volte daqui a pouco.</p>}
                {principal && (
                  <>
                    {noTelemovel && <p className="text-sm text-white/80">O KanGest instala-se num computador: abra esta página lá.</p>}
                    <BotaoDescarregar i={principal} destaque />
                    {outros.length > 0 && <div className={cn('grid gap-2.5', outros.length > 1 && 'sm:grid-cols-2')}>{outros.map((i) => <BotaoDescarregar key={i.sistema} i={i} />)}</div>}
                    {!principal.certificado && (
                      <p className="flex gap-2 pt-1 text-xs text-white/75"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#e09a2b]" />Versão de ensaio: as facturas ainda não valem para vender ao público.</p>
                    )}
                  </>
                )}
              </div>
            </div>
            {/* espera pela versão publicada, para a autorização sair já com ela */}
            {lista === undefined ? <div className="min-h-56 rounded-2xl bg-white/5" aria-hidden="true" /> : <CartaoDaAutorizacao versao={versao} />}
          </div>
        </section>

        <section className="container mx-auto max-w-6xl px-4 py-12">
          <ol className="grid gap-8 sm:grid-cols-3">
            {PASSOS.map(([titulo, texto], i) => (
              <li key={titulo} className="flex gap-4">
                <span className="font-serif text-4xl font-semibold leading-none text-[#0f766e] dark:text-teal-300" aria-hidden="true">{i + 1}</span>
                <div>
                  <h2 className="text-lg font-semibold">{titulo}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{texto}</p>
                </div>
              </li>
            ))}
          </ol>

          {escolas && (
            <div className="mt-12 flex flex-col gap-4 rounded-2xl border border-border p-5 sm:flex-row sm:items-center">
              <GraduationCap className="h-8 w-8 shrink-0 text-[#0f766e] dark:text-teal-300" />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold">KanGest Escolas</h2>
                <p className="text-sm text-muted-foreground">Matrículas, propinas, notas e horários, num programa só para a escola.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {escolas.map((i) => (
                  <Button key={i.sistema} asChild size="sm" variant="outline"><a href={i.endereco} download={i.ficheiro}><Download className="h-4 w-4" />{i.rotulo}</a></Button>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
