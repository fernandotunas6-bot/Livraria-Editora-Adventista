// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import { m as motion } from 'framer-motion';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { pageTitle } from '@/lib/brand';

import { FAQ_SECTIONS } from '@/lib/faqData';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { useContextoDaLoja } from '@/hooks/useContextoDaLoja';
import { preencherTexto } from '@/lib/informacaoDaLoja';
import { shippingRules } from '@/lib/shipping';
import { formatCurrency } from '@/api/EcommerceApi';
import PageBannerSlider from '@/components/PageBannerSlider';

const FAQPage = () => {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const { settings } = useSiteSettings();
  // As respostas vêm da configuração (lib/informacaoDaLoja.js): o envio grátis, os prazos, as cidades com loja, os
  // métodos de pagamento ligados e o prazo das devoluções. Com as mesmas regras do checkout: 0 é um valor válido.
  const ctx = useContextoDaLoja();
  const freeThreshold = formatCurrency(shippingRules(settings).freeThresholdCents);
  const faqs = FAQ_SECTIONS.map((section) => ({
    ...section,
    questions: section.questions.map((q) => ({ ...q, answer: preencherTexto(q.answer.replaceAll('{free_threshold}', freeThreshold), ctx) })),
  }));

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
        <div className="container-custom">
          <div className="space-y-8">
            {faqs.map((section, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
                <h2 className="text-xl font-semibold md:text-2xl">{section.category}</h2>
                <Accordion type="single" collapsible className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-6">
                  {section.questions.map((faq, j) => (
                    <AccordionItem key={j} value={`${i}-${j}`} className="border-b-0">
                      <AccordionTrigger className="text-left font-medium">{faq.question}</AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">{faq.answer}</AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </motion.div>
            ))}
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default FAQPage;
