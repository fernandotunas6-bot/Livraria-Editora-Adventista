// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { BellRing, CalendarClock, Check, UserPlus } from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCasa } from '@/hooks/useCasa';
import { PERIODOS, diaPorExtenso, gravarContinua, nomeDoPeriodo, pararContinua, seguir } from '@/lib/casa';

/** Daqui a `meses` meses, no formato do campo de data. */
export function daquiA(meses, hoje = new Date()) {
  const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + Number(meses), 1));
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(hoje.getUTCDate(), ultimo));
  return d.toISOString().slice(0, 10);
}

/**
 * «Receber sempre»: a livraria lembra e deixa o carrinho pronto; nada se encomenda nem se cobra sozinho. Serve para o que se
 * compra muitas vezes: a lição do trimestre, as revistas, os livros de estudo do grupo.
 */
export function ContinuaDialog({ aberto, onFechar, livro, variante = null, actual = null, fazer, aFazer }) {
  const [meses, setMeses] = useState(String(actual?.meses || 3));
  const [quantidade, setQuantidade] = useState(String(actual?.quantidade || 1));
  const [proxima, setProxima] = useState(actual?.proxima || daquiA(actual?.meses || 3));
  const gravar = async (e) => {
    e.preventDefault();
    const n = Math.min(Math.max(Math.floor(Number(quantidade) || 1), 1), 99);
    const ok = await fazer(() => gravarContinua({ livro: livro.id, variante, quantidade: n, meses: Number(meses), proxima }),
      { titulo: 'Fica combinado', texto: `Lembramos a ${diaPorExtenso(proxima)}, com o carrinho pronto.` });
    if (ok) onFechar();
  };
  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Receber sempre</DialogTitle>
          <DialogDescription>Lembramos-lhe «{livro.title}» na altura certa e deixamos o carrinho pronto. Só encomenda se quiser: nada é cobrado sozinho.</DialogDescription>
        </DialogHeader>
        <form onSubmit={gravar} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="continua-meses">De quanto em quanto tempo</Label>
            <Select value={meses} onValueChange={(v) => { setMeses(v); setProxima(daquiA(v)); }}>
              <SelectTrigger id="continua-meses" className="h-11"><SelectValue /></SelectTrigger>
              <SelectContent>{PERIODOS.map((p) => <SelectItem key={p.meses} value={String(p.meses)}>{p.nome}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="continua-qtd">Exemplares</Label>
              <Input id="continua-qtd" type="number" inputMode="numeric" min="1" max="99" required value={quantidade} onChange={(e) => setQuantidade(e.target.value)} className="h-11" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="continua-dia">Próximo lembrete</Label>
              <Input id="continua-dia" type="date" required min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} max={daquiA(12)} value={proxima} onChange={(e) => setProxima(e.target.value)} className="h-11" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            {actual && (
              <Button type="button" variant="ghost" disabled={aFazer} onClick={async () => { if (await fazer(() => pararContinua(actual.id), { titulo: 'Lembrete parado' })) onFechar(); }}>Parar</Button>
            )}
            <Button type="submit" className="btn-primary" disabled={aFazer}>{actual ? 'Gravar' : 'Combinar'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Seguir um autor ou um tema: avisamos quando chegar um livro novo. */
export function BotaoSeguir({ tipo, valor, casa, fazer, aFazer, className = '' }) {
  const segue = !!casa?.seguidos?.some((s) => s.tipo === tipo && s.valor.toLowerCase() === String(valor).toLowerCase());
  const Icone = segue ? Check : tipo === 'autor' ? UserPlus : BellRing;
  return (
    <Button
      type="button" variant="outline" className={className} aria-pressed={segue} disabled={aFazer}
      onClick={() => fazer(() => seguir(tipo, valor, !segue), segue ? { titulo: `Deixou de seguir ${valor}` } : { titulo: `Segue ${valor}`, texto: 'Avisamos na sua conta quando chegar um livro novo.' })}
    >
      <Icone className="h-4 w-4 shrink-0" aria-hidden="true" /> <span className="truncate">{segue ? 'A seguir' : 'Seguir'} {valor}</span>
    </Button>
  );
}

/** O autor tal como o catálogo o tem; com vários, não se segue: não há um nome só. */
const autorSeguivel = (a) => { const t = String(a || '').trim(); return t.length >= 3 && t.length <= 60 && !/[;,/]| e | & |vários|diversos/i.test(t) ? t : ''; };

/** Na ficha do livro: receber sempre (o que é em papel) e seguir o autor. */
export default function AccoesDoLivro({ product, variante = null, digital = false }) {
  const { casa, aFazer, fazer, comConta } = useCasa();
  const [aberto, setAberto] = useState(false);
  const autor = autorSeguivel(product.author);
  // sem o serviço na base de dados, nada disto aparece; sem conta, aparece e abre a entrada
  if (comConta && !casa) return null;
  const actual = casa?.continuas?.find((c) => c.livro === product.id && (c.variante ?? null) === (variante ?? null)) || null;
  const podeContinuar = !digital;
  if (!podeContinuar && !autor) return null;
  return (
    <div className={`mb-4 grid gap-2 ${podeContinuar && autor ? 'sm:grid-cols-2' : ''}`}>
      {podeContinuar && (
        <Button type="button" variant="outline" className="min-h-11 min-w-0" onClick={() => (comConta ? setAberto(true) : fazer(() => {}))}>
          {actual ? <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> : <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />}
          <span className="truncate">{actual ? nomeDoPeriodo(actual.meses) : 'Receber sempre'}</span>
        </Button>
      )}
      {autor && <BotaoSeguir tipo="autor" valor={autor} casa={casa} fazer={fazer} aFazer={aFazer} className="min-h-11 min-w-0" />}
      {aberto && <ContinuaDialog aberto onFechar={() => setAberto(false)} livro={product} variante={variante} actual={actual} fazer={fazer} aFazer={aFazer} />}
    </div>
  );
}
