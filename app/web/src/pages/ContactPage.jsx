// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import { m as motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Facebook, Mail, Phone, MessageCircle } from '@/icones';
import { messengerDaPagina } from '@/lib/redes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import PageBannerSlider from '@/components/PageBannerSlider';
import LojasParaContacto from '@/components/lojas/LojasParaContacto';
import { FilterChip } from '@/components/ui/filter-chip';
import { pageTitle, BRAND } from '@/lib/brand';
import { APP_API_URL } from '@/lib/supabaseClient';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import TurnstileWidget, { mensagemSemToken, useTurnstileToken } from '@/components/TurnstileWidget';
import { displayAngolaPhone } from '@/lib/angolaPhone';
import { MOTION } from '@/lib/motion';

/**
 * O assunto da mensagem: vai na primeira linha, para a equipa saber de que se trata, e a caixa pede logo o que faz falta
 * para responder à primeira.
 */
const ASSUNTOS = [
  { nome: 'Uma encomenda', pede: 'Escreva o número da encomenda e o que se passa.' },
  { nome: 'Um livro que procuro', pede: 'O título, o autor ou o tema do livro.' },
  { nome: 'Pagamento', pede: 'O número da encomenda, a data e o valor do pagamento.' },
  { nome: 'Devolução', pede: 'O número da encomenda e o motivo da devolução.' },
  { nome: 'Compra para igreja ou escola', pede: 'Os livros, as quantidades e a província.' },
];

const ContactPage = () => {
  // Os contactos vêm de Configurações, como no rodapé. A página mostrava os valores fixos do
  // código — incluindo o telefone provisório — mesmo depois de o painel ter os verdadeiros.
  const { settings } = useSiteSettings();
  const contactEmail = settings.contact_email || '';
  const contactPhone = settings.contact_phone || '';
  const messenger = messengerDaPagina(settings.facebook);
  const whatsappDigits = String(settings.whatsapp || settings.contact_phone || '').replace(/\D/g, '');
  const telHref = contactPhone ? `tel:${contactPhone.replace(/[^\d+]/g, '')}` : '';
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: ''
  });
  const [assunto, setAssunto] = useState(null);
  const [sending, setSending] = useState(false);
  const human = useTurnstileToken();
  const { toast } = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    // sem o token ainda: espera-se por ele (botão trancado) e a mensagem segue sozinha
    const tokenHumano = settings.turnstile_site_key ? (human.token || await human.aguardar()) : '';
    if (settings.turnstile_site_key && !tokenHumano) {
      setSending(false);
      toast({ variant: 'destructive', title: 'Não foi enviada', description: mensagemSemToken(human.ultimoErro()) });
      return;
    }
    try {
      const res = await fetch(`${APP_API_URL}/contact-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, message: assunto ? `Assunto: ${assunto.nome}\n\n${formData.message}` : formData.message, ...(tokenHumano ? { turnstileToken: tokenHumano } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Erro ao enviar mensagem');
      toast({
        title: 'Mensagem enviada',
        description: data.message || 'Entraremos em contacto em breve.',
      });
      setFormData({ name: '', email: '', phone: '', message: '' });
      setAssunto(null);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Erro ao enviar',
        description: err.message || 'Tente novamente mais tarde.',
      });
    } finally {
      setSending(false);
      human.reset();
    }
  };

  const handleChange = (e) => {
    setFormData(prev => ({
      ...prev,
      [e.target.name]: e.target.value
    }));
  };

  return (
    <>
      <Helmet>
        <title>{pageTitle('Contacto')}</title>
        <meta name="description" content={`Entre em contacto com a ${BRAND.name}. Estamos aqui para ajudar.`} />
      </Helmet>

      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">Contacte-nos</h1>
        <p className="max-w-xl text-base text-white/85">Teremos todo o gosto em ouvir de si</p>
      </PageBannerSlider>

      <main className="section-spacing bg-background overflow-x-clip">
        <div className="container-custom">
          {/* No telemóvel, falar já: ligar, WhatsApp e email a um toque, antes do formulário
              (que fica para quem prefere escrever com calma). */}
          {(telHref || whatsappDigits || messenger || contactEmail) && (
            <nav aria-label="Contactar já" className="mb-8 flex gap-2 md:hidden">
              {telHref && (
                <a href={telHref} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card text-sm font-medium text-foreground active:bg-muted">
                  <Phone className="h-5 w-5 text-primary" aria-hidden="true" /> Ligar
                </a>
              )}
              {whatsappDigits && (
                <a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer" className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card text-sm font-medium text-foreground active:bg-muted">
                  <MessageCircle className="h-5 w-5 text-green-600" aria-hidden="true" /> WhatsApp
                </a>
              )}
              {messenger && (
                <a href={messenger} target="_blank" rel="noopener noreferrer" className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card text-sm font-medium text-foreground active:bg-muted">
                  <Facebook className="h-5 w-5 text-primary" aria-hidden="true" /> Messenger
                </a>
              )}
              {contactEmail && (
                <a href={`mailto:${contactEmail}`} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card text-sm font-medium text-foreground active:bg-muted">
                  <Mail className="h-5 w-5 text-primary" aria-hidden="true" /> Email
                </a>
              )}
            </nav>
          )}
          <div className="grid gap-10 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16">
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: MOTION.base, delay: 0.1 }}
            >
              <h2 className="text-2xl font-semibold mb-4 text-foreground">Envie-nos uma mensagem</h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div role="group" aria-label="Assunto" className="flex flex-wrap gap-2">
                  {ASSUNTOS.map((a) => (
                    <FilterChip key={a.nome} active={assunto?.nome === a.nome} onClick={() => setAssunto((x) => (x?.nome === a.nome ? null : a))}>{a.nome}</FilterChip>
                  ))}
                </div>
                {assunto?.nome === 'Uma encomenda' && (
                  <p className="text-sm text-muted-foreground">
                    Só quer saber onde está? <Link to="/track" className="font-medium text-primary hover:underline">Rastreie a encomenda</Link> com o número e o email ou telefone da compra.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="name">Nome</Label>
                  <Input
                    id="name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    className="mt-1.5"
                  />
                </div>

                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    enterKeyHint="next"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    className="mt-1.5"
                  />
                </div>

                <div>
                  <Label htmlFor="phone">Telefone (opcional)</Label>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    enterKeyHint="next"
                    value={formData.phone}
                    onChange={handleChange}
                    className="mt-1.5"
                  />
                </div>

                </div>
                <div>
                  <Label htmlFor="message">Mensagem</Label>
                  <Textarea
                    id="message"
                    name="message"
                    value={formData.message}
                    onChange={handleChange}
                    required
                    rows={6}
                    placeholder={assunto?.pede}
                    className="mt-1.5"
                  />
                </div>

                <TurnstileWidget siteKey={settings.turnstile_site_key} onToken={human.setToken} onErro={human.setErro} resetKey={human.resetKey} action="contacto" />
                <Button type="submit" className="w-full btn-primary" disabled={sending}>
                  {sending ? 'A enviar...' : 'Enviar Mensagem'}
                </Button>
              </form>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: MOTION.base, delay: 0.2 }}
              className="space-y-8"
            >
              <LojasParaContacto />
              {/* No telemóvel estão nos botões do topo. */}
              {(contactEmail || contactPhone || messenger) && (
                <div className="hidden md:block">
                  <h2 className="mb-3 text-lg font-semibold text-foreground">Atendimento geral</h2>
                  <ul className="space-y-2 text-sm">
                    {contactEmail && (
                      <li className="flex items-center gap-2.5">
                        <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <a href={`mailto:${contactEmail}`} className="break-all text-muted-foreground underline-offset-2 hover:text-primary hover:underline">{contactEmail}</a>
                      </li>
                    )}
                    {contactPhone && (
                      <li className="flex items-center gap-2.5">
                        <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <a href={telHref} className="text-muted-foreground tabular-nums underline-offset-2 hover:text-primary hover:underline">{displayAngolaPhone(contactPhone)}</a>
                      </li>
                    )}
                    {messenger && (
                      <li className="flex items-center gap-2.5">
                        <Facebook className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <a href={messenger} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline-offset-2 hover:text-primary hover:underline">Falar no Messenger</a>
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default ContactPage;