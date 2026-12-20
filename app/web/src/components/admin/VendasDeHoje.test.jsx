// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// «Vendas de hoje» no Início do painel, com os números de painel_gestao() simulados.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let painel = { dados: null, erro: '', estado: 'ao-vivo' };
vi.mock('@/components/gestao/usePainelGestao', () => ({ usePainelGestao: () => painel }));

const { default: VendasDeHoje } = await import('./VendasDeHoje');

// as três facturas do Huambo de 30/11, como chegaram do KanGest
const HUAMBO = {
  agora: '2026-11-30T20:05:00',
  ve_tudo: true,
  resumo: { hoje: 990362, hoje_vendas: 3, semana_passada: 400000, mes: 2049888, mes_vendas: 37 },
  lojas: [
    { id: 'online', nome: 'Loja online', hoje: 0 },
    { id: 'hua', nome: 'Livraria Adventista — Huambo', hoje: 990362 },
  ],
  ultimas: [
    { quando: '2026-11-30T19:26:03', alvo: 'hua', loja: 'Livraria Adventista — Huambo', canal: 'balcao', numero: 'FR N2026/3', total: 393675, artigo: 'O Desejado de Todas as Nações', artigos: 10 },
    { quando: '2026-11-30T19:25:39', alvo: 'hua', loja: 'Livraria Adventista — Huambo', canal: 'balcao', numero: 'FR N2026/2', total: 431232, artigo: 'Caminho a Cristo', artigos: 16 },
    { quando: '2026-11-30T19:10:47', alvo: 'hua', loja: 'Livraria Adventista — Huambo', canal: 'balcao', numero: 'FR N2026/1', total: 165455, artigo: 'Patriarcas e Profetas', artigos: 6 },
  ],
};

let host;
let root;
beforeEach(() => {
  painel = { dados: null, erro: '', estado: 'ao-vivo' };
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (props = {}) => act(() => root.render(<VendasDeHoje onNavigate={() => {}} {...props} />));
const $ = (sel) => host.querySelector(sel);

describe('Vendas de hoje no Início', () => {
  it('as vendas ao balcão do KanGest aparecem: o total, cada loja e as últimas', () => {
    painel = { ...painel, dados: HUAMBO };
    render();
    expect($('[data-total-hoje]').textContent).toBe('990 362 Kz');
    expect(host.textContent).toContain('3 vendas');
    expect(host.textContent).toContain('Todas as lojas e a loja online');
    expect(host.textContent).toContain('face ao mesmo dia da semana passada');
    expect(host.textContent).toContain('Este mês: 2 049 888 Kz · 37 vendas');
    const linhas = [...host.querySelectorAll('[data-ultimas-vendas] li')].map((li) => li.textContent);
    expect(linhas[0]).toContain('19:26');
    expect(linhas[0]).toContain('Huambo');
    expect(linhas[0]).toContain('FR N2026/3 · O Desejado de Todas as Nações +9');
    expect(linhas[0]).toContain('393 675 Kz');
    expect(linhas).toHaveLength(3);
    expect($('[data-estado="ao-vivo"]')).not.toBeNull();
  });

  it('«Painel de Gestão» abre o painel ao vivo', () => {
    painel = { ...painel, dados: HUAMBO };
    const onNavigate = vi.fn();
    render({ onNavigate });
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Painel de Gestão')).click());
    expect(onNavigate).toHaveBeenCalledWith('painel-gestao');
  });

  it('a venda que acabou de chegar acende, e a primeira leitura não', () => {
    painel = { ...painel, dados: HUAMBO };
    render();
    expect($('[data-nova]')).toBeNull();
    const nova = { quando: '2026-11-30T20:01:00', alvo: 'hua', loja: 'Livraria Adventista — Huambo', canal: 'balcao', numero: 'FR N2026/4', total: 5000, artigo: 'Hinário', artigos: 1 };
    painel = { ...painel, dados: { ...HUAMBO, ultimas: [nova, ...HUAMBO.ultimas] } };
    render();
    expect($('[data-nova]').textContent).toContain('FR N2026/4');
    // os mesmos números refeitos (a volta de segurança) não voltam a acender nada de novo
    painel = { ...painel, dados: { ...HUAMBO, ultimas: [nova, ...HUAMBO.ultimas] } };
    render();
    expect(host.querySelectorAll('[data-nova]')).toHaveLength(1);
  });

  it('um gerente vê a sua loja pelo nome; sem vendas, di-lo', () => {
    painel = {
      ...painel,
      estado: 'a-actualizar',
      dados: { ...HUAMBO, ve_tudo: false, resumo: { hoje: 0, hoje_vendas: 0, mes: 0, mes_vendas: 0 }, lojas: [{ id: 'hua', nome: 'Livraria Adventista — Huambo', hoje: 0 }], ultimas: [] },
    };
    render();
    expect(host.textContent).toContain('Huambo');
    expect(host.textContent).toContain('0 vendas');
    expect(host.textContent).toContain('Ainda sem vendas hoje.');
    expect(host.textContent).not.toContain('face ao mesmo dia');
    expect($('[data-estado="a-actualizar"]')).not.toBeNull();
  });

  it('a carregar e sem ligação', () => {
    render();
    expect(host.textContent).toContain('A carregar as vendas…');
    painel = { dados: null, erro: 'falhou', estado: 'sem-ligacao' };
    render();
    expect($('[role="alert"]').textContent).toMatch(/Não foi possível ler as vendas/);
    expect($('[data-estado="sem-ligacao"]')).not.toBeNull();
  });
});
