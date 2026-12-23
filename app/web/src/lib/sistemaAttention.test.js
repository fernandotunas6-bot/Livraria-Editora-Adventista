// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { sistemaAttention } from '@/lib/sistemaAttention';

const ids = (o) => sistemaAttention(o).map((i) => i.id);
const SEM_CODIGO = { staff: true, has_factor: false, obrigatoria: false };

describe('sistemaAttention', () => {
  it('o email desligado, só a quem o pode ligar', () => {
    const mensagens = { email: { enabled: false, ready: false } };
    expect(ids({ podeConfigurar: true, mensagens })).toEqual(['sistema-email-desligado']);
    expect(ids({ mensagens })).toEqual([]);
    expect(ids({ podeConfigurar: true, mensagens: { email: { enabled: true, ready: false } } })).toEqual(['sistema-email-desligado']);
    expect(ids({ podeConfigurar: true, mensagens: { email: { enabled: true, ready: true } } })).toEqual([]);
  });
  it('o segundo passo, só ao administrador que ainda não o tem, e adia-se 30 dias', () => {
    const agora = Date.parse('2026-12-22T12:00:00Z');
    expect(ids({ isAdmin: true, mfa: SEM_CODIGO, agora })).toEqual(['sistema-segundo-passo']);
    expect(ids({ isAdmin: true, mfa: { ...SEM_CODIGO, has_factor: true }, agora })).toEqual([]);
    expect(ids({ isAdmin: false, mfa: SEM_CODIGO, agora })).toEqual([]);
    expect(ids({ isAdmin: true, mfa: SEM_CODIGO, agora, adiadoEm: agora - 5 * 86400000 })).toEqual([]);
    expect(ids({ isAdmin: true, mfa: SEM_CODIGO, agora, adiadoEm: agora - 31 * 86400000 })).toEqual(['sistema-segundo-passo']);
  });
  it('o que não se sabe não se diz', () => {
    expect(ids({ podeConfigurar: true, isAdmin: true })).toEqual([]);
  });
});
