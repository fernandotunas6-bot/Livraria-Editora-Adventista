// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, ExternalLink, Lock, MessageCircle, RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import Leitor from '@/components/leitor/Leitor';
import MolduraDoLeitor from '@/components/leitor/Moldura';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { abrirLivro, caminhoDoLivro, enderecoDoArquivo, guardarCopia, modoDeLeitura } from '@/lib/biblioteca';
import { getDownloadUrl } from '@/lib/downloadsApi';
import { buscarPdf, guardarLivro, livroGuardado } from '@/lib/leitor';
import { lugarNoLivro } from '@/lib/leitura';
import { lerChaveDaLicao, licaoComoLivro } from '@/lib/licaoSabatina';
import { abrirNoNavegadorDoApp } from '@/lib/nativeApp';
import { abrirPdf } from '@/lib/pdfjs';
import { pageTitle } from '@/lib/brand';

const pequeno = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;

function AAbrir({ livro, progresso }) {
  const p = progresso?.total ? Math.round((progresso.n / progresso.total) * 100) : 0;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center" role="status">
      {livro && <CapaTipografica livro={livro} className="w-32 motion-safe:animate-pulse" />}
      <div>
        <p className="text-sm">{progresso?.copia ? 'A preparar o livro…' : 'A abrir o livro…'}</p>
        <div className="mx-auto mt-3 h-1 w-48 overflow-hidden rounded-full bg-current/15" aria-hidden="true">
          <div className="h-full rounded-full bg-editorial-petroleo transition-[width] duration-200" style={{ width: p ? `${p}%` : '30%' }} />
        </div>
        {progresso?.n > 0 && <p className="mt-2 text-xs tabular-nums opacity-70">{(progresso.n / 1048576).toFixed(1).replace('.', ',')} MB{p ? ` · ${p}%` : ''}</p>}
      </div>
    </div>
  );
}

function Aviso({ livro, titulo, texto, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto p-6 text-center">
      {livro && <CapaTipografica livro={livro} className="w-28" />}
      <h2 className="font-serif text-xl font-semibold">{titulo}</h2>
      {texto && <p className="max-w-md text-sm opacity-80">{texto}</p>}
      <div className="flex flex-wrap justify-center gap-2">{children}</div>
    </div>
  );
}

/** Ler um livro: /ler/<slug ou id>, ou /ler/licao-2026-04-pt-13 para a lição da Escola Sabatina. */
export default function LerPage() {
  const { chave } = useParams();
  const [params] = useSearchParams();
  const { user, isAuthed, ready } = useAuth();
  const { openAuth } = useAuthDialog();
  const userId = isAuthed ? user?.id : null;
  const [livro, setLivro] = useState(null);
  const [estado, setEstado] = useState('a-abrir');
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState(null);
  const [doc, setDoc] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [tentativa, setTentativa] = useState(0);
  const eLicao = !!lerChaveDaLicao(chave);

  const abrirBytes = useCallback(async (item, sinal) => {
    const guardavel = item.access !== 'paid';
    const nome = item.id || item.slug;
    let bytes = guardavel ? await livroGuardado(nome) : null;
    if (!bytes) {
      // Conta a leitura e, nos livros guardados na loja, devolve o endereço temporário.
      const url = item.id ? await getDownloadUrl(item, { mode: 'open' }) : item.external_url;
      bytes = await buscarPdf(url, { sinal, onProgresso: (n, total) => setProgresso({ n, total }) });
      // O PDF.js fica com os bytes que recebe: guarda-se antes de lhos dar.
      if (guardavel) await guardarLivro(nome, bytes);
    }
    return abrirPdf(bytes);
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const corte = new AbortController();
    let aberto = null;
    let vivo = true;
    setEstado('a-abrir'); setErro(''); setProgresso(null); setDoc(null);
    (async () => {
      let item = null;
      try {
        item = eLicao ? await licaoComoLivro(chave) : await abrirLivro(chave);
        if (!vivo) return;
        if (!item) { setEstado('nao-existe'); return; }
        setLivro(item);
        if (!item.can_download) { setEstado('fechado'); return; }
        const pedida = Number(params.get('p'));
        const lugar = !pedida && item.id ? await lugarNoLivro(userId, item) : null;
        if (!vivo) return;
        setPagina(pedida > 0 ? pedida : lugar?.page || 1);
        let modo = modoDeLeitura(item);
        if (modo === 'copia') {
          setProgresso({ copia: true });
          modo = (await guardarCopia(item.id)) ? 'leitor' : 'fora';
        }
        if (!vivo) return;
        if (modo !== 'leitor') { setEstado(modo === 'moldura' && pequeno() ? 'fora' : modo); if (item.id) getDownloadUrl(item, { mode: 'open' }).catch(() => {}); return; }
        aberto = await abrirBytes(item, corte.signal);
        if (!vivo) { aberto.destroy?.(); return; }
        setDoc(aberto);
        setEstado('leitor');
      } catch (e) {
        if (!vivo || e.name === 'AbortError') return;
        setErro(e.message && !/fetch|network|load failed/i.test(e.message) ? e.message : 'Verifique a ligação à internet.');
        setEstado('erro');
      }
    })();
    return () => { vivo = false; corte.abort(); aberto?.loadingTask?.destroy?.(); };
  }, [chave, eLicao, userId, ready, tentativa, abrirBytes]); // eslint-disable-line react-hooks/exhaustive-deps

  const voltar = useMemo(() => (livro?.access === 'paid' ? '/profile?tab=biblioteca' : livro?.id ? caminhoDoLivro(livro) : '/biblioteca'), [livro]);
  const abrirFora = async () => { if (!(await abrirNoNavegadorDoApp(livro.external_url))) window.open(livro.external_url, '_blank', 'noopener'); };

  const cabeca = (
    <Helmet>
      <title>{pageTitle(livro?.title || 'Leitor')}</title>
      <meta name="robots" content="noindex" />
    </Helmet>
  );
  if (estado === 'leitor' && doc) return <>{cabeca}<Leitor key={chave} livro={livro} doc={doc} paginaInicial={pagina} voltar={voltar} /></>;

  const conversa = livro?.id && livro.access !== 'paid' && (
    <Link to={`${caminhoDoLivro(livro)}#conversa`} aria-label="Conversa sobre este livro" className="inline-flex h-11 items-center gap-2 rounded-full px-3 text-sm font-medium hover:bg-current/10"><MessageCircle className="h-5 w-5" aria-hidden="true" /><span className="hidden sm:inline">Conversa</span></Link>
  );
  const fonte = livro?.source || 'a fonte oficial';
  return (
    <>
      {cabeca}
      <MolduraDoLeitor livro={livro || (estado === 'a-abrir' ? null : { title: 'Leitor' })} voltar={voltar} accoes={conversa}>
        {estado === 'a-abrir' && <AAbrir livro={livro} progresso={progresso} />}
        {estado === 'arquivo' && <iframe title={livro.title} src={enderecoDoArquivo(livro.external_url, pagina)} allow="fullscreen" allowFullScreen className="min-h-0 w-full flex-1 border-0 bg-[#1f1f1f]" />}
        {estado === 'moldura' && <iframe title={livro.title} src={livro.external_url} className="min-h-0 w-full flex-1 border-0" />}
        {estado === 'fora' && (
          <Aviso livro={livro} titulo={`Este livro lê-se em ${fonte}`} texto="A casa que o oferece só deixa abri-lo na página dela. Abre noutro separador, sem custo, e pode voltar aqui para o comentar.">
            <Button type="button" onClick={abrirFora} className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90"><ExternalLink className="h-4 w-4" aria-hidden="true" /> Abrir o livro</Button>
            <Button asChild variant="outline"><Link to={voltar}>Voltar</Link></Button>
          </Aviso>
        )}
        {estado === 'erro' && (
          <Aviso livro={livro} titulo="Não foi possível abrir o livro" texto={erro}>
            <Button type="button" onClick={() => setTentativa((n) => n + 1)}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Tentar outra vez</Button>
            {livro?.external_url && <Button type="button" variant="outline" onClick={abrirFora}><ExternalLink className="h-4 w-4" aria-hidden="true" /> Abrir na fonte oficial</Button>}
          </Aviso>
        )}
        {estado === 'nao-existe' && (
          <Aviso titulo="Este livro já não está na Biblioteca" texto="Pode ter mudado de endereço. Procure-o pelo título.">
            <Button asChild><Link to="/biblioteca"><BookOpen className="h-4 w-4" aria-hidden="true" /> Ir para a Biblioteca</Link></Button>
          </Aviso>
        )}
        {estado === 'fechado' && (
          <Aviso livro={livro} titulo={livro.title} texto={isAuthed ? 'Este livro abre com a compra, depois de paga.' : 'Este livro abre com a compra. Se já o comprou, entre na sua conta.'}>
            {!isAuthed && <Button type="button" onClick={() => openAuth({ mode: 'login' })}><Lock className="h-4 w-4" aria-hidden="true" /> Entrar</Button>}
            {livro.book_id && <Button asChild variant={isAuthed ? 'default' : 'outline'}><Link to={`/product/${livro.book_id}`}>Ver o livro na loja</Link></Button>}
          </Aviso>
        )}
      </MolduraDoLeitor>
    </>
  );
}
