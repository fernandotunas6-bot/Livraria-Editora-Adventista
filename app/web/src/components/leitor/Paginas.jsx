// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { carregarPdfjs } from '@/lib/pdfjs';
import { paragrafosDaPagina } from '@/lib/leitor';

/** O texto de uma página, guardado enquanto o livro está aberto: `{ paragrafos, liso }`. */
export function criarTextos(doc) {
  const guardados = new Map();
  return (n) => {
    if (!guardados.has(n)) {
      guardados.set(n, doc.getPage(n).then(async (p) => {
        const v = p.getViewport({ scale: 1 });
        const { items } = await p.getTextContent();
        const paragrafos = paragrafosDaPagina(items, { largura: v.width, altura: v.height });
        return { paragrafos, liso: paragrafos.map((x) => x.texto).join(' ') };
      }).catch(() => ({ paragrafos: [], liso: '' })));
    }
    return guardados.get(n);
  };
}

/** As passagens guardadas aparecem marcadas no texto (quando cabem num só parágrafo). */
function comMarcas(texto, passagens) {
  let partes = [texto];
  for (const p of passagens) {
    partes = partes.flatMap((x) => {
      if (typeof x !== 'string') return [x];
      const i = x.indexOf(p.quote);
      return i < 0 ? [x] : [x.slice(0, i), <mark key={p.id} className="rounded-xs bg-[#e2c27d]/50 text-inherit">{p.quote}</mark>, x.slice(i + p.quote.length)];
    });
  }
  return partes;
}

const LADO_DA_AMOSTRA = 32;
/** A página desenhada está em branco? Vê-se numa cópia pequena: se a luz quase não varia, não tem nada para mostrar. */
function emBranco(tela) {
  const a = document.createElement('canvas');
  a.width = LADO_DA_AMOSTRA;
  a.height = LADO_DA_AMOSTRA;
  const x = a.getContext('2d', { willReadFrequently: true });
  x.drawImage(tela, 0, 0, LADO_DA_AMOSTRA, LADO_DA_AMOSTRA);
  const { data } = x.getImageData(0, 0, LADO_DA_AMOSTRA, LADO_DA_AMOSTRA);
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const luz = (data[i] + data[i + 1] + data[i + 2]) / 3;
    if (luz < min) min = luz;
    if (luz > max) max = luz;
  }
  return max - min < 12;
}

/** Uma página sem texto no modo «Texto»: a capa ou uma imagem vê-se como é; uma página em branco não ocupa lugar. */
function PaginaSemTexto({ n, doc }) {
  const tela = useRef(null);
  const [estado, setEstado] = useState('a-ver');
  useEffect(() => {
    let vivo = true;
    let desenho = null;
    (async () => {
      try {
        const pagina = await doc.getPage(n);
        const c = tela.current;
        if (!vivo || !c) return;
        const vista = pagina.getViewport({ scale: 720 / pagina.getViewport({ scale: 1 }).width });
        c.width = Math.floor(vista.width);
        c.height = Math.floor(vista.height);
        desenho = pagina.render({ canvas: c, viewport: vista });
        await desenho.promise;
        if (vivo) setEstado(emBranco(c) ? 'em-branco' : 'imagem');
      } catch {
        if (vivo) setEstado('em-branco');
      }
    })();
    return () => { vivo = false; desenho?.cancel(); };
  }, [n, doc]);
  if (estado === 'em-branco') return null;
  return (
    <canvas
      ref={tela} role="img" aria-label={`Página ${n}, sem texto`}
      className={estado === 'imagem' ? 'mx-auto my-6 block h-auto w-full max-w-sm rounded-xs shadow-md ring-1 ring-black/10' : 'hidden'}
    />
  );
}

/** Uma página no modo «Texto»: parágrafos corridos, com a letra que a pessoa escolheu. */
export function PaginaTexto({ n, perto, doc, textos, notas, onPronta }) {
  const [paragrafos, setParagrafos] = useState(null);
  useEffect(() => {
    if (!perto || paragrafos) return undefined;
    let vivo = true;
    textos(n).then((t) => { if (vivo) { setParagrafos(t.paragrafos); onPronta?.(n, t.liso.length); } });
    return () => { vivo = false; };
  }, [perto, paragrafos, n, textos, onPronta]);
  const passagens = useMemo(() => (notas || []).filter((x) => x.page === n && x.quote), [notas, n]);
  if (!paragrafos) return <div className="min-h-[70vh]" aria-hidden="true" />;
  return (
    <div className="relative">
      <span className="absolute -left-1 top-1 hidden -translate-x-full select-none pr-3 font-sans text-[11px] tabular-nums opacity-40 lg:block lg:last:hidden" aria-hidden="true">{n}</span>
      {!paragrafos.length && <PaginaSemTexto n={n} doc={doc} />}
      {paragrafos.map((p, i) => {
        if (p.tipo === 'titulo') return <h2 key={i} className="mb-[0.7em] mt-[1.6em] text-balance text-[1.35em] font-semibold leading-tight first:mt-[0.4em]">{comMarcas(p.texto, passagens)}</h2>;
        if (p.tipo === 'citacao') return <blockquote key={i} className="my-[0.8em] border-l-2 border-current/25 pl-[1em] opacity-90">{comMarcas(p.texto, passagens)}</blockquote>;
        if (p.tipo === 'centrado') return <p key={i} className="my-[0.9em] text-center font-medium">{comMarcas(p.texto, passagens)}</p>;
        return <p key={i} className={p.continua ? 'mb-[0.75em]' : 'my-[0.75em]'}>{comMarcas(p.texto, passagens)}</p>;
      })}
    </div>
  );
}

const DPR_MAX = 2;
const AREA_MAX = 16_000_000;

/** Uma página no modo «Página»: o desenho do PDF, com uma camada de texto por cima para se poder escolher uma passagem. */
export function PaginaPdf({ n, perto, doc, largura, proporcao }) {
  const tela = useRef(null);
  const camada = useRef(null);
  const [medida, setMedida] = useState(null);
  useEffect(() => {
    if (!perto || !largura) return undefined;
    let vivo = true;
    let desenho = null;
    let texto = null;
    (async () => {
      try {
        const [pdfjs, pagina] = await Promise.all([carregarPdfjs(), doc.getPage(n)]);
        if (!vivo || !tela.current) return;
        const base = pagina.getViewport({ scale: 1 });
        const vista = pagina.getViewport({ scale: largura / base.width });
        setMedida(vista.height / vista.width);
        let dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);
        if (vista.width * vista.height * dpr * dpr > AREA_MAX) dpr = Math.sqrt(AREA_MAX / (vista.width * vista.height));
        const c = tela.current;
        c.width = Math.floor(vista.width * dpr);
        c.height = Math.floor(vista.height * dpr);
        desenho = pagina.render({ canvas: c, viewport: vista, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
        await desenho.promise;
        if (!vivo || !camada.current) return;
        camada.current.replaceChildren();
        camada.current.style.setProperty('--total-scale-factor', String(vista.scale));
        texto = new pdfjs.TextLayer({ textContentSource: pagina.streamTextContent(), container: camada.current, viewport: vista });
        await texto.render();
      } catch {
        // Uma página que não se desenha (ou cujo desenho foi cancelado ao passar) não parte o livro.
      }
    })();
    return () => { vivo = false; desenho?.cancel(); texto?.cancel(); };
  }, [perto, n, doc, largura]);
  return (
    <div className="relative mx-auto bg-white shadow-md ring-1 ring-black/10" style={{ width: largura || '100%', aspectRatio: `1 / ${medida || proporcao}` }}>
      {perto && <canvas ref={tela} className="folha-pdf absolute inset-0 h-full w-full" aria-hidden="true" />}
      {perto && <div ref={camada} className="camada-de-texto" />}
    </div>
  );
}
