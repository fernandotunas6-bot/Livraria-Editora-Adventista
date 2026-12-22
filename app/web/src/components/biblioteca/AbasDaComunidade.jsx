// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { NavLink } from 'react-router-dom';
import { CalendarClock, Library, MessagesSquare } from '@/icones';
import { useModoColportor } from '@/hooks/useModoColportor';

const ABAS = [
  { to: '/comunidade', nome: 'Conversas', icone: MessagesSquare },
  { to: '/biblioteca', nome: 'Biblioteca', icone: Library },
  { to: '/leitura', nome: 'Os meus planos', curto: 'Planos', icone: CalendarClock },
];

/** As três partes da Comunidade: conversar, ler e planear a leitura. Fica no fim da faixa escura do topo de cada página. */
export default function AbasDaComunidade({ className = '' }) {
  // Na app dos colportores as conversas são as da área deles: aqui só ficam a Biblioteca e os planos.
  const abas = useModoColportor() ? ABAS.slice(1) : ABAS;
  return (
    <nav aria-label="Comunidade" className={`-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none] ${className}`}>
      {abas.map(({ to, nome, curto, icone: Icone }) => (
        <NavLink
          key={to} to={to}
          className={({ isActive }) => `inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-semibold transition-colors sm:px-4 ${isActive ? 'border-[#e2c27d] text-white' : 'border-transparent text-white/70 hover:text-white'}`}
        >
          <Icone className="h-4 w-4" aria-hidden="true" />
          {curto ? <><span className="sm:hidden">{curto}</span><span className="hidden sm:inline">{nome}</span></> : nome}
        </NavLink>
      ))}
    </nav>
  );
}

/** A faixa escura do topo da Biblioteca e dos planos, igual à das conversas. */
export function FaixaDaComunidade({ titulo, texto, children }) {
  const naApp = useModoColportor();
  return (
    <section className={`relative overflow-hidden bg-editorial-marinho text-white ${naApp ? 'pt-5' : 'pt-20 sm:pt-28 md:pt-32'}`}>
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden="true"
        style={{ backgroundImage: 'radial-gradient(circle at 20% 20%, #b8892f 0, transparent 40%), radial-gradient(circle at 80% 0%, #5fd0ea 0, transparent 35%)' }}
      />
      <div className="container-custom relative">
        <h1 className="text-3xl font-semibold text-white sm:text-4xl md:text-5xl">{titulo}</h1>
        {texto && <p className="mt-2 max-w-2xl text-sm text-white/80 sm:mt-3 sm:text-base md:text-lg">{texto}</p>}
        {children}
        <AbasDaComunidade className="mt-5 sm:mt-7" />
      </div>
    </section>
  );
}
