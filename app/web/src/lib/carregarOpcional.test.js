// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { moduloOuNada } from './carregarOpcional';

describe('os extras que não deitam a página abaixo', () => {
  it('passa o módulo quando o código chega', async () => {
    const Comp = () => 'olá';
    const m = await moduloOuNada(() => Promise.resolve({ default: Comp }));
    expect(m.default).toBe(Comp);
  });

  it('dá um componente vazio quando o ficheiro já não existe (uma publicação nova com a página aberta)', async () => {
    const m = await moduloOuNada(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://livrariaadventista.ao/assets/PwaInstallBanner-ab12.js')));
    expect(m.default()).toBeNull();
  });

  it('dá um componente vazio quando o recarregamento deixa o módulo sem nada', async () => {
    // o lib/staleChunkReload.js trava o erro e recarrega: o import resolve sem módulo
    for (const vazio of [undefined, null, {}]) {
      const m = await moduloOuNada(() => Promise.resolve(vazio));
      expect(m.default()).toBeNull();
    }
  });
});
