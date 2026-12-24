// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, MapPin, MessageCircle, Navigation, Phone } from '@/icones';
import { getPhysicalStores } from '@/api/PlatformApi';
import EstadoDaLoja from '@/components/lojas/EstadoDaLoja';
import { displayAngolaPhone, localDigits } from '@/lib/angolaPhone';
import { cidadeDaLoja, directionsUrl, horarioEmLinha, whatsappLink } from '@/lib/stores';
import { Skeleton } from '@/components/ui/skeleton';

const LIGACAO = 'inline-flex min-h-11 items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline sm:min-h-0';

/**
 * As lojas na página do contacto: onde ficam, se estão abertas agora, e o telefone e o WhatsApp de cada uma. Vêm da ficha
 * das lojas (painel → Lojas físicas): a página tinha um horário escrito no código, igual para todas, com o sábado aberto.
 */
export default function LojasParaContacto() {
  const [lojas, setLojas] = useState(null);
  useEffect(() => {
    let vivo = true;
    getPhysicalStores().catch(() => []).then((l) => { if (vivo) setLojas(l || []); });
    return () => { vivo = false; };
  }, []);
  if (lojas?.length === 0) return null;
  return (
    <section aria-labelledby="contacto-lojas">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="contacto-lojas" className="text-2xl font-semibold text-foreground">Fale com uma loja</h2>
        <Link to="/lojas" className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline sm:min-h-0">Mapa e fotografias <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      {lojas === null ? <Skeleton className="h-72 w-full rounded-xl" /> : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {lojas.map((l) => {
            const wa = whatsappLink(l.whatsapp, `Olá! Tenho uma pergunta sobre a ${l.name}.`);
            return (
              <li key={l.id} className="p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="text-base font-semibold">{cidadeDaLoja(l) || l.name}</h3>
                  <EstadoDaLoja horario={l.hours} />
                </div>
                <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{[l.address, l.province].filter(Boolean).join(', ')}</p>
                {l.hours && <p className="mt-0.5 flex items-start gap-1.5 text-sm text-muted-foreground"><Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{horarioEmLinha(l.hours)}</p>}
                <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  {l.phone && <a href={`tel:+244${localDigits(l.phone)}`} className={LIGACAO}><Phone className="h-4 w-4" aria-hidden="true" />{displayAngolaPhone(l.phone)}</a>}
                  {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className={LIGACAO}><MessageCircle className="h-4 w-4" aria-hidden="true" />WhatsApp</a>}
                  <a href={directionsUrl(l)} target="_blank" rel="noopener noreferrer" className={LIGACAO}><Navigation className="h-4 w-4" aria-hidden="true" />Mapa</a>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
