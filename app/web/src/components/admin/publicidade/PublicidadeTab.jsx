// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Copy, ImagePlus, Loader2, MousePointerClick, Pencil, Plus, Search, Trash2, X } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Pill } from '@/components/admin/igreja/registryUi';
import Anuncio, { capaDoLivro } from '@/components/anuncios/Anuncio';
import { useToast } from '@/hooks/use-toast';
import {
  CAMPOS, ESTADOS, ESTILOS, MODELOS, MODELOS_PRONTOS, espacosPorGrupo, estadoDoAnuncio, kz, nomeDoEspaco, previsaoDoAnuncio, validarAnuncio,
} from '@/lib/anuncios';
import {
  apagarAnuncio, carregarImagemAnuncio, colportoresParaPublicidade, gravarAnuncio, listarAnuncios, procurarLivros, sugestoesAutomaticas,
} from '@/lib/anunciosApi';
import { ESPACOS_COM_SUGESTOES } from '@/lib/sugestoesDaLivraria';
import { supabase } from '@/lib/supabaseClient';
import { cn } from '@/lib/utils';

/** Um livro de exemplo para as pré-visualizações da galeria (uma capa do próprio site). */
const LIVRO_EXEMPLO = { id: 'exemplo', title: 'O seu livro em destaque', author: 'O autor', cover: '/images/capas/LIV-036.jpg', price: 12000, sale_price: 9600 };

/** Enquanto o livro não se escolhe, a pré-visualização do editor mostra onde fica cada coisa (sem capa nem preço). */
const LIVRO_POR_ESCOLHER = { id: 'por-escolher', title: 'O título do livro', author: 'O autor' };

/** «2026-12-01T10:00» (o campo datetime-local) a partir de uma data da base, na hora deste computador. */
export function paraCampoDeData(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

/** A data do campo para a base (ISO), ou null. */
export function doCampoDeData(valor) {
  const t = Date.parse(valor || '');
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Um anúncio novo a partir de um modelo pronto (ou do modelo vazio). */
export function novoAPartirDe(pronto) {
  return {
    nome: pronto?.nome || 'Anúncio novo',
    modelo: pronto?.modelo || 'campanha',
    estilo: pronto?.estilo || 'noite',
    conteudo: { ...(pronto?.conteudo || {}) },
    posicoes: [...(pronto?.posicoes || [])],
    prioridade: 0,
    inicio: null,
    fim: null,
    activo: true,
  };
}

/**
 * Uma pré-visualização pequena: o anúncio no seu tamanho (`largura`), reduzido com `scale`. Sem `escala`, ocupa a
 * largura da coluna onde está (a escala é a largura da coluna a dividir pela do anúncio) e acompanha-a quando a
 * janela muda. O anúncio fica em posição absoluta, para os seus 1200 px não alargarem a coluna no telemóvel; por
 * isso a altura mede-se (o que se reduz com transform continua a ocupar o tamanho original). Como a banda se adapta
 * ao seu contentor, com 390 px de largura vê-se como no telemóvel.
 */
function Miniatura({ anuncio, formato = 'bloco', escala: fixa, largura = 1100 }) {
  const fora = useRef(null);
  const interior = useRef(null);
  const [medida, setMedida] = useState({ escala: fixa || 0, altura: 0 });
  useLayoutEffect(() => {
    const caixa = fora.current;
    const el = interior.current;
    if (!caixa || !el) return undefined;
    const medir = () => {
      const escala = fixa || caixa.clientWidth / largura;
      const altura = Math.ceil(el.offsetHeight * escala);
      setMedida((m) => (m.escala === escala && m.altura === altura ? m : { escala, altura }));
    };
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    if (!fixa) ro.observe(caixa);
    return () => ro.disconnect();
  }, [fixa, largura]);
  return (
    <div
      ref={fora}
      className={cn('pointer-events-none relative overflow-hidden', !fixa && 'w-full')}
      style={{ height: medida.altura || undefined, width: fixa ? largura * fixa : undefined }}
      aria-hidden="true"
      data-miniatura={fixa || 'auto'}
      data-largura={largura}
    >
      <div ref={interior} className="absolute left-0 top-0" style={{ width: largura, transform: `scale(${medida.escala})`, transformOrigin: 'top left' }} inert="">
        <Anuncio anuncio={anuncio} formato={formato} />
      </div>
    </div>
  );
}

function Galeria({ onEscolher }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-galeria-modelos="">
      {MODELOS_PRONTOS.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onEscolher(m)}
          className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex aspect-video w-full items-center overflow-hidden bg-muted/40 p-3">
            <Miniatura anuncio={previsaoDoAnuncio({ ...novoAPartirDe(m), id: m.id }, { livro: LIVRO_EXEMPLO })} />
          </div>
          <div className="space-y-1 p-4">
            <p className="font-semibold">{m.nome}</p>
            <p className="text-sm text-muted-foreground">{MODELOS[m.modelo].descricao}</p>
            <p className="text-xs text-muted-foreground">
              {ESTILOS[m.estilo].nome} · {m.posicoes.map(nomeDoEspaco).join(' · ')}
            </p>
          </div>
        </button>
      ))}
    </div>
  );
}

function EscolherEstilo({ valor, onMudar }) {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 lg:grid-cols-4" role="radiogroup" aria-label="Estilo de cores">
      {Object.entries(ESTILOS).map(([id, e]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={valor === id}
          onClick={() => onMudar(id)}
          className={cn('flex flex-col items-center gap-1 rounded-xl p-1.5 text-[11px] transition', valor === id ? 'ring-2 ring-primary' : 'hover:bg-muted')}
          title={e.nome}
        >
          <span className="h-9 w-full rounded-lg shadow-inner" style={{ background: e.fundo }}>
            <span className="ml-auto mr-1 mt-1 block size-3 rounded-full" style={{ background: e.destaque }} />
          </span>
          <span className="line-clamp-2 w-full text-center leading-tight text-muted-foreground">{e.nome}</span>
        </button>
      ))}
    </div>
  );
}

function EscolherLivro({ livro, onEscolher }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState([]);
  const [aProcurar, setAProcurar] = useState(false);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      setAProcurar(true);
      try {
        const r = await procurarLivros(texto);
        if (vivo) setResultados(r);
      } catch {
        if (vivo) setResultados([]);
      } finally {
        if (vivo) setAProcurar(false);
      }
    }, 300);
    return () => { vivo = false; clearTimeout(t); };
  }, [texto]);
  return (
    <div className="space-y-2">
      {livro && (
        <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-2">
          {capaDoLivro(livro) && <img src={capaDoLivro(livro)} alt="" className="h-14 w-10 rounded object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{livro.title}</p>
            <p className="text-xs text-muted-foreground">{kz(livro.sale_price || livro.price)}{livro.sale_price ? ' (em promoção)' : ''}</p>
          </div>
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Procurar pelo título ou pelo autor" className="pl-9" aria-label="Procurar o livro" />
      </div>
      <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border">
        {aProcurar && !resultados.length && <li className="p-3 text-sm text-muted-foreground">A procurar…</li>}
        {!aProcurar && !resultados.length && <li className="p-3 text-sm text-muted-foreground">Nenhum livro à venda com esse texto.</li>}
        {resultados.map((b) => (
          <li key={b.id}>
            <button type="button" onClick={() => onEscolher(b)} className={cn('flex w-full items-center gap-3 p-2 text-left hover:bg-muted', livro?.id === b.id && 'bg-primary/5')}>
              {capaDoLivro(b) ? <img src={capaDoLivro(b)} alt="" className="h-12 w-8 shrink-0 rounded object-cover" loading="lazy" /> : <span className="h-12 w-8 shrink-0 rounded bg-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{b.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{b.author || '—'} · {kz(b.sale_price || b.price)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CarregarImagem({ pasta, rosto = false, imagem, onMudar }) {
  const entrada = useRef(null);
  const [aCarregar, setACarregar] = useState(false);
  const [erro, setErro] = useState('');
  const escolher = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErro('');
    setACarregar(true);
    try {
      onMudar(await carregarImagemAnuncio(pasta, f, { rosto }));
    } catch (err) {
      setErro(err.message);
    } finally {
      setACarregar(false);
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {imagem && <img src={imagem} alt="" className={cn('rounded-lg object-cover', rosto ? 'h-20 w-15' : 'h-16 w-24')} />}
        <Button type="button" size="sm" variant="outline" onClick={() => entrada.current?.click()} disabled={aCarregar}>
          {aCarregar ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
          {imagem ? 'Trocar a imagem' : rosto ? 'Carregar uma fotografia' : 'Carregar uma imagem'}
        </Button>
        {imagem && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onMudar('')}>
            <X className="h-4 w-4" aria-hidden="true" />Retirar
          </Button>
        )}
      </div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
      <input ref={entrada} type="file" accept="image/*" className="hidden" onChange={escolher} />
    </div>
  );
}

function EscolherRosto({ anuncio, colportor, onColportor, onImagem, pasta }) {
  const [colportores, setColportores] = useState(null);
  useEffect(() => {
    let vivo = true;
    colportoresParaPublicidade().then((l) => { if (vivo) setColportores(l); });
    return () => { vivo = false; };
  }, []);
  const c = anuncio.conteudo || {};
  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">Um colportor que autorizou</p>
        <p className="text-xs text-muted-foreground">
          Só aparecem os colportores activos com fotografia e a autorização marcada na ficha («Pode aparecer na publicidade da
          livraria»). Se ele a retirar, o anúncio sai do site sozinho.
        </p>
        {colportores === null ? (
          <p className="mt-2 text-sm text-muted-foreground">A carregar…</p>
        ) : colportores.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Ainda nenhum colportor autorizou. Pode carregar uma fotografia abaixo.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {colportores.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onColportor(p)}
                className={cn('flex w-20 flex-col items-center gap-1 rounded-xl p-1.5 text-xs transition', c.colportor_id === p.id ? 'ring-2 ring-primary' : 'hover:bg-muted')}
              >
                <img src={p.photo} alt="" className="h-20 w-15 rounded-lg object-cover" loading="lazy" />
                <span className="w-full truncate text-center">{p.full_name.split(/\s+/)[0]}</span>
              </button>
            ))}
          </div>
        )}
        {colportor && c.colportor_id && (
          <button type="button" className="mt-1 text-xs text-primary hover:underline" onClick={() => onColportor(null)}>Não usar um colportor</button>
        )}
      </div>
      <div>
        <p className="text-sm font-medium">Ou uma fotografia carregada</p>
        <p className="text-xs text-muted-foreground">De alguém que autorizou. Corta-se em 3:4, como as fotografias tipo passe.</p>
        <div className="mt-2">
          <CarregarImagem pasta={pasta} rosto imagem={c.colportor_id ? '' : c.imagem} onMudar={onImagem} />
        </div>
      </div>
    </div>
  );
}

const FORMATOS_PREVISAO = [
  { id: 'bloco', nome: 'Banda grande' },
  { id: 'banda', nome: 'Banda fina' },
  { id: 'coluna', nome: 'Cartão na coluna' },
  { id: 'telemovel', nome: 'No telemóvel' },
  { id: 'lateral', nome: 'Margem' },
  { id: 'flutuante', nome: 'Cartão flutuante' },
];

function Previsao({ anuncio }) {
  const [formato, setFormato] = useState('bloco');
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Ver como fica">
        {FORMATOS_PREVISAO.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={formato === f.id}
            onClick={() => setFormato(f.id)}
            className={cn('rounded-full px-3 py-1 text-sm transition', formato === f.id ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')}
          >
            {f.nome}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-muted/30 p-3" data-previsao={formato}>
        {formato === 'bloco' && <Miniatura anuncio={anuncio} largura={1200} />}
        {formato === 'banda' && <Miniatura anuncio={anuncio} formato="compacto" largura={900} />}
        {formato === 'coluna' && <div className="mx-auto w-72 max-w-full"><Anuncio anuncio={anuncio} formato="compacto" /></div>}
        {formato === 'telemovel' && (
          <div className="mx-auto w-fit overflow-hidden rounded-[1.6rem] border-[6px] border-neutral-900"><Miniatura anuncio={anuncio} escala={0.77} largura={390} /></div>
        )}
        {formato === 'lateral' && <div className="flex justify-center"><Anuncio anuncio={anuncio} formato="lateral" /></div>}
        {formato === 'flutuante' && <div className="flex justify-center py-4"><Anuncio anuncio={anuncio} formato="flutuante" onFechar={() => {}} /></div>}
      </div>
      <p className="text-xs text-muted-foreground">
        As cores e as auroras mexem-se devagar no site; quem pediu menos movimento ao telemóvel vê-as quietas.
      </p>
    </div>
  );
}

function Editor({ inicial, livroInicial, colportorInicial, onFechar, onGravado }) {
  const { toast } = useToast();
  const [a, setA] = useState(inicial);
  const [livro, setLivro] = useState(livroInicial || null);
  const [colportor, setColportor] = useState(colportorInicial || null);
  const [erros, setErros] = useState({});
  const [aGravar, setAGravar] = useState(false);
  // a pasta das imagens: a do anúncio, ou uma nova para um anúncio ainda por gravar
  const [pasta] = useState(() => inicial.id || (globalThis.crypto?.randomUUID?.() ?? `novo-${Date.now()}`));
  const set = (patch) => setA((x) => ({ ...x, ...patch }));
  const setC = (patch) => setA((x) => ({ ...x, conteudo: { ...x.conteudo, ...patch } }));
  const previsto = useMemo(() => previsaoDoAnuncio(a, { livro: livro || LIVRO_POR_ESCOLHER, colportor }), [a, livro, colportor]);
  const modelo = MODELOS[a.modelo];

  const alternarPosicao = (p) => set({ posicoes: a.posicoes.includes(p) ? a.posicoes.filter((x) => x !== p) : [...a.posicoes, p] });

  const gravar = async () => {
    const e = validarAnuncio(a);
    setErros(e);
    if (Object.keys(e).length) return;
    setAGravar(true);
    try {
      await gravarAnuncio(a);
      toast({ title: a.id ? 'Anúncio gravado.' : 'Anúncio criado.', description: a.activo && a.posicoes.length ? 'Já aparece no site (pode levar até 5 minutos).' : 'Ainda não aparece no site.' });
      onGravado();
    } catch (err) {
      setErros({ geral: err.message });
    } finally {
      setAGravar(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !aGravar && onFechar()}>
      <DialogContent className="max-h-[94vh] max-w-6xl overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle>{a.id ? 'Editar o anúncio' : 'Novo anúncio'}</DialogTitle>
          <DialogDescription>Troque os elementos (o livro, a fotografia, os textos e as cores) e veja ao lado como fica.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="anuncio-nome">Nome (só a equipa o vê)</Label>
              <Input id="anuncio-nome" value={a.nome} onChange={(e) => set({ nome: e.target.value })} maxLength={120} />
              {erros.nome && <p className="text-xs text-destructive">{erros.nome}</p>}
            </div>

            <div className="space-y-1.5">
              <Label>Modelo</Label>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(MODELOS).map(([id, m]) => (
                  <button key={id} type="button" onClick={() => set({ modelo: id })}
                    className={cn('rounded-full px-3 py-1 text-sm transition', a.modelo === id ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')}>
                    {m.nome}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{modelo?.descricao}</p>
            </div>

            <div className="space-y-1.5">
              <Label>Estilo de cores</Label>
              <EscolherEstilo valor={a.estilo} onMudar={(estilo) => set({ estilo })} />
            </div>

            {a.modelo === 'livro' && (
              <div className="space-y-1.5">
                <Label>O livro</Label>
                <EscolherLivro livro={livro} onEscolher={(b) => { setLivro(b); setC({ produto_id: b.id }); }} />
                <p className="text-xs text-muted-foreground">A capa, o preço e a promoção vêm do catálogo. Se o livro deixar de estar à venda, o anúncio sai do site.</p>
                {erros.produto_id && <p className="text-xs text-destructive">{erros.produto_id}</p>}
              </div>
            )}

            {a.modelo === 'rosto' && (
              <div className="space-y-2">
                <Label>O rosto</Label>
                <EscolherRosto
                  anuncio={a}
                  colportor={colportor}
                  pasta={pasta}
                  onColportor={(p) => { setColportor(p); setC({ colportor_id: p ? p.id : '', imagem: '' }); }}
                  onImagem={(url) => { setColportor(null); setC({ imagem: url, colportor_id: '' }); }}
                />
                <div className="flex flex-wrap gap-1.5">
                  {[['natural', 'Ao natural'], ['duotom', 'Duotom (nas cores do estilo)']].map(([id, nome]) => (
                    <button key={id} type="button" onClick={() => setC({ tratamento: id })}
                      className={cn('rounded-full px-3 py-1 text-sm transition', (a.conteudo.tratamento || 'natural') === id ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')}>
                      {nome}
                    </button>
                  ))}
                </div>
                {erros.imagem && <p className="text-xs text-destructive">{erros.imagem}</p>}
              </div>
            )}

            {(a.modelo === 'campanha' || a.modelo === 'app') && (
              <div className="space-y-1.5">
                <Label>Imagem (opcional)</Label>
                <CarregarImagem pasta={pasta} imagem={a.conteudo.imagem} onMudar={(url) => setC({ imagem: url })} />
                <p className="text-xs text-muted-foreground">
                  {a.modelo === 'app' ? 'Uma imagem do ecrã da aplicação; sem ela, o telemóvel mostra um ecrã desenhado.' : 'Sem imagem, aparecem órbitas de luz nas cores do estilo.'}
                </p>
              </div>
            )}

            {modelo?.campos.map((k) => {
              const def = CAMPOS[k];
              const longo = k === 'texto';
              const Campo = longo ? Textarea : Input;
              return (
                <div key={k} className="space-y-1.5">
                  <Label htmlFor={`anuncio-${k}`}>{def.nome}</Label>
                  <Campo
                    id={`anuncio-${k}`}
                    value={a.conteudo[k] || ''}
                    onChange={(e) => setC({ [k]: e.target.value })}
                    maxLength={def.max}
                    placeholder={k === 'titulo' && a.modelo === 'livro' ? 'Vazio: o título do livro' : def.exemplo}
                    rows={longo ? 3 : undefined}
                  />
                  {erros[k] && <p className="text-xs text-destructive">{erros[k]}</p>}
                  {k === 'link' && <p className="text-xs text-muted-foreground">Um caminho do site (/shop, /colportor/candidatura) ou um endereço https.</p>}
                </div>
              );
            })}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Onde aparece</legend>
              {espacosPorGrupo().map(([grupo, espacos]) => (
                <div key={grupo} role="group" aria-label={grupo} className="space-y-1.5 border-t border-border pt-2 first-of-type:border-t-0 first-of-type:pt-0">
                  <p className="text-xs font-medium text-muted-foreground">{grupo}</p>
                  {espacos.map(([id, p]) => (
                    <label key={id} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" className="mt-1" checked={a.posicoes.includes(id)} onChange={() => alternarPosicao(id)} />
                      <span>{p.nome}</span>
                    </label>
                  ))}
                </div>
              ))}
              <p className="text-xs text-muted-foreground">As margens só aparecem em ecrãs largos (1760 px ou mais); o cartão flutuante, só no computador e no tablet.</p>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="anuncio-inicio">Começa</Label>
                <Input id="anuncio-inicio" type="datetime-local" value={paraCampoDeData(a.inicio)} onChange={(e) => set({ inicio: doCampoDeData(e.target.value) })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="anuncio-fim">Acaba</Label>
                <Input id="anuncio-fim" type="datetime-local" value={paraCampoDeData(a.fim)} onChange={(e) => set({ fim: doCampoDeData(e.target.value) })} />
                {erros.fim && <p className="text-xs text-destructive">{erros.fim}</p>}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="anuncio-prioridade">Prioridade</Label>
                <Input id="anuncio-prioridade" type="number" min={-100} max={100} value={a.prioridade} onChange={(e) => set({ prioridade: e.target.value })} />
                <p className="text-xs text-muted-foreground">No mesmo espaço, aparecem os de mais prioridade; com a mesma, rodam.</p>
              </div>
              <label className="flex items-center gap-2 self-center text-sm">
                <Switch checked={a.activo} onCheckedChange={(v) => set({ activo: v })} />
                Ligado
              </label>
            </div>
            {erros.geral && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erros.geral}</p>}
          </div>

          <div className="space-y-3 lg:sticky lg:top-0 lg:self-start">
            <Previsao anuncio={previsto} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={aGravar}>Cancelar</Button>
          <Button onClick={gravar} disabled={aGravar}>
            {aGravar && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {a.id ? 'Gravar' : 'Criar o anúncio'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Quem ocupa cada espaço do site, por página: os anúncios que estão no ar, as sugestões automáticas ou nada. Um espaço
 * por ocupar abre um anúncio novo já marcado para ele. O interruptor liga e desliga as sugestões.
 */
function OsEspacos({ lista, sugestoes, onSugestoes, onNovo, onAbrir }) {
  const noAr = lista.filter((a) => estadoDoAnuncio(a) === 'activo');
  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5" aria-labelledby="publicidade-espacos" data-espacos="">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <h2 id="publicidade-espacos" className="font-semibold">Quem ocupa cada espaço</h2>
        {sugestoes !== null && (
          <label className="flex max-w-lg items-start gap-3 text-sm">
            <Switch checked={sugestoes} onCheckedChange={onSugestoes} aria-label="Sugestões automáticas" />
            <span>
              <span className="font-medium">Sugestões automáticas</span>
              <span className="block text-xs text-muted-foreground">Num espaço sem anúncio, uma promoção do catálogo ou um serviço da livraria.</span>
            </span>
          </label>
        )}
      </div>
      <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        {espacosPorGrupo().map(([grupo, espacos]) => (
          <div key={grupo}>
            <p className="text-xs font-medium text-muted-foreground">{grupo}</p>
            <ul className="mt-1 divide-y divide-border">
              {espacos.map(([id, p]) => {
                const anuncios = noAr.filter((a) => a.posicoes.includes(id));
                const automatico = !anuncios.length && sugestoes && ESPACOS_COM_SUGESTOES.includes(id);
                return (
                  <li key={id} className="flex items-start justify-between gap-3 py-2 text-sm" data-espaco={id}>
                    <span className="min-w-0">
                      <span className="block">{p.nome}</span>
                      {anuncios.length > 0 ? (
                        <span className="block text-xs">
                          {anuncios.map((a, i) => (
                            <React.Fragment key={a.id}>{i > 0 && ', '}<button type="button" className="font-medium text-primary hover:underline" onClick={() => onAbrir(a)}>{a.nome}</button></React.Fragment>
                          ))}
                        </span>
                      ) : (
                        <span className="block text-xs text-muted-foreground">{automatico ? 'Sugestão automática' : 'Vazio'}</span>
                      )}
                    </span>
                    {anuncios.length === 0 && (
                      <button type="button" onClick={() => onNovo(id)} aria-label={`Pôr um anúncio em ${nomeDoEspaco(id)}`} className="grid size-8 shrink-0 place-items-center rounded-full text-primary hover:bg-muted">
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Os livros e os colportores dos anúncios da lista, para as pré-visualizações (um pedido de cada). */
async function dadosDasPrevisoes(lista) {
  const livros = [...new Set(lista.map((a) => a.conteudo?.produto_id).filter(Boolean))];
  const colportores = [...new Set(lista.map((a) => a.conteudo?.colportor_id).filter(Boolean))];
  const [l, c] = await Promise.all([
    livros.length ? supabase.from('stock_books').select('id, title, author, cover, cover_image, price, sale_price').in('id', livros) : { data: [] },
    colportores.length ? supabase.from('colporteurs').select('id, full_name, photo, province_id').in('id', colportores) : { data: [] },
  ]);
  return {
    livros: new Map((l.data || []).map((x) => [x.id, x])),
    colportores: new Map((c.data || []).map((x) => [x.id, x])),
  };
}

export default function PublicidadeTab() {
  const { toast } = useToast();
  const [lista, setLista] = useState(null);
  const [dados, setDados] = useState({ livros: new Map(), colportores: new Map() });
  const [erro, setErro] = useState('');
  const [galeria, setGaleria] = useState(false);
  const [editar, setEditar] = useState(null);
  const [apagar, setApagar] = useState(null);
  // null: ainda não se sabe, ou a base ainda não tem as sugestões (não se mostra o interruptor)
  const [sugestoes, setSugestoes] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const l = await listarAnuncios();
      setLista(l);
      setErro('');
      setDados(await dadosDasPrevisoes(l).catch(() => ({ livros: new Map(), colportores: new Map() })));
    } catch (e) {
      setErro(e.message);
      setLista([]);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    let vivo = true;
    sugestoesAutomaticas().then((v) => { if (vivo) setSugestoes(v); }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const mudarSugestoes = async (ligar) => {
    setSugestoes(ligar);
    try {
      setSugestoes(await sugestoesAutomaticas(ligar));
      toast({ title: ligar ? 'Sugestões automáticas ligadas.' : 'Sugestões automáticas desligadas.', description: 'No site, pode levar até 5 minutos.' });
    } catch (e) {
      setSugestoes(!ligar);
      toast({ title: 'Não foi possível', description: e.message, variant: 'destructive' });
    }
  };

  const abrir = (anuncio) => setEditar({
    anuncio,
    livro: dados.livros.get(anuncio.conteudo?.produto_id) || null,
    colportor: dados.colportores.get(anuncio.conteudo?.colportor_id) || null,
  });
  const escolherModelo = (pronto) => {
    const novo = novoAPartirDe(pronto);
    if (typeof galeria === 'string') novo.posicoes = [galeria];
    setGaleria(false);
    setEditar({ anuncio: novo, livro: null, colportor: null });
  };
  const alternar = async (a) => {
    try {
      await gravarAnuncio({ ...a, activo: !a.activo });
      toast({ title: a.activo ? 'Anúncio desligado.' : 'Anúncio ligado.' });
      carregar();
    } catch (e) {
      toast({ title: 'Não foi possível', description: e.message, variant: 'destructive' });
    }
  };
  const confirmarApagar = async (a) => {
    try {
      await apagarAnuncio(a.id);
      toast({ title: 'Anúncio apagado.' });
      setApagar(null);
      carregar();
    } catch (e) {
      toast({ title: 'Não foi possível', description: e.message, variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-6" data-publicidade-painel="">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">
          Escolha um modelo pronto, troque só o que quiser e diga em que espaços do site aparece.
        </p>
        <Button onClick={() => setGaleria(true)}><Plus className="h-4 w-4" aria-hidden="true" />Novo anúncio</Button>
      </div>
      {erro && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
      {lista && !erro && <OsEspacos lista={lista} sugestoes={sugestoes} onSugestoes={mudarSugestoes} onNovo={setGaleria} onAbrir={abrir} />}

      {lista === null ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />A carregar…</p>
      ) : lista.length === 0 ? (
        <div className="space-y-4">
          <p className="font-medium">Ainda não há anúncios. Comece por um modelo pronto:</p>
          <Galeria onEscolher={escolherModelo} />
        </div>
      ) : (
        <ul className="space-y-3">
          {lista.map((a) => {
            const estado = ESTADOS[estadoDoAnuncio(a)];
            const previsto = previsaoDoAnuncio(a, { livro: dados.livros.get(a.conteudo?.produto_id), colportor: dados.colportores.get(a.conteudo?.colportor_id) });
            return (
              <li key={a.id} className="grid gap-4 rounded-2xl border border-border bg-card p-4 md:grid-cols-[15rem_minmax(0,1fr)_auto] md:items-center" data-anuncio-linha="">
                <button type="button" onClick={() => abrir(a)} className="block w-full overflow-hidden rounded-xl text-left" aria-label={`Editar ${a.nome}`}>
                  <Miniatura anuncio={previsto} largura={1200} />
                </button>
                <div className="min-w-0 space-y-1.5">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{a.nome} <Pill tone={estado.tom}>{estado.nome}</Pill></p>
                  <p className="text-sm text-muted-foreground">{MODELOS[a.modelo]?.nome} · {ESTILOS[a.estilo]?.nome}</p>
                  <p className="flex flex-wrap gap-1">{a.posicoes.map((p) => <Pill key={p}>{nomeDoEspaco(p)}</Pill>)}</p>
                  <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1"><MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />{a.cliques} clique{a.cliques === 1 ? '' : 's'}</span>
                    {a.inicio && <span>desde {new Date(a.inicio).toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' })}</span>}
                    {a.fim && <span>até {new Date(a.fim).toLocaleString('pt-AO', { dateStyle: 'short', timeStyle: 'short' })}</span>}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm"><Switch checked={a.activo} onCheckedChange={() => alternar(a)} aria-label={a.activo ? 'Desligar' : 'Ligar'} />{a.activo ? 'Ligado' : 'Desligado'}</label>
                  <Button size="sm" variant="outline" onClick={() => abrir(a)}><Pencil className="h-4 w-4" aria-hidden="true" />Editar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditar({ anuncio: { ...a, id: undefined, nome: `${a.nome} (cópia)`, activo: false, cliques: 0 }, livro: dados.livros.get(a.conteudo?.produto_id) || null, colportor: dados.colportores.get(a.conteudo?.colportor_id) || null })}>
                    <Copy className="h-4 w-4" aria-hidden="true" />Duplicar
                  </Button>
                  {apagar === a.id ? (
                    <>
                      <Button size="sm" variant="destructive" onClick={() => confirmarApagar(a)}>Apagar mesmo</Button>
                      <Button size="sm" variant="ghost" onClick={() => setApagar(null)}>Não</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setApagar(a.id)}><Trash2 className="h-4 w-4" aria-hidden="true" />Apagar</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {galeria && (
        <Dialog open onOpenChange={() => setGaleria(false)}>
          <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
            <DialogHeader className="text-left">
              <DialogTitle>Escolha um modelo pronto</DialogTitle>
              <DialogDescription>{typeof galeria === 'string' ? `Para «${nomeDoEspaco(galeria)}». ` : ''}Depois troca o livro, a fotografia, os textos e as cores.</DialogDescription>
            </DialogHeader>
            <Galeria onEscolher={escolherModelo} />
          </DialogContent>
        </Dialog>
      )}

      {editar && (
        <Editor
          inicial={editar.anuncio}
          livroInicial={editar.livro}
          colportorInicial={editar.colportor}
          onFechar={() => setEditar(null)}
          onGravado={() => { setEditar(null); carregar(); }}
        />
      )}
    </div>
  );
}
