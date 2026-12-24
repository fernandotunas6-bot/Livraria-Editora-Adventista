// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Abrir um papel em cada aparelho: folha de partilha no telemóvel, separador no computador, e o aviso na aplicação antiga.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let nativo = false;
let partilha = false;
vi.mock('@/lib/nativeApp', () => ({ eAppNativa: () => nativo }));
const enviarFicheiro = vi.fn();
const descarregarFicheiro = vi.fn();
vi.mock('@/lib/enviarFicheiro', () => ({ enviaFicheiros: () => partilha, enviarFicheiro: (...a) => enviarFicheiro(...a), descarregarFicheiro: (...a) => descarregarFicheiro(...a) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
const { abrirPapel, nomeDoFicheiro } = await import('./usePapel');
const PAPEL = { titulo: 'Guia', ficheiro: 'Guia GUI/1: Ana', blocos: [{ tipo: 'texto', texto: 'Olá' }] };

describe('abrir um papel', () => {
  beforeEach(() => {
    nativo = false;
    partilha = false;
    enviarFicheiro.mockReset();
    descarregarFicheiro.mockReset();
    URL.createObjectURL = () => 'blob:papel';
    URL.revokeObjectURL = () => {};
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('no telemóvel e na aplicação, o ficheiro segue para a folha de partilha', async () => {
    partilha = true;
    enviarFicheiro.mockResolvedValue('enviado');
    expect(await abrirPapel(PAPEL)).toBe('enviado');
    const [f] = enviarFicheiro.mock.calls[0];
    expect(f).toMatchObject({ nome: 'Guia GUI 1 Ana.pdf', tipo: 'application/pdf' });
    expect(String.fromCharCode(...f.bytes.slice(0, 5))).toBe('%PDF-');
    partilha = false;
    nativo = true; // a aplicação antiga: quem envia responde que não consegue
    enviarFicheiro.mockResolvedValue('sem-ficheiro');
    expect(await abrirPapel(PAPEL)).toBe('sem-ficheiro');
  });

  it('no computador abre um separador; bloqueado, descarrega', async () => {
    const open = vi.fn(() => ({}));
    vi.stubGlobal('open', open);
    expect(await abrirPapel(PAPEL)).toBe('aberto');
    expect(open).toHaveBeenCalledWith('blob:papel', '_blank');
    expect(descarregarFicheiro).not.toHaveBeenCalled();
    open.mockReturnValue(null);
    expect(await abrirPapel(PAPEL)).toBe('guardado');
    expect(descarregarFicheiro.mock.calls[0][0].nome).toBe('Guia GUI 1 Ana.pdf');
  });

  it('o nome do ficheiro tem limite e nunca fica vazio', () => {
    expect(nomeDoFicheiro({ titulo: 'x'.repeat(300) }).length).toBeLessThanOrEqual(104);
    expect(nomeDoFicheiro({ titulo: '' })).toBe('Documento.pdf');
  });
});
