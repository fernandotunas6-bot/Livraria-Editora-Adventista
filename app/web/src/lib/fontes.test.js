// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAMILIA_TEXTO, FAMILIA_TITULOS, FONTE_TEXTO, FONTE_TITULOS, fonteCanvas } from './fontes';

const SRC = path.resolve(__dirname, '..');

function ficheiros(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) return ficheiros(p);
    return /\.(js|jsx|css|html)$/.test(n) && !/\.test\.(js|jsx)$/.test(n) ? [p] : [];
  });
}

describe('fontes do sistema', () => {
  it('o canvas usa a Inter e a Source Serif 4', () => {
    expect(fonteCanvas(700, 30)).toBe(`700 30px ${FONTE_TEXTO}`);
    expect(fonteCanvas(600, 20, { titulo: true })).toBe(`600 20px ${FONTE_TITULOS}`);
    expect(FONTE_TEXTO).toMatch(/^'Inter Variable'/);
    expect(FONTE_TITULOS).toMatch(/^'Source Serif 4 Variable'/);
    expect(FAMILIA_TEXTO).toBe('Inter Variable');
    expect(FAMILIA_TITULOS).toBe('Source Serif 4 Variable');
  });

  // Uma fonte avulsa num componente desfaz a coerência: o painel de relatórios usou Manrope e Lora
  // do Google Fonts, e font-serif dava Georgia. Tudo passa por index.css, painel.css ou fontes.js.
  // A Fraunces foi a fonte dos títulos até Novembro de 2026; saiu por ser demasiado vistosa.
  it('nenhum ficheiro de src usa outra família de letra', () => {
    const PROIBIDAS = /\b(Fraunces|Manrope|Lora|Roboto|Montserrat|Poppins|Open Sans|Lato|Playfair|Merriweather|Nunito|Raleway|Oswald)\b/;
    const PERMITIDOS = new Set(['index.css', 'painel.css', 'fontes.js']);
    const problemas = [];
    for (const f of ficheiros(SRC)) {
      const texto = readFileSync(f, 'utf8');
      const rel = path.relative(SRC, f);
      if (PROIBIDAS.test(texto)) problemas.push(`${rel}: ${texto.match(PROIBIDAS)[0]}`);
      if (/fonts\.googleapis\.com/.test(texto)) problemas.push(`${rel}: Google Fonts`);
      if (PERMITIDOS.has(path.basename(f))) continue;
      // font-family com nomes escritos à mão (var(), inherit e monospace para códigos são livres).
      for (const m of texto.matchAll(/font-family\s*:\s*([^;}"`]+)/g)) {
        const v = m[1].trim();
        if (/^(var\(|inherit|\$\{|ui-monospace|monospace)/.test(v)) continue;
        problemas.push(`${rel}: font-family: ${v}`);
      }
      if (/fontFamily\s*:/.test(texto)) problemas.push(`${rel}: fontFamily (use as classes font-sans/font-serif)`);
    }
    expect(problemas).toEqual([]);
  });

  // `block` ganha ao `display` do `line-clamp`, e o corte em N linhas deixa de funcionar (os títulos da Biblioteca tinham sete).
  it('um texto cortado em N linhas não leva também `block`', () => {
    const maus = ficheiros(SRC).filter((p) => /\.jsx?$/.test(p)).flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/"[^"\n]*"|'[^'\n]*'|`[^`\n]*`/g)]
      .map((m) => m[0].slice(1, -1).split(/\s+/)).filter((c) => c.includes('block') && c.some((x) => /^line-clamp-\d$/.test(x))).map((c) => `${path.relative(SRC, p)}: ${c.join(' ')}`));
    expect(maus).toEqual([]);
  });
});
