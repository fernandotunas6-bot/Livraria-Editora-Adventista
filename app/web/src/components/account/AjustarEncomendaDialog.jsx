import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Loader2, LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { getPaymentMethods } from '@/api/PlatformApi';
import { paymentMethodsFor } from '@/lib/paymentMethods';
import { customerAdjustBlock } from '@/lib/customerOrders';
import { ajustarEncomenda, municipiosDaProvincia } from '@/lib/clienteEncomendaApi';

const CAMPOS_TEXTO = [
  ['delivery_street', 'Rua ou zona', 'Ex.: Rua 4 de Fevereiro'],
  ['delivery_locality', 'Bairro', 'Ex.: Cidade do Cuito'],
  ['delivery_reference', 'Ponto de referência', 'Ex.: ao lado da mediateca'],
];
const TELEFONES = [
  ['phone', 'O seu telefone'],
  ['delivery_relative_name', 'Contacto próximo (nome)'],
  ['delivery_relative_phone', 'Contacto próximo (telefone)'],
];

/** Só o que mudou (comparado com o que a encomenda tem). */
export function alteracoesDoCliente(order, valores) {
  const dados = {};
  for (const [k, v] of Object.entries(valores)) {
    if (v === undefined) continue;
    const antes = order?.[k] ?? '';
    if (String(v ?? '').trim() !== String(antes ?? '').trim()) dados[k] = typeof v === 'string' ? v.trim() : v;
  }
  return dados;
}

/**
 * O cliente ajusta a sua encomenda (o dono, 2/12: «reabrir para ajustar o modo de pagamento ou os dados de entrega:
 * localização, número»). Até a loja começar a preparar; o pagamento só sem pagamento registado. A morada muda dentro
 * da mesma província (outra província muda a loja e os portes: é com a loja). Tudo fica no histórico da encomenda, e a
 * equipa é avisada (public.encomenda_cliente_ajustar).
 */
export default function AjustarEncomendaDialog({ order, onClose, onSaved }) {
  const [metodos, setMetodos] = useState([]);
  const [municipios, setMunicipios] = useState([]);
  const [valores, setValores] = useState({});
  const [nota, setNota] = useState('');
  const [aGravar, setAGravar] = useState(false);
  const [aLocalizar, setALocalizar] = useState(false);
  const [erro, setErro] = useState('');
  const entrega = ['delivery', 'express'].includes(order?.shipping_method);
  const podePagamento = !!order && customerAdjustBlock(order, { dinheiro: true }) === null;

  useEffect(() => {
    if (!order) return;
    setValores({});
    setNota('');
    setErro('');
    if (podePagamento) getPaymentMethods().then((r) => setMetodos(paymentMethodsFor(r.methods || [], order.shipping_method))).catch(() => setMetodos([]));
    if (entrega) municipiosDaProvincia(order.delivery_province_id).then(setMunicipios).catch(() => setMunicipios([]));
  }, [order, podePagamento, entrega]);

  const valor = (k) => (valores[k] !== undefined ? valores[k] : order?.[k] ?? '');
  const mudar = (k, v) => { setValores((x) => ({ ...x, [k]: v })); setErro(''); };
  const dados = useMemo(() => alteracoesDoCliente(order, valores), [order, valores]);
  const mudouAlgo = Object.keys(dados).length > 0;

  function localizar() {
    if (!navigator.geolocation) { setErro('Este aparelho não dá a localização.'); return; }
    setALocalizar(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setValores((x) => ({ ...x, delivery_gps_lat: p.coords.latitude, delivery_gps_lng: p.coords.longitude }));
        setALocalizar(false);
      },
      () => { setErro('Não foi possível saber a sua localização. Autorize-a no navegador e tente outra vez.'); setALocalizar(false); },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  async function guardar(e) {
    e.preventDefault();
    if (!mudouAlgo) { onClose?.(); return; }
    setAGravar(true);
    setErro('');
    try {
      await ajustarEncomenda(order.id, { ...dados, ...(nota.trim() ? { nota: nota.trim() } : {}) });
      toast.success('Alterações guardadas', { description: 'A loja já foi avisada.' });
      onSaved?.();
      onClose?.();
    } catch (err) {
      setErro(err.message);
    } finally {
      setAGravar(false);
    }
  }

  if (!order) return null;
  const temPonto = valores.delivery_gps_lat !== undefined || order.delivery_gps_lat != null;
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !aGravar) onClose?.(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={guardar} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Ajustar a encomenda {order.order_number}</DialogTitle>
            <DialogDescription>Pode mudar até a loja começar a preparar. A loja é avisada do que mudou.</DialogDescription>
          </DialogHeader>

          {podePagamento && metodos.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="ajustar-pagamento">Modo de pagamento</Label>
              <Select value={valor('payment_method_code')} onValueChange={(v) => mudar('payment_method_code', v)}>
                <SelectTrigger id="ajustar-pagamento"><SelectValue placeholder="Escolha…" /></SelectTrigger>
                <SelectContent>
                  {metodos.map((m) => <SelectItem key={m.code} value={m.code}>{m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {entrega && (
            <fieldset className="space-y-3">
              <legend className="mb-1 text-sm font-semibold">Entrega {order.delivery_province ? `· ${order.delivery_province}` : ''}</legend>
              {municipios.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="ajustar-municipio">Município</Label>
                  <Select value={valor('delivery_municipality_id')} onValueChange={(v) => mudar('delivery_municipality_id', v)}>
                    <SelectTrigger id="ajustar-municipio"><SelectValue placeholder="Escolha…" /></SelectTrigger>
                    <SelectContent>
                      {municipios.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {CAMPOS_TEXTO.map(([k, rotulo, exemplo]) => (
                <div key={k} className="space-y-1.5">
                  <Label htmlFor={`ajustar-${k}`}>{rotulo}</Label>
                  <Input id={`ajustar-${k}`} value={valor(k)} onChange={(e) => mudar(k, e.target.value)} placeholder={exemplo} maxLength={200} />
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                <span className="text-muted-foreground">
                  {valores.delivery_gps_lat !== undefined ? 'Localização nova marcada.' : temPonto ? 'O ponto de entrega já está marcado.' : 'Sem ponto no mapa.'}
                </span>
                <Button type="button" size="sm" variant="outline" onClick={localizar} disabled={aLocalizar}>
                  {aLocalizar ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : <LocateFixed className="mr-1.5 h-4 w-4" aria-hidden="true" />}
                  Usar onde estou agora
                </Button>
              </div>
            </fieldset>
          )}

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-semibold">Contactos</legend>
            {TELEFONES.filter(([k]) => entrega || k === 'phone').map(([k, rotulo]) => (
              <div key={k} className="space-y-1.5">
                <Label htmlFor={`ajustar-${k}`}>{rotulo}</Label>
                <Input id={`ajustar-${k}`} value={valor(k)} onChange={(e) => mudar(k, e.target.value)} inputMode={k.includes('phone') ? 'tel' : undefined} maxLength={120} />
              </div>
            ))}
          </fieldset>

          <div className="space-y-1.5">
            <Label htmlFor="ajustar-nota">Nota para a loja (opcional)</Label>
            <Textarea id="ajustar-nota" value={nota} onChange={(e) => setNota(e.target.value.slice(0, 300))} rows={2} placeholder="Ex.: estou em casa só depois das 14h." />
          </div>

          {erro && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{erro}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={aGravar}>Fechar</Button>
            <Button type="submit" disabled={aGravar || !mudouAlgo}>
              {aGravar && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
              Guardar as alterações
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
