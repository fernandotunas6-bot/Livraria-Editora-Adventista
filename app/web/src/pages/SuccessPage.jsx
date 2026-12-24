// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useSearchParams } from 'react-router-dom';
import { m as motion } from 'framer-motion';
import { CheckCircle, ArrowRight, Package, PackageSearch, User, MessageCircle, Download, Loader2, Mail, Receipt } from '@/icones';
import { Button } from '@/components/ui/button';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { pageTitle } from '@/lib/brand';
import { useAuth } from '@/hooks/useAuth';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { useIntegrations } from '@/hooks/useIntegrations';
import { useToast } from '@/hooks/use-toast';
import { guardaFicheiros, guardarFicheiro } from '@/lib/enviarFicheiro';
import { emailDaLojaPronto, fetchMessagingStatus, isWhatsAppApiActive } from '@/lib/messaging';
import { loadLastOrder, receiptBrand, receiptTitle, saveLastOrder } from '@/lib/receipt';
import { avisoDoEnvio, enviarReciboDaEncomenda, reciboDaEncomenda } from '@/lib/reciboPdf';
import { showLocalNotification, subscribeToPush, isPushSupported, pushDisponivel } from '@/lib/pushNotifications';
import { isPaidUpfront } from '@/lib/paymentMethods';
import { BotoesDasRedes } from '@/components/casa/PartilharRedes';
import PayLaterBox from '@/components/PayLaterBox';
import { kwanza } from '@/lib/money';
import { proximosPassos } from '@/lib/proximosPassos';

const SuccessPage = () => {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [receiptChoice, setReceiptChoice] = useState(null);
  const [aEnviar, setAEnviar] = useState('');
  const [params] = useSearchParams();
  const { isAuthed, ready } = useAuth();
  const { openAuth } = useAuthDialog();
  const { settings } = useSiteSettings();
  const { integrations } = useIntegrations();
  const { toast } = useToast();
  const waApiActive = !!(integrations?.whatsapp_business?.enabled && integrations?.whatsapp_business?.config?.configured);

  const orderId = params.get('orderId');
  const orderNumber = params.get('orderNumber');
  const total = params.get('total');
  const orderType = params.get('type') || 'purchase';

  const [orderData, setOrderData] = useState(null);

  const isWhatsApp = orderType === 'whatsapp';
  const hasOrder = !!(orderId || orderNumber);

  useEffect(() => {
    const saved = loadLastOrder();
    if (saved && (!orderId || saved.orderId === orderId)) {
      setOrderData(saved);
    } else if (orderId || orderNumber) {
      setOrderData({
        orderId,
        orderNumber,
        total: total ? Number(total) : 0,
        orderType,
      });
    }
  }, [orderId, orderNumber, total, orderType]);

  // Paga antes do envio (transferência, Multicaixa) e ainda por pagar: a encomenda está
  // registada, não "confirmada" — dizê-lo antes do pagamento era prometer o que não está feito.
  const awaitsPayment = !isWhatsApp && isPaidUpfront(orderData?.paymentType);
  // O aviso no telemóvel sai uma vez por encomenda, e só depois de se saber se falta pagar. Antes
  // saía no primeiro desenho (sem os dados, "confirmada 🎉" mesmo numa transferência por pagar),
  // outra vez quando os dados chegavam e a cada recarga da página.
  const notifiedRef = useRef(false);
  const pushTriedRef = useRef(false);
  // null: ainda não se sabe; false: não houve aviso local (sem permissão) e vale a pena o push.
  const [localShown, setLocalShown] = useState(null);
  useEffect(() => {
    if (!hasOrder || isWhatsApp || !orderData) return;
    const key = `livraria-order-notified:${orderId || orderNumber}`;
    if (!notifiedRef.current) {
      notifiedRef.current = true;
      let already = false;
      try {
        already = sessionStorage.getItem(key) === '1';
        sessionStorage.setItem(key, '1');
      } catch {
        // sem sessionStorage: avisa nesta visita, como antes
      }
      if (already) { setLocalShown(true); return; }
      const known = !!orderData.paymentType;
      showLocalNotification({
        title: awaitsPayment ? 'Encomenda registada — falta o pagamento' : known ? 'Encomenda confirmada!' : 'Encomenda registada',
        body: orderNumber ? `Pedido ${orderNumber} registado com sucesso.` : 'A sua compra foi registada.',
        url: '/profile',
      }).then((shown) => setLocalShown(!!shown)).catch(() => setLocalShown(false));
    }
  }, [hasOrder, isWhatsApp, orderData, orderId, orderNumber, awaitsPayment]);

  // Sem notificações locais, oferece-se o push uma vez, quando as definições chegam.
  useEffect(() => {
    if (!hasOrder || isWhatsApp || localShown !== false || pushTriedRef.current) return;
    if (!pushDisponivel(settings) || !isPushSupported()) return;
    pushTriedRef.current = true;
    subscribeToPush(settings.vapid_public_key).catch(() => {});
  }, [hasOrder, isWhatsApp, localShown, settings]);

  // Transferência e Multicaixa: paga-se agora, depois de encomendar. Até lá a compra não está
  // "confirmada": está registada e com o stock reservado.
  const payLater = !isWhatsApp && isPaidUpfront(orderData?.paymentType);
  // Aberta sem encomenda (link guardado, botão "voltar"), a página dizia "Compra Confirmada! Obrigado
  // pela sua compra" a quem não tinha comprado nada.
  const title = !hasOrder ? 'Nenhuma encomenda para mostrar'
    : isWhatsApp ? 'Pedido WhatsApp Registado!' : payLater ? 'Encomenda Registada!' : 'Compra Confirmada!';
  const subtitle = !hasOrder
    ? 'Esta página aparece depois de uma compra. Se já comprou, encontre a encomenda em Rastrear encomenda, com o número e o email ou telefone da compra.'
    : payLater
    ? 'Os livros estão reservados para si. Falta o pagamento: veja abaixo como pagar e envie-nos o comprovativo.'
    : isWhatsApp
    ? (waApiActive
      ? 'O seu pedido foi registado e a confirmação foi enviada automaticamente para o seu WhatsApp.'
      : 'O seu pedido foi registado no sistema. Continue a conversa no WhatsApp para confirmar pagamento e entrega.')
    : (waApiActive
      ? 'Obrigado pela sua compra. Receberá confirmação no WhatsApp e por email (se configurado).'
      : 'Obrigado pela sua compra. A nossa equipa irá processar o pedido em breve.');

  // O documento e os canais da loja preparam-se já: depois do toque, o telemóvel só abre a folha de partilha se não se demorar.
  const preparado = useMemo(() => {
    if (!orderData) return null;
    const ficheiro = reciboDaEncomenda(orderData, receiptBrand(settings));
    ficheiro.catch(() => {}); // quem o usar trata do erro
    return { ficheiro, canais: fetchMessagingStatus().catch(() => null) };
  }, [orderData, settings]);
  const documento = receiptTitle(orderData) === 'Recibo' ? 'recibo' : 'nota de encomenda';

  const receberRecibo = async (por) => {
    if (!preparado || aEnviar) return;
    setAEnviar(por);
    try {
      let estado;
      if (por === 'guardar') estado = await guardarFicheiro(await preparado.ficheiro);
      else {
        const status = await preparado.canais;
        estado = await enviarReciboDaEncomenda(orderData, { por, ficheiro: preparado.ficheiro, pelaLoja: por === 'email' ? emailDaLojaPronto(status) : isWhatsAppApiActive(status) });
        const aviso = avisoDoEnvio(estado, por);
        if (aviso) toast(aviso);
      }
      if (estado !== 'cancelado') setReceiptChoice(por);
    } catch (err) {
      console.error('Recibo em PDF:', err);
      toast({ variant: 'destructive', title: 'Não foi possível criar o documento', description: 'Tente outra vez.' });
    } finally {
      setAEnviar('');
    }
  };

  const nextSteps = proximosPassos({ isWhatsApp, payLater, envio: orderData?.shippingMethod, loja: orderData?.pickupStore });

  return (
    <>
      <Helmet>
        <title>{pageTitle(!hasOrder ? 'Encomenda' : isWhatsApp ? 'Pedido WhatsApp' : 'Compra Confirmada')}</title>
        <meta name="description" content={subtitle} />
      </Helmet>

      <Header pinned onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <main className="section-spacing bg-background min-h-[60vh] flex items-center">
        <div className="container-custom">
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="max-w-2xl mx-auto text-center">
            <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full sm:h-20 sm:w-20 ${isWhatsApp ? 'bg-green-500/10' : 'bg-marca/10'}`}>
              {!hasOrder ? (
                <Package className="h-10 w-10 text-primary" aria-hidden="true" />
              ) : isWhatsApp ? (
                <MessageCircle className="h-10 w-10 text-green-600" />
              ) : (
                <CheckCircle className="h-10 w-10 text-primary" />
              )}
            </div>

            {hasOrder && (
              <span className={`inline-block text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full mb-4 ${isWhatsApp ? 'bg-green-500/10 text-green-700' : 'bg-marca/10 text-primary'}`}>
                {isWhatsApp ? 'Encomenda via WhatsApp' : 'Compra Online'}
              </span>
            )}

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-4 text-balance">{title}</h1>
            <p className="text-muted-foreground text-lg mb-8">{subtitle}</p>

            {hasOrder && (
              <div className="bg-card border border-border rounded-xl p-6 mb-6 text-left space-y-3">
                <h2 className="font-semibold text-lg flex items-center gap-2">
                  <Package className="h-5 w-5 text-primary" />
                  {isWhatsApp ? 'Detalhes do Pedido' : 'Detalhes da Compra'}
                </h2>
                {orderNumber && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Número</span>
                    <code className="font-mono font-semibold text-primary">{orderNumber}</code>
                  </div>
                )}
                {total && (
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">Total</span>
                    <span className="font-bold">{kwanza(total)}</span>
                  </div>
                )}
                {orderData?.shippingMethod && (
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="shrink-0 text-muted-foreground">{orderData.shippingMethod === 'pickup' ? 'Levantar em' : 'Entrega'}</span>
                    <span className="text-right">{orderData.shippingMethod === 'pickup' ? orderData.pickupStore || 'Loja' : orderData.shippingMethod === 'digital' ? 'Na sua biblioteca' : orderData.address || orderData.shippingLabel}</span>
                  </div>
                )}
                {orderData?.paymentMethod && (
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="shrink-0 text-muted-foreground">Pagamento</span>
                    <span className="text-right">{orderData.paymentMethod}</span>
                  </div>
                )}
              </div>
            )}

            {hasOrder && payLater && (
              <div className="mb-6">
                <PayLaterBox
                  orderNumber={orderNumber || orderData.orderNumber}
                  email={orderData.email || ''}
                  phone={orderData.phone || ''}
                  total={orderData.total || total}
                  methodName={orderData.paymentMethod || ''}
                  methodType={orderData.paymentType}
                  accountInfo={orderData.paymentAccountInfo || ''}
                  instructions={orderData.paymentInstructions || ''}
                  paymentLink={orderData.paymentLink || ''}
                  referenceAlreadySent={!!orderData.paymentReference}
                  automatic={!!orderData.paymentAutomatic}
                  proofAt={orderData.comprovativoEm || ''}
                  // Recarregar a página não volta a pedir o que já enviou.
                  onEnviado={(tipo) => { if (tipo === 'comprovativo') saveLastOrder({ ...orderData, comprovativoEm: new Date().toISOString() }); }}
                />
              </div>
            )}

            {hasOrder && !payLater && /^https:\/\//.test(orderData?.paymentLink || '') && (
              <div className="bg-card border border-marca/40 rounded-xl p-6 mb-6 text-left space-y-3">
                <h2 className="font-semibold text-lg">Pagamento</h2>
                <p className="text-sm text-muted-foreground">
                  {orderData.paymentReference
                    ? `Indicou a referência ${orderData.paymentReference}. Se ainda não concluiu o pagamento, use o botão abaixo.`
                    : 'Conclua o pagamento pelo link abaixo. A encomenda é confirmada quando o pagamento for verificado.'}
                </p>
                <Button asChild size="lg" className="btn-primary w-full sm:w-auto">
                  <a href={orderData.paymentLink} target="_blank" rel="noopener noreferrer">
                    Pagar agora{orderData.paymentMethod ? ` com ${orderData.paymentMethod}` : ''}
                  </a>
                </Button>
              </div>
            )}

            {/* aberta noutro separador, a página só tem o número: o documento sairia sem os produtos */}
            {hasOrder && orderData?.items?.length > 0 && (
              <div className="bg-card border border-border rounded-xl p-6 mb-8 text-left">
                <h2 className="font-semibold text-lg flex items-center gap-2 mb-2">
                  <Receipt className="h-5 w-5 text-primary" /> {documento === 'recibo' ? 'O seu recibo em PDF' : 'A sua nota de encomenda em PDF'}
                </h2>
                <p className="text-sm text-muted-foreground mb-4">
                  {documento === 'recibo' ? `Guarde o comprovativo da sua ${isWhatsApp ? 'encomenda' : 'compra'}.` : 'O recibo fica disponível em Minhas encomendas quando o pagamento for confirmado.'}
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    { id: 'whatsapp', icone: MessageCircle, rotulo: 'WhatsApp' },
                    { id: 'email', icone: Mail, rotulo: 'Email' },
                    ...(guardaFicheiros() ? [{ id: 'guardar', icone: Download, rotulo: 'Guardar em PDF' }] : []),
                  ].map(({ id, icone: Icone, rotulo }) => (
                    <Button key={id} variant="outline" className="h-12 justify-center gap-2" disabled={!!aEnviar} onClick={() => receberRecibo(id)} data-recibo-por={id}>
                      {aEnviar === id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : receiptChoice === id ? <CheckCircle className="h-4 w-4 text-green-600" aria-hidden="true" /> : <Icone className="h-4 w-4" aria-hidden="true" />}
                      {rotulo}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {/* O melhor momento para sugerir conta: a pessoa acabou de comprar e quer saber da
                encomenda. As encomendas ficam ligadas ao email, por isso a conta criada com o
                email da compra mostra-a logo no perfil. Numa compra sem email não se promete isso:
                diz-se como a encontrar depois. */}
            {ready && !isAuthed && hasOrder && !isWhatsApp && !orderData?.email && orderData?.phone && (
              <p className="bg-primary/5 border border-primary/30 rounded-xl p-5 mb-6 text-left text-sm">
                Guarde o número <code className="font-mono font-semibold text-primary">{orderNumber || orderData.orderNumber}</code>: com
                ele e o telefone da compra acompanha a encomenda em <Link to="/track" className="font-medium text-primary hover:underline">Rastrear encomenda</Link>.
              </p>
            )}
            {ready && !isAuthed && hasOrder && !isWhatsApp && (orderData?.email || !orderData?.phone) && (
              <div className="bg-primary/5 border border-primary/30 rounded-xl p-6 mb-6 text-left flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex-1">
                  <h2 className="text-lg font-semibold mb-1">Acompanhe esta encomenda na sua conta</h2>
                  <p className="text-sm text-muted-foreground">
                    Crie conta com {orderData?.email ? <strong>{orderData.email}</strong> : 'o email da compra'} e veja o estado da entrega
                    sempre que quiser. Demora segundos.
                  </p>
                </div>
                <Button
                  type="button"
                  className="btn-primary shrink-0"
                  onClick={() => openAuth({ reason: 'order', mode: 'signup', defaultEmail: orderData?.email || '', defaultName: orderData?.customerName || '' })}
                >
                  <User className="h-4 w-4" aria-hidden="true" /> Criar conta
                </Button>
              </div>
            )}

            {!hasOrder && (
              <div className="mb-8">
                <Button asChild size="lg" className="btn-primary">
                  <Link to="/track">Rastrear encomenda</Link>
                </Button>
              </div>
            )}

            {hasOrder && (
            <div className="bg-card border border-border rounded-xl p-8 mb-8 text-left">
              <h2 className="text-xl font-semibold mb-4">Próximos passos</h2>
              <div className="space-y-4">
                {nextSteps.map(({ step, title: stepTitle, desc }) => (
                  <div key={step} className="flex gap-4">
                    <div className="shrink-0 w-8 h-8 rounded-full bg-marca/10 flex items-center justify-center text-primary font-semibold text-sm">{step}</div>
                    <div>
                      <h3 className="text-base font-semibold mb-1">{stepTitle}</h3>
                      <p className="text-sm text-muted-foreground">{desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            )}

            {hasOrder && (
              <div className="mb-8 flex flex-col gap-4 rounded-xl border border-border bg-card p-6 text-left sm:flex-row sm:items-center">
                <div className="flex-1">
                  <h2 className="text-lg font-semibold">Partilhe a livraria</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">Há sempre alguém à procura de um bom livro. E para a próxima, <Link to="/cliente-da-casa" className="font-medium text-primary hover:underline">podemos lembrá-lo de repor o que lê sempre</Link>.</p>
                </div>
                <BotoesDasRedes size="default" className="shrink-0" texto="Compro os meus livros na Livraria Adventista." url={`${window.location.origin}/shop`} />
              </div>
            )}

            {/* O botão é o próprio link (`asChild`): um botão dentro de um link não é HTML
                válido e os leitores de ecrã anunciavam duas coisas para um só toque. */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button asChild size="lg" className="btn-primary w-full sm:w-auto">
                <Link to="/shop">
                  Continuar a Comprar
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
              </Button>
              {isAuthed ? (
                <Button asChild size="lg" variant="outline" className="w-full sm:w-auto border-marca text-primary">
                  <Link to="/profile?tab=orders">
                    <User className="h-5 w-5" aria-hidden="true" /> Ver {isWhatsApp ? 'Pedidos' : 'Compras'}
                  </Link>
                </Button>
              ) : hasOrder && (orderNumber || orderData?.orderNumber) ? (
                // Sem conta, acompanhar a encomenda já aberta (número e contacto desta compra),
                // em vez de ter de os copiar para o rastreio.
                <Button asChild size="lg" variant="outline" className="w-full sm:w-auto border-marca text-primary">
                  <Link to="/track" state={{ orderNumber: orderNumber || orderData.orderNumber, email: orderData?.email || '', phone: orderData?.phone || '' }}>
                    <PackageSearch className="h-5 w-5" aria-hidden="true" /> Acompanhar a encomenda
                  </Link>
                </Button>
              ) : (
                <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                  <Link to="/contact">Contactar Apoio</Link>
                </Button>
              )}
            </div>
          </motion.div>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default SuccessPage;
