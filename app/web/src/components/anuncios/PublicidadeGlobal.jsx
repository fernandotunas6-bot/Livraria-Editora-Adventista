// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useEffect, useState } from 'react';
import { useAnuncioDoEspaco, useAnunciosNaPagina } from '@/hooks/useAnuncios';
import Anuncio from './Anuncio';

/** Páginas sem publicidade: o painel, a entrada, o checkout, o sucesso, o KanGest, as de cancelar e confirmar, e o leitor da Biblioteca. */
const ESCONDIDA = [
  /^\/admin/, /^\/painel/, /^\/gestao/, /^\/login/, /^\/forgot-password/, /^\/reset-password/, /^\/checkout/, /^\/success/,
  /^\/confirmar-encomenda/, /^\/unsubscribe/, /^\/cancelar-subscricao/, /^\/newsletter/, /^\/kangest/, /^\/colportor\/verificar/, /^\/recibo\//, /^\/ler\//,
];

export function publicidadeEscondida(pathname) {
  return ESCONDIDA.some((re) => re.test(String(pathname || '')));
}

const CHAVE_FECHADOS = 'livraria_anuncios_fechados';

export function foiFechado(id) {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE_FECHADOS) || '[]').includes(id);
  } catch {
    return false;
  }
}

export function marcarFechado(id) {
  try {
    const lista = JSON.parse(sessionStorage.getItem(CHAVE_FECHADOS) || '[]');
    if (!lista.includes(id)) sessionStorage.setItem(CHAVE_FECHADOS, JSON.stringify([...lista, id].slice(-20)));
  } catch {
    // sem armazenamento: fecha só até mudar de página
  }
}

/** A distância de cada lateral ao centro: metade do contentor (1280 px) mais a coluna (200 px) e o espaço (32 px). */
const DO_CENTRO = 'calc(50% - 872px)';

/**
 * As laterais vazias dos ecrãs largos (a partir de 1760 px, onde o contentor de 1280 px deixa espaço dos dois lados):
 * uma coluna de cada lado, com anúncios diferentes quando há dois. Não repetem um anúncio que já esteja na página.
 */
function Laterais({ semLivro }) {
  // o que já está num espaço da página não se repete ao lado dela
  const naPagina = useAnunciosNaPagina();
  const esquerda = useAnuncioDoEspaco('lateral', naPagina, semLivro);
  const direita = useAnuncioDoEspaco('lateral', esquerda ? [...naPagina, esquerda.id] : naPagina, semLivro);
  if (!esquerda) return null;
  return (
    <>
      <div className="fixed top-1/2 z-30 hidden -translate-y-1/2 min-[1760px]:block" style={{ left: DO_CENTRO }} data-publicidade-lateral="esquerda">
        <Anuncio anuncio={esquerda} formato="lateral" />
      </div>
      {direita && (
        <div className="fixed top-1/2 z-30 hidden -translate-y-1/2 min-[1760px]:block" style={{ right: DO_CENTRO }} data-publicidade-lateral="direita">
          <Anuncio anuncio={direita} formato="lateral" />
        </div>
      )}
    </>
  );
}

/**
 * O cartão flutuante, no canto de baixo à esquerda (à direita ficam o assistente e o aviso da aplicação), em ecrãs
 * médios ou maiores: no telemóvel taparia a página. Aparece ao fim de uns segundos e, fechado, não volta nesta visita.
 * Não repete um anúncio que já esteja num espaço da página.
 */
function CartaoFlutuante({ esperaMs = 9000, semLivro }) {
  const anuncio = useAnuncioDoEspaco('flutuante', useAnunciosNaPagina(), semLivro);
  const [visivel, setVisivel] = useState(false);
  const [fechado, setFechado] = useState(false);
  useEffect(() => {
    if (!anuncio || foiFechado(anuncio.id)) return undefined;
    const t = setTimeout(() => setVisivel(true), esperaMs);
    return () => clearTimeout(t);
  }, [anuncio, esperaMs]);
  if (!anuncio || !visivel || fechado) return null;
  return (
    <div className="anuncio-entrar fixed bottom-5 left-5 z-40 hidden md:block" data-publicidade-flutuante="">
      <Anuncio
        anuncio={anuncio}
        formato="flutuante"
        onFechar={() => {
          marcarFechado(anuncio.id);
          setFechado(true);
        }}
      />
    </div>
  );
}

/** A publicidade que não é de uma página: as laterais e o cartão flutuante (montada no App, depois do load). */
export default function PublicidadeGlobal({ pathname, esperaMs }) {
  if (publicidadeEscondida(pathname)) return null;
  // a página de um livro não anuncia esse mesmo livro
  const semLivro = /^\/product\/([^/]+)/.exec(String(pathname || ''))?.[1] || '';
  return (
    <>
      <Laterais semLivro={semLivro} />
      <CartaoFlutuante esperaMs={esperaMs} semLivro={semLivro} />
    </>
  );
}
