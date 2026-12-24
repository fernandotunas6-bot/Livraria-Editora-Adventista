// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getPaymentsReport: vi.fn() }));
vi.mock('@/api/PlatformApi', () => api);
vi.mock('@/lib/supabaseClient', () => ({
  supabase: { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }) },
}));
vi.mock('@/hooks/useSignal', () => ({ useSignal: () => {} }));
vi.mock('@/hooks/useAutoRefresh', () => ({ useAutoRefresh: () => {} }));
vi.mock('@/components/admin/OrderPaymentsPanel', () => ({ default: () => null }));
import PaymentsReportTab from './PaymentsReportTab';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const pagamento = (n, extra) => ({
  payment_id: `p${n}`, order_id: `o${n}`, order_number: `LEA-${n}`, customer_name: 'Ana', amount: 3500, reference: '', source: 'customer',
  collected_by: '', method_name: 'Transferência Bancária', created: '2026-12-24T10:00:00Z', ...extra,
});
let raiz; let caixa;

describe('pagamentos e caixa', () => {
  beforeEach(() => {
    api.getPaymentsReport.mockResolvedValue({
      to_confirm: {
        count: 3, amount: 10500, cash: 1,
        items: [pagamento(1, { proof: 'enviado' }), pagamento(2, { proof: 'falta' }), pagamento(3, { proof: '', source: 'staff', collected_by: 'Rui', method_name: 'Dinheiro' })],
      },
    });
    caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa);
  });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

  it('a fila «Por verificar» diz quem já enviou o comprovativo da transferência', async () => {
    await act(async () => { raiz.render(<PaymentsReportTab canConfirm />); });
    const linha = (n) => [...caixa.querySelectorAll('li')].find((l) => l.textContent.includes(`LEA-${n} `)).textContent;
    expect(linha(1)).toContain('Com comprovativo');
    expect(linha(2)).toContain('Sem comprovativo');
    expect(linha(3)).not.toMatch(/comprovativo/i);
  });
});
