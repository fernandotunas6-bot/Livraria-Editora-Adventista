// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, CalendarClock, Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, List, Loader2, MessageCircle, MoreVertical, NotebookPen, Pause, Search, Share2, Volume2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import ComposerSheet from '@/components/community/ComposerSheet';
import DescargaDialog from '@/components/biblioteca/DescargaDialog';
import DefinicoesDoLeitor from '@/components/leitor/DefinicoesDoLeitor';
import FimDoLivro from '@/components/leitor/FimDoLivro';
import MolduraDoLeitor from '@/components/leitor/Moldura';
import PainelDoLeitor from '@/components/leitor/PainelDoLeitor';
import { criarTextos, PaginaPdf, PaginaTexto } from '@/components/leitor/Paginas';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useDescarga } from '@/hooks/useDescarga';
import { useModoColportor } from '@/hooks/useModoColportor';
import { useOuvir } from '@/hooks/useOuvir';
import { useToast } from '@/hooks/use-toast';
import { ligacaoDoLivro, textoDaPartilha } from '@/lib/biblioteca';
import { createPost } from '@/lib/communityApi';
import { clearFeeds } from '@/lib/communityFeedCache';
import { MAX_QUOTE, preparePost } from '@/lib/communityText';
import { guardarPreferencias, lerPreferencias, temTexto } from '@/lib/leitor';
import { apagarNota, carregarNotas, carregarPlanos, guardarNaEstante, guardarNota, marcarLeitura } from '@/lib/leitura';
import { copyText } from '@/lib/nativeShare';
import { indiceDoPdf } from '@/lib/pdfjs';
import { hojeEmLuanda, parteDoDia, textoDaParte } from '@/lib/planoDeLeitura';

/** Um só observador para todas as páginas: diz a cada uma quando está perto do que se vê. */
function usePerto(caixa, total) {
  const [perto, setPerto] = useState(() => new Set([1, 2]));
  const alvos = useRef(new Map());
  const observador = useRef(null);
  useEffect(() => {
    if (!caixa.current || typeof IntersectionObserver !== 'function') { setPerto(new Set(Array.from({ length: total }, (_, i) => i + 1))); return undefined; }
    const o = new IntersectionObserver((entradas) => {
      setPerto((antes) => {
        const s = new Set(antes);
        for (const e of entradas) { const n = Number(e.target.dataset.pagina); if (e.isIntersecting) s.add(n); else s.delete(n); }
        return s;
      });
    }, { root: caixa.current, rootMargin: '120% 0px' });
    observador.current = o;
    alvos.current.forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, [caixa, total]);
  const registar = useCallback((el, n) => {
    if (el) { alvos.current.set(n, el); observador.current?.observe(el); } else { const a = alvos.current.get(n); if (a) observador.current?.unobserve(a); alvos.current.delete(n); }
  }, []);
  return { perto, registar, alvos };
}

/**
 * O leitor da Biblioteca. `doc` é o PDF aberto (lib/pdfjs.js). Guarda a página em que se vai, as passagens e as notas; no
 * fim da parte do dia de um plano de leitura, marca-a com um toque.
 */
export default function Leitor({ livro, doc, paginaInicial = 1, voltar }) {
  const { user, isAuthed } = useAuth();
  const userId = isAuthed ? user?.id : null;
  const { openAuth } = useAuthDialog();
  const { toast } = useToast();
  const total = doc.numPages;
  const caixa = useRef(null);
  const { perto, registar, alvos } = usePerto(caixa, total);
  const [prefs, setPrefs] = useState(lerPreferencias);
  const [podeTexto, setPodeTexto] = useState(true);
  const [pagina, setPagina] = useState(Math.min(Math.max(paginaInicial, 1), total));
  const [largura, setLargura] = useState(0);
  const [proporcao, setProporcao] = useState(1.45);
  const [indice, setIndice] = useState([]);
  const [notas, setNotas] = useState([]);
  const [aba, setAba] = useState('');
  const [passagem, setPassagem] = useState(null);
  const [comentario, setComentario] = useState(null);
  const [planos, setPlanos] = useState([]);
  const { descarregar, aBaixar, falta, fechar } = useDescarga();
  const textos = useMemo(() => criarTextos(doc), [doc]);
  // Em «Texto» por omissão só nos livros feitos em computador: numa digitalização o reconhecimento falha letras.
  const limpo = /egwwritings|adventech/.test(livro.external_url || '');
  const modo = !podeTexto ? 'pagina' : prefs.modo || (limpo ? 'texto' : 'pagina');
  // Na app dos colportores não há a Comunidade da loja.
  const naApp = useModoColportor();
  const aComentar = livro.id && livro.access !== 'paid' && !naApp;

  const mudarPrefs = (m) => setPrefs((p) => { const n = { ...p, ...m }; guardarPreferencias(n); return n; });

  // ── Abrir ──
  useEffect(() => {
    let vivo = true;
    indiceDoPdf(doc).then((i) => { if (vivo) setIndice(i); });
    doc.getPage(Math.min(3, total)).then((p) => { const v = p.getViewport({ scale: 1 }); if (vivo) setProporcao(v.height / v.width); }).catch(() => {});
    const amostra = [...new Set([2, 3, Math.ceil(total / 4), Math.ceil(total / 2), Math.ceil((3 * total) / 4)].filter((n) => n >= 1 && n <= total))];
    Promise.all(amostra.map((n) => textos(n).then((t) => t.liso.length))).then((l) => { if (vivo) setPodeTexto(temTexto(l)); });
    return () => { vivo = false; };
  }, [doc, textos, total]);

  useEffect(() => {
    if (!livro.id) return undefined;
    let vivo = true;
    carregarNotas(userId, livro.id).then((n) => { if (vivo) setNotas(n); }).catch(() => {});
    if (userId) carregarPlanos().then((p) => { if (vivo) setPlanos(p.filter((x) => x.download_id === livro.id && x.status === 'activo' && x.unit === 'paginas')); }).catch(() => {});
    return () => { vivo = false; };
  }, [livro.id, userId]);

  useEffect(() => {
    const el = caixa.current;
    if (!el) return undefined;
    const medir = () => setLargura(Math.round(Math.min(el.clientWidth - (el.clientWidth < 640 ? 0 : 48), 860) * prefs.zoom));
    medir();
    const o = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    o?.observe(el);
    return () => o?.disconnect();
  }, [prefs.zoom, modo]);

  // ── A página em que se vai ──
  // O ponto da leitura: a página do topo (`n`), quanto dela já passou (`delta`) e onde a folha estava (`top`). As páginas de
  // cima mudam de altura quando o texto chega; repõe-se sempre este ponto, para o que se está a ler não fugir. `fixa`: a
  // página foi pedida (índice, setas, `?p=`) e é a que se mostra até a pessoa descer a folha.
  const ancora = useRef({ n: 1, delta: 0, top: 0, altura: 0, fixa: false });
  const ir = useCallback((n) => {
    const alvo = alvos.current.get(Math.min(Math.max(n, 1), total));
    const c = caixa.current;
    if (!alvo || !c) return;
    const p = Math.min(Math.max(n, 1), total);
    c.scrollTop = alvo.offsetTop - 4;
    ancora.current = { n: p, delta: -4, top: c.scrollTop, altura: c.scrollHeight, fixa: true };
    setPagina(p);
  }, [alvos, total]);

  // Ao abrir e ao mudar de modo, volta à página em que se estava (as alturas são outras).
  const primeira = useRef(pagina);
  primeira.current = pagina;
  useEffect(() => {
    const t = requestAnimationFrame(() => ir(primeira.current));
    return () => cancelAnimationFrame(t);
  }, [ir, modo, largura > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = caixa.current;
    if (!c) return undefined;
    let pedido = 0;
    const repor = () => {
      const a = ancora.current;
      const alvo = alvos.current.get(a.n);
      if (!alvo || c.scrollHeight === a.altura) return;
      // O que a pessoa desceu entretanto conta; o que o navegador encurtou por a folha ficar mais baixa, não.
      const noFim = c.scrollTop + c.clientHeight >= c.scrollHeight - 1;
      const andou = c.scrollTop - a.top;
      const top = alvo.offsetTop + a.delta + (noFim && andou < 0 ? 0 : andou);
      if (Math.abs(top - c.scrollTop) > 1) c.scrollTop = top;
      a.delta = top - alvo.offsetTop;
      a.top = c.scrollTop;
      a.altura = c.scrollHeight;
    };
    const ver = () => {
      pedido = 0;
      repor();
      if (ancora.current.fixa && Math.abs(c.scrollTop - ancora.current.top) <= 2) return;
      const meio = c.scrollTop + c.clientHeight * 0.35;
      let a = 1;
      let b = total;
      while (a < b) { const m = Math.ceil((a + b) / 2); const el = alvos.current.get(m); if (el && el.offsetTop <= meio) a = m; else b = m - 1; }
      let topo = a;
      while (topo > 1 && (alvos.current.get(topo)?.offsetTop ?? 0) > c.scrollTop) topo -= 1;
      ancora.current = { n: topo, delta: c.scrollTop - (alvos.current.get(topo)?.offsetTop ?? 0), top: c.scrollTop, altura: c.scrollHeight, fixa: false };
      // No fim da folha vale a última página, mesmo que seja curta.
      if (c.scrollTop + c.clientHeight >= c.scrollHeight - 4) a = total;
      setPagina(a);
    };
    const aoDescer = () => { pedido ||= requestAnimationFrame(ver); };
    c.addEventListener('scroll', aoDescer, { passive: true });
    const o = typeof ResizeObserver === 'function' ? new ResizeObserver(repor) : null;
    if (c.firstElementChild) o?.observe(c.firstElementChild);
    return () => { c.removeEventListener('scroll', aoDescer); cancelAnimationFrame(pedido); o?.disconnect(); };
  }, [alvos, total]);

  // Guarda onde vai, um segundo e meio depois de parar (e ao sair).
  const porGuardar = useRef(null);
  useEffect(() => {
    if (!livro.id) return undefined;
    const guardar = () => {
      porGuardar.current = null;
      guardarNaEstante(userId, livro, { page: pagina, total, ...(pagina >= total && total > 1 ? { finished_at: new Date().toISOString() } : {}) }).catch(() => {});
    };
    porGuardar.current = guardar;
    const t = setTimeout(guardar, 1500);
    return () => clearTimeout(t);
  }, [pagina, total, livro, userId]);
  useEffect(() => () => { porGuardar.current?.(); }, []);

  useEffect(() => {
    const tecla = (e) => {
      if (e.target.closest?.('input, textarea, [contenteditable], [role=dialog], [role=menu]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); ir(pagina + 1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); ir(pagina - 1); }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ir, pagina]);

  // ── Escolher uma passagem ──
  useEffect(() => {
    const escolha = () => {
      const s = window.getSelection();
      const texto = s && !s.isCollapsed ? s.toString().replace(/\s+/g, ' ').trim() : '';
      const no = s?.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
      const onde = no?.closest?.('[data-pagina]');
      if (texto.length < 3 || !onde || !caixa.current?.contains(onde)) { setPassagem(null); return; }
      setPassagem({ quote: texto.slice(0, 1000), page: Number(onde.dataset.pagina) });
    };
    document.addEventListener('selectionchange', escolha);
    return () => document.removeEventListener('selectionchange', escolha);
  }, []);
  const largar = () => { window.getSelection()?.removeAllRanges(); setPassagem(null); };

  const juntarNota = async (n) => {
    try {
      const nova = await guardarNota(userId, livro.id, n);
      setNotas((l) => [...l, nova].sort((a, b) => a.page - b.page));
      toast({ title: n.quote ? 'Passagem guardada' : 'Nota guardada', description: userId ? undefined : 'Fica neste aparelho. Entre na sua conta para a ter em todos.' });
      return true;
    } catch (e) { toast({ variant: 'destructive', title: e.message }); return false; }
  };
  const tirarNota = async (n) => {
    try { await apagarNota(userId, n.id); setNotas((l) => l.filter((x) => x.id !== n.id)); } catch (e) { toast({ variant: 'destructive', title: e.message }); }
  };

  const comentar = (inicial = {}) => {
    if (!userId) { openAuth({ mode: 'login' }); return; }
    setAba('');
    setComentario({ quote: String(inicial.quote || '').slice(0, MAX_QUOTE), quotePage: inicial.quotePage || '', body: '', kind: 'discussao' });
  };
  const publicar = async (campos) => {
    const p = preparePost({ ...campos, downloadId: livro.id, bookId: null });
    if (p.error) return p.error;
    try {
      await createPost(userId, { ...p.data, kind: campos.kind || 'discussao', topic: campos.topic || null });
      clearFeeds();
      toast({ title: 'Publicado na Comunidade', description: 'Está na conversa deste livro.' });
      return '';
    } catch (e) { return /Muitas|Link|link|Comunidade|comunidade/.test(e.message) ? e.message : 'Não foi possível publicar. Tente de novo.'; }
  };

  // ── Ouvir ──
  const { podeOuvir, aOuvir, comecar, parar } = useOuvir({ textos, total, lingua: livro.language, onPagina: ir });

  // ── A parte de hoje do plano ──
  const hoje = hojeEmLuanda();
  const plano = planos.find((p) => !p.dias.some((d) => d.day === hoje) && parteDoDia(p, hoje));
  const parte = plano ? parteDoDia(plano, hoje) : null;
  const [aMarcar, setAMarcar] = useState(false);
  const marcar = async () => {
    setAMarcar(true);
    try {
      await marcarLeitura(plano.id, { pagina: Math.max(pagina, parte.ate) });
      setPlanos((l) => l.filter((p) => p.id !== plano.id));
      toast({ title: 'Leitura de hoje feita', description: 'O plano já conta com ela.' });
    } catch (e) { toast({ variant: 'destructive', title: e.message }); } finally { setAMarcar(false); }
  };

  const percento = total > 1 ? Math.round(((pagina - 1) / (total - 1)) * 100) : 100;
  const enviar = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
  const botao = 'grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-current/10';
  const accoes = (
    <>
      <button type="button" aria-label="Procurar no livro" className={`${botao} hidden sm:grid`} onClick={() => setAba('procurar')} disabled={!podeTexto}><Search className="h-5 w-5" aria-hidden="true" /></button>
      <button type="button" aria-label="Índice e notas" className={botao} onClick={() => setAba('indice')}><List className="h-5 w-5" aria-hidden="true" /></button>
      <DefinicoesDoLeitor prefs={prefs} modo={modo} podeTexto={podeTexto} onChange={mudarPrefs} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" aria-label="Mais opções" className={botao}><MoreVertical className="h-5 w-5" aria-hidden="true" /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          {podeOuvir && podeTexto && <DropdownMenuItem onSelect={() => (aOuvir ? parar() : comecar(pagina))}>{aOuvir ? <Pause className="mr-2 h-4 w-4" /> : <Volume2 className="mr-2 h-4 w-4" />}{aOuvir ? 'Parar de ouvir' : 'Ouvir a partir daqui'}</DropdownMenuItem>}
          {podeTexto && <DropdownMenuItem className="sm:hidden" onSelect={() => setAba('procurar')}><Search className="mr-2 h-4 w-4" />Procurar no livro</DropdownMenuItem>}
          {livro.id && <DropdownMenuItem onSelect={() => setAba('notas')}><NotebookPen className="mr-2 h-4 w-4" />As minhas notas</DropdownMenuItem>}
          <DropdownMenuItem asChild><Link to={`/leitura?${livro.id ? `livro=${encodeURIComponent(livro.slug || livro.id)}&paginas=${total}` : 'licao=1'}`}><CalendarClock className="mr-2 h-4 w-4" />Criar um plano de leitura</Link></DropdownMenuItem>
          <DropdownMenuSeparator />
          {aComentar && <DropdownMenuItem onSelect={() => comentar()}><MessageCircle className="mr-2 h-4 w-4" />Comentar na Comunidade</DropdownMenuItem>}
          {livro.id && livro.access !== 'paid' && <DropdownMenuItem asChild><a href={enviar(textoDaPartilha(livro))} target="_blank" rel="noopener noreferrer"><Share2 className="mr-2 h-4 w-4" />Enviar por WhatsApp</a></DropdownMenuItem>}
          <DropdownMenuItem disabled={aBaixar} onSelect={() => descarregar(livro)}><Download className="mr-2 h-4 w-4" />Descarregar o PDF</DropdownMenuItem>
          {livro.external_url && <DropdownMenuItem asChild><a href={livro.external_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir na fonte oficial</a></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <MolduraDoLeitor livro={livro} voltar={voltar} tema={prefs.tema} accoes={accoes}>
      <main
        ref={caixa} tabIndex={-1} aria-label={`${livro.title}, página ${pagina} de ${total}`} lang={livro.language}
        className={`relative min-h-0 flex-1 overflow-auto overscroll-contain outline-none [overflow-anchor:none] ${modo === 'pagina' ? 'bg-(--leitor-mesa) py-3' : ''}`}
      >
        <div
          className={modo === 'texto' ? 'mx-auto max-w-[43rem] px-5 pb-10 pt-6 font-serif leading-[1.68] wrap-break-word hyphens-auto sm:px-10' : 'w-max min-w-full space-y-3'}
          style={modo === 'texto' ? { fontSize: prefs.letra } : undefined}
        >
          {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
            <div key={n} data-pagina={n} ref={(el) => registar(el, n)}>
              {modo === 'texto'
                ? <PaginaTexto n={n} perto={perto.has(n)} doc={doc} textos={textos} notas={notas} />
                : <PaginaPdf n={n} perto={perto.has(n)} doc={doc} largura={largura} proporcao={proporcao} />}
            </div>
          ))}
          <div className={modo === 'pagina' ? 'sticky left-0 w-[min(100vw,100%)]' : ''}>
            <FimDoLivro livro={livro} userId={userId} onEntrar={() => openAuth({ mode: 'login' })} onComentar={aComentar ? () => comentar() : null} />
          </div>
        </div>
      </main>

      {passagem && (
        <div role="toolbar" aria-label="Passagem escolhida" className="absolute inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-20 flex justify-center px-3" onPointerDown={(e) => e.preventDefault()}>
          <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full bg-editorial-marinho p-1 text-white shadow-xl">
            {livro.id && <button type="button" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-white/10" onClick={() => { juntarNota(passagem); largar(); }}><Bookmark className="h-4 w-4" aria-hidden="true" /> Guardar</button>}
            {aComentar && <button type="button" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-white/10" onClick={() => { comentar({ quote: passagem.quote, quotePage: `p. ${passagem.page}` }); largar(); }}><MessageCircle className="h-4 w-4" aria-hidden="true" /> Comentar</button>}
            <a className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium hover:bg-white/10" href={enviar(`“${passagem.quote.slice(0, 600)}”\n${livro.title}${livro.author ? `, ${livro.author}` : ''}, p. ${passagem.page}\n${livro.id ? ligacaoDoLivro(livro) : `${window.location.origin}/ler/${livro.slug}`}`)} target="_blank" rel="noopener noreferrer"><Share2 className="h-4 w-4" aria-hidden="true" /> Enviar</a>
            <button type="button" aria-label="Copiar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/10" onClick={async () => { if (await copyText(`“${passagem.quote}” (${livro.title}, p. ${passagem.page})`)) toast({ title: 'Copiado' }); largar(); }}><Copy className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </div>
      )}

      {parte && pagina >= parte.ate && !passagem && (
        <div className="absolute inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 flex justify-center px-3">
          <div className="flex items-center gap-3 rounded-2xl border border-editorial-filete bg-editorial-papel px-4 py-2.5 text-sm text-editorial-tinta shadow-xl">
            <span>Chegou ao fim da parte de hoje <span className="text-editorial-tinta-suave">({textoDaParte(parte).toLowerCase()})</span></span>
            <Button type="button" size="sm" onClick={marcar} disabled={aMarcar} className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90">{aMarcar ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />} Já li</Button>
          </div>
        </div>
      )}

      <footer className="z-10 border-t border-(--leitor-filete) bg-(--leitor-barra) pb-[env(safe-area-inset-bottom,0px)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-1 px-2 sm:gap-3 sm:px-4">
          <button type="button" aria-label="Página anterior" className={botao} disabled={pagina <= 1} onClick={() => ir(pagina - 1)}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <input
            type="range" min={1} max={total} value={pagina} aria-label="Página" aria-valuetext={`Página ${pagina} de ${total}`}
            onChange={(e) => ir(Number(e.target.value))} className="h-11 min-w-0 flex-1 cursor-pointer accent-editorial-petroleo"
          />
          <span className="w-24 shrink-0 text-center text-xs tabular-nums opacity-80 sm:w-32 sm:text-sm">{pagina} de {total}<span className="hidden sm:inline"> · {percento}%</span></span>
          {aOuvir && <button type="button" aria-label="Parar de ouvir" className={botao} onClick={parar}><Pause className="h-5 w-5 fill-current" aria-hidden="true" /></button>}
          <button type="button" aria-label="Página seguinte" className={botao} disabled={pagina >= total} onClick={() => ir(pagina + 1)}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
        </div>
      </footer>

      <PainelDoLeitor
        aba={aba} onAba={setAba} indice={indice} pagina={pagina} total={total} notas={notas} textos={textos} onIr={ir}
        onGuardar={juntarNota} onApagar={tirarNota} onComentar={aComentar ? comentar : null}
      />
      {comentario && (
        <ComposerSheet
          open onOpenChange={(v) => { if (!v) setComentario(null); }} descricao={`Sobre «${livro.title}»${livro.author ? `, de ${livro.author}` : ''}.`} book={{ id: livro.id, title: livro.title, biblioteca: true }} allowBook={false}
          author={{ name: user?.name || user?.email || 'Leitor', key: user?.reader_key || user?.id }} initial={comentario} onSubmit={publicar} placeholder={`O que achou de "${livro.title}"?`}
        />
      )}
      <DescargaDialog livro={livro} falta={falta} onClose={fechar} />
    </MolduraDoLeitor>
  );
}
