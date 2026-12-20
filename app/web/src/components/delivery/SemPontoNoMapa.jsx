import React from 'react';
import { MapPin, MessageCircle, Navigation } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addressNavigationLinks, pedidoDoPontoLink } from '@/lib/deliveryTracking';

/**
 * Quem entrega, quando o cliente não marcou o ponto da entrega no mapa (2/12):
 * - **navegar até à morada**, aproximado (o Google Maps e o Waze procuram a morada escrita);
 * - **pedir o ponto ao cliente** pelo WhatsApp: a mensagem leva a ligação para «Seguir encomenda», onde ele o marca no
 *   mapa. O colportor que tem a entrega é avisado logo («O cliente afinou o ponto de entrega»), e o mapa aparece aqui.
 */
export default function SemPontoNoMapa({ address, phone, orderNumber }) {
  const links = addressNavigationLinks(address);
  const pedir = pedidoDoPontoLink(phone, orderNumber);
  if (!links && !pedir) return null;
  return (
    <div className="space-y-2" data-sem-ponto>
      <div className="flex flex-wrap gap-2">
        {pedir && (
          <Button asChild size="sm">
            <a href={pedir} target="_blank" rel="noreferrer">
              <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />Pedir o ponto ao cliente
            </a>
          </Button>
        )}
        {links && (
          <>
            <Button asChild size="sm" variant="outline">
              <a href={links.google} target="_blank" rel="noreferrer">
                <MapPin className="mr-1.5 h-4 w-4" aria-hidden="true" />Navegar até à morada
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={links.waze} target="_blank" rel="noreferrer">
                <Navigation className="mr-1.5 h-4 w-4" aria-hidden="true" />Waze
              </a>
            </Button>
          </>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">
        {pedir ? 'O cliente recebe no WhatsApp a ligação para marcar a porta no mapa; quando a marcar, o mapa aparece aqui. ' : ''}
        {links ? 'A navegação pela morada é aproximada: pode chegar só à rua ou ao bairro.' : ''}
      </p>
    </div>
  );
}
