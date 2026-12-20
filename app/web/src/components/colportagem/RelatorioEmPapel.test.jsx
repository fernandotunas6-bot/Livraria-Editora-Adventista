// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30000 });

const api = vi.hoisted(() => ({
  reportPhotoUrls: vi.fn(async () => []),
  setReportPhotos: vi.fn(async () => null),
  uploadReportPhoto: vi.fn(async () => 'k1/semana.jpg'),
}));
vi.mock('@/lib/colporteurApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));
const leitura = vi.hoisted(() => ({ lerFolha: vi.fn() }));
vi.mock('@/lib/leituraDaFolha', async (importOriginal) => ({ ...(await importOriginal()), ...leitura }));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

const { default: RelatorioEmPapel } = await import('./RelatorioEmPapel');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
async function mount(node) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
  return host;
}
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });

const ME = { id: 'k1', code: 'CPT-0001', full_name: 'Ana' };
const SEMANA = '2026-11-30';
const FORM = { week_start: SEMANA, hours: '', visits: '', prayers: '10', free_literature: '', bible_studies: '', interests: '', baptisms: '' };

async function fotografar(el) {
  const input = el.querySelector('input[type="file"]');
  const ficheiro = new File(['x'], 'folha.jpg', { type: 'image/jpeg' });
  Object.defineProperty(input, 'files', { value: [ficheiro], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  await act(async () => {});
}

describe('RelatorioEmPapel: a leitura da folha', () => {
  it('com o leitor (Android), preenche os campos vazios, mostra o que leu e deixa escolher o que já estava escrito', async () => {
    leitura.lerFolha.mockResolvedValue({ valores: { hours: 32, visits: 40, prayers: 15 }, lidos: 3, porLer: ['Baptismos'] });
    const onFormulario = vi.fn();
    const el = await mount(<RelatorioEmPapel me={ME} semana={SEMANA} semanas={[SEMANA]} form={FORM} onFormulario={onFormulario} />);
    await fotografar(el);
    expect(api.setReportPhotos).toHaveBeenCalledWith(SEMANA, ['k1/semana.jpg']);
    expect(onFormulario).toHaveBeenCalledTimes(1);
    expect(onFormulario.mock.calls[0][0]).toMatchObject({ hours: '32', visits: '40', prayers: '10' });
    expect(el.textContent).toContain('Lido na folha:');
    expect(el.textContent).toContain('Horas 32 · Visitas 40 · Orações 15');
    expect(el.textContent).toContain('Por ler: Baptismos.');
    expect(el.textContent).toContain('Orações 10 (na folha 15)');
    const usar = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Usar todos os números da folha');
    await act(async () => usar.click());
    expect(onFormulario.mock.calls[1][0]).toMatchObject({ hours: '32', visits: '40', prayers: '15' });
    expect(toast.mock.calls.at(0)[0].title).toContain('Leram-se 3 números');
  });

  it('sem leitor (o site, o iPhone), junta a fotografia e não mexe no formulário', async () => {
    leitura.lerFolha.mockResolvedValue(null);
    const onFormulario = vi.fn();
    const el = await mount(<RelatorioEmPapel me={ME} semana={SEMANA} semanas={[SEMANA]} form={FORM} onFormulario={onFormulario} />);
    await fotografar(el);
    expect(api.setReportPhotos).toHaveBeenCalled();
    expect(onFormulario).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain('Lido na folha');
    expect(toast.mock.calls.at(0)[0].title).toBe('Fotografia junta ao relatório.');
  });
});
