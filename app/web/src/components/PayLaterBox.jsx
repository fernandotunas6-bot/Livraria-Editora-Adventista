// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { CheckCircle2, Copy, CreditCard } from '@/icones';
import { Button } from '@/components/ui/button';
import EnviarComprovativo from '@/components/EnviarComprovativo';
import { formatCurrency } from '@/api/EcommerceApi';

const quando = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-PT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};

/**
 * Pagamento depois de encomendar (transferência, Multicaixa Express): quanto, para onde, com que número no descritivo, e onde
 * enviar o comprovativo. Usado na página de sucesso e no rastreio. Quem paga por transferência envia sempre o comprovativo
 * (pedido do dono a 24/12); no Multicaixa Express chega a referência.
 * A encomenda identifica-se pelo número e email, ou número e telefone (compra sem email).
 */
export default function PayLaterBox({
  orderNumber, email = '', phone = '', total, methodName = '', methodType = 'transfer', accountInfo = '', instructions = '', paymentLink = '',
  referenceAlreadySent = false,
  // Confirmado pelo gateway de pagamentos (webhook): não se pede nada ao cliente.
  automatic = false,
  // Pagamentos registados: o que falta (pago em parte), o que o cliente indicou, o comprovativo que já enviou e, se a equipa
  // não o encontrou, porquê.
  outstandingAmount = null, reportedReference = '', proofAt = '', rejectedReference = '', rejectedReason = '',
  // Avisa a página do que o cliente acabou de enviar ('comprovativo' ou 'referencia').
  onEnviado,
}) {
  const [sent, setSent] = useState(() => (proofAt ? 'comprovativo' : referenceAlreadySent ? 'referencia' : ''));
  const [again, setAgain] = useState(false);
  const [copied, setCopied] = useState('');
  const obrigatorio = methodType !== 'p2p';

  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
    }
  };

  const safeLink = /^https:\/\//.test(paymentLink || '') ? paymentLink : '';
  const due = outstandingAmount != null && Number(outstandingAmount) > 0 ? Number(outstandingAmount) : Number(total || 0);
  const partial = outstandingAmount != null && Number(outstandingAmount) > 0 && Number(outstandingAmount) < Number(total || 0);
  // As instruções que só repetem os passos (as de origem) não aparecem duas vezes; as que a loja escreveu, sim.
  const repete = /descritivo/i.test(instructions) && /comprovativo|referência/i.test(instructions);
  const faltaComprovativo = sent === 'referencia' && obrigatorio;
  const recebido = sent && !faltaComprovativo && !again;

  return (
    <section className="rounded-xl border border-primary/25 bg-primary/5 p-4 sm:p-5 text-left space-y-3" aria-labelledby="como-pagar">
      <h2 id="como-pagar" className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" /> {recebido ? 'Pagamento' : 'Como pagar'}{methodName ? ` — ${methodName}` : ''}
      </h2>
      {!recebido && (
        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-muted-foreground">
          <li>
            Pague <strong className="text-foreground">{formatCurrency(due * 100)}</strong>
            {partial && <> (já recebemos {formatCurrency((Number(total || 0) - due) * 100)})</>}
            {orderNumber && <> e escreva <strong className="text-foreground font-mono">{orderNumber}</strong> no descritivo</>}.
          </li>
          <li>
            {automatic ? 'A confirmação é automática: assim que o pagamento for processado, a encomenda fica paga e avisamo-lo.'
              : obrigatorio ? 'Envie aqui o comprovativo da transferência. A equipa confirma e avisa-o.'
                : 'Indique aqui a referência do pagamento ou envie o comprovativo. A equipa confirma e avisa-o.'}
          </li>
        </ol>
      )}

      {rejectedReason && !recebido && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          Não conseguimos confirmar o pagamento{rejectedReference ? <> com a referência <strong className="font-mono">{rejectedReference}</strong></> : ''}: {rejectedReason.replace(/[.\s]+$/, '')}.
          {!automatic && (obrigatorio ? ' Envie outro comprovativo.' : ' Verifique e indique a referência certa.')}
        </p>
      )}

      {accountInfo && !recebido && (
        <div className="rounded-lg bg-background border border-border p-3 space-y-2">
          <p className="tabular-nums tracking-wide text-sm wrap-break-word text-foreground">{accountInfo}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="h-9 px-2.5 sm:px-3" onClick={() => copy(accountInfo, 'dados')}>
              <Copy className="h-3.5 w-3.5" /> {copied === 'dados' ? 'Copiado' : 'Copiar dados'}
            </Button>
            {orderNumber && (
              <Button type="button" size="sm" variant="outline" className="h-9 px-2.5 sm:px-3" onClick={() => copy(orderNumber, 'numero')}>
                <Copy className="h-3.5 w-3.5" /> {copied === 'numero' ? 'Copiado' : 'Copiar n.º da encomenda'}
              </Button>
            )}
          </div>
        </div>
      )}
      {instructions && !repete && !recebido && <p className="text-xs text-muted-foreground whitespace-pre-wrap">{instructions}</p>}
      {safeLink && !recebido && (
        <Button asChild className="w-full btn-primary">
          <a href={safeLink} target="_blank" rel="noopener noreferrer">Pagar com {methodName || 'o link de pagamento'}</a>
        </Button>
      )}

      {automatic ? null : recebido ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2" role="status">
          <p className="flex min-w-0 items-start gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {sent === 'comprovativo' ? `Comprovativo recebido${proofAt ? ` a ${quando(proofAt)}` : ''}` : 'Referência recebida'}
              {reportedReference ? <> (<span className="font-mono">{reportedReference}</span>)</> : ''}. A equipa confirma o pagamento e avisa-o.
            </span>
          </p>
          <Button type="button" variant="link" size="sm" className="h-9 px-0" onClick={() => setAgain(true)}>
            {sent === 'comprovativo' ? 'Enviar outro comprovativo' : 'Juntar o comprovativo'}
          </Button>
        </div>
      ) : (
        <>
          {faltaComprovativo && (
            <p className="text-sm font-medium text-foreground" role="status">
              Recebemos a referência{reportedReference ? <> <span className="font-mono">{reportedReference}</span></> : ''}. Falta o comprovativo da transferência.
            </p>
          )}
          <EnviarComprovativo
            orderNumber={orderNumber} email={email} phone={phone} obrigatorio={obrigatorio || again}
            onEnviado={(tipo) => { setSent(tipo); setAgain(false); onEnviado?.(tipo); }}
          />
        </>
      )}
    </section>
  );
}
