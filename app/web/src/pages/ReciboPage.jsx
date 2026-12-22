// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, FileDown, Loader2, Star } from '@/icones';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { pageTitle } from '@/lib/brand';
import { avaliarRecibo, lerRecibo, numeroDaVenda } from '@/lib/balcaoColportor';
import { guardaFicheiros, guardarFicheiro } from '@/lib/enviarFicheiro';
import { reciboDaVenda } from '@/lib/reciboPdf';
import { kz } from '@/lib/colporteurCommission';
import { cn } from '@/lib/utils';

const PALAVRAS = ['', 'Muito mau', 'Mau', 'Razoável', 'Bom', 'Excelente'];

function Avaliar({ recibo, codigo }) {
  const [estrelas, setEstrelas] = useState(recibo.estrelas || 0);
  const [comentario, setComentario] = useState(recibo.comentario || '');
  const [estado, setEstado] = useState(recibo.estrelas ? 'feita' : 'nova');
  const [erro, setErro] = useState('');
  const enviar = async () => {
    setEstado('a-enviar');
    setErro('');
    try {
      await avaliarRecibo(codigo, estrelas, comentario.trim());
      setEstado('feita');
    } catch (e) {
      setErro(e.message);
      setEstado('nova');
    }
  };
  if (estado === 'feita') {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 text-center" data-avaliacao-feita={estrelas}>
        <p className="font-semibold">Obrigado pela sua avaliação</p>
        <p className="mt-2 flex justify-center gap-1" aria-label={`${estrelas} de 5 estrelas`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn('h-6 w-6', n <= estrelas ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} aria-hidden="true" />)}</p>
        {comentario && <p className="mt-2 text-sm text-muted-foreground">«{comentario}»</p>}
        <button type="button" onClick={() => setEstado('nova')} className="mt-3 text-sm font-medium text-primary hover:underline">Mudar</button>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="avaliar">
      <h2 id="avaliar" className="text-center font-semibold">Como foi o atendimento?</h2>
      <div className="mt-3 flex justify-center gap-1" role="radiogroup" aria-label="Estrelas">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={estrelas === n} aria-label={`${n} ${n === 1 ? 'estrela' : 'estrelas'}`} onClick={() => setEstrelas(n)} className="control-press grid h-12 w-12 place-items-center rounded-full hover:bg-muted">
            <Star className={cn('h-8 w-8', n <= estrelas ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} aria-hidden="true" />
          </button>
        ))}
      </div>
      <p className="mt-1 h-5 text-center text-sm text-muted-foreground" aria-live="polite">{PALAVRAS[estrelas]}</p>
      {estrelas > 0 && (
        <div className="mt-3 space-y-3">
          <Textarea value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={500} rows={3} placeholder="Quer dizer mais alguma coisa? (opcional)" aria-label="Comentário" />
          {erro && <p className="text-sm text-destructive" role="alert">{erro}</p>}
          <Button className="h-11 w-full" disabled={estado === 'a-enviar'} onClick={enviar}>{estado === 'a-enviar' && <Loader2 className="h-4 w-4 animate-spin" />}Enviar avaliação</Button>
        </div>
      )}
    </section>
  );
}

/**
 * O recibo de uma venda em mão de um colportor (/recibo/<código>): chega ao cliente por WhatsApp e abre sem conta. Só com o
 * código certo; mostra os livros, o que falta pagar e quem vendeu, dá o recibo em PDF e recebe a avaliação
 * (colporteur_recibo).
 */
export default function ReciboPage() {
  const { codigo = '' } = useParams();
  const [r, setR] = useState(undefined);
  const [erro, setErro] = useState('');
  useEffect(() => {
    let vivo = true;
    lerRecibo(codigo).then((x) => { if (vivo) setR(x || { found: false }); }).catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [codigo]);
  const falta = r?.found && r.estado === 'feita' ? Math.max(0, Number(r.total) - Number(r.pago)) : 0;
  return (
    <div className="min-h-dvh bg-muted/40">
      <Helmet><title>{pageTitle('Recibo')}</title><meta name="robots" content="noindex, nofollow" /><meta name="referrer" content="no-referrer" /></Helmet>
      <main className="mx-auto max-w-md space-y-4 px-4 pb-12 pt-8">
        <Link to="/" className="flex items-center justify-center gap-2 text-sm font-semibold"><img src="/logo-icon.svg" alt="" className="h-8 w-8" />Livraria Adventista</Link>
        {erro && <p className="rounded-2xl border border-border bg-card p-5 text-center text-sm">{erro}</p>}
        {r === undefined && !erro && <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>}
        {r && !r.found && (
          <section className="rounded-2xl border border-border bg-card p-6 text-center">
            <h1 className="text-lg font-bold">Recibo não encontrado</h1>
            <p className="mt-1 text-sm text-muted-foreground">A ligação pode estar incompleta. Abra-a outra vez a partir da mensagem que recebeu.</p>
          </section>
        )}
        {r?.found && (
          <>
            <section className="overflow-hidden rounded-2xl border border-border bg-card" data-recibo={r.numero}>
              <div className="border-b border-dashed border-border px-5 py-5 text-center">
                <h1 className="text-sm text-muted-foreground">Recibo {numeroDaVenda(r.numero)}</h1>
                <p className="mt-1 text-3xl font-bold tabular-nums">{kz(r.total)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{new Date(r.vendida_em).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' })}{r.cliente ? ` · ${r.cliente}` : ''}</p>
                {r.estado === 'anulada' && <p className="mt-2 font-semibold text-destructive">Esta venda foi anulada</p>}
                {falta > 0 && <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-300">Pagou {kz(r.pago)} · falta {kz(falta)}</p>}
              </div>
              <ul className="divide-y divide-border px-5 text-sm">
                {(r.linhas || []).map((l, i) => (
                  <li key={i} className="flex justify-between gap-3 py-3"><span><span className="font-medium">{l.title}</span><span className="block text-xs text-muted-foreground">{l.qty} × {kz(l.unit_price)}</span></span><span className="shrink-0 font-semibold tabular-nums">{kz(l.qty * l.unit_price)}</span></li>
                ))}
              </ul>
              <div className="flex items-center gap-3 border-t border-border bg-muted/40 px-5 py-4">
                {r.colportor.foto ? <img src={r.colportor.foto} alt="" className="h-11 w-11 rounded-full object-cover" /> : <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary"><BadgeCheck className="h-5 w-5" aria-hidden="true" /></span>}
                <span className="min-w-0 text-sm"><span className="block truncate font-semibold">{r.colportor.nome}</span><span className="text-xs text-muted-foreground">Colportor da Livraria Adventista · {r.colportor.code}</span></span>
              </div>
            </section>
            {guardaFicheiros() && (
              <Button variant="outline" className="h-11 w-full bg-card" onClick={() => { guardarFicheiro(reciboDaVenda({ ...r, recibo: codigo }, r.colportor)).catch((e) => setErro(e.message)); }} data-guardar-recibo>
                <FileDown className="h-4 w-4" aria-hidden="true" />Guardar o recibo em PDF
              </Button>
            )}
            {r.pode_avaliar && <Avaliar recibo={r} codigo={codigo} />}
            <p className="text-center text-sm"><Link to={`/shop?c=${encodeURIComponent(r.colportor.code)}`} className="font-medium text-primary hover:underline">Ver mais livros na livraria</Link></p>
          </>
        )}
      </main>
    </div>
  );
}
