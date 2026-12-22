// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import IconePdf from '@/components/biblioteca/IconePdf';
import { coresDaCapa, letraDoTitulo } from '@/lib/corDaCapa';
import { toSiteRelativeUrl } from '@/lib/enderecosDoSite';

/**
 * A capa de um livro da Biblioteca. Por baixo está sempre a capa desenhada (a cor da área, o título e o ícone oficial de PDF); por cima,
 * a imagem, se a houver. Enquanto a imagem não chega, ou se falhar, vê-se a desenhada. As capas das outras editoras não se
 * copiam. `mini`: só a cor e o ícone, para listas pequenas.
 */
export default function CapaTipografica({ livro, className = 'w-full', mini = false }) {
  const [clara, escura] = coresDaCapa(livro);
  const titulo = String(livro.title || '');
  const letra = letraDoTitulo(titulo);
  const pdf = !!livro.id;
  // As capas da própria loja pedem-se ao domínio em que a pessoa está.
  const imagem = toSiteRelativeUrl(livro.cover || '');
  return (
    <span
      aria-hidden="true" className={`@container relative block aspect-2/3 overflow-hidden rounded-md text-white shadow-md ring-1 ring-black/10 ${className}`}
      style={{ backgroundImage: mini && pdf ? 'none' : `linear-gradient(155deg, ${clara}, ${escura})`, backgroundColor: '#fff' }}
    >
      {mini && pdf ? (
        <>
          <span className="absolute inset-y-0 left-0 w-[9%]" style={{ backgroundColor: clara }} />
          <span className="absolute inset-0 grid place-items-center pl-[9%]"><IconePdf className="h-[62cqw]" /></span>
        </>
      ) : (
        <>
          <span className="absolute inset-y-0 left-[5%] w-px bg-white/20" />
          <span className="absolute inset-y-0 left-0 w-[5%] bg-black/15" />
          {mini ? <span className="absolute inset-x-[22%] top-[28%] h-px bg-[#e2c27d]" /> : (
            <span className="absolute inset-0 flex flex-col text-[13cqw]">
              <span className="flex min-h-0 flex-1 flex-col px-[10%] pb-[6%] pl-[14%] pt-[11%]">
                <span className="mb-[7%] block h-px w-[34%] shrink-0 bg-[#e2c27d]" />
                <span className={`block font-serif font-semibold leading-[1.16] ${letra} line-clamp-5 text-balance wrap-break-word`}>{titulo}</span>
                <span className="mt-auto line-clamp-2 block pt-[4%] text-[0.46em] leading-tight text-white/75">{livro.author || livro.collection}</span>
              </span>
              {pdf && <span className="grid h-[33%] shrink-0 place-items-center bg-white"><IconePdf className="h-[19cqw]" /></span>}
            </span>
          )}
        </>
      )}
      {imagem && (
        <img
          key={imagem} src={imagem} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-capa
          onError={(e) => { e.currentTarget.hidden = true; }} className="absolute inset-0 size-full object-cover object-top"
        />
      )}
    </span>
  );
}
