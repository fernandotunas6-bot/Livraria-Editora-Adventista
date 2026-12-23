// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A cor e o tamanho da letra da capa desenhada (components/biblioteca/CapaTipografica.jsx), também para o HTML do arranque
// (arranque/topos.js): caminhos relativos, porque o Node e a Pages Function o lêem sem o Vite.
import { areaDe } from './areasDaBiblioteca.js';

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

/** As duas cores do degradé da capa de um livro (ou de uma área). */
export const coresDaCapa = (livro) => CORES[corDaCapa(livro)];

export const letraDoTitulo = (titulo) => (titulo.length > 90 ? 'text-[0.55em]' : titulo.length > 52 ? 'text-[0.68em]' : titulo.length > 26 ? 'text-[0.82em]' : 'text-[1em]');
