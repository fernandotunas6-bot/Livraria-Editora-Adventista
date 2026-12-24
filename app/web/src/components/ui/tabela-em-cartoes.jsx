// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useLayoutEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

/** As primeiras colunas que situam a linha sem lhe dar o nome: no cartão, o título é a coluna a seguir. */
const NAO_SAO_TITULO = ['Nº', 'Data', 'Semana', 'Lugar', 'Quando'];

/** O que se percebe sem o nome da coluna: «Activo», «Loja do Huambo», uma data ou um telefone. */
const DISPENSAM_ROTULO = ['Data', 'Estado', 'Tipo', 'Cargo', 'Contacto', 'Telefone', 'Cliente', 'Loja', 'Loja · operador', 'Província · Município'];

/** O nome da coluna, ou vazio se só existe para quem ouve o ecrã (os botões da linha). */
const nomeDaColuna = (c) => (c.querySelector('.sr-only') ? '' : c.textContent.trim());

/** A coluna que dá o nome ao cartão, pelos cabeçalhos da tabela. */
export function colunaDoTitulo(cabecalhos) {
  const i = cabecalhos.findIndex((t) => t && !NAO_SAO_TITULO.includes(t));
  return i < 0 ? 0 : i;
}

/** Só texto e sem nada escrito: no cartão não ocupa lugar (na tabela, a coluna continua lá). */
const vazia = (celula) => ['', '—', '-'].includes(celula.textContent.trim()) && !celula.querySelector('button, a, input, img, svg');

/**
 * Escreve em cada célula o nome da coluna (`data-rotulo`), para o index.css mostrar cada linha como um cartão no telemóvel
 * (`.tabela-em-cartoes`). Lê-se dos cabeçalhos: as tabelas não repetem os nomes. `titulo` força a coluna que dá o nome.
 */
export function rotularTabela(tabela, titulo) {
  const cabecalhos = [...(tabela?.tHead?.rows[tabela.tHead.rows.length - 1]?.cells || [])].map(nomeDaColuna);
  if (!cabecalhos.length) return;
  const nome = titulo ?? colunaDoTitulo(cabecalhos);
  for (const linha of [...tabela.tBodies].flatMap((corpo) => [...corpo.rows])) {
    // Uma linha que ocupa a tabela toda (vazia, a carregar, «mostrar mais») fica como está.
    if (linha.cells.length !== cabecalhos.length) continue;
    [...linha.cells].forEach((celula, i) => {
      celula.toggleAttribute('data-titulo', i === nome);
      celula.toggleAttribute('data-accoes', i === cabecalhos.length - 1 && !cabecalhos[i]);
      celula.toggleAttribute('data-vazia', i !== nome && vazia(celula));
      if (i === nome || !cabecalhos[i] || DISPENSAM_ROTULO.includes(cabecalhos[i])) celula.removeAttribute('data-rotulo');
      else celula.setAttribute('data-rotulo', cabecalhos[i]);
    });
  }
}

/** Uma tabela que no telemóvel se lê em cartões, sem andar para o lado. No computador é a tabela de sempre. */
export default function TabelaEmCartoes({ className, titulo, children, ...props }) {
  const ref = useRef(null);
  // Sem dependências: as linhas mudam com quem as desenha, e ler os cabeçalhos custa pouco.
  useLayoutEffect(() => { rotularTabela(ref.current, titulo); });
  return <table ref={ref} className={cn('tabela-em-cartoes w-full text-sm', className)} {...props}>{children}</table>;
}
