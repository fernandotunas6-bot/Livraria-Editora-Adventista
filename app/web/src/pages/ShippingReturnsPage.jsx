// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Package, RotateCcw, Truck, Wallet } from '@/icones';
import LegalDocument from '@/components/LegalDocument.jsx';
import { useContextoDaLoja } from '@/hooks/useContextoDaLoja';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { SALES_POLICY_UPDATED, resumoDasPoliticas, salesPolicySections } from '@/lib/politicasDeVenda';

const ICONES = { portes: Truck, prazo: Package, pagar: Wallet, devolver: RotateCcw };

/**
 * O essencial das políticas numa faixa só, com divisórias finas em vez de quatro cartões: dois a dois no telemóvel,
 * em linha no computador.
 */
function Resumo({ itens }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card lg:grid-cols-4">
      {itens.map(({ id, titulo, valor, nota }, i) => {
        const Icone = ICONES[id];
        return (
          <div
            key={id}
            className={`p-4 sm:p-5 ${i % 2 ? 'border-l border-border' : ''} ${i >= 2 ? 'border-t border-border lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''}`}
          >
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Icone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {titulo}
            </dt>
            <dd className="mt-1.5">
              <span className="block text-base font-semibold leading-snug text-foreground first-letter:uppercase sm:text-lg">{valor}</span>
              <span className="mt-0.5 block text-xs leading-snug text-muted-foreground sm:text-sm/5">{nota}</span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Políticas de venda (/shipping-returns): o texto vem de lib/politicasDeVenda.js. */
export default function ShippingReturnsPage() {
  const { settings } = useSiteSettings();
  const ctx = useContextoDaLoja();
  const itens = useMemo(() => resumoDasPoliticas(settings, ctx), [settings, ctx]);
  const sections = useMemo(() => salesPolicySections(settings, ctx), [settings, ctx]);

  return (
    <LegalDocument
      title="Políticas de venda"
      subtitle="Entrega, preços, pagamento, cancelamentos e devoluções"
      description="Custos e prazos de entrega em Angola, formas de pagamento, como cancelar uma encomenda e como devolver um livro."
      updated={SALES_POLICY_UPDATED}
      sections={sections}
      topo={<Resumo itens={itens} />}
    >
      <p className="border-t border-border pt-5 text-sm text-muted-foreground">
        Estas políticas resumem os{' '}
        <Link to="/termos" className="font-medium text-primary underline underline-offset-2">termos e condições</Link>,
        {' '}que são a versão completa. Última actualização: {SALES_POLICY_UPDATED}.
      </p>
    </LegalDocument>
  );
}
