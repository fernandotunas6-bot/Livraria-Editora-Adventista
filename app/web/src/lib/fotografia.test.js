// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { MAXIMO_BYTES, medidasFinais, medidasSemCortar, nomeDaFotografia, problemaDoFicheiro, recorteCentral } from '@/lib/fotografia';

describe('fotografias tipo passe', () => {
  it('uma fotografia deitada corta-se dos lados, ao meio', () => {
    // 4000 × 3000 (telemóvel deitado) → 2250 × 3000, a começar em 875
    expect(recorteCentral(4000, 3000)).toEqual({ sx: 875, sy: 0, sw: 2250, sh: 3000 });
  });

  it('uma fotografia ao alto corta-se em cima e em baixo, mais em baixo (o rosto fica no terço de cima)', () => {
    // 3000 × 6000 → 3000 × 4000; sobram 2000: 800 em cima e 1200 em baixo
    expect(recorteCentral(3000, 6000)).toEqual({ sx: 0, sy: 800, sw: 3000, sh: 4000 });
  });

  it('já em 3:4, fica como está', () => {
    expect(recorteCentral(900, 1200)).toEqual({ sx: 0, sy: 0, sw: 900, sh: 1200 });
  });

  it('sem cortar, o lado maior até ao limite (as imagens das campanhas)', () => {
    expect(medidasSemCortar(4000, 3000, 1600)).toEqual({ w: 1600, h: 1200 });
    expect(medidasSemCortar(1000, 3000, 1600)).toEqual({ w: 533, h: 1600 });
    expect(medidasSemCortar(800, 600, 1600)).toEqual({ w: 800, h: 600 });
  });

  it('reduz até 900 px de altura e nunca aumenta uma pequena', () => {
    expect(medidasFinais(2250, 3000)).toEqual({ w: 675, h: 900 });
    expect(medidasFinais(300, 400)).toEqual({ w: 300, h: 400 });
  });

  it('o nome do ficheiro só tem letras, algarismos e hífenes', () => {
    expect(nomeDaFotografia(1764532800000, 0.123456)).toMatch(/^foto-[a-z0-9]+-[a-z0-9]+\.jpg$/);
    expect(nomeDaFotografia(1, 0)).not.toBe(nomeDaFotografia(2, 0));
  });

  it('recusa o que não é imagem e o que é grande de mais', () => {
    expect(problemaDoFicheiro(null)).toMatch(/Escolha/);
    expect(problemaDoFicheiro({ type: 'application/pdf', size: 10 })).toMatch(/JPG, PNG ou HEIC/);
    expect(problemaDoFicheiro({ type: 'image/jpeg', size: MAXIMO_BYTES + 1 })).toMatch(/15 MB/);
    expect(problemaDoFicheiro({ type: 'image/heic', size: 3_000_000 })).toBe('');
  });
});
