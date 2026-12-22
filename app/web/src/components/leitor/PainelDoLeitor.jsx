// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MessageCircle, NotebookPen, Search, Trash2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { procurarNaPagina } from '@/lib/leitor';

function Indice({ indice, pagina, onIr }) {
  if (!indice.length) return <p className="py-6 text-center text-sm text-editorial-tinta-suave">Este livro não traz índice. Use a barra de baixo para andar pelas páginas.</p>;
  const actual = indice.reduce((a, x, i) => (x.pagina <= pagina ? i : a), -1);
  return (
    <ol className="space-y-0.5">
      {indice.map((x, i) => (
        <li key={`${x.pagina}-${i}`}>
          <button
            type="button" onClick={() => onIr(x.pagina)} aria-current={i === actual ? 'true' : undefined}
            className={`flex min-h-11 w-full items-baseline gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${x.nivel ? 'pl-7' : ''} ${i === actual ? 'bg-editorial-petroleo/10 font-semibold text-editorial-petroleo' : 'text-editorial-tinta hover:bg-editorial-tela'}`}
          >
            <span className="min-w-0 flex-1">{x.titulo}</span>
            <span className="shrink-0 text-xs tabular-nums text-editorial-tinta-suave">{x.pagina}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Notas({ notas, pagina, onIr, onGuardar, onApagar, onComentar }) {
  const [texto, setTexto] = useState('');
  const [aGuardar, setAGuardar] = useState(false);
  const juntar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return;
    setAGuardar(true);
    if (await onGuardar({ page: pagina, note: texto })) setTexto('');
    setAGuardar(false);
  };
  return (
    <div className="space-y-4">
      <form onSubmit={juntar} className="space-y-2">
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={2000} placeholder={`Nota na página ${pagina}`} aria-label={`Nota na página ${pagina}`} className="text-base sm:text-sm" />
        <Button type="submit" size="sm" disabled={!texto.trim() || aGuardar}>Guardar a nota</Button>
      </form>
      {notas.length === 0 ? (
        <p className="py-4 text-center text-sm text-editorial-tinta-suave">Escolha uma frase no livro para a guardar aqui. As notas são só suas.</p>
      ) : (
        <ul className="space-y-3">
          {notas.map((x) => (
            <li key={x.id} className="rounded-xl border border-editorial-filete bg-editorial-papel p-3">
              <button type="button" onClick={() => onIr(x.page)} className="text-xs font-semibold text-editorial-petroleo hover:underline">Página {x.page}</button>
              {x.quote && <p className="mt-1 line-clamp-6 border-l-2 border-editorial-ouro pl-2.5 font-serif text-sm italic text-editorial-tinta">{x.quote}</p>}
              {x.note && <p className="mt-1.5 whitespace-pre-line text-sm text-editorial-tinta">{x.note}</p>}
              <div className="mt-1.5 flex justify-end gap-1">
                {onComentar && x.quote && <Button type="button" variant="ghost" size="sm" onClick={() => onComentar({ quote: x.quote, quotePage: `p. ${x.page}` })}><MessageCircle className="h-4 w-4" aria-hidden="true" /> Comentar</Button>}
                <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Apagar a nota da página ${x.page}`} onClick={() => onApagar(x)}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Procurar({ textos, total, onIr }) {
  const [frase, setFrase] = useState('');
  const [resultados, setResultados] = useState(null);
  const [lidas, setLidas] = useState(0);
  const corrida = useRef(0);
  useEffect(() => () => { corrida.current += 1; }, []);
  const procurar = async (e) => {
    e.preventDefault();
    if (frase.trim().length < 2) return;
    const esta = (corrida.current += 1);
    const achados = [];
    setResultados([]);
    for (let n = 1; n <= total && achados.length < 150; n += 1) {
      const { liso } = await textos(n);
      if (corrida.current !== esta) return;
      for (const r of procurarNaPagina(liso, frase, 3)) achados.push({ ...r, pagina: n });
      if (n % 12 === 0 || n === total) { setLidas(n); setResultados([...achados]); }
    }
    setLidas(total);
    setResultados([...achados]);
  };
  const aProcurar = resultados !== null && lidas < total && resultados.length < 150;
  return (
    <div className="space-y-3">
      <form onSubmit={procurar} className="flex gap-2">
        <Input value={frase} onChange={(e) => { setFrase(e.target.value); setLidas(0); }} type="search" enterKeyHint="search" placeholder="Palavra ou frase" aria-label="Procurar neste livro" className="text-base sm:text-sm" />
        <Button type="submit" size="icon" aria-label="Procurar"><Search className="h-4 w-4" aria-hidden="true" /></Button>
      </form>
      {aProcurar && <p className="flex items-center gap-2 text-sm text-editorial-tinta-suave" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A procurar…</p>}
      {resultados?.length === 0 && !aProcurar && lidas > 0 && <p className="py-4 text-center text-sm text-editorial-tinta-suave">Nada encontrado neste livro.</p>}
      <ul className="space-y-0.5">
        {(resultados || []).map((r, i) => (
          <li key={i}>
            <button type="button" onClick={() => onIr(r.pagina)} className="w-full rounded-lg px-3 py-2 text-left text-sm text-editorial-tinta hover:bg-editorial-tela">
              <span className="block text-xs text-editorial-tinta-suave">Página {r.pagina}</span>
              {r.antes}<mark className="bg-[#e2c27d]/60 text-inherit">{r.achado}</mark>{r.depois}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** O painel lateral do leitor: índice, notas e pesquisa no livro. */
export default function PainelDoLeitor({ aba, onAba, indice, pagina, total, notas, textos, onIr, onGuardar, onApagar, onComentar }) {
  const ir = (n) => { onIr(n); onAba(''); };
  return (
    <Sheet open={!!aba} onOpenChange={(v) => { if (!v) onAba(''); }}>
      <SheetContent className="flex w-full flex-col gap-0 bg-editorial-papel p-0 sm:max-w-md">
        <SheetHeader className="px-5 pb-3 pt-5 text-left">
          <SheetTitle className="flex items-center gap-2 text-lg text-editorial-tinta"><NotebookPen className="h-5 w-5 text-editorial-ouro" aria-hidden="true" /> Neste livro</SheetTitle>
          <SheetDescription className="sr-only">Índice, notas e pesquisa</SheetDescription>
        </SheetHeader>
        <Tabs value={aba || 'indice'} onValueChange={onAba} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-5 grid grid-cols-3">
            <TabsTrigger value="indice">Índice</TabsTrigger>
            <TabsTrigger value="notas">Notas{notas.length ? ` (${notas.length})` : ''}</TabsTrigger>
            <TabsTrigger value="procurar">Procurar</TabsTrigger>
          </TabsList>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-4">
            <TabsContent value="indice" className="mt-0"><Indice indice={indice} pagina={pagina} onIr={ir} /></TabsContent>
            <TabsContent value="notas" className="mt-0"><Notas notas={notas} pagina={pagina} onIr={ir} onGuardar={onGuardar} onApagar={onApagar} onComentar={onComentar} /></TabsContent>
            <TabsContent value="procurar" className="mt-0"><Procurar textos={textos} total={total} onIr={ir} /></TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
