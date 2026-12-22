// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { MessageCircle } from '@/icones';
import { Button } from '@/components/ui/button';
import { BotaoWhatsApp } from '@/components/biblioteca/PartilharLivro';
import { DarEstrelas } from '@/components/biblioteca/Estrelas';
import { avaliarLivro, oMeuGosto } from '@/lib/biblioteca';

/** No fim do livro: avaliar, comentar e enviar a alguém. */
export default function FimDoLivro({ livro, userId, onEntrar, onComentar }) {
  const [estrelas, setEstrelas] = useState(0);
  useEffect(() => {
    if (!userId || !livro.id) return undefined;
    let vivo = true;
    oMeuGosto(userId, livro.id).then((g) => { if (vivo) setEstrelas(g.estrelas); }).catch(() => {});
    return () => { vivo = false; };
  }, [userId, livro.id]);
  const avaliar = async (n) => {
    if (!userId) { onEntrar(); return; }
    const antes = estrelas;
    setEstrelas(n);
    try { await avaliarLivro(userId, livro.id, n); } catch { setEstrelas(antes); }
  };
  return (
    <section className="mx-auto my-10 max-w-md rounded-2xl border border-(--leitor-filete) bg-(--leitor-barra) p-6 text-center font-sans" aria-label="Fim do livro">
      <p className="font-serif text-xl font-semibold">Chegou ao fim</p>
      {livro.id && livro.access !== 'paid' && (
        <>
          <p className="mt-1 text-sm opacity-75">O que achou deste livro?</p>
          <div className="mt-2 flex justify-center"><DarEstrelas valor={estrelas} onChange={avaliar} /></div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {onComentar && <Button type="button" onClick={onComentar} className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Comentar</Button>}
            <BotaoWhatsApp livro={livro} className="border-editorial-filete bg-editorial-papel text-editorial-tinta">Enviar a alguém</BotaoWhatsApp>
          </div>
        </>
      )}
    </section>
  );
}
