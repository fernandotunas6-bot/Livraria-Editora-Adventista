// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useRef, useState } from 'react';
import { ChevronDown, FileDown, Loader2, Mail, MessageCircle, ReceiptText } from '@/icones';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { guardaFicheiros, guardarFicheiro } from '@/lib/enviarFicheiro';
import { emailDaLojaPronto, fetchMessagingStatus, isWhatsAppApiActive } from '@/lib/messaging';
import { receiptBrand, receiptFromOrder, receiptTitle } from '@/lib/receipt';
import { avisoDoEnvio, enviarReciboDaEncomenda, reciboDaEncomenda } from '@/lib/reciboPdf';

/**
 * «Recibo» de uma encomenda: por WhatsApp, por email ou guardado, sempre em PDF. Serve o cliente (Minhas encomendas) e a
 * equipa (a página da encomenda); à equipa diz para quem segue. O documento e os canais da loja preparam-se ao abrir o menu:
 * depois de escolher, o telemóvel só deixa abrir a folha de partilha se não se demorar.
 * `completar(order)`: vai buscar o que a lista não traz (a assinatura), só para o painel.
 */
export default function MenuDoRecibo({ order, settings, equipa = false, completar, className, iconClassName = 'h-4 w-4', variant = 'outline' }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const preparado = useRef(null);
  const recibo = receiptFromOrder(order);
  const nota = receiptTitle(recibo) !== 'Recibo';

  const preparar = () => {
    const encomenda = Promise.resolve(completar ? completar(order) : order).then(receiptFromOrder);
    const ficheiro = encomenda.then((e) => reciboDaEncomenda(e, receiptBrand(settings || {})));
    ficheiro.catch(() => {}); // quem o usar trata do erro
    preparado.current = { ficheiro, canais: fetchMessagingStatus().catch(() => null) };
  };
  const fazer = async (accao) => {
    if (!preparado.current) preparar();
    const { ficheiro, canais } = preparado.current;
    setBusy(true);
    try {
      if (accao === 'guardar') {
        const estado = await guardarFicheiro(await ficheiro);
        if (estado === 'guardado') toast({ title: `${nota ? 'Nota de encomenda guardada' : 'Recibo guardado'} em PDF`, description: 'Está nas transferências.' });
        return;
      }
      const status = await canais;
      const estado = await enviarReciboDaEncomenda(recibo, { por: accao, ficheiro, pelaLoja: accao === 'email' ? emailDaLojaPronto(status) : isWhatsAppApiActive(status) });
      const aviso = avisoDoEnvio(estado, accao);
      if (aviso) toast(aviso);
    } catch (err) {
      console.error('Recibo em PDF:', err);
      toast({ variant: 'destructive', title: 'Não foi possível criar o documento', description: 'Tente outra vez.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu onOpenChange={(aberto) => { if (aberto) preparar(); }}>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant={variant} className={className} disabled={busy} data-recibo={order.order_number || order.id}>
          {busy ? <Loader2 className={`${iconClassName} animate-spin`} aria-hidden="true" /> : <ReceiptText className={iconClassName} aria-hidden="true" />}
          {nota ? 'Nota de encomenda' : 'Recibo'}<ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={equipa ? 'end' : 'start'} className="w-64">
        <DropdownMenuItem onSelect={() => fazer('whatsapp')} className="min-h-11 gap-2">
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block">Enviar por WhatsApp</span>{equipa && order.phone && <span className="block truncate text-xs text-muted-foreground">{order.phone}</span>}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => fazer('email')} className="min-h-11 gap-2">
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0"><span className="block">Enviar por email</span>{order.customer_email && <span className="block truncate text-xs text-muted-foreground">{order.customer_email}</span>}</span>
        </DropdownMenuItem>
        {guardaFicheiros() && (
          <DropdownMenuItem onSelect={() => fazer('guardar')} className="min-h-11 gap-2">
            <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />Guardar em PDF
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
