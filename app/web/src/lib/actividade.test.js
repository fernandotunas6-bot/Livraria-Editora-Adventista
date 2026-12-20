// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it, vi } from 'vitest';
import { actividadeEmCurso, marcarActividade, subscreverActividade } from './actividade';

describe('a actividade visível (a barra fina do topo)', () => {
  it('conta cada espera marcada e desconta-a uma vez só', () => {
    const antes = actividadeEmCurso();
    const a = marcarActividade();
    const b = marcarActividade();
    expect(actividadeEmCurso()).toBe(antes + 2);
    a();
    a(); // a limpeza repetida (o StrictMode corre os efeitos duas vezes) não desconta outra espera
    expect(actividadeEmCurso()).toBe(antes + 1);
    b();
    expect(actividadeEmCurso()).toBe(antes);
  });

  it('avisa quem ouve, e deixa de avisar quando se desliga', () => {
    const f = vi.fn();
    const desligar = subscreverActividade(f);
    const fim = marcarActividade();
    fim();
    expect(f).toHaveBeenCalledTimes(2);
    desligar();
    marcarActividade()();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('nunca fica abaixo de zero', () => {
    const fim = marcarActividade();
    fim();
    fim();
    expect(actividadeEmCurso()).toBeGreaterThanOrEqual(0);
  });
});
