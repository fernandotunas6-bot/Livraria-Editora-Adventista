// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { ExternalLink, Facebook } from '@/icones';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';
import { enderecoDoFacebook, noFacebook } from '@/lib/redes';

/**
 * O livro no Facebook: comentar na publicação da livraria (ou partilhar, se ainda não houver publicação) e ler aqui os
 * comentários de lá que a equipa aprovou.
 */
export default function NoFacebook({ bookId, url }) {
  const [dados, setDados] = useState(null);
  useEffect(() => {
    let vivo = true;
    setDados(null);
    supabase.rpc('livro_no_facebook', { p_book_id: bookId }).then(({ data }) => { if (vivo) setDados(data || { comentarios: [] }); }, () => {});
    return () => { vivo = false; };
  }, [bookId]);
  if (!dados) return null;
  const publicacao = enderecoDoFacebook(dados.endereco);
  const comentarios = dados.comentarios || [];
  return (
    <section className="mt-8 border-t border-border pt-6" aria-labelledby="no-facebook">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="no-facebook" className="flex items-center gap-2 text-base font-semibold"><Facebook className="h-5 w-5 text-primary" aria-hidden="true" /> No Facebook</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{publicacao ? 'Comente na publicação deste livro: a equipa também responde lá.' : 'Leve este livro aos seus amigos e conversem lá.'}</p>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <a href={publicacao || noFacebook(url)} target="_blank" rel="noopener noreferrer">{publicacao ? 'Comentar no Facebook' : 'Partilhar no Facebook'} <ExternalLink className="h-4 w-4" aria-hidden="true" /></a>
        </Button>
      </div>
      {comentarios.length > 0 && (
        <ul className="mt-4 divide-y divide-border">
          {comentarios.map((c, i) => (
            <li key={i} className="py-3 text-sm">
              <p><span className="font-semibold">{c.nome || 'Leitor'}</span> <span className="text-xs text-muted-foreground">{new Date(c.criado).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })}, no Facebook</span></p>
              <p className="mt-0.5 whitespace-pre-line break-words">{c.texto}</p>
              {c.resposta && <p className="mt-2 border-l-2 border-primary/40 pl-3 text-muted-foreground"><span className="font-medium text-foreground">Livraria:</span> {c.resposta}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
