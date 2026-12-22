// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Lock } from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuthDialog } from '@/hooks/useAuthDialog';
import { getProductsByIds } from '@/api/EcommerceApi';
import { caminhoDoLeitor } from '@/lib/biblioteca';

const TEXTOS = {
  conta: 'Para descarregar, entre na sua conta. É grátis.',
  clientes: 'Descarregar é uma oferta aos clientes da livraria: abre com a primeira compra paga.',
  compra: 'Descarregar é uma oferta a quem compra um dos livros em destaque. Fica aberto para sempre, para toda a Biblioteca.',
};

/** O que falta para descarregar, com os livros que dão o acesso. Ler continua livre, e o botão di-lo. */
export default function DescargaDialog({ livro, falta, onClose }) {
  const { openAuth } = useAuthDialog();
  const { pathname } = useLocation();
  const [produtos, setProdutos] = useState([]);
  const ids = falta?.books;
  useEffect(() => {
    if (!ids?.length) { setProdutos([]); return undefined; }
    let vivo = true;
    getProductsByIds(ids.slice(0, 6)).then((p) => { if (vivo) setProdutos(p); }).catch(() => {});
    return () => { vivo = false; };
  }, [ids]);
  const lerAqui = !pathname.startsWith('/ler/');
  return (
    <Dialog open={!!falta} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl"><Lock className="h-5 w-5 text-editorial-ouro" aria-hidden="true" /> Descarregar o PDF</DialogTitle>
          <DialogDescription>{TEXTOS[falta?.rule] || TEXTOS.compra}</DialogDescription>
        </DialogHeader>
        {produtos.length > 0 && (
          <ul className="grid grid-cols-3 gap-3">
            {produtos.map((p) => (
              <li key={p.id} className="min-w-0">
                <Link to={`/product/${p.id}`} onClick={onClose} className="group block">
                  {p.image ? <img src={p.image} alt="" loading="lazy" className="aspect-2/3 w-full rounded-md object-cover shadow-sm" />
                    : <span className="grid aspect-2/3 w-full place-items-center rounded-md bg-editorial-tela"><BookOpen className="h-7 w-7 text-editorial-ouro" aria-hidden="true" /></span>}
                  <span className="mt-1.5 line-clamp-2 block text-xs font-semibold leading-snug text-editorial-tinta group-hover:text-editorial-petroleo">{p.title}</span>
                  <span className="block text-xs text-editorial-tinta-suave">{p.variants?.[0]?.sale_price_formatted || p.variants?.[0]?.price_formatted}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {falta && !falta.signed_in && (
            <Button type="button" variant={falta.rule === 'conta' ? 'default' : 'outline'} onClick={() => { onClose(); openAuth({ mode: 'login' }); }}>
              {falta.rule === 'conta' ? 'Entrar' : 'Já comprei: entrar'}
            </Button>
          )}
          {falta?.rule !== 'conta' && produtos.length === 0 && <Button asChild><Link to="/shop" onClick={onClose}>Ver os livros à venda</Link></Button>}
          {livro && lerAqui && <Button asChild variant="ghost"><Link to={caminhoDoLeitor(livro)} onClick={onClose}><BookOpen className="h-4 w-4" aria-hidden="true" /> Ler aqui, grátis</Link></Button>}
        </div>
        {livro?.external_url && (
          <p className="text-xs text-editorial-tinta-suave">
            O original está em <a href={livro.external_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{livro.source || 'fonte oficial'}</a>.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
