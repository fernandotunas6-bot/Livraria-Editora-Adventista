// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from '@/icones';

export const CORES = {
  claro: { '--leitor-fundo': '#fffdf8', '--leitor-tinta': '#1d2a3f', '--leitor-barra': '#ffffff', '--leitor-filete': '#ebe1c9', '--leitor-mesa': '#efe9db' },
  sepia: { '--leitor-fundo': '#f4e8d0', '--leitor-tinta': '#4a3a24', '--leitor-barra': '#f8efdc', '--leitor-filete': '#e0cfa8', '--leitor-mesa': '#e6d7b8' },
  escuro: { '--leitor-fundo': '#14171d', '--leitor-tinta': '#d8dade', '--leitor-barra': '#1b1f27', '--leitor-filete': '#2c323d', '--leitor-mesa': '#0e1014' },
};

/** O ecrã inteiro do leitor: a barra de cima (voltar, título, botões) e o que estiver por baixo. */
export default function MolduraDoLeitor({ livro, voltar, tema = 'claro', accoes = null, children }) {
  return (
    <div data-tema={tema} style={CORES[tema]} className="flex h-dvh flex-col bg-(--leitor-fundo) text-(--leitor-tinta)">
      <header className="z-10 border-b border-(--leitor-filete) bg-(--leitor-barra) pt-[env(safe-area-inset-top,0px)]">
        <div className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-4">
          <Link to={voltar} aria-label="Sair do leitor" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-current/10"><ArrowLeft className="h-5 w-5" aria-hidden="true" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-serif text-[15px] font-semibold leading-tight text-inherit sm:text-base">{livro?.title || 'A abrir…'}</h1>
            {livro?.author && <p className="truncate text-xs opacity-70">{livro.author}</p>}
          </div>
          {accoes}
        </div>
      </header>
      {children}
    </div>
  );
}
