// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Copy, Loader2, MessageCircle, ReceiptText } from '@/icones';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ligacaoDoRecibo, textoDoRecibo, whatsapp } from '@/lib/balcaoColportor';
import { avisoDoEnvio, enviarReciboPeloAparelho, reciboDaVenda } from '@/lib/reciboPdf';

/**
 * O recibo de uma venda em mão, para mandar ao cliente: o PDF pela folha do telemóvel (WhatsApp, email…), a conversa aberta
 * no número dele — a folha do telemóvel só mostra os contactos e as conversas que já existem — e a ligação.
 */
export default function EnviarRecibo({ venda, me }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const link = ligacaoDoRecibo(venda.recibo);
  const texto = textoDoRecibo(venda, me);
  const enviar = async () => {
    setBusy(true);
    try {
      const estado = await enviarReciboPeloAparelho(reciboDaVenda(venda, me), { telefone: venda.telefone, assunto: 'O seu recibo da Livraria Adventista', texto });
      const aviso = avisoDoEnvio(estado);
      if (aviso) toast(aviso);
    } catch (err) {
      console.error('Recibo em PDF:', err);
      toast({ title: 'Não foi possível criar o recibo', description: 'Tente outra vez, ou copie a ligação.', variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(link); toast({ title: 'Ligação do recibo copiada.' }); } catch { /* sem área de transferência */ }
  };
  return (
    <div className="grid gap-2" data-enviar-recibo>
      <Button className="h-11 bg-[#25D366] font-semibold text-[#0b3d2c] hover:bg-[#25D366]/90" disabled={busy} onClick={enviar}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ReceiptText className="h-4 w-4" />}Enviar o recibo em PDF
      </Button>
      <div className={venda.telefone ? 'grid grid-cols-2 gap-2' : 'grid'}>
        {venda.telefone && <Button asChild variant="outline" className="h-11"><a href={whatsapp(venda.telefone, texto)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" />Abrir a conversa</a></Button>}
        <Button variant={venda.telefone ? 'outline' : 'ghost'} className="h-11" onClick={copiar}><Copy className="h-4 w-4" />Copiar a ligação</Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {venda.telefone ? 'Se o cliente não aparecer na lista do WhatsApp, abra primeiro a conversa com ele. ' : ''}No recibo, o cliente pode avaliar o seu atendimento.
      </p>
    </div>
  );
}
