import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// os serviços (a base de dados) simulados; as regras puras ficam as verdadeiras
const api = {
  extrasDaEncomenda: vi.fn(async () => ({ id: 'o1', store_id: 'bie', acknowledged_at: null, team_id: null })),
  lojasEEquipas: vi.fn(async () => ({
    lojas: [{ id: 'bie', name: 'Livraria Adventista — Bié' }, { id: 'hua', name: 'Livraria Adventista — Huambo' }],
    equipas: [{ id: 't1', name: 'Entregas Huambo' }],
  })),
  pedidosDeAjuda: vi.fn(async () => [{ id: 'p1', ticket_number: 12, subject: 'Onde está a encomenda?', status: 'open' }]),
  historicoDaEncomenda: vi.fn(async () => [
    { at: new Date().toISOString(), quem: 'Ana Admin', quem_tipo: 'equipa', tipo: 'loja', resumo: 'Loja: Livraria Adventista — Bié → Livraria Adventista — Huambo', motivo: 'O Bié ainda não tem KanGest', origem: 'encomenda' },
    { at: new Date().toISOString(), quem: 'Sistema', quem_tipo: 'sistema', tipo: 'aviso', resumo: 'Aviso «Nova encomenda» a Gina Gestora (por ver)', motivo: null, origem: 'avisos' },
  ]),
  passarParaLoja: vi.fn(async () => {}),
  passarParaEquipa: vi.fn(async () => {}),
  anotarEncomenda: vi.fn(async () => {}),
};
vi.mock('@/lib/encomendaPagina', async (original) => ({ ...(await original()), ...api }));
vi.mock('@/api/PlatformApi', () => ({ getPaymentMethods: async () => ({ methods: [{ code: 'transferencia', type: 'transfer' }] }) }));
const acknowledgeOrder = vi.fn(async () => ({}));
vi.mock('@/lib/opsApi', () => ({ acknowledgeOrder: (...a) => acknowledgeOrder(...a) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/admin/OrderPaymentsPanel', () => ({ default: () => <div data-stub="pagamentos">Pagamento</div> }));
vi.mock('@/components/admin/OrderColporteurDelivery', () => ({ default: () => <div data-stub="colportor" /> }));
vi.mock('@/components/admin/OrderTransfers', () => ({ default: () => null }));
vi.mock('@/components/delivery/CourierShare', () => ({ default: () => <div data-stub="trajeto" /> }));
// o KanGest da loja: o Bié não tem
vi.mock('@/components/admin/OrderKanGest', () => ({
  default: function KanGestSimulado({ onTemKanGest }) {
    useEffect(() => { onTemKanGest?.(false); }, [onTemKanGest]);
    return <div data-stub="kangest">KanGest</div>;
  },
}));

const { default: PaginaEncomenda } = await import('./PaginaEncomenda');

const encomenda = {
  id: 'o1', order_number: 'ENC-67P6I6QJ3', created: '2026-12-02T14:19:16Z', updated: '2026-12-02T14:19:16Z',
  customer_name: 'Francisco Segunda', customer_email: 'cliente@exemplo.ao', phone: '929329830',
  status: 'pending', payment_status: 'pending', delivery_status: 'received', shipping_method: 'express', store_id: 'bie',
  total: 10000, shipping_cost: 3000, amount_paid: 0,
  items: [{ quantity: 1, title: '111 Dicas para Criar Filhos que Seguem a Deus', price: 7000, book_code: 'LIV-162' }],
  delivery_address_full: 'Rua da mediateca Abel Abraão, Cidade do Cuito', delivery_province: 'Bié', delivery_municipality: 'Cuito',
  payment_method_name: 'Pagamento na Entrega',
};

describe('a página da encomenda', () => {
  let root;
  let host;
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    document.body.innerHTML = '';
  });

  async function mount(props = {}) {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => root.render(
      <MemoryRouter>
        <PaginaEncomenda order={encomenda} canal="Compra Online" onVoltar={() => {}} onEstado={vi.fn()} onEntrega={vi.fn()} onMudou={vi.fn()} podeKanGestAbrir {...props} />
      </MemoryRouter>,
    ));
    // os dados chegam (promessas resolvidas) e o KanGest diz que a loja não o tem
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }

  it('mostra a encomenda, quem trata e o próximo passo certo (o Bié sem KanGest)', async () => {
    await mount();
    const t = host.textContent;
    expect(t).toContain('ENC-67P6I6QJ3');
    expect(t).toContain('Francisco Segunda');
    expect(t).toContain('111 Dicas para Criar Filhos que Seguem a Deus');
    expect(t).toContain('Próximo passo: A Livraria Adventista — Bié ainda não tem KanGest');
    expect(t).toContain('Automática (pela loja e pela função)');
    expect(t).toContain('Ninguém');
  });

  it('avisa o cliente pelo WhatsApp com a mensagem do passo, e deixa escrito quem avisou', async () => {
    await mount({ order: { ...encomenda, customer_email: '', shipping_method: 'pickup', pickup_store: 'Loja do Huambo', delivery_status: 'shipped' } });
    const cartao = host.querySelector('[data-avisar-cliente]');
    expect(cartao.textContent).toContain('Avisar o cliente: pronta a levantar');
    expect(cartao.textContent).toContain('Não deu email');
    const ligacao = cartao.querySelector('a');
    expect(ligacao.href).toContain('https://wa.me/244929329830?text=');
    expect(decodeURIComponent(ligacao.href)).toContain('Já a pode levantar em: Loja do Huambo');
    ligacao.addEventListener('click', (e) => e.preventDefault());
    await act(async () => { ligacao.click(); });
    expect(api.anotarEncomenda).toHaveBeenCalledWith('o1', 'Aviso ao cliente pelo WhatsApp: Pronta a levantar.');
  });

  it('o histórico com o motivo, e quem foi avisado e não viu', async () => {
    await mount();
    expect(host.textContent).toContain('Motivo: O Bié ainda não tem KanGest');
    expect(host.textContent).toContain('Avisados e ainda sem ver: Gina Gestora.');
  });

  it('os pedidos de ajuda da encomenda abrem no atendimento', async () => {
    await mount();
    const a = [...host.querySelectorAll('a')].find((x) => x.textContent === 'Abrir');
    expect(a.getAttribute('href')).toBe('/admin?tab=support&pedido=p1');
    expect(host.textContent).toContain('#12 · Onde está a encomenda?');
  });

  it('o estado actual vê-se escolhido, sem ficar esbatido (não está desactivado)', async () => {
    await mount();
    const actual = host.querySelector('[aria-label="Estado da encomenda"] button[aria-pressed="true"]');
    expect(actual.textContent).toContain('Pendente');
    expect(actual.disabled).toBe(false);
  });

  it('assumir chama o order_acknowledge', async () => {
    await mount();
    const b = [...host.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Assumir');
    await act(async () => { b.click(); });
    expect(acknowledgeOrder).toHaveBeenCalledWith('o1');
  });

  it('«Mudar» a loja abre o diálogo com o motivo', async () => {
    await mount();
    const mudar = [...host.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Mudar');
    await act(async () => { mudar.click(); });
    expect(document.body.textContent).toContain('Passar para outra loja');
    expect(document.body.querySelector('#passar-motivo')).not.toBeNull();
  });
});
