// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Check, Loader2, Search } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCasa } from '@/hooks/useCasa';
import { procurarLivro } from '@/lib/casa';

/** «Procuramos por si»: o livro que a pessoa quer e a loja não tem. A equipa procura e responde na conta. */
export default function ProcurarPorSi({ inicial = '', className = '', titulo = 'Procuramos por si', texto = 'Diga-nos o livro que não encontra. A equipa procura e responde-lhe na sua conta.' }) {
  const { fazer, aFazer } = useCasa({ activo: false });
  const [f, setF] = useState({ titulo: inicial, autor: '', nota: '' });
  const [pedido, setPedido] = useState('');
  const enviar = async (e) => {
    e.preventDefault();
    const nome = f.titulo.trim();
    if (await fazer(() => procurarLivro({ ...f, titulo: nome }))) { setPedido(nome); setF({ titulo: '', autor: '', nota: '' }); }
  };
  if (pedido) {
    return (
      <div className={`flex items-start gap-3 rounded-xl border border-emerald-600/25 bg-emerald-50 p-4 text-left text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100 ${className}`} role="status">
        <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Vamos procurar «{pedido}»</p>
          <p className="mt-0.5">A resposta chega à sua conta e ao seu email. <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setPedido('')}>Pedir outro livro</button></p>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={enviar} className={`rounded-xl border border-border bg-card p-4 text-left sm:p-5 ${className}`} aria-labelledby="procuramos-por-si">
      <h3 id="procuramos-por-si" className="flex items-center gap-2 text-base font-semibold"><Search className="h-4 w-4 text-primary" aria-hidden="true" /> {titulo}</h3>
      <p className="mt-0.5 text-sm text-muted-foreground">{texto}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5"><Label htmlFor="procura-titulo">Título do livro</Label><Input id="procura-titulo" required minLength={2} maxLength={160} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} className="h-11" /></div>
        <div className="grid gap-1.5"><Label htmlFor="procura-autor">Autor (se souber)</Label><Input id="procura-autor" maxLength={120} value={f.autor} onChange={(e) => setF({ ...f, autor: e.target.value })} className="h-11" /></div>
      </div>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="grid flex-1 gap-1.5"><Label htmlFor="procura-nota">Algum pormenor (edição, língua, quantos)</Label><Input id="procura-nota" maxLength={400} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} className="h-11" /></div>
        <Button type="submit" className="btn-primary h-11" disabled={aFazer}>{aFazer && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Pedir</Button>
      </div>
    </form>
  );
}
