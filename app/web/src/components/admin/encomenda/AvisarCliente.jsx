// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Check, ChevronDown, Copy, MessageCircle } from '@/icones';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { avisoDaEncomenda, jaAvisado, notaDoAviso } from '@/lib/avisarCliente';
import { anotarEncomenda } from '@/lib/encomendaPagina';
import { whatsappLink } from '@/lib/stores';

const quando = (at) => new Date(at).toLocaleString('pt-AO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/**
 * «Avisar o cliente»: a mensagem do ponto em que a encomenda está, pronta a enviar no WhatsApp de quem trata dela. Fica no
 * histórico quem abriu o aviso, para dois colegas não avisarem o mesmo cliente (`linhas`: o histórico já lido pela página;
 * null enquanto não chega).
 */
export default function AvisarCliente({ order: o, linhas, upfront = false, assinatura, podeAnotar = false, onAvisado }) {
  const { toast } = useToast();
  if (!o.phone) return null;
  const { titulo, texto } = avisoDaEncomenda(o, { upfront, assinatura });
  const antes = jaAvisado(linhas, titulo);

  const registar = () => {
    if (!podeAnotar) return;
    // A nota não pode travar a mensagem: o WhatsApp já abriu.
    anotarEncomenda(o.id, notaDoAviso(titulo)).then(() => onAvisado?.()).catch(() => {});
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: 'Mensagem copiada' });
      registar();
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível copiar', description: 'Abra «Ver a mensagem» e copie o texto.' });
    }
  };

  return (
    <section aria-labelledby="avisar-titulo" data-avisar-cliente className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 id="avisar-titulo" className="text-sm font-semibold">Avisar o cliente: {titulo.toLowerCase()}</h2>
          <p className="text-sm text-muted-foreground">
            {antes
              ? <span className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />Aviso aberto por {antes.quem || 'alguém da equipa'}, {quando(antes.at)}</span>
              : o.customer_email ? 'Abre o WhatsApp com a mensagem já escrita.' : 'Não deu email: só fica a saber se lhe disser.'}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button asChild size="sm" variant={antes ? 'outline' : 'default'} className="h-10 flex-1 sm:h-9 sm:flex-none">
            <a href={whatsappLink(o.phone, texto)} target="_blank" rel="noopener noreferrer" onClick={registar}>
              <MessageCircle className="h-4 w-4" aria-hidden="true" /> {antes ? 'Enviar outra vez' : 'Enviar pelo WhatsApp'}
            </a>
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-10 sm:h-9" onClick={copiar}>
            <Copy className="h-4 w-4" aria-hidden="true" /> Copiar
          </Button>
        </div>
      </div>
      <details className="group mt-2">
        <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary [&::-webkit-details-marker]:hidden">
          Ver a mensagem <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <p className="mt-1 whitespace-pre-line rounded-lg bg-muted/50 px-3 py-2 text-sm">{texto}</p>
      </details>
    </section>
  );
}
