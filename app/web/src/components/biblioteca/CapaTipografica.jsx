// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { areaDe } from '@/lib/biblioteca';

const CORES = {
  petroleo: ['#0d5a70', '#083a49'], indigo: ['#33417f', '#1f2952'], ameixa: ['#5a2e54', '#381a35'], carmim: ['#7d2733', '#4f151e'],
  noite: ['#24324f', '#111a2d'], ocre: ['#8a6119', '#5a3e0d'], castanho: ['#5e4230', '#38261a'], azeitona: ['#5b5b2a', '#383817'],
  floresta: ['#285c47', '#15382a'], rosa: ['#86455a', '#552937'], violeta: ['#523d80', '#322450'], azul: ['#285a90', '#173759'],
  verde: ['#36704e', '#1d422c'], ardosia: ['#4a576a', '#2b3442'],
};
const TODAS = Object.keys(CORES);
// Numa prateleira da mesma área as capas não saem todas iguais: a cor da área e mais duas que combinam com ela.
const PARENTES = { petroleo: ['noite', 'floresta'], noite: ['indigo', 'ardosia'], indigo: ['azul', 'noite'], ameixa: ['violeta', 'carmim'], carmim: ['ameixa', 'castanho'], ocre: ['castanho', 'azeitona'], castanho: ['ocre', 'carmim'], azeitona: ['floresta', 'ocre'], floresta: ['verde', 'petroleo'], rosa: ['ameixa', 'carmim'], violeta: ['indigo', 'ameixa'], azul: ['petroleo', 'indigo'], verde: ['floresta', 'petroleo'], ardosia: ['noite', 'azul'] };
const soma = (t) => [...String(t || '')].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7);
function corDaCapa(livro) {
  const cor = areaDe(livro.area)?.cor;
  if (!cor) return TODAS[soma(livro.title) % TODAS.length];
  // Sem livro (o ícone de uma área), a cor da área.
  return livro.id ? [cor, ...PARENTES[cor]][soma(livro.title) % 3] : cor;
}

/**
 * A capa de um livro da Biblioteca: a imagem, se a loja a tiver, ou uma capa desenhada com o título, o autor e a cor da área.
 * As capas das editoras não se copiam. `mini`: só a cor e a lombada, para listas pequenas.
 */
export default function CapaTipografica({ livro, className = 'w-full', mini = false }) {
  if (livro.cover) {
    return <img src={livro.cover} alt="" loading="lazy" decoding="async" className={`aspect-2/3 rounded-md object-cover shadow-md ring-1 ring-black/10 ${className}`} />;
  }
  const [clara, escura] = CORES[corDaCapa(livro)];
  const titulo = String(livro.title || '');
  const letra = titulo.length > 90 ? 'text-[0.55em]' : titulo.length > 52 ? 'text-[0.68em]' : titulo.length > 26 ? 'text-[0.82em]' : 'text-[1em]';
  return (
    <span
      aria-hidden="true" className={`@container relative block aspect-2/3 overflow-hidden rounded-md text-white shadow-md ring-1 ring-black/10 ${className}`}
      style={{ backgroundImage: `linear-gradient(155deg, ${clara}, ${escura})` }}
    >
      <span className="absolute inset-y-0 left-[5%] w-px bg-white/20" />
      <span className="absolute inset-y-0 left-0 w-[5%] bg-black/15" />
      {mini ? <span className="absolute inset-x-[22%] top-[28%] h-px bg-[#e2c27d]" /> : (
        <span className="absolute inset-0 flex flex-col px-[10%] pb-[9%] pl-[14%] pt-[13%] text-[13cqw]">
          <span className="mb-[8%] block h-px w-[34%] bg-[#e2c27d]" />
          <span className={`block font-serif font-semibold leading-[1.16] ${letra} line-clamp-6 text-balance wrap-break-word`}>{titulo}</span>
          <span className="mt-auto line-clamp-2 block text-[0.46em] leading-tight text-white/75">{livro.author || livro.collection}</span>
        </span>
      )}
    </span>
  );
}
