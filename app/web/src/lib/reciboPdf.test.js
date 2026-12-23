// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Por onde segue o recibo em PDF em cada aparelho: a folha de partilha do telemóvel, a aplicação Android (a nova e a que
// ainda não sabe enviar ficheiros), o computador, e a própria loja quando tem o WhatsApp ou o email ligados.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = { partilharFicheiro: vi.fn() };
let nativo = null; // null: navegador; 'antigo' ou 'novo': a aplicação Android
vi.mock('@/lib/nativeApp', () => ({
  eAppNativa: () => !!nativo,
  temMetodoNoApp: (p, m) => nativo === 'novo' && p === 'Aparelho' && m === 'partilharFicheiro',
  pluginAparelho: async () => app,
}));
const pedirEnvioDoRecibo = vi.fn();
vi.mock('@/lib/messaging', () => ({ pedirEnvioDoRecibo: (...a) => pedirEnvioDoRecibo(...a) }));

const { avisoDoEnvio, enviarReciboDaEncomenda, enviarReciboPeloAparelho, reciboDaEncomenda, reciboDaVenda } = await import('./reciboPdf');
const { enviaFicheiros, guardaFicheiros, guardarFicheiro } = await import('./enviarFicheiro');

const texto = (bytes) => [...Array.from(bytes, (b) => String.fromCharCode(b)).join('').matchAll(/<([0-9a-f]*)> Tj/g)]
  .map(([, h]) => (h.match(/../g) || []).map((x) => String.fromCharCode(parseInt(x, 16))).join('').replace(/\u00a0/g, ' '));
const venda = {
  numero: 12, vendida_em: '2026-12-22T10:00:00Z', estado: 'feita', total: 8000, pago: 5000, cliente: 'Rui', telefone: '924000111', recibo: 'ab'.repeat(16),
  recebimentos: [{ metodo: 'numerario', valor: 5000 }], linhas: [{ title: 'Daniel', qty: 2, unit_price: 4000 }],
};
const encomenda = { orderNumber: 'ENC-9', customerName: 'Ana', email: 'ana@x.ao', phone: '923456789', total: 100, items: [{ title: 'Livro', quantity: 1, price: 100 }], paymentStatus: 'paid' };
const pdf = () => reciboDaVenda(venda, { full_name: 'Bento', code: 'C-1' }, 'https://x.ao');

let descarregados;
let abertos;
const comTelemovel = (share) => {
  vi.stubGlobal('matchMedia', (q) => ({ matches: q === '(pointer: coarse)' }));
  Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
};
beforeEach(() => {
  nativo = null;
  descarregados = [];
  abertos = [];
  app.partilharFicheiro.mockReset();
  pedirEnvioDoRecibo.mockReset();
  vi.stubGlobal('open', (u) => { abertos.push(decodeURIComponent(u)); });
  URL.createObjectURL = () => 'blob:x'; // o jsdom não o tem
  URL.revokeObjectURL = () => {};
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function guardar() { descarregados.push(this.download); });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('o documento', () => {
  it('a venda do colportor: número, cliente, como pagou e o que falta', () => {
    const f = pdf();
    expect(f).toMatchObject({ nome: 'Recibo V-0012.pdf', tipo: 'application/pdf' });
    const t = texto(f.bytes);
    for (const x of ['V-0012', 'Rui', 'Dinheiro', 'Falta 3 000,00 Kz', 'Bento']) expect(t).toContain(x);
  });
  it('a encomenda: recibo só depois de paga', async () => {
    expect((await reciboDaEncomenda(encomenda, { name: 'Livraria', nif: '541' })).nome).toBe('Recibo ENC-9.pdf');
    const f = await reciboDaEncomenda({ ...encomenda, paymentStatus: 'pending', checkoutSignature: 'data:image/png;base64,AAAA' });
    expect(f.nome).toBe('Nota de encomenda ENC-9.pdf');
    expect(texto(f.bytes)).toContain('Por pagar');
  });
});

describe('no telemóvel', () => {
  it('a folha de partilha leva o PDF, e só o PDF', async () => {
    const share = vi.fn(async () => {});
    comTelemovel(share);
    expect(enviaFicheiros()).toBe(true);
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111', texto: 'Olá' })).toBe('enviado');
    const [dados] = share.mock.calls[0];
    expect(Object.keys(dados)).toEqual(['files']);
    expect(dados.files[0].name).toBe('Recibo V-0012.pdf');
    expect(dados.files[0].type).toBe('application/pdf');
    expect(abertos).toEqual([]);
    expect(avisoDoEnvio('enviado')).toBe(null);
  });
  it('fechar a folha não abre mais nada; se o navegador recusar, o ficheiro guarda-se', async () => {
    comTelemovel(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); });
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111' })).toBe('cancelado');
    expect(abertos).toEqual([]);
    comTelemovel(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); });
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111', texto: 'Olá' })).toBe('guardado');
    expect(descarregados).toEqual(['Recibo V-0012.pdf']);
  });
});

describe('no computador', () => {
  it('guarda o PDF e abre a conversa, ou o email, para o anexar', async () => {
    expect(enviaFicheiros()).toBe(false);
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111', texto: 'Segue o recibo' })).toBe('guardado');
    expect(await enviarReciboPeloAparelho(pdf(), { por: 'email', email: 'ana@x.ao', assunto: 'Recibo', texto: 'Segue' })).toBe('guardado');
    expect(descarregados).toHaveLength(2);
    expect(abertos).toEqual(['https://wa.me/244924000111?text=Segue o recibo', 'mailto:ana@x.ao?subject=Recibo&body=Segue']);
    expect(avisoDoEnvio('guardado', 'email').description).toContain('no email');
  });
});

describe('na aplicação Android', () => {
  it('a versão nova entrega o ficheiro ao telemóvel, com o número do cliente', async () => {
    nativo = 'novo';
    app.partilharFicheiro.mockResolvedValue({});
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111' })).toBe('enviado');
    const [p] = app.partilharFicheiro.mock.calls[0];
    expect(p).toMatchObject({ nome: 'Recibo V-0012.pdf', tipo: 'application/pdf', por: 'whatsapp', telefone: '924000111' });
    expect(atob(p.dados).startsWith('%PDF-1.4')).toBe(true);
    expect(await guardarFicheiro(pdf())).toBe('enviado');
  });
  it('a versão antiga não envia nem guarda ficheiros: segue o texto, e di-lo', async () => {
    nativo = 'antigo';
    expect(guardaFicheiros()).toBe(false);
    expect(await enviarReciboPeloAparelho(pdf(), { telefone: '924000111', texto: 'curto', textoSemFicheiro: 'o recibo por extenso' })).toBe('sem-ficheiro');
    expect(descarregados).toEqual([]);
    expect(abertos).toEqual(['https://wa.me/244924000111?text=o recibo por extenso']);
    expect(avisoDoEnvio('sem-ficheiro').title).toBe('Seguiu só o texto');
  });
});

describe('pela loja', () => {
  const ficheiro = () => reciboDaEncomenda(encomenda);
  it('com o canal ligado, é o servidor que manda', async () => {
    pedirEnvioDoRecibo.mockResolvedValue({ sent: true });
    expect(await enviarReciboDaEncomenda(encomenda, { por: 'email', ficheiro: ficheiro(), pelaLoja: true })).toBe('loja');
    expect(pedirEnvioDoRecibo).toHaveBeenCalledWith('email', { orderNumber: 'ENC-9', email: 'ana@x.ao', phone: '923456789' });
    expect(descarregados).toEqual([]);
  });
  it('numa compra sem email, o WhatsApp da loja identifica a encomenda pelo telefone', async () => {
    pedirEnvioDoRecibo.mockResolvedValue({ sent: true });
    const semEmail = { ...encomenda, email: '' };
    expect(await enviarReciboDaEncomenda(semEmail, { por: 'whatsapp', ficheiro: ficheiro(), pelaLoja: true })).toBe('loja');
    expect(pedirEnvioDoRecibo).toHaveBeenCalledWith('whatsapp', { orderNumber: 'ENC-9', email: '', phone: '923456789' });
  });
  it('desligado, ou se falhar, segue pelo aparelho', async () => {
    expect(await enviarReciboDaEncomenda(encomenda, { por: 'email', ficheiro: ficheiro() })).toBe('guardado');
    expect(pedirEnvioDoRecibo).not.toHaveBeenCalled();
    expect(abertos[0]).toBe('mailto:ana@x.ao?subject=Recibo ENC-9 — Livraria Adventista&body=Segue em PDF o recibo ENC-9 da Livraria Adventista.');
    pedirEnvioDoRecibo.mockRejectedValue(new Error('sem rede'));
    expect(await enviarReciboDaEncomenda(encomenda, { por: 'whatsapp', ficheiro: ficheiro(), pelaLoja: true })).toBe('guardado');
    pedirEnvioDoRecibo.mockResolvedValue({ sent: false });
    expect(await enviarReciboDaEncomenda(encomenda, { por: 'whatsapp', ficheiro: ficheiro(), pelaLoja: true })).toBe('guardado');
    expect(descarregados).toHaveLength(3);
  });
});
