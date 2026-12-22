// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Check, Minus, Plus, Type } from '@/icones';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TEMAS } from '@/lib/leitor';
import { CORES } from '@/components/leitor/Moldura';

const Passo = ({ rotulo, valor, menos, mais, onMenos, onMais }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-sm font-medium text-editorial-tinta">{rotulo}</span>
    <span className="flex items-center gap-1">
      <button type="button" aria-label={`${rotulo}: diminuir`} disabled={!menos} onClick={onMenos} className="grid h-11 w-11 place-items-center rounded-full border border-editorial-filete hover:bg-editorial-tela disabled:opacity-40"><Minus className="h-4 w-4" aria-hidden="true" /></button>
      <span className="w-14 text-center text-sm tabular-nums" aria-live="polite">{valor}</span>
      <button type="button" aria-label={`${rotulo}: aumentar`} disabled={!mais} onClick={onMais} className="grid h-11 w-11 place-items-center rounded-full border border-editorial-filete hover:bg-editorial-tela disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden="true" /></button>
    </span>
  </div>
);

/** «Aa»: o tema, o modo (texto corrido ou a página como no papel) e o tamanho. */
export default function DefinicoesDoLeitor({ prefs, modo, podeTexto, onChange }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Aspecto da leitura" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-current/10"><Type className="h-5 w-5" aria-hidden="true" /></button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4 bg-editorial-papel">
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-editorial-tinta-suave">Cor da página</legend>
          <div className="grid grid-cols-3 gap-2">
            {TEMAS.map((t) => (
              <label key={t.id} className={`flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-medium focus-within:ring-2 focus-within:ring-editorial-petroleo ${prefs.tema === t.id ? 'border-editorial-petroleo ring-1 ring-editorial-petroleo' : 'border-editorial-filete'}`} style={{ background: CORES[t.id]['--leitor-fundo'], color: CORES[t.id]['--leitor-tinta'] }}>
                <input type="radio" name="tema-do-leitor" className="sr-only" checked={prefs.tema === t.id} onChange={() => onChange({ tema: t.id })} />
                <span className="flex items-center gap-1 font-serif text-base leading-none">Aa{prefs.tema === t.id && <Check className="h-3.5 w-3.5" aria-hidden="true" />}</span>
                {t.nome}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-xs font-semibold text-editorial-tinta-suave">Modo</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-editorial-tela p-1">
            {[['texto', 'Texto'], ['pagina', 'Página']].map(([id, nome]) => (
              <label key={id} className={`flex h-10 cursor-pointer items-center justify-center rounded-lg text-sm font-medium focus-within:ring-2 focus-within:ring-editorial-petroleo ${modo === id ? 'bg-editorial-papel text-editorial-tinta shadow-xs' : 'text-editorial-tinta-suave'} ${id === 'texto' && !podeTexto ? 'cursor-not-allowed opacity-50' : ''}`}>
                <input type="radio" name="modo-do-leitor" className="sr-only" checked={modo === id} disabled={id === 'texto' && !podeTexto} onChange={() => onChange({ modo: id })} />{nome}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-editorial-tinta-suave">{podeTexto ? 'Em «Texto» a letra adapta-se ao ecrã; em «Página» vê-se como no papel.' : 'Este PDF é uma digitalização: só dá para ver a página.'}</p>
        </fieldset>
        {modo === 'texto'
          ? <Passo rotulo="Letra" valor={`${prefs.letra} px`} menos={prefs.letra > 14} mais={prefs.letra < 30} onMenos={() => onChange({ letra: prefs.letra - 1 })} onMais={() => onChange({ letra: prefs.letra + 1 })} />
          : <Passo rotulo="Tamanho" valor={`${Math.round(prefs.zoom * 100)}%`} menos={prefs.zoom > 0.6} mais={prefs.zoom < 3} onMenos={() => onChange({ zoom: Math.max(0.6, Math.round((prefs.zoom - 0.2) * 10) / 10) })} onMais={() => onChange({ zoom: Math.min(3, Math.round((prefs.zoom + 0.2) * 10) / 10) })} />}
      </PopoverContent>
    </Popover>
  );
}
