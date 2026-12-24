// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useDeferredValue, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link } from 'react-router-dom';
import { Search } from '@/icones';
import { Input } from '@/components/ui/input';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { pageTitle } from '@/lib/brand';

import EspacoAnuncio from '@/components/anuncios/EspacoAnuncioLazy';
import PrecisaDeAjuda from '@/components/ajuda/PrecisaDeAjuda';
import { FAQ_LINKS, FAQ_SECTIONS } from '@/lib/faqData';
import { matchesTokenizedSearch } from '@/lib/searchUtils';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { useContextoDaLoja } from '@/hooks/useContextoDaLoja';
import { preencherTexto } from '@/lib/informacaoDaLoja';
import { shippingRules } from '@/lib/shipping';
import { formatCurrency } from '@/api/EcommerceApi';
import PageBannerSlider from '@/components/PageBannerSlider';

const FAQPage = () => {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [texto, setTexto] = useState('');
  const termo = useDeferredValue(texto.trim());
  const { settings } = useSiteSettings();
  // As respostas vêm da configuração (lib/informacaoDaLoja.js): o envio grátis, os prazos, as cidades com loja, os
  // métodos de pagamento ligados e o prazo das devoluções. Com as mesmas regras do checkout: 0 é um valor válido.
  const ctx = useContextoDaLoja();
  const freeThreshold = formatCurrency(shippingRules(settings).freeThresholdCents);
  const faqs = FAQ_SECTIONS.map((section) => ({
    ...section,
    questions: section.questions.map((q) => ({ ...q, link: FAQ_LINKS[q.question], answer: preencherTexto(q.answer.replaceAll('{free_threshold}', freeThreshold), ctx) })),
  }));

  const encontradas = faqs
    .map((s) => ({ ...s, questions: s.questions.filter((q) => matchesTokenizedSearch(`${s.category} ${q.question} ${q.answer}`, termo)) }))
    .filter((s) => s.questions.length);

  return (
    <>
      <Helmet>
        <title>{pageTitle('FAQ')}</title>
        <meta name="description" content="Perguntas frequentes sobre encomendas, envios, devoluções e pagamentos." />
      </Helmet>

      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">Perguntas Frequentes</h1>
        <p className="max-w-xl text-base text-white/85">Encontre respostas às dúvidas mais comuns</p>
      </PageBannerSlider>

      <main className="section-spacing bg-background">
        <div className="container-custom grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-12">
          <div className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
            <label className="relative block">
              <span className="sr-only">Procurar nas perguntas</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Entrega, pagamento, devolução…" className="h-11 pl-9" enterKeyHint="search" />
            </label>
            <PrecisaDeAjuda pathname="/faq" className="hidden lg:block" />
            <EspacoAnuncio posicao="coluna" className="hidden lg:block" />
          </div>

          <div className="min-w-0 space-y-8" aria-live="polite">
            {encontradas.map((section) => (
              <section key={section.category} aria-label={section.category}>
                <h2 className="mb-3 text-xl font-semibold md:text-2xl">{section.category}</h2>
                {/* Com uma pesquisa, as respostas abrem-se: é a resposta que se procura, e não a pergunta. */}
                <Accordion key={termo} type="multiple" defaultValue={termo ? section.questions.map((q) => q.question) : []} className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-6">
                  {section.questions.map((faq) => (
                    <AccordionItem key={faq.question} value={faq.question} className="border-b-0">
                      <AccordionTrigger className="text-left font-medium">{faq.question}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {faq.answer}
                        {faq.link && <> <Link to={faq.link.to} className="whitespace-nowrap font-medium text-primary hover:underline">{faq.link.label}</Link></>}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </section>
            ))}
            {encontradas.length === 0 && (
              <p className="rounded-xl border border-border bg-card p-6 text-muted-foreground">
                Nenhuma pergunta fala de «{texto.trim()}». Pergunte-nos por <Link to="/contact" className="font-medium text-primary hover:underline">mensagem</Link>.
              </p>
            )}
            <PrecisaDeAjuda pathname="/faq" className="lg:hidden" />
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default FAQPage;
