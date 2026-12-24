// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2, Search, X } from '@/icones';
import EspacoAnuncio from '@/components/anuncios/EspacoAnuncioLazy';
import DownloadItem from '@/components/downloads/DownloadItem';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Skeleton } from '@/components/ui/skeleton';
import { FaixaDaComunidade } from '@/components/biblioteca/AbasDaComunidade';
import PaginaDaBiblioteca from '@/components/biblioteca/PaginaDaBiblioteca';
import CapaTipografica from '@/components/biblioteca/CapaTipografica';
import CartaoDoLivro from '@/components/biblioteca/CartaoDoLivro';
import ContinuarALer from '@/components/biblioteca/ContinuarALer';
import LicaoDaSemana from '@/components/biblioteca/LicaoDaSemana';
import { useEstante } from '@/hooks/useEstante';
import {
  areaDe, AREAS, contarAreas, conversasDosLivros, escreverFiltros, lerFiltros, LINGUAS, listarLivros, milhares, ORDENS, POR_PAGINA, somarAreas, temFiltros,
} from '@/lib/biblioteca';
import { dadosDoHtml } from '@/lib/arranque';
import { loadDownloads } from '@/lib/downloadsApi';
import { pageTitle } from '@/lib/brand';

const GRELHA = 'grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 lg:gap-x-6';
const Vazio = ({ children }) => <div className="rounded-2xl border border-dashed border-editorial-filete p-10 text-center text-editorial-tinta-suave">{children}</div>;

function ALer({ n = 6 }) {
  return <ul className={GRELHA} aria-hidden="true">{Array.from({ length: n }, (_, i) => <li key={i}><Skeleton className="aspect-2/3 w-full rounded-md" /><Skeleton className="mt-3 h-4 w-4/5" /><Skeleton className="mt-2 h-3 w-1/2" /></li>)}</ul>;
}

/** Uma fila de seis livros da frente da Biblioteca, com a ligação para a lista inteira. */
function Fila({ id, titulo, filtros, para }) {
  // A primeira fila já vem com a página (scripts/seo-catalogo.mjs), para as capas se pedirem logo.
  const [livros, setLivros] = useState(() => dadosDoHtml(`fila-${id}`));
  const chave = JSON.stringify(filtros);
  useEffect(() => {
    let vivo = true;
    listarLivros(JSON.parse(chave), { limite: 6 }).then((r) => { if (vivo) setLivros(r.livros); }).catch(() => { if (vivo) setLivros((l) => l || []); });
    return () => { vivo = false; };
  }, [chave]);
  if (livros && !livros.length) return null;
  return (
    <section aria-labelledby={id}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id={id} className="text-xl font-semibold text-editorial-tinta">{titulo}</h2>
        <Link to={para} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-editorial-petroleo hover:underline">Ver todos <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      {livros ? <ul className={GRELHA}>{livros.map((l) => <CartaoDoLivro key={l.id} livro={l} />)}</ul> : <ALer />}
    </section>
  );
}

function Areas({ numeros, escolher }) {
  return (
    <section aria-labelledby="areas">
      <h2 id="areas" className="text-xl font-semibold text-editorial-tinta">Por área</h2>
      <ul className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
        {AREAS.map((a) => (
          <li key={a.id} className="border-b border-editorial-filete">
            <button type="button" onClick={() => escolher(a.id)} className="group flex w-full items-center gap-4 py-3 text-left">
              <CapaTipografica livro={{ area: a.id, title: a.nome }} mini className="w-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-editorial-tinta group-hover:text-editorial-petroleo">{a.nome}</span>
                <span className="block truncate text-xs text-editorial-tinta-suave">{a.frase}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-editorial-tinta-suave">{numeros ? milhares(numeros.areas[a.id]?.total) : ''}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Os materiais da própria livraria: revistas, lições e folhetos (os pagos abrem com a compra). */
function DaLivraria() {
  const [itens, setItens] = useState([]);
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    let vivo = true;
    loadDownloads().then((l) => { if (vivo) setItens(l); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  if (!itens.length) return null;
  return (
    <section aria-labelledby="da-livraria">
      <h2 id="da-livraria" className="text-xl font-semibold text-editorial-tinta">Da nossa livraria</h2>
      <p className="mt-1 text-sm text-editorial-tinta-suave">Revistas, lições e folhetos. Os gratuitos descarregam-se logo; os outros abrem com a compra.</p>
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">{(todos ? itens : itens.slice(0, 4)).map((i) => <DownloadItem key={i.id} item={i} />)}</ul>
      {itens.length > 4 && !todos && <Button type="button" variant="outline" className="mt-4 border-editorial-filete bg-editorial-papel" onClick={() => setTodos(true)}>Ver os {itens.length}</Button>}
    </section>
  );
}

function Resultados({ filtros, mudar, limpar, numeros }) {
  const [livros, setLivros] = useState(null);
  const [total, setTotal] = useState(0);
  const [conversas, setConversas] = useState({});
  const [erro, setErro] = useState(false);
  const [aPedir, setAPedir] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const corrida = useRef(0);
  const chave = JSON.stringify(filtros);

  const pedir = useCallback(async (desde) => {
    const esta = (corrida.current += 1);
    setAPedir(true);
    setErro(false);
    try {
      const r = await listarLivros(JSON.parse(chave), { desde });
      if (corrida.current !== esta) return;
      setLivros((antes) => (desde ? [...(antes || []), ...r.livros.filter((l) => !(antes || []).some((a) => a.id === l.id))] : r.livros));
      if (!desde || r.livros.length) setTotal(r.total);
      conversasDosLivros(r.livros.map((l) => l.id)).then((c) => { if (corrida.current === esta) setConversas((x) => ({ ...x, ...c })); });
    } catch {
      if (corrida.current === esta) setErro(true);
    } finally {
      if (corrida.current === esta) setAPedir(false);
    }
  }, [chave]);
  useEffect(() => { setLivros(null); pedir(0); }, [pedir, tentativa]);

  const area = areaDe(filtros.area);
  const daArea = numeros && area ? numeros.areas[area.id] : null;
  const linguas = LINGUAS.filter((l) => !numeros || (daArea ? daArea[l.id] : numeros.linguas[l.id]) > 0);
  const titulo = filtros.q ? `«${filtros.q}»` : area?.nome || filtros.estante || 'Todos os livros';
  return (
    <section aria-labelledby="resultados">
      <button type="button" onClick={limpar} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-editorial-petroleo hover:underline"><X className="h-4 w-4" aria-hidden="true" /> Voltar à Biblioteca</button>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="resultados" className="text-2xl font-semibold text-editorial-tinta sm:text-3xl">{titulo}</h2>
        <p className="text-sm text-editorial-tinta-suave" role="status">{livros ? `${milhares(total)} ${total === 1 ? 'livro' : 'livros'}` : ''}</p>
      </div>
      {area && !filtros.q && <p className="mt-1 text-editorial-tinta-suave">{area.frase}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filtrar">
          {linguas.length > 1 && linguas.map((l) => <FilterChip key={l.id} active={filtros.lingua === l.id} onClick={() => mudar({ lingua: filtros.lingua === l.id ? '' : l.id })}>{l.nome}</FilterChip>)}
          <FilterChip active={filtros.tipo === 'livro'} onClick={() => mudar({ tipo: filtros.tipo === 'livro' ? '' : 'livro' })}>Livros</FilterChip>
          <FilterChip active={filtros.tipo === 'estudo'} onClick={() => mudar({ tipo: filtros.tipo === 'estudo' ? '' : 'estudo' })}>Estudos e teses</FilterChip>
          {filtros.estante && <FilterChip active onClick={() => mudar({ estante: '' })}>{filtros.estante} <X className="h-3.5 w-3.5" aria-label="tirar" /></FilterChip>}
        </div>
        <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
          {filtros.q && (
            <select value={filtros.area} aria-label="Área" onChange={(e) => mudar({ area: e.target.value })} className="h-10 min-w-0 flex-1 rounded-md border border-editorial-filete bg-editorial-papel px-3 text-sm text-editorial-tinta sm:h-9 sm:flex-none">
              <option value="">Todas as áreas</option>
              {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          )}
          <select value={filtros.ordem} aria-label="Ordenar por" onChange={(e) => mudar({ ordem: e.target.value })} className="h-10 min-w-0 flex-1 rounded-md border border-editorial-filete bg-editorial-papel px-3 text-sm text-editorial-tinta sm:h-9 sm:flex-none">
            {ORDENS.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-6">
        {!livros && !erro && <ALer n={12} />}
        {livros?.length > 0 && <ul className={GRELHA}>{livros.map((l) => <CartaoDoLivro key={l.id} livro={l} conversas={conversas[l.id]} />)}</ul>}
        {livros?.length === 0 && !erro && (
          <Vazio>
            <p>Nada encontrado{filtros.q ? ` para «${filtros.q}»` : ' com estes filtros'}.</p>
            <Button type="button" variant="outline" className="mt-4 border-editorial-filete bg-editorial-papel" onClick={limpar}>Ver toda a Biblioteca</Button>
          </Vazio>
        )}
        {erro && (
          <Vazio>
            <p>Não foi possível abrir a lista. Verifique a ligação à internet.</p>
            <Button type="button" variant="outline" className="mt-4 border-editorial-filete bg-editorial-papel" onClick={() => (livros?.length ? pedir(livros.length) : setTentativa((n) => n + 1))}>Tentar outra vez</Button>
          </Vazio>
        )}
        {livros && livros.length < total && !erro && (
          <div className="mt-8 text-center">
            <Button type="button" variant="outline" size="lg" className="border-editorial-filete bg-editorial-papel" disabled={aPedir} onClick={() => pedir(livros.length)}>
              {aPedir && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Ver mais {Math.min(POR_PAGINA, total - livros.length)}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * A Biblioteca (antes «Materiais»): livros gratuitos em PDF por áreas, com pesquisa por título, autor ou tema. Faz parte da
 * Comunidade: cada livro tem a sua conversa. Os filtros ficam no endereço (`?area=&lingua=&tipo=&ordem=&estante=&q=`).
 */
export default function BibliotecaPage() {
  const [params, setParams] = useSearchParams();
  const filtros = useMemo(() => lerFiltros(params), [params]);
  const [texto, setTexto] = useState(filtros.q);
  const [numeros, setNumeros] = useState(() => { const linhas = dadosDoHtml('areas'); return linhas ? somarAreas(linhas) : null; });
  const { estante } = useEstante();
  // `?ver=todos`: a lista inteira, sem filtro nenhum.
  const aProcurar = temFiltros(filtros) || !!filtros.ordem || params.get('ver') === 'todos';

  useEffect(() => { contarAreas().then(setNumeros).catch(() => {}); }, []);
  useEffect(() => { setTexto(filtros.q); }, [filtros.q]);

  // Os filtros de agora lêem-se no endereço e não no último desenho da página: num telemóvel lento, procurar logo a seguir a
  // «Voltar à Biblioteca» ainda levava a área de onde se tinha saído, e dizia que não havia livros.
  const mudar = useCallback((m) => {
    const p = escreverFiltros({ ...lerFiltros(new URLSearchParams(window.location.search)), ...m });
    if (!p.size) p.set('ver', 'todos');
    setParams(p, { replace: false });
  }, [setParams]);
  const limpar = () => setParams(new URLSearchParams());
  const procurar = (e) => { e.preventDefault(); if (texto.trim() || filtros.q) mudar({ q: texto.trim(), ordem: '' }); };

  const area = areaDe(filtros.area);
  const total = numeros ? numeros.livros + numeros.estudos : 0;
  return (
    <>
      <Helmet>
        <title>{pageTitle(area && !filtros.q ? `${area.nome} — Biblioteca` : 'Biblioteca')}</title>
        <meta name="description" content="Milhares de livros em PDF, grátis para ler: Ellen G. White, Bíblia, doutrina, história adventista e a lição da Escola Sabatina." />
      </Helmet>
      <PaginaDaBiblioteca>
        <FaixaDaComunidade titulo="Biblioteca" texto={total > 100 ? `${milhares(total)} livros e estudos em PDF, grátis para ler e comentar.` : 'Livros e estudos em PDF, grátis para ler e comentar.'}>
          <form role="search" onSubmit={procurar} className="mt-5 flex max-w-2xl gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Procurar na Biblioteca</span>
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-editorial-tinta-suave" aria-hidden="true" />
              <input
                type="search" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" placeholder="Título, autor ou tema" maxLength={120}
                className="h-12 w-full rounded-lg bg-white pl-12 pr-4 text-base text-editorial-tinta placeholder:text-editorial-tinta-suave focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e2c27d]"
              />
            </label>
            <Button type="submit" className="h-12 bg-[#e2c27d] px-5 sm:h-12 font-semibold text-editorial-marinho hover:bg-[#ecd39b]">Procurar</Button>
          </form>
        </FaixaDaComunidade>

        <div className="container-custom space-y-12 py-8 sm:py-10">
          {aProcurar ? <Resultados key={params.toString()} filtros={filtros} mudar={mudar} limpar={limpar} numeros={numeros} /> : (
            <>
              <ContinuarALer estante={estante} />
              <LicaoDaSemana />
              <Fila id="ellen-white" titulo="Ellen G. White" filtros={{ area: 'ellen-white', lingua: 'pt' }} para="/biblioteca?area=ellen-white&lingua=pt" />
              <Areas numeros={numeros} escolher={(id) => mudar({ area: id })} />
              <EspacoAnuncio posicao="biblioteca" className="" />
              <Fila id="novidades" titulo="Chegaram há pouco" filtros={{ ordem: 'novos' }} para="/biblioteca?ordem=novos" />
              <DaLivraria />
              <p className="text-center text-xs text-editorial-tinta-suave">
                Os livros são oferecidos pelas casas que os publicam: Ellen G. White Estate, Centro White, UNASP, Universidade Andrews e outras. Cada um diz de onde vem.
              </p>
            </>
          )}
        </div>
      </PaginaDaBiblioteca>
    </>
  );
}
