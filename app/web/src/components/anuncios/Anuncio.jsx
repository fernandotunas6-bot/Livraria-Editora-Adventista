// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarCheck, HandHeart, Library, MessagesSquare, Sparkles, Store, X } from '@/icones';
import { ESTILOS, destinoDoAnuncio, kz, precoDoLivro } from '@/lib/anuncios';
import { registarClique } from '@/lib/anunciosApi';
import { toSiteRelativeUrl } from '@/lib/imageUrl';
import { mediaUrl } from '@/lib/supabaseClient';
import { cn } from '@/lib/utils';

/**
 * Um anúncio da livraria (docs/PUBLICIDADE.md), num dos quatro formatos dos espaços do site:
 * - «bloco»: a banda grande entre as secções do início (ou uma faixa fina, no modelo «faixa»);
 * - «compacto»: um cartão numa coluna ou, com largura, uma banda fina de uma linha: a capa, o texto e o botão;
 * - «lateral»: a coluna nas laterais vazias dos ecrãs largos;
 * - «flutuante»: o cartão no canto do ecrã, que se fecha.
 *
 * O visual: o fundo do estilo com auroras de cor a mexer devagar e grão de papel (index.css, «A publicidade da
 * livraria»), a capa do livro em 3D a flutuar, o retrato em arco com um anel de luz (ao natural ou em duotom), o
 * telemóvel da aplicação e o brilho que passa no botão. Com menos movimento pedido, fica tudo quieto.
 */

/** A capa do livro: o caminho do site, ou a imagem carregada no catálogo. */
export function capaDoLivro(livro) {
  if (!livro) return '';
  if (livro.cover) return toSiteRelativeUrl(livro.cover);
  if (livro.cover_image) return mediaUrl('stock_books', livro.id, livro.cover_image);
  return '';
}

/** As cores derivadas do estilo: o vidro das etiquetas e o traço, claros num fundo escuro e escuros num claro. */
function coresDe(estilo) {
  const est = ESTILOS[estilo] || ESTILOS.noite;
  const escuro = est.texto === '#ffffff';
  return {
    ...est,
    vidro: escuro ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.42)',
    vidroForte: escuro ? 'rgba(10,12,30,.55)' : 'rgba(255,255,255,.7)',
    linha: escuro ? 'rgba(255,255,255,.26)' : 'rgba(0,0,0,.14)',
  };
}

/**
 * O fundo do anúncio, recortado nos cantos pelo `clip-path`: o `overflow: hidden` com cantos redondos não chega no
 * Chrome quando lá dentro há camadas desfocadas a girar ou com `mix-blend-mode` (o duotom), e os cantos apareciam
 * quadrados. O `clip-path` corta tudo, também a sombra: quem quer sombra põe-na por fora (o cartão flutuante).
 */
function Moldura({ cores, rotulo, className, raio = '28px', imagemDeFundo = '', calma = false, children }) {
  const [a, b, c] = cores.auroras;
  return (
    <section
      aria-label={rotulo}
      className={cn('relative isolate overflow-hidden', className)}
      style={{ background: cores.fundo, color: cores.texto, borderRadius: raio, clipPath: `inset(0 round ${raio})` }}
      data-anuncio=""
    >
      {/* A capa do livro, desfocada, a tingir o lado do visual: as cores do anúncio são também as do livro. */}
      {imagemDeFundo && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-y-1/4 -right-[6%] left-[34%] bg-cover bg-center opacity-45 blur-3xl saturate-150"
          style={{ backgroundImage: `url("${imagemDeFundo}")`, maskImage: 'linear-gradient(90deg, transparent, #000 60%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 60%)' }}
        />
      )}
      <span aria-hidden="true" className="anuncio-aurora" style={{ background: a, top: '-46%', left: '-16%', opacity: calma ? 0.4 : 0.5 }} />
      {/* A luz da cor de destaque fica atrás do visual, pequena: espalhada por cima do azul dava castanho. */}
      {!calma && <span aria-hidden="true" className="anuncio-aurora" style={{ background: b, width: '26%', top: '4%', right: '-2%', opacity: 0.4, animationDelay: '-6s' }} />}
      <span aria-hidden="true" className="anuncio-aurora" style={{ background: c, width: '44%', bottom: '-62%', right: '18%', opacity: 0.3, animationDelay: '-12s' }} />
      <span aria-hidden="true" className="anuncio-grao" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{ boxShadow: `inset 0 1px 0 ${cores.linha}, inset 0 0 0 1px ${cores.linha}` }}
      />
      {children}
    </section>
  );
}

function Etiqueta({ texto, cores, className, pequena = false }) {
  if (!texto) return null;
  return (
    <span
      className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full font-semibold uppercase backdrop-blur-md', pequena ? 'px-2.5 py-0.5 text-[10px] tracking-[0.1em]' : 'px-3 py-1 text-[11px] tracking-[0.12em]', className)}
      style={{ background: cores.vidro, border: `1px solid ${cores.linha}`, color: cores.texto }}
    >
      {!pequena && <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: cores.destaque }} aria-hidden="true" />}
      <span className="truncate">{texto}</span>
    </span>
  );
}

function Botao({ anuncio, cores, compacto = false, larga = false }) {
  const destino = destinoDoAnuncio(anuncio);
  if (!destino) return null;
  const texto = anuncio.conteudo?.botao || 'Saber mais';
  const cls = cn(
    'group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full font-semibold transition-transform duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80',
    compacto ? 'px-4 py-2 text-sm' : 'min-h-11 px-6 py-2.5 text-base',
    larga && 'w-full',
  );
  const style = { background: cores.destaque, color: cores.sobreDestaque, boxShadow: `0 12px 30px -10px ${cores.destaque}cc` };
  const dentro = (
    <>
      <span className="anuncio-brilho" aria-hidden="true" />
      <span className="relative">{texto}</span>
      <ArrowRight className="relative h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </>
  );
  // as sugestões automáticas não têm uma linha na base de dados onde contar
  const clique = () => { if (!anuncio.automatico) registarClique(anuncio.id); };
  return destino.startsWith('/')
    ? <Link to={destino} className={cls} style={style} onClick={clique} data-anuncio-botao="">{dentro}</Link>
    : <a href={destino} target="_blank" rel="noopener noreferrer" className={cls} style={style} onClick={clique} data-anuncio-botao="">{dentro}</a>;
}

function Preco({ livro, cores, compacto = false }) {
  const { preco, promocao } = precoDoLivro(livro);
  if (!preco) return null;
  return (
    <p className={cn('flex flex-wrap items-baseline gap-x-3 gap-y-1', compacto && 'm-0')}>
      <span className={cn('font-bold tabular-nums', compacto ? 'text-lg' : 'text-2xl @2xl:text-3xl')} style={{ color: cores.texto }}>{kz(promocao ?? preco)}</span>
      {promocao != null && <span className="text-sm tabular-nums line-through" style={{ color: cores.suave }}>{kz(preco)}</span>}
    </p>
  );
}

// --- Os visuais ---------------------------------------------------------------------------------------------------

/** A capa a flutuar, em 3D, com o anel de luz por trás, a lombada, o brilho e a sombra no chão. */
function Capa3D({ livro, cores, largura = 'clamp(6.25rem, 18cqw, 11.5rem)', comDesconto = true, quieta = false }) {
  const capa = capaDoLivro(livro);
  const { desconto } = precoDoLivro(livro);
  return (
    <div className="relative" style={{ width: largura }}>
      {!quieta && <div
        aria-hidden="true"
        className="anuncio-girar absolute -inset-[22%] rounded-full opacity-70"
        style={{ background: `conic-gradient(from 0deg, ${cores.destaque}, transparent 28%, ${cores.auroras[0]} 52%, transparent 76%, ${cores.destaque})`, filter: 'blur(26px)' }}
      />}
      <div className={cn('relative', !quieta && 'anuncio-flutuar')} style={{ perspective: '1100px' }}>
        <div className="relative" style={{ transform: 'rotateY(-17deg) rotateX(5deg)', transformStyle: 'preserve-3d' }}>
          {capa ? (
            <img
              src={capa}
              alt={livro?.title ? `Capa de ${livro.title}` : 'Capa do livro'}
              className="block w-full rounded-l-[3px] rounded-r-lg object-cover"
              style={{ aspectRatio: '2 / 3', boxShadow: quieta ? '10px 14px 26px -10px rgba(0,0,0,.55), 1px 1px 0 rgba(0,0,0,.25)' : '18px 26px 50px -12px rgba(0,0,0,.6), 2px 2px 0 rgba(0,0,0,.25)' }}
              loading="lazy"
            />
          ) : (
            <div className={cn('grid w-full place-items-center overflow-hidden rounded-l-[3px] rounded-r-lg text-center font-serif font-bold', quieta ? 'p-2 text-xs' : 'p-4 text-lg')}
              style={{ aspectRatio: '2 / 3', background: cores.vidroForte, color: cores.texto, boxShadow: '18px 26px 50px -12px rgba(0,0,0,.6)' }}>
              {livro?.title || 'O livro'}
            </div>
          )}
          <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[7%] rounded-l-[3px]"
            style={{ background: 'linear-gradient(90deg, rgba(0,0,0,.38), rgba(255,255,255,.18) 55%, transparent)' }} />
          <span aria-hidden="true" className="absolute inset-0 rounded-l-[3px] rounded-r-lg"
            style={{ background: 'linear-gradient(118deg, rgba(255,255,255,.34) 0%, rgba(255,255,255,0) 38%)' }} />
        </div>
      </div>
      {comDesconto && desconto != null && (
        <span className={cn('absolute grid rotate-12 place-items-center rounded-full font-black shadow-2xl', quieta ? '-right-3 -top-3 size-11 text-xs' : '-right-4 -top-4 size-16 text-sm')}
          style={{ background: cores.destaque, color: cores.sobreDestaque }}>
          −{desconto}%
        </span>
      )}
      {!quieta && <span aria-hidden="true" className="mx-auto mt-5 block h-4 w-3/4 rounded-[50%] bg-black/40 blur-md" />}
    </div>
  );
}

/** O retrato em arco: o anel de luz a girar, a fotografia ao natural ou em duotom, a vinheta e a legenda em vidro. */
function Retrato({ foto, legenda, cores, tratamento = 'natural', largura = 'clamp(7rem, 22cqw, 13.5rem)' }) {
  const duotom = tratamento === 'duotom';
  return (
    <div className="relative" style={{ width: largura }}>
      <div
        aria-hidden="true"
        className="anuncio-girar absolute -inset-[9%] rounded-t-full rounded-b-[40px] opacity-80"
        style={{ background: `conic-gradient(${cores.destaque}, ${cores.auroras[0]}, ${cores.auroras[2] || cores.destaque}, ${cores.destaque})`, filter: 'blur(20px)' }}
      />
      <div className="anuncio-flutuar relative">
        <div
          className="relative overflow-hidden rounded-t-full rounded-b-[34px]"
          style={{
            aspectRatio: '3 / 4',
            border: `3px solid ${cores.linha}`,
            background: duotom ? `linear-gradient(160deg, ${cores.auroras[0]}, ${cores.destaque})` : cores.vidroForte,
            boxShadow: '0 30px 60px -20px rgba(0,0,0,.55)',
          }}
        >
          {foto ? (
            <img
              src={foto}
              alt={legenda ? `Fotografia de ${legenda}` : 'Fotografia'}
              className="h-full w-full object-cover"
              style={duotom ? { mixBlendMode: 'luminosity', filter: 'contrast(1.12) brightness(1.06)' } : undefined}
              loading="lazy"
            />
          ) : (
            <span className="grid h-full w-full place-items-center font-serif text-5xl font-bold opacity-60">“</span>
          )}
          <span aria-hidden="true" className="absolute inset-0"
            style={{ background: 'radial-gradient(130% 85% at 50% 8%, transparent 58%, rgba(0,0,0,.42) 100%)' }} />
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1/3"
            style={{ background: 'linear-gradient(180deg, rgba(255,255,255,.22), transparent)' }} />
        </div>
      </div>
      {legenda && (
        <span
          className="absolute -bottom-4 left-1/2 max-w-[calc(100%+3rem)] -translate-x-1/2 truncate whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold shadow-xl backdrop-blur-md"
          style={{ background: cores.vidroForte, color: cores.texto, border: `1px solid ${cores.linha}` }}
        >
          {legenda}
        </span>
      )}
    </div>
  );
}

/** O telemóvel com a aplicação: uma imagem carregada, ou um ecrã desenhado com as cores do estilo. */
function Telemovel({ imagem, cores, largura = 'clamp(5.75rem, 14cqw, 9.5rem)' }) {
  return (
    <div className="relative" style={{ width: largura }}>
      <div aria-hidden="true" className="absolute -inset-[18%] rounded-full opacity-60"
        style={{ background: `radial-gradient(circle, ${cores.destaque}, transparent 65%)`, filter: 'blur(24px)' }} />
      <div className="anuncio-flutuar relative rounded-[2.2rem] p-2 shadow-2xl" style={{ aspectRatio: '9 / 19', background: '#0b0b12', boxShadow: '0 30px 60px -18px rgba(0,0,0,.65), inset 0 0 0 2px rgba(255,255,255,.08)' }}>
        <span aria-hidden="true" className="absolute left-1/2 top-[3%] z-10 h-[2.4%] w-[36%] -translate-x-1/2 rounded-full bg-black" />
        <div className="relative h-full w-full overflow-hidden rounded-[1.75rem]" style={{ background: cores.fundo }}>
          {imagem ? (
            <img src={imagem} alt="A aplicação da livraria" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full flex-col gap-2 p-3 pt-9" aria-hidden="true">
              <span className="h-2.5 w-2/3 rounded-full" style={{ background: cores.texto, opacity: 0.85 }} />
              <span className="h-2 w-1/2 rounded-full" style={{ background: cores.texto, opacity: 0.45 }} />
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className="rounded-md" style={{ aspectRatio: '2 / 3', background: i % 2 ? cores.vidro : cores.destaque, opacity: i % 2 ? 1 : 0.85 }} />
                ))}
              </div>
              <span className="mt-auto h-7 rounded-xl" style={{ background: cores.destaque }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** A campanha: a imagem num arco a flutuar, ou órbitas de luz a girar. */
function Orbitas({ imagem, cores, largura = 'clamp(7rem, 22cqw, 13.5rem)' }) {
  if (imagem) {
    return (
      <div className="relative" style={{ width: largura }}>
        <div aria-hidden="true" className="anuncio-girar absolute -inset-[10%] rounded-[44%] opacity-80"
          style={{ background: `conic-gradient(${cores.destaque}, transparent 40%, ${cores.auroras[0]}, transparent 85%, ${cores.destaque})`, filter: 'blur(22px)' }} />
        <img src={imagem} alt="" className="anuncio-flutuar relative w-full rounded-[38%_38%_32px_32px] object-cover"
          style={{ aspectRatio: '4 / 5', border: `3px solid ${cores.linha}`, boxShadow: '0 30px 60px -20px rgba(0,0,0,.55)' }} loading="lazy" />
      </div>
    );
  }
  return (
    <div className="relative aspect-square" style={{ width: largura }} aria-hidden="true">
      {[1, 0.72, 0.46].map((escala, i) => (
        <div key={escala} className="anuncio-girar absolute rounded-full"
          style={{ inset: `${(1 - escala) * 50}%`, border: `1px solid ${cores.linha}`, animationDuration: `${18 + i * 7}s`, animationDirection: i % 2 ? 'reverse' : 'normal' }}>
          <span className="absolute -top-2 left-1/2 size-4 -translate-x-1/2 rounded-full"
            style={{ background: i === 1 ? cores.destaque : cores.auroras[i] || cores.destaque, boxShadow: `0 0 18px 4px ${cores.destaque}88` }} />
        </div>
      ))}
      <div className="absolute inset-[34%] rounded-full" style={{ background: `radial-gradient(circle at 35% 30%, #ffffff, ${cores.destaque} 45%, ${cores.auroras[0]})`, boxShadow: `0 0 60px 10px ${cores.destaque}66` }} />
    </div>
  );
}

/** Os desenhos dos serviços da livraria (lib/sugestoesDaLivraria.js). */
const SIMBOLOS = { biblioteca: Library, plano: CalendarCheck, loja: Store, colportor: HandHeart, comunidade: MessagesSquare };

/** Um serviço: o desenho num azulejo de vidro, com a luz do estilo por trás. */
function Simbolo({ icone, cores, largura }) {
  const Desenho = SIMBOLOS[icone] || BookOpen;
  return (
    <div className="relative grid aspect-square place-items-center rounded-[28%]" style={{ width: largura, background: cores.vidro, border: `1px solid ${cores.linha}` }} aria-hidden="true">
      <span className="absolute inset-[18%] rounded-full opacity-50 blur-xl" style={{ background: cores.destaque }} />
      <Desenho className="relative size-1/2" style={{ color: cores.destaque }} />
    </div>
  );
}

// --- O que cada modelo mostra ---------------------------------------------------------------------------------------

/** Os textos e o visual de um anúncio, já com os dados do livro e do colportor. */
function partes(anuncio) {
  const c = anuncio.conteudo || {};
  const livro = c.livro || null;
  const colportor = c.colportor || null;
  const legendaColportor = colportor ? [colportor.nome, colportor.provincia].filter(Boolean).join(' · ') : '';
  return {
    etiqueta: c.etiqueta || '',
    titulo: c.titulo || (anuncio.modelo === 'livro' ? livro?.title || '' : ''),
    subtitulo: anuncio.modelo === 'livro' && livro?.author ? livro.author : '',
    texto: c.texto || '',
    livro,
    foto: colportor?.foto || c.imagem || '',
    legenda: c.legenda || legendaColportor,
    tratamento: c.tratamento === 'duotom' ? 'duotom' : 'natural',
    imagem: c.imagem || '',
    icone: c.icone || '',
  };
}

function Visual({ anuncio, cores, p, tamanho }) {
  const larguras = {
    grande: { livro: undefined, rosto: undefined, app: undefined, campanha: undefined },
    medio: { livro: '8.5rem', rosto: '9.5rem', app: '7.5rem', campanha: '9.5rem' },
    // o cartão numa coluna e a banda fina: cresce com a largura do espaço
    compacto: { livro: 'clamp(5rem, 9cqw, 6.75rem)', rosto: 'clamp(5rem, 9cqw, 7rem)', app: 'clamp(4rem, 7cqw, 5rem)', campanha: 'clamp(4rem, 9cqw, 6.5rem)' },
    pequeno: { livro: '4.5rem', rosto: '4.75rem', app: '3.75rem', campanha: '4.75rem' },
  }[tamanho] || {};
  switch (anuncio.modelo) {
    case 'livro': return <Capa3D livro={p.livro} cores={cores} largura={larguras.livro} comDesconto={tamanho !== 'pequeno'} quieta={tamanho === 'compacto'} />;
    case 'rosto': {
      // na coluna estreita, só o nome; no cartão pequeno, nada (o título diz o resto)
      const legenda = ['pequeno', 'compacto'].includes(tamanho) ? '' : tamanho === 'medio' ? p.legenda.split('·')[0].trim() : p.legenda;
      return <Retrato foto={p.foto} legenda={legenda} cores={cores} tratamento={p.tratamento} largura={larguras.rosto} />;
    }
    case 'app': return <Telemovel imagem={p.imagem} cores={cores} largura={larguras.app} />;
    case 'campanha': return p.icone && !p.imagem ? <Simbolo icone={p.icone} cores={cores} largura={larguras.campanha || '6rem'} /> : <Orbitas imagem={p.imagem} cores={cores} largura={larguras.campanha} />;
    default: return null;
  }
}

function Bloco({ anuncio, cores, p }) {
  if (anuncio.modelo === 'faixa') {
    return (
      <Moldura cores={cores} rotulo={p.titulo || 'Aviso da livraria'} className="@container" raio="16px">
        <span className="anuncio-brilho opacity-40" aria-hidden="true" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5 @lg:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Etiqueta texto={p.etiqueta} cores={cores} />
            <p className="min-w-0 font-semibold leading-snug @lg:text-lg">{p.titulo}</p>
          </div>
          <Botao anuncio={anuncio} cores={cores} compacto />
        </div>
      </Moldura>
    );
  }
  const retrato = anuncio.modelo === 'rosto';
  return (
    // @container: a banda adapta-se ao espaço onde está (a página, a pré-visualização do telemóvel no painel), e não
    // ao tamanho do ecrã.
    // Num espaço estreito, o título fica ao lado do visual e o texto, o preço e o botão por baixo, à largura toda;
    // com espaço, o visual ocupa as duas filas. Empilhado, o anúncio enchia o ecrã do telemóvel.
    <Moldura cores={cores} rotulo={p.titulo || 'Destaque da livraria'} className="@container" raio="24px" imagemDeFundo={anuncio.modelo === 'livro' ? capaDoLivro(p.livro) : p.imagem}>
      {/* As duas filas repartem por igual a altura do visual: o texto fica ao meio dele, e não encostado ao fundo. */}
      <div className={cn(
        'relative z-10 grid items-center gap-x-5 gap-y-5 px-5 py-6 @lg:px-8 @2xl:gap-x-14 @2xl:gap-y-4 @2xl:py-7 @4xl:px-14',
        retrato
          ? 'grid-cols-[auto_minmax(0,1fr)] @2xl:grid-cols-[auto_minmax(0,1fr)]'
          : 'grid-cols-[minmax(0,1fr)_auto]',
      )}>
        <div className={cn('anuncio-entrar min-w-0 max-w-xl @2xl:self-end', retrato && 'order-2')}>
          <Etiqueta texto={p.etiqueta} cores={cores} />
          {p.titulo && (
            <h2 className="mt-3 text-balance font-serif text-2xl font-bold leading-[1.1] tracking-tight @lg:text-3xl @4xl:text-5xl/[1.08]" style={{ color: cores.texto }}>
              {p.titulo}
            </h2>
          )}
          {p.subtitulo && <p className="mt-1.5 text-sm font-medium @2xl:text-base" style={{ color: cores.suave }}>{p.subtitulo}</p>}
        </div>
        <div className={cn('flex justify-center pr-2 @2xl:row-span-2 @2xl:pr-0', retrato ? 'order-1 pb-3 pl-2 @2xl:justify-start' : '@2xl:justify-end @4xl:pr-10')}>
          <Visual anuncio={anuncio} cores={cores} p={p} tamanho="grande" />
        </div>
        <div className={cn('anuncio-entrar col-span-2 min-w-0 max-w-xl @2xl:col-span-1 @2xl:self-start', retrato && 'order-3')}>
          {p.texto && <p className="max-w-prose text-sm leading-relaxed @lg:text-base" style={{ color: cores.suave }}>{p.texto}</p>}
          <div className={cn('flex flex-wrap items-center gap-x-6 gap-y-3', p.texto && 'mt-4')}>
            {anuncio.modelo === 'livro' && <Preco livro={p.livro} cores={cores} />}
            <Botao anuncio={anuncio} cores={cores} />
          </div>
        </div>
      </div>
    </Moldura>
  );
}

/**
 * O cartão das colunas e das grelhas. Estreito (uma coluna), o visual fica ao lado do título e o botão por baixo; com
 * largura, passa a uma banda fina de uma linha: o visual, o texto e, à direita, o preço e o botão. Quieto: sem o anel a
 * girar nem a capa a flutuar, porque está ao lado do que a pessoa veio fazer.
 */
function Compacto({ anuncio, cores, p }) {
  if (anuncio.modelo === 'faixa') return <Bloco anuncio={anuncio} cores={cores} p={p} />;
  return (
    <Moldura cores={cores} rotulo={p.titulo || 'Sugestão da livraria'} className="@container h-full" raio="20px" calma
      imagemDeFundo={anuncio.modelo === 'livro' ? capaDoLivro(p.livro) : ''}>
      <div className="relative z-10 grid h-full grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-x-4 gap-y-4 p-5 @2xl:grid-cols-[auto_minmax(0,1fr)_auto] @2xl:gap-x-8 @2xl:gap-y-1.5 @2xl:px-8 @4xl:gap-x-10 @4xl:px-10">
        <div className="self-start @2xl:row-span-2 @2xl:self-center"><Visual anuncio={anuncio} cores={cores} p={p} tamanho="compacto" /></div>
        <div className="min-w-0 @2xl:self-end">
          <Etiqueta texto={p.etiqueta} cores={cores} pequena />
          {p.titulo && <h2 className="mt-1.5 line-clamp-3 text-balance font-serif text-lg font-bold leading-snug @2xl:line-clamp-2 @2xl:text-2xl @2xl:leading-tight" style={{ color: cores.texto }}>{p.titulo}</h2>}
          {p.subtitulo && <p className="mt-0.5 truncate text-sm" style={{ color: cores.suave }}>{p.subtitulo}</p>}
        </div>
        {p.texto && <p className="col-span-2 line-clamp-3 text-sm leading-relaxed @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-2 @2xl:line-clamp-2 @2xl:self-start" style={{ color: cores.suave }}>{p.texto}</p>}
        <div className="col-span-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 @2xl:col-span-1 @2xl:col-start-3 @2xl:row-span-2 @2xl:row-start-1 @2xl:flex-col @2xl:items-end @2xl:justify-center">
          {anuncio.modelo === 'livro' && <Preco livro={p.livro} cores={cores} compacto />}
          <Botao anuncio={anuncio} cores={cores} compacto />
        </div>
      </div>
    </Moldura>
  );
}

function Lateral({ anuncio, cores, p }) {
  return (
    <Moldura cores={cores} rotulo={p.titulo || 'Destaque da livraria'} className="w-[200px]" raio="26px">
      <div className="relative z-10 flex flex-col items-center gap-4 px-4 pb-5 pt-6 text-center">
        <Etiqueta texto={p.etiqueta} cores={cores} />
        {anuncio.modelo !== 'faixa' && <div className="flex justify-center pb-2"><Visual anuncio={anuncio} cores={cores} p={p} tamanho="medio" /></div>}
        {p.titulo && <p className="text-balance font-serif text-xl font-bold leading-tight">{p.titulo}</p>}
        {p.texto && <p className="line-clamp-4 text-sm leading-snug" style={{ color: cores.suave }}>{p.texto}</p>}
        {anuncio.modelo === 'livro' && <Preco livro={p.livro} cores={cores} compacto />}
        <Botao anuncio={anuncio} cores={cores} compacto larga />
      </div>
    </Moldura>
  );
}

function Flutuante({ anuncio, cores, p, onFechar }) {
  return (
    // a sombra por fora: o clip-path da moldura cortava-a
    <div className="w-[min(22rem,calc(100vw-2rem))] rounded-3xl shadow-2xl">
    <Moldura cores={cores} rotulo={p.titulo || 'Destaque da livraria'} raio="24px">
      {onFechar && (
        <button
          type="button"
          onClick={onFechar}
          className="absolute right-2.5 top-2.5 z-20 grid size-8 place-items-center rounded-full backdrop-blur-md transition-transform hover:scale-105"
          style={{ background: cores.vidro, color: cores.texto, border: `1px solid ${cores.linha}` }}
          aria-label="Fechar o destaque"
          data-anuncio-fechar=""
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <div className="relative z-10 flex items-center gap-4 p-4 pr-11">
        {anuncio.modelo !== 'faixa' && <div className="shrink-0"><Visual anuncio={anuncio} cores={cores} p={p} tamanho="pequeno" /></div>}
        <div className="min-w-0">
          <Etiqueta texto={p.etiqueta} cores={cores} />
          {p.titulo && <p className="mt-2 line-clamp-2 font-serif text-lg font-bold leading-snug">{p.titulo}</p>}
          {anuncio.modelo === 'livro' && <div className="mt-2"><Preco livro={p.livro} cores={cores} compacto /></div>}
          <div className="mt-3"><Botao anuncio={anuncio} cores={cores} compacto /></div>
        </div>
      </div>
    </Moldura>
    </div>
  );
}

/**
 * @param {object} p
 * @param {object} p.anuncio  como a anuncios_publicos() o devolve (com conteudo.livro e conteudo.colportor)
 * @param {'bloco'|'compacto'|'lateral'|'flutuante'} [p.formato]
 * @param {() => void} [p.onFechar]  só no flutuante
 */
export default function Anuncio({ anuncio, formato = 'bloco', onFechar }) {
  if (!anuncio) return null;
  const cores = coresDe(anuncio.estilo);
  const p = partes(anuncio);
  if (formato === 'compacto') return <Compacto anuncio={anuncio} cores={cores} p={p} />;
  if (formato === 'lateral') return <Lateral anuncio={anuncio} cores={cores} p={p} />;
  if (formato === 'flutuante') return <Flutuante anuncio={anuncio} cores={cores} p={p} onFechar={onFechar} />;
  return <Bloco anuncio={anuncio} cores={cores} p={p} />;
}
