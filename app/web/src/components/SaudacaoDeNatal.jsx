// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, X } from '@/icones';
import { useAuth } from '@/hooks/useAuth';
import { useNatal } from '@/hooks/useNatal';
import { getUserFirstName } from '@/lib/userUtils';
import { saudacaoDeNatal } from '../../../../packages/marca/natal.mjs';

const GUARDA = 'livraria:natal:fechado';
const lerFechado = () => { try { return Number(localStorage.getItem(GUARDA)) || 0; } catch { return 0; } };

/** A estrela de Belém: quatro raios compridos, quatro curtos e a cauda até ao chão. */
function Estrela({ className }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="natal-luz"><stop offset="0" stopColor="#ffe7ad" stopOpacity="0.55" /><stop offset="1" stopColor="#ffe7ad" stopOpacity="0" /></radialGradient>
        <linearGradient id="natal-cauda" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe7ad" stopOpacity="0.55" /><stop offset="1" stopColor="#ffe7ad" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M97 78 L103 78 L112 200 L88 200 Z" fill="url(#natal-cauda)" />
      <g className="natal-estrela">
        <circle cx="100" cy="78" r="70" fill="url(#natal-luz)" />
        <path d="M100 14 L105 73 L150 78 L105 83 L100 142 L95 83 L50 78 L95 73 Z" fill="#fff4d6" />
        <path d="M100 78 L122 56 L104 78 L122 100 L100 82 L78 100 L96 78 L78 56 Z" fill="#ffd88a" />
      </g>
    </svg>
  );
}

/** Belém ao longe: os montes e meia dúzia de casas com luz. */
function Belem({ className }) {
  return (
    <svg viewBox="0 0 1200 120" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <path d="M0 84 Q160 40 330 74 T660 66 T960 58 T1200 78 V120 H0 Z" fill="#101a30" />
      <g fill="#0b1324">
        <path d="M0 104 Q240 72 520 96 T1200 92 V120 H0 Z" />
        <path d="M760 98 V78 H784 V70 H802 V84 H824 V74 A11 11 0 0 1 846 74 V98 Z" />
        <path d="M880 98 V82 H906 V72 H930 V98 Z" />
        <path d="M690 100 V86 H716 V100 Z" />
      </g>
      <g fill="#ffd88a">
        <rect x="790" y="78" width="4" height="6" /><rect x="832" y="82" width="4" height="6" /><rect x="914" y="80" width="4" height="6" /><rect x="700" y="90" width="4" height="5" />
      </g>
    </svg>
  );
}

/**
 * A saudação de Natal no Início, só na época (packages/marca/natal.mjs): o nome de quem entrou, um versículo e o livro
 * de presente, que se lê no site. Fecha-se, e não volta nesse ano.
 */
export default function SaudacaoDeNatal() {
  const natal = useNatal();
  const { user } = useAuth();
  const [fechado, setFechado] = useState(lerFechado);
  if (!natal || fechado === natal.epoca) return null;
  const fechar = () => {
    setFechado(natal.epoca);
    try { localStorage.setItem(GUARDA, String(natal.epoca)); } catch { /* fica fechado só nesta visita */ }
  };
  return (
    <section className="relative isolate overflow-hidden bg-linear-to-b from-[#0d1730] via-[#16264a] to-[#24365f] text-white" aria-label={natal.saudacao} data-natal="saudacao">
      <div className="natal-ceu -z-10" />
      <Estrela className="absolute -right-8 -top-3 -z-10 h-48 w-auto opacity-90 sm:-top-2 sm:right-[16%] sm:h-full" />
      <Belem className="absolute inset-x-0 bottom-0 -z-10 h-20 w-full sm:h-28" />
      <div className="container-custom py-12 pb-20 sm:py-16 sm:pb-28">
        <h2 className="max-w-56 font-serif text-4xl font-semibold leading-tight text-white sm:max-w-none sm:text-5xl">{saudacaoDeNatal(natal, user ? getUserFirstName(user) : '')}</h2>
        <p className="mt-3 max-w-64 text-white/85 sm:max-w-md">«Glória a Deus nas alturas, e paz na terra.» <span className="whitespace-nowrap text-white/70">Lucas 2:14</span></p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link to="/ler/caminho-a-cristo" className="control-press inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#ffd88a] px-5 font-semibold text-[#1d2a3f] transition-colors hover:bg-[#ffe3a8]">
            <BookOpen className="h-5 w-5" />Ler «Caminho a Cristo», grátis
          </Link>
          <Link to="/shop" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-white">Livros para oferecer</Link>
        </div>
      </div>
      <button type="button" onClick={fechar} className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white" aria-label="Fechar a saudação de Natal">
        <X className="h-5 w-5" />
      </button>
    </section>
  );
}
