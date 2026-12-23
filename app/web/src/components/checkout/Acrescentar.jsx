// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Plus } from '@/icones';

/**
 * O que é opcional na compra (notas, NIF, código do colportor, outro contacto, assinatura): um botão por cada coisa, e o
 * campo só aparece a quem a quer. À vista de todos eram cinco blocos entre o pagamento e o botão de confirmar.
 *
 * `itens`: [{ id, rotulo, preenchido, conteudo }]. O que já vem preenchido (o código de um link de colportor, o contacto
 * lembrado) abre sozinho, e o que se abriu não volta a fechar enquanto se escreve.
 */
export default function Acrescentar({ itens }) {
  const [abertos, setAbertos] = useState(() => itens.filter((i) => i.preenchido).map((i) => i.id));
  const preenchidos = itens.filter((i) => i.preenchido).map((i) => i.id).join();
  useEffect(() => {
    if (preenchidos) setAbertos((a) => [...new Set([...a, ...preenchidos.split(',')])]);
  }, [preenchidos]);

  // Quem toca em «NIF na factura» quer escrevê-lo: o campo abre já com o cursor.
  const acabadoDeAbrir = useRef('');
  const caixa = useRef(null);
  useEffect(() => {
    const id = acabadoDeAbrir.current;
    if (!id) return;
    acabadoDeAbrir.current = '';
    caixa.current?.querySelector(`[data-acrescentado="${id}"] :is(input, textarea)`)?.focus();
  }, [abertos]);

  if (!itens.length) return null;
  const porAbrir = itens.filter((i) => !abertos.includes(i.id));
  return (
    <div ref={caixa} className="space-y-4">
      {itens.filter((i) => abertos.includes(i.id)).map((i) => (
        <div key={i.id} data-acrescentado={i.id}>{i.conteudo}</div>
      ))}
      {porAbrir.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-muted-foreground" id="acrescentar-rotulo">Acrescentar, se quiser</p>
          <ul className="flex flex-wrap gap-2" aria-labelledby="acrescentar-rotulo">
            {porAbrir.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => { acabadoDeAbrir.current = i.id; setAbertos((a) => [...a, i.id]); }}
                  className="control-press flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm hover:bg-muted sm:h-9"
                >
                  <Plus className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> {i.rotulo}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
