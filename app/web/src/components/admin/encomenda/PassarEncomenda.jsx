import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { passarParaEquipa, passarParaLoja } from '@/lib/encomendaPagina';

const AUTOMATICAS = '__automaticas__';

const TEXTOS = {
  loja: {
    titulo: 'Passar para outra loja',
    descricao: 'A encomenda passa a contar no stock da loja nova e vai para o KanGest dela. Não muda se já tiver a nota de encomenda emitida no KanGest da loja de agora, livros a caminho por transferência, ou se já tiver saído.',
    campo: 'Loja nova',
  },
  equipa: {
    titulo: 'Passar para outra equipa',
    descricao: 'Os avisos desta encomenda passam a ir para esta equipa, em vez das equipas da loja e da função. Os membros dela são avisados agora.',
    campo: 'Equipa',
  },
};

/**
 * «Enviar para outra área de gestão» (o dono, 2/12: outra loja e outra equipa), sempre com o motivo, que fica no
 * histórico da encomenda. As regras estão na base de dados (encomenda_passar_loja, encomenda_passar_equipa).
 */
export default function PassarEncomenda({ modo, order, actual, lojas = [], equipas = [], onClose, onFeito }) {
  const [alvo, setAlvo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [avisado, setAvisado] = useState(false);
  const [aGravar, setAGravar] = useState(false);
  const [falha, setFalha] = useState('');
  useEffect(() => { setAlvo(''); setMotivo(''); setAvisado(false); setFalha(''); }, [modo, order?.id]);
  if (!modo || !order) return null;
  const t = TEXTOS[modo];
  const opcoes = modo === 'loja'
    ? lojas.filter((l) => l.id !== actual).map((l) => ({ id: l.id, nome: l.name }))
    : [
        ...(actual ? [{ id: AUTOMATICAS, nome: 'Equipas automáticas (pela loja e pela função)' }] : []),
        ...equipas.filter((e) => e.id !== actual).map((e) => ({ id: e.id, nome: e.name })),
      ];
  const levantamento = modo === 'loja' && order.shipping_method === 'pickup';
  const pronto = alvo && motivo.trim() && (!levantamento || avisado);

  async function confirmar(e) {
    e.preventDefault();
    if (!pronto) return;
    setAGravar(true);
    setFalha('');
    try {
      if (modo === 'loja') await passarParaLoja(order.id, alvo, motivo, avisado);
      else await passarParaEquipa(order.id, alvo === AUTOMATICAS ? null : alvo, motivo);
      const nome = opcoes.find((o) => o.id === alvo)?.nome || '';
      onFeito?.(modo === 'loja' ? `Passou para a ${nome}.` : alvo === AUTOMATICAS ? 'Voltou às equipas automáticas.' : `Passou para a equipa ${nome}.`);
    } catch (err) {
      setFalha(err.message);
    } finally {
      setAGravar(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v && !aGravar) onClose?.(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={confirmar} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t.titulo}</DialogTitle>
            <DialogDescription>{t.descricao}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="passar-alvo">{t.campo}</Label>
            {opcoes.length ? (
              <Select value={alvo} onValueChange={setAlvo}>
                <SelectTrigger id="passar-alvo"><SelectValue placeholder="Escolha…" /></SelectTrigger>
                <SelectContent>
                  {opcoes.map((o) => <SelectItem key={o.id} value={o.id}>{o.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-sm text-muted-foreground">{modo === 'loja' ? 'Não há outra loja activa.' : 'Não há equipas activas: crie-as em Vendas → Equipas e alertas.'}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="passar-motivo">Motivo</Label>
            <Textarea
              id="passar-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder={modo === 'loja' ? 'Ex.: o Bié ainda não tem KanGest; sai do Huambo.' : 'Ex.: é uma entrega no Cuito; trata a equipa das entregas.'}
            />
            <p className="text-xs text-muted-foreground">Fica no histórico da encomenda, com o seu nome.</p>
          </div>
          {levantamento && (
            <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <Checkbox checked={avisado} onCheckedChange={(v) => setAvisado(v === true)} className="mt-0.5" />
              <span>É um levantamento: a loja foi o cliente que a escolheu. <strong>Avisei o cliente</strong> de que vai levantar noutra loja.</span>
            </label>
          )}
          {falha && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{falha}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={aGravar}>Cancelar</Button>
            <Button type="submit" disabled={!pronto || aGravar}>
              {aGravar && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
              {t.titulo}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
