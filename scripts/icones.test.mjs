// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APLICACOES, nomesGerados, nomesUsados } from './icones/gerar.mjs';
import { MAPA } from './icones/mapa.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('ícones do sistema (scripts/icones)', () => {
  for (const { pasta, saida } of APLICACOES) {
    it(`${pasta}: cada ícone usado está desenhado, e não há desenhos a mais (node scripts/icones/gerar.mjs)`, () => {
      const usados = nomesUsados(pasta);
      expect(usados.length).toBeGreaterThan(100);
      expect(usados.filter((n) => !MAPA[n]), 'sem desenho em scripts/icones/mapa.mjs').toEqual([]);
      expect(nomesGerados(saida)).toEqual(usados);
    });
  }

  it('uma só família: nenhum ficheiro volta a importar outro pacote de ícones', () => {
    let achados = '';
    try {
      achados = execFileSync('git', ['grep', '-lE', String.raw`from ['"](lucide-react|react-icons|@heroicons|@phosphor-icons/react)`, '--', 'app'], { cwd: RAIZ, encoding: 'utf8' });
    } catch { /* git grep sai com 1 quando não acha nada */ }
    expect(achados).toBe('');
  });
});
