import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let auth = { ready: true, isAuthed: false, user: null };
const toast = vi.fn();
const api = {
  espreitarConvite: vi.fn(),
  aceitarConvite: vi.fn(),
  minhasIgrejas: vi.fn(),
  espacoDaIgreja: vi.fn(),
  confirmarCandidatura: vi.fn(),
  guardarContactos: vi.fn(),
};
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/components/Header.jsx', () => ({ default: () => null }));
vi.mock('@/components/Footer.jsx', () => ({ default: () => null }));
vi.mock('@/components/ShoppingCart.jsx', () => ({ default: () => null }));
vi.mock('react-helmet', () => ({ Helmet: () => null }));
vi.mock('@/lib/igrejaApi', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, ...Object.fromEntries(Object.keys(api).map((k) => [k, (...a) => api[k](...a)])) };
});

const { default: ChurchSpacePage } = await import('./ChurchSpacePage');

let root;
let host;
let onde = '';
function Onde() {
  const l = useLocation();
  onde = l.pathname + l.search;
  return null;
}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function mount(caminho) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes><Route path="*" element={<><Onde /><ChurchSpacePage /></>} /></Routes>
    </MemoryRouter>,
  ));
  for (let i = 0; i < 4; i++) await flush();
}
const botao = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().includes(t));
const texto = () => document.body.textContent;

const ESPACO = {
  church: { id: 'c1', cn: '002', name: 'Igreja da Cidade Baixa', district: 'Distrito Centro', field: 'MCA', phone: '', email: '', responsible_name: '', members_count: null },
  candidates: [{ id: 'k1', full_name: 'Maria Candidata', phone: '923111222', requested_category: 'estudante', weekly_hours: 10, is_student: true, school: 'ISPAB', motivation: 'Quero servir.', pastor: 'Pr. Gomes João', created: '2026-12-01T09:00:00Z', church_confirmed: '', church_note: '' }],
  summary: { active_count: 3, hours: 120, sales: 450000, deliveries: 4, colporteurs: [{ id: 'a1', code: 'CPT-0001', full_name: 'Ana Colportora', category: 'tempo_parcial', status: 'activo', phone: '923000001' }] },
};

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  toast.mockReset();
  auth = { ready: true, isAuthed: false, user: null };
});
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
});

describe('o link de acesso', () => {
  it('sem conta: diz de que igreja é e manda entrar, voltando ao link', async () => {
    api.espreitarConvite.mockResolvedValue({ valid: true, church: 'Igreja da Cidade Baixa', cn: '002', district: 'Distrito Centro', role: 'pastor' });
    await mount('/igreja?convite=abc123');
    expect(texto()).toContain('Cuidar da Igreja da Cidade Baixa');
    expect(texto()).toContain('Link de acesso · Pastor');
    await act(async () => botao('Entrar ou criar conta').click());
    expect(onde).toBe(`/login?redirect=${encodeURIComponent('/igreja?convite=abc123')}`);
  });

  it('um link que já não serve diz porquê', async () => {
    api.espreitarConvite.mockResolvedValue({ valid: false, reason: 'Este link já foi usado.' });
    await mount('/igreja?convite=velho');
    expect(texto()).toContain('Este link já não serve');
    expect(texto()).toContain('Este link já foi usado.');
  });

  it('com conta: aceitar abre o espaço da igreja', async () => {
    auth = { ready: true, isAuthed: true, user: { id: 'u1' } };
    api.espreitarConvite.mockResolvedValue({ valid: true, church: 'Igreja da Cidade Baixa', role: 'responsavel' });
    api.minhasIgrejas.mockResolvedValueOnce([]).mockResolvedValue([{ church_id: 'c1', name: 'Igreja da Cidade Baixa', cn: '002', role: 'responsavel' }]);
    api.aceitarConvite.mockResolvedValue({ church_id: 'c1', name: 'Igreja da Cidade Baixa' });
    api.espacoDaIgreja.mockResolvedValue(ESPACO);
    await mount('/igreja?convite=abc123');
    await act(async () => botao('Aceitar e cuidar desta igreja').click());
    for (let i = 0; i < 4; i++) await flush();
    expect(api.aceitarConvite).toHaveBeenCalledWith('abc123');
    expect(onde).toBe('/igreja');
    expect(texto()).toContain('O link de candidatura da igreja');
    expect(document.querySelector('input[aria-label="Link de candidatura"]').value).toMatch(/\/colportor\/candidatura\?igreja=002$/);
  });
});

describe('o espaço da igreja', () => {
  beforeEach(() => {
    auth = { ready: true, isAuthed: true, user: { id: 'u1' } };
  });

  it('a conta que não cuida de nenhuma igreja sabe o que pedir', async () => {
    api.minhasIgrejas.mockResolvedValue([]);
    await mount('/igreja');
    expect(texto()).toContain('Esta conta não cuida de nenhuma igreja');
    expect(api.espacoDaIgreja).not.toHaveBeenCalled();
  });

  it('as candidaturas, os colportores e confirmar com uma nota', async () => {
    api.minhasIgrejas.mockResolvedValue([{ church_id: 'c1', name: 'Igreja da Cidade Baixa', cn: '002', role: 'pastor' }]);
    api.espacoDaIgreja.mockResolvedValue(ESPACO);
    api.confirmarCandidatura.mockResolvedValue({ id: 'k1', church_confirmed: 'sim' });
    await mount('/igreja');
    expect(texto()).toContain('Maria Candidata');
    expect(texto()).toContain('Recomendado por Pr. Gomes João');
    expect(texto()).toContain('Por confirmar');
    expect(texto()).toContain('Ana Colportora');
    const nota = document.getElementById('nota-k1');
    act(() => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(nota, 'Membro fiel.');
      nota.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => botao('Confirmo').click());
    await flush();
    expect(api.confirmarCandidatura).toHaveBeenCalledWith('k1', 'sim', 'Membro fiel.');
    expect(api.espacoDaIgreja).toHaveBeenCalledTimes(2);
  });
});
