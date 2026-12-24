// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from '@/icones';
import { getPaymentMethods } from '@/api/PlatformApi';
import { useAuth } from '@/hooks/useAuth';
import { customerOrderStage } from '@/lib/customerOrders';
import { isPaidUpfront } from '@/lib/paymentMethods';
import { cn } from '@/lib/utils';

const QUANTAS = 4;

/**
 * As últimas encomendas da conta, no rastreio: quem tem sessão carrega na encomenda em vez de procurar o número. Só o
 * número vai para a pesquisa; o email é o da sessão. Sem encomendas, não ocupa nada.
 */
export default function AsMinhasEncomendas({ actual = '', onEscolher, className }) {
  const { user, isAuthed, fetchUserOrders } = useAuth();
  const email = isAuthed ? user?.email : '';
  const [encomendas, setEncomendas] = useState([]);
  // os métodos que se pagam antes do envio: sem eles, «Falta pagar» aparecia como «Registada», ao contrário do Perfil
  const [antes, setAntes] = useState(() => new Set());
  useEffect(() => {
    if (!email || !fetchUserOrders) { setEncomendas([]); return undefined; }
    let vivo = true;
    fetchUserOrders(email).then((l) => { if (vivo) setEncomendas(l || []); });
    getPaymentMethods()
      .then((r) => { if (vivo) setAntes(new Set((r.methods || []).filter((m) => isPaidUpfront(m.type)).map((m) => m.code))); })
      .catch(() => {});
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a função é nova a cada desenho da sessão; o que muda é o email
  }, [email]);
  if (!encomendas.length) return null;
  return (
    <section className={cn('rounded-xl border border-border bg-card', className)} aria-labelledby="as-minhas-encomendas">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5">
        <h2 id="as-minhas-encomendas" className="font-sans text-sm font-semibold">As suas encomendas</h2>
        <Link to="/profile?tab=orders" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline">Ver todas <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
      </div>
      <ul className="mt-1.5 divide-y divide-border">
        {encomendas.slice(0, QUANTAS).map((o) => {
          const stage = customerOrderStage(o, { upfront: antes.has(o.payment_method_code) });
          return (
            <li key={o.id || o.order_number}>
              <button
                type="button"
                onClick={() => onEscolher(o.order_number)}
                aria-current={o.order_number === actual ? 'true' : undefined}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted aria-[current=true]:bg-primary/5"
              >
                <span className="min-w-0">
                  <span className="block truncate font-mono text-sm font-semibold">{o.order_number}</span>
                  {o.created && <span className="block text-xs text-muted-foreground">{new Date(o.created).toLocaleDateString('pt-AO', { day: 'numeric', month: 'long' })}</span>}
                </span>
                <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', stage.className)}>{stage.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
