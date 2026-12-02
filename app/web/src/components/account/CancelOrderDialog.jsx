// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRightLeft, BookOpen, Loader2, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cancelOrder } from '@/api/PlatformApi';
import { customerAdjustBlock } from '@/lib/customerOrders';
import { sugestoesDeTroca, trocarLivro } from '@/lib/clienteEncomendaApi';
import { normalizeImageUrl } from '@/lib/imageUrl';
import { kwanza } from '@/lib/money';

/** «mais Kz 2 000», «menos Kz 1 000» ou «o mesmo preço». */
export function textoDiferenca(diferenca) {
  const d = Math.round(Number(diferenca) || 0);
  if (d > 0) return `mais ${kwanza(d)}`;
  if (d < 0) return `menos ${kwanza(-d)}`;
  return 'o mesmo preço';
}

/**
 * Anular uma encomenda (conta e rastreio). `orderNumber` aberto = diálogo aberto. Decisões do dono (2/12):
 * - anular pede a **senha da conta** (o servidor confere-a; sem sessão, pede-se para entrar);
 * - antes, propõe-se **trocar por um livro parecido** (da mesma categoria, à venda e com stock); a diferença paga-se na
 *   entrega. A troca só aparece enquanto não há pagamento registado e a loja ainda não começou a preparar.
 */
export default function CancelOrderDialog({ orderNumber, order = null, user = null, onClose, onCancelled }) {
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [livro, setLivro] = useState(null);
  const [sugestoes, setSugestoes] = useState(null);
  const [escolha, setEscolha] = useState(null);
  const [aTrocar, setATrocar] = useState(false);
  useEffect(() => {
    if (!orderNumber) return;
    setReason('');
    setPassword('');
    setErro('');
    setLivro(null);
    setSugestoes(null);
    setEscolha(null);
  }, [orderNumber]);

  const itens = (Array.isArray(order?.items) ? order.items : []).filter((it) => it?.book_id && !it.variant);
  const podeTrocar = !!user && !!order?.id && itens.length > 0 && customerAdjustBlock(order, { dinheiro: true }) === null;

  async function verParecidos(bookId) {
    setLivro(bookId);
    setSugestoes(null);
    setEscolha(null);
    try {
      setSugestoes(await sugestoesDeTroca(order.id, bookId));
    } catch (e) {
      setSugestoes([]);
      toast.error(e.message);
    }
  }

  async function trocar() {
    if (!escolha) return;
    setATrocar(true);
    try {
      const r = await trocarLivro(order.id, livro, escolha.id);
      const d = Number(r.diferenca) || 0;
      toast.success(`Trocado por «${r.titulo || escolha.title}»`, {
        description: d > 0 ? `O total passa a ${kwanza(r.total)}: a diferença (${kwanza(d)}) paga-se na entrega.`
          : d < 0 ? `O total passa a ${kwanza(r.total)} (menos ${kwanza(-d)}).` : 'O total fica igual. A loja já foi avisada.',
      });
      onCancelled?.();
      onClose?.();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setATrocar(false);
    }
  }

  const confirm = async () => {
    if (!password) {
      setErro('Escreva a senha da sua conta para confirmar.');
      return;
    }
    setBusy(true);
    setErro('');
    try {
      await cancelOrder({ orderNumber, reason, password });
      toast.success(`Encomenda ${orderNumber} cancelada`, { description: 'Não há nada a pagar. A loja já foi avisada.' });
      onCancelled?.();
      onClose?.();
    } catch (err) {
      setErro(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={!!orderNumber} onOpenChange={(open) => { if (!open && !busy && !aTrocar) onClose?.(); }}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Anular a encomenda {orderNumber}?</AlertDialogTitle>
          <AlertDialogDescription>
            Os livros voltam à loja e não há nada a pagar. Não se pode desfazer: se mudar de ideias, faça uma encomenda nova.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {!user ? (
          <div className="space-y-3 rounded-md border bg-muted/40 p-4 text-sm">
            <p>Para anular, <strong>entre na sua conta</strong> (a do email desta encomenda): pedimos a sua senha para ter a certeza de que é mesmo o dono da encomenda.</p>
            <Button asChild size="sm">
              <Link to="/login" state={{ from: typeof window !== 'undefined' ? window.location.pathname : '/' }}>
                <LogIn className="mr-1.5 h-4 w-4" aria-hidden="true" />Entrar
              </Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {podeTrocar && (
              <section aria-labelledby="troca-titulo" className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
                <h3 id="troca-titulo" className="flex items-center gap-1.5 text-sm font-semibold">
                  <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />Em vez de anular, troque por um livro parecido
                </h3>
                <ul className="space-y-1.5">
                  {itens.map((it) => (
                    <li key={it.book_id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">{it.quantity}× {it.title}</span>
                      <Button type="button" size="sm" variant={livro === it.book_id ? 'default' : 'outline'} className="h-7 shrink-0 text-xs" onClick={() => verParecidos(it.book_id)}>
                        Ver parecidos
                      </Button>
                    </li>
                  ))}
                </ul>
                {livro && sugestoes === null && (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />A procurar livros da mesma categoria…</p>
                )}
                {livro && sugestoes?.length === 0 && <p className="text-xs text-muted-foreground">Não há livros da mesma categoria com stock agora.</p>}
                {livro && sugestoes?.length > 0 && (
                  <ul className="grid gap-2 sm:grid-cols-2" aria-label="Livros parecidos">
                    {sugestoes.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => setEscolha(s)}
                          aria-pressed={escolha?.id === s.id}
                          className={`flex w-full items-start gap-2 rounded-md border bg-background p-2 text-left text-xs transition-colors ${escolha?.id === s.id ? 'border-primary ring-1 ring-primary' : 'hover:border-primary/60'}`}
                        >
                          <span className="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded bg-muted">
                            {s.cover ? <img src={normalizeImageUrl(s.cover)} alt="" className="h-full w-full object-cover" loading="lazy" /> : <BookOpen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
                          </span>
                          <span className="min-w-0">
                            <span className="line-clamp-2 font-medium text-foreground">{s.title}</span>
                            {s.author && <span className="block truncate text-muted-foreground">{s.author}</span>}
                            <span className="mt-0.5 block tabular-nums">
                              {kwanza(s.price)} · <span className={Number(s.diferenca) > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'}>{textoDiferenca(s.diferenca)}</span>
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {escolha && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background p-2 text-xs">
                    <span>Trocar por <strong>«{escolha.title}»</strong> ({textoDiferenca(escolha.diferenca)}){Number(escolha.diferenca) > 0 ? ', a pagar na entrega' : ''}.</span>
                    <Button type="button" size="sm" className="h-7 text-xs" onClick={trocar} disabled={aTrocar}>
                      {aTrocar && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}Confirmar a troca
                    </Button>
                  </div>
                )}
              </section>
            )}

            <div className="space-y-2">
              <Label htmlFor="cancel-reason">Porque anula? (opcional)</Label>
              <Textarea
                id="cancel-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value.slice(0, 300))}
                placeholder="Ex.: enganei-me na morada, já comprei noutro sítio…"
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cancel-senha">A senha da sua conta</Label>
              <Input
                id="cancel-senha"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setErro(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } }}
              />
              <p className="text-xs text-muted-foreground">Para ter a certeza de que é mesmo o dono da encomenda.</p>
            </div>
            {erro && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{erro}</p>}
          </div>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy || aTrocar}>Manter a encomenda</AlertDialogCancel>
          {user && (
            <Button variant="destructive" onClick={confirm} disabled={busy || aTrocar || !password}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Anular a encomenda
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
