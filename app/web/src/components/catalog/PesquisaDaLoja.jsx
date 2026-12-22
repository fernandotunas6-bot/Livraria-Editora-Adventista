// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from '@/icones';
import { Input } from '@/components/ui/input';
import { buildSearchSuggestions } from '@/lib/searchUtils';

const TIPOS = { livro: 'livro', autor: 'autor', genero: 'género', editora: 'editora', pagina: 'página' };
const ESPERA_MS = 400;

/**
 * A pesquisa da loja: um campo, que filtra enquanto se escreve e sugere livros, autores e géneros do catálogo já carregado.
 *
 * Tinha ao lado um botão «Pesquisar» (a lista já mudava sozinha) e outro que abria um segundo painel de filtros, com o
 * mesmo que a barra lateral. O autor e a editora passaram para os filtros, e o código e o ISBN procuram-se aqui.
 */
export default function PesquisaDaLoja({ valor = '', onProcurar, onGenero, onAutor, onIrParaOsResultados, catalogo = [], className = '' }) {
  const navigate = useNavigate();
  const listaId = useId();
  const [texto, setTexto] = useState(valor);
  const [aberta, setAberta] = useState(false);
  const [activa, setActiva] = useState(-1);
  const caixaRef = useRef(null);
  const campoRef = useRef(null);

  useEffect(() => setTexto(valor), [valor]);
  useEffect(() => setActiva(-1), [texto]);

  // Do catálogo que já está carregado: nada é pedido ao servidor enquanto se escreve.
  const sugestoes = useMemo(() => (aberta ? buildSearchSuggestions(catalogo, texto) : []), [aberta, catalogo, texto]);
  const mostra = aberta && sugestoes.length > 0;

  useEffect(() => {
    if (texto === valor) return undefined;
    const relogio = setTimeout(() => onProcurar(texto.trim() ? texto : ''), ESPERA_MS);
    return () => clearTimeout(relogio);
  }, [texto, valor, onProcurar]);

  // Fechar ao tocar fora: num telemóvel a lista tapa metade do ecrã.
  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => { if (caixaRef.current && !caixaRef.current.contains(e.target)) setAberta(false); };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, [aberta]);

  const fechar = () => { setAberta(false); setActiva(-1); };

  const procurarJa = () => {
    fechar();
    if (texto !== valor) onProcurar(texto.trim());
    campoRef.current?.blur();
    onIrParaOsResultados?.();
  };

  const escolher = (sugestao) => {
    fechar();
    if (sugestao.tipo === 'livro' && sugestao.id) { navigate(`/product/${sugestao.id}`); return; }
    if (sugestao.tipo === 'pagina' && sugestao.rota) { navigate(sugestao.rota); return; }
    if (sugestao.tipo === 'genero' && onGenero) { setTexto(''); onGenero(sugestao.texto); }
    else if (sugestao.tipo === 'autor' && onAutor) { setTexto(''); onAutor(sugestao.texto); }
    else { setTexto(sugestao.texto); onProcurar(sugestao.texto); }
    onIrParaOsResultados?.();
  };

  const teclas = (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && sugestoes.length > 0) {
      e.preventDefault();
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      setActiva((a) => (a < 0 && passo < 0 ? sugestoes.length - 1 : (a + passo + sugestoes.length) % sugestoes.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (mostra && sugestoes[activa]) escolher(sugestoes[activa]); else procurarJa();
    } else if (e.key === 'Escape') {
      fechar();
    }
  };

  return (
    <div role="search" ref={caixaRef} className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        ref={campoRef}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={120}
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setAberta(true); }}
        onFocus={() => setAberta(true)}
        onKeyDown={teclas}
        placeholder="Título, autor ou ISBN"
        aria-label="Pesquisar na loja"
        className="h-12 sm:h-12 rounded-xl bg-card pl-11 pr-11 text-base"
        role="combobox"
        aria-expanded={mostra}
        aria-controls={listaId}
        aria-activedescendant={mostra && activa >= 0 ? `${listaId}-${activa}` : undefined}
        aria-autocomplete="list"
      />
      {texto && (
        <button
          type="button"
          aria-label="Limpar a pesquisa"
          onClick={() => { setTexto(''); onProcurar(''); campoRef.current?.focus(); }}
          className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {mostra && (
        <ul
          id={listaId}
          role="listbox"
          aria-label="Sugestões de pesquisa"
          className="elev-overlay absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-xl border border-border bg-popover py-1 text-left"
        >
          {sugestoes.map((s, i) => (
            // O toque escolhe no próprio item (o foco fica no campo, como manda a caixa de combinação).
            <li
              key={`${s.tipo}-${s.id || s.texto}`}
              id={`${listaId}-${i}`}
              role="option"
              aria-selected={i === activa}
              onMouseEnter={() => setActiva(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(s)}
              className={`flex cursor-pointer items-baseline gap-3 px-4 py-3 text-sm ${i === activa ? 'bg-muted' : ''}`}
            >
              <span className="min-w-0 flex-1 truncate text-foreground">
                {s.texto}
                {s.tipo === 'livro' && s.autor && <span className="text-muted-foreground"> · {s.autor}</span>}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{TIPOS[s.tipo] || ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
