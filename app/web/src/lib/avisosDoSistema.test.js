// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from 'vitest';
import { seccaoDoAvisoDoSistema } from './avisosDoSistema';

describe('os avisos do vigia do sistema levam à secção onde se resolvem', () => {
  it('pela área do título', () => {
    expect(seccaoDoAvisoDoSistema('KanGest: o posto Loja do Huambo (HUA2) não sincroniza')).toBe('kangest');
    expect(seccaoDoAvisoDoSistema('Email: 3 mensagem(ns) não saíram nas últimas 24 horas')).toBe('settings');
    expect(seccaoDoAvisoDoSistema('Site: 7 erros na última hora')).toBe('saude');
    expect(seccaoDoAvisoDoSistema('Site: livrariaadventista.ao não responde')).toBe('saude');
    expect(seccaoDoAvisoDoSistema('Tarefa agendada: «campanhas-de-contactos» falhou')).toBe('saude');
  });

  it('sem área conhecida, a Saúde do site', () => {
    expect(seccaoDoAvisoDoSistema('Outra coisa')).toBe('saude');
    expect(seccaoDoAvisoDoSistema(null)).toBe('saude');
  });
});
