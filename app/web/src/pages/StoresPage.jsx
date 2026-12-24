// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet';
import { MapPin, Clock, Phone, Mail, Navigation, MessageCircle, PackageCheck, Search, LocateFixed, Loader2, Radio, X, AlertCircle } from '@/icones';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Input } from '@/components/ui/input';
import { getPhysicalStores } from '@/api/PlatformApi';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { pageTitle } from '@/lib/brand';
import { displayAngolaPhone, localDigits } from '@/lib/angolaPhone';
import { hasCoords, horarioEmLinha, mapsUrl, directionsUrl, mapEmbedUrl, whatsappLink, storeGallery, fotoDaLoja, juntarNomes, provinciasServidas } from '@/lib/stores';
import { ANGOLA_PROVINCES_2024 } from '@/lib/angolaGeo';
import PageBannerSlider, { SHOP_BANNER_IMAGES } from '@/components/PageBannerSlider';
import StoreThumb from '@/components/StoreThumb';
import StoreGallery from '@/components/StoreGallery';
import EspacoAnuncio from '@/components/anuncios/EspacoAnuncioLazy';
import ComoLevantar from '@/components/lojas/ComoLevantar';
import EstadoDaLoja from '@/components/lojas/EstadoDaLoja';
import LivrosDaLoja from '@/components/lojas/LivrosDaLoja';
import useLocalizacaoAoVivo from '@/hooks/useLocalizacaoAoVivo';
import { formatarDistancia, ordenarPorDistancia, precisaoLegivel } from '@/lib/localizacao';
import { jsonLdString, storeJsonLd } from '@/lib/structuredData';
import { CANONICAL_ORIGIN } from '@/lib/canonicalHost';

// A largura a partir da qual a página tem duas colunas (lista à esquerda, mapa e fotografias à
// direita): a `lg` do Tailwind, a mesma da grelha mais abaixo. O `useIsMobile` corta nos 768 px
// e não serve — num tablet a página ainda é de uma coluna só.
const DUAS_COLUNAS = '(min-width: 1024px)';

function useDuasColunas() {
  const [duas, setDuas] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(DUAS_COLUNAS).matches);
  useEffect(() => {
    const mql = window.matchMedia?.(DUAS_COLUNAS);
    if (!mql) return undefined;
    const mudou = () => setDuas(mql.matches);
    mql.addEventListener('change', mudou);
    mudou();
    return () => mql.removeEventListener('change', mudou);
  }, []);
  return !!duas;
}

export default function StoresPage() {
  const { settings } = useSiteSettings();
  const duasColunas = useDuasColunas();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [stores, setStores] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  const [province, setProvince] = useState('');
  const { estado: estadoGps, posicao, erro: erroGps, comecar, parar } = useLocalizacaoAoVivo();

  useEffect(() => {
    getPhysicalStores().then((list) => {
      setStores(list);
      const fromHash = window.location.hash.slice(1);
      setSelectedId(list.find((s) => s.id === fromHash)?.id || list[0]?.id || null);
    });
  }, []);

  // As províncias que as lojas servem (migração lojas_donas_dos_dados), pela ordem do país: quem
  // é do Namibe escolhe o Namibe e encontra a loja do Lubango, que é a que o serve.
  const provinces = useMemo(() => {
    const servidas = [...new Set((stores || []).flatMap(provinciasServidas))];
    const ordem = (p) => { const i = ANGOLA_PROVINCES_2024.indexOf(p); return i < 0 ? 99 : i; };
    return servidas.sort((a, b) => ordem(a) - ordem(b) || a.localeCompare(b, 'pt'));
  }, [stores]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (stores || []).filter((s) => (!province || provinciasServidas(s).includes(province))
      && (!q || [s.name, s.address, s.province, ...provinciasServidas(s)].join(' ').toLowerCase().includes(q)));
    return posicao ? ordenarPorDistancia(list, posicao) : list;
  }, [stores, query, province, posicao]);

  const selected = visible.find((s) => s.id === selectedId) || visible[0] || null;
  const embed = selected ? mapEmbedUrl(selected, settings.google_maps_embed_key) : '';
  const fotos = useMemo(() => storeGallery(selected), [selected]);

  // O banner do topo mostra as lojas, uma fotografia de cada — a da miniatura, ou a primeira da
  // galeria. Mostrava as capas de livros da loja online, e numa página que se chama «Visite-nos»
  // a primeira coisa que se via era um livro e não uma loja. Enquanto as lojas carregam, a cor da
  // marca (fallbackImages vazio); se nenhuma tiver fotografia, os banners de sempre.
  const fotosDoBanner = useMemo(() => {
    if (stores === null) return [];
    const daLojas = stores.map(fotoDaLoja).filter(Boolean);
    return daLojas.length > 0 ? daLojas : SHOP_BANNER_IMAGES;
  }, [stores]);

  // Cada loja para a Google: morada, telefone, coordenadas e fotografias (lib/structuredData.js).
  // Vão todas as lojas, e não só a escolhida — a página é a mesma para quem procura qualquer
  // uma delas. Sem lojas carregadas não se escreve bloco nenhum. Os endereços são os do domínio
  // oficial, e não os do navegador: numa pré-visualização os dados continuam a falar da loja
  // a sério, que é o que a Google indexa.
  const dadosEstruturados = useMemo(
    () => jsonLdString((stores || []).map((s) => storeJsonLd(s, { origin: CANONICAL_ORIGIN }))),
    [stores],
  );

  // A primeira leitura escolhe a loja mais perto. As seguintes não voltam a escolher: quem
  // já abriu outra loja na lista não quer ser arrastado de volta a cada passo que dá.
  const jaEscolheuPorGps = useRef(false);
  useEffect(() => {
    if (!posicao) { jaEscolheuPorGps.current = false; return; }
    if (jaEscolheuPorGps.current) return;
    if (visible[0]) { setSelectedId(visible[0].id); jaEscolheuPorGps.current = true; }
  }, [posicao, visible]);

  const temCoordenadas = useMemo(() => (stores || []).some(hasCoords), [stores]);
  const maisPerto = posicao && visible[0]?.distancia != null ? visible[0].id : null;

  return (
    <>
      <Helmet>
        <title>{pageTitle('Lojas físicas')}</title>
        <meta name="description" content="Moradas, horários, contactos e mapa das lojas da Livraria Adventista em Angola." />
        {dadosEstruturados && <script type="application/ld+json">{dadosEstruturados}</script>}
      </Helmet>
      <Header onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />

      <PageBannerSlider images={fotosDoBanner} fallbackImages={[]} ariaLabel="Fotografias das lojas" rodar livrosADireita={false}>
        <h1 className="mb-2 text-3xl font-bold leading-tight md:text-4xl/tight">Visite-nos</h1>
        <p className="max-w-xl text-base text-white/85">
          Encontre a loja mais perto de si, veja o horário e combine o levantamento das suas encomendas.
        </p>
      </PageBannerSlider>

      <main className="bg-muted/20 min-h-screen">
        <div className="container-custom py-8">
          {stores === null ? (
            <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : stores.length === 0 ? (
            <div className="text-center py-20 text-muted-foreground">De momento não há lojas para mostrar.</div>
          ) : (
            <>
              <div className="mb-6 flex flex-wrap items-center gap-3">
                <div className="relative w-full lg:max-w-[420px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Pesquisar por nome, morada ou província" className="pl-9 bg-background" aria-label="Pesquisar lojas" />
                </div>
                {/* Sem nenhuma loja com coordenadas não há distância a medir: o botão pedia o GPS e não mudava nada. */}
                {!temCoordenadas ? null : estadoGps === 'activo' ? (
                  <Button type="button" variant="outline" onClick={parar} className="border-emerald-500/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300">
                    <X className="h-4 w-4" /> Parar de me localizar
                  </Button>
                ) : (
                  <Button type="button" variant="outline" onClick={comecar} disabled={estadoGps === 'a-pedir'}>
                    {estadoGps === 'a-pedir'
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <LocateFixed className="h-4 w-4" />}
                    {estadoGps === 'a-pedir' ? 'À procura do sinal…' : 'Loja mais perto de mim'}
                  </Button>
                )}
                {provinces.length > 1 && (
                  <div className={`flex flex-wrap gap-2 ${temCoordenadas ? 'w-full' : ''}`} role="group" aria-label="Filtrar por província">
                    {['', ...provinces].map((p) => (
                      <FilterChip key={p || 'all'} active={province === p} onClick={() => setProvince(p)}>
                        {p || 'Todas'}
                      </FilterChip>
                    ))}
                  </div>
                )}
              </div>

              {/* O que o GPS está a fazer, dito por extenso. Antes, negar a autorização
                  deixava um botão que aparentemente não respondia. */}
              {estadoGps === 'activo' && (
                <div
                  className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200"
                  role="status"
                >
                  <Radio className="h-4 w-4 shrink-0 animate-pulse" aria-hidden />
                  <span className="font-medium">Lojas ordenadas da mais perto para a mais longe.</span>
                  <span className="text-emerald-700/80 dark:text-emerald-300/80">
                    As distâncias acompanham-no enquanto se desloca
                    {precisaoLegivel(posicao?.precisao) ? ` · sinal ${precisaoLegivel(posicao.precisao)}` : ''}.
                  </span>
                </div>
              )}
              {(estadoGps === 'erro' || estadoGps === 'indisponivel') && (
                <div
                  className="mb-6 flex flex-wrap items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden />
                  {/* Em telemóvel o botão passa para a linha de baixo: ao lado do texto,
                      sobrava-lhe metade da largura e a mensagem saía em sete linhas. */}
                  <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">{erroGps}</span>
                  {estadoGps === 'erro' && (
                    <Button type="button" size="sm" variant="outline" onClick={comecar}>Tentar outra vez</Button>
                  )}
                </div>
              )}

              {/* `grid-cols-1` é `minmax(0, 1fr)`: no telemóvel a coluna fica do tamanho do ecrã.
                  Sem ela a grelha usava uma coluna implícita `auto`, que não encolhe abaixo do
                  conteúdo mais largo — a página ficava com 429 px num ecrã de 390 e cortava o
                  nome da loja, o botão «Direcções» e o lado direito das fotografias. */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] gap-6 items-start">
                <ul className="space-y-3" aria-label="Lista de lojas">
                  {visible.map((s) => {
                    const active = selected?.id === s.id;
                    const wa = whatsappLink(s.whatsapp || s.phone, `Olá! Tenho uma pergunta sobre a ${s.name}.`);
                    return (
                      <li key={s.id} id={s.id}>
                        <article
                          className={`rounded-2xl border bg-background overflow-hidden transition-all ${active ? 'border-marca shadow-lg ring-2 ring-marca/15' : 'border-border hover:border-marca/40'}`}
                        >
                          <button type="button" className="w-full text-left flex gap-4 p-4" onClick={() => setSelectedId(s.id)} aria-pressed={active}>
                            <StoreThumb store={s} className="h-20 w-24 shrink-0 rounded-xl" />
                            <div className="min-w-0">
                              {/* A distância ganha lugar próprio em vez de ir pendurada na
                                  província, onde se lia como parte do nome do sítio. */}
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <p className="rotulo text-primary">{s.province}</p>
                                {formatarDistancia(s.distancia) && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                                    <Navigation className="h-3 w-3" aria-hidden />
                                    {formatarDistancia(s.distancia)}
                                  </span>
                                )}
                                {maisPerto === s.id && (
                                  <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                    A mais perto de si
                                  </span>
                                )}
                              </div>
                              <h2 className="text-base md:text-lg/7 font-semibold leading-snug">{s.name}</h2>
                              <p className="text-sm text-muted-foreground flex items-start gap-1 mt-1"><MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0" />{s.address}</p>
                              {s.hours && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1"><Clock className="h-3.5 w-3.5 shrink-0" />{horarioEmLinha(s.hours)}</p>}
                              <EstadoDaLoja horario={s.hours} className="mt-1" />
                              {s.service_provinces?.length > 0 && (
                                <p className="text-xs text-muted-foreground flex items-start gap-1 mt-1">
                                  <PackageCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                  <span>Serve {juntarNomes(provinciasServidas(s))}</span>
                                </p>
                              )}
                            </div>
                          </button>
                          {active && (
                            <div className="px-4 pb-4 space-y-3">
                              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                                {s.phone && <a href={`tel:+244${localDigits(s.phone)}`} className="flex items-center gap-1.5 py-1 hover:text-primary"><Phone className="h-4 w-4 text-primary" />{displayAngolaPhone(s.phone)}</a>}
                                {s.email && <a href={`mailto:${s.email}`} className="flex items-center gap-1.5 py-1 hover:text-primary"><Mail className="h-4 w-4 text-primary" />{s.email}</a>}
                              </div>
                              {s.pickup_enabled && (
                                <p className="text-xs inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 font-medium">
                                  <PackageCheck className="h-3.5 w-3.5" /> Levantamento de encomendas disponível
                                </p>
                              )}
                              <div className="flex flex-wrap gap-2">
                                <Button asChild size="sm" className="btn-primary">
                                  <a href={directionsUrl(s)} target="_blank" rel="noopener noreferrer"><Navigation className="h-4 w-4" /> Como chegar</a>
                                </Button>
                                {wa && (
                                  <Button asChild size="sm" variant="outline" className="border-green-500/30 text-green-700 hover:bg-green-50">
                                    <a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a>
                                  </Button>
                                )}
                                <Button asChild size="sm" variant="ghost">
                                  <a href={mapsUrl(s)} target="_blank" rel="noopener noreferrer">Abrir no mapa</a>
                                </Button>
                              </div>
                              {/* Numa coluna só (telemóvel e tablet), as fotografias da loja vêm
                                  dentro do cartão dela. No painel ao lado ficavam depois da lista
                                  inteira e de um mapa: tocava-se numa loja e não se via nada mudar. */}
                              {!duasColunas && fotos.length > 0 && (
                                <StoreGallery photos={fotos} storeName={s.name} className="border-t border-border pt-4" />
                              )}
                              {!duasColunas && <LivrosDaLoja loja={s} className="border-t border-border pt-4" />}
                            </div>
                          )}
                        </article>
                      </li>
                    );
                  })}
                  {!visible.length && <li className="text-center py-10 text-muted-foreground">Nenhuma loja corresponde à pesquisa.</li>}
                </ul>

                {/* Numa coluna só, o painel aparece apenas quando há mapa: sem ele, o cartão da
                    loja já tem a morada, «Como chegar» e as fotografias, e o painel repetia-os. */}
                {(duasColunas || embed) && (
                  <div className="space-y-4">
                    {/* Sem mapa, o cartão da loja escolhida já tem a morada e «Como chegar»: aqui ficam só as fotografias. */}
                    {(embed || fotos.length === 0) && (
                    <div className="rounded-2xl border border-border bg-background overflow-hidden">
                      {embed ? (
                        <iframe
                          key={selected.id}
                          title={`Mapa — ${selected.name}`}
                          src={embed}
                          className="w-full aspect-4/3 lg:aspect-auto lg:h-[560px] border-0"
                          loading="lazy"
                          referrerPolicy="no-referrer-when-downgrade"
                        />
                      ) : (
                        // Sem mapa e sem fotografias, um aviso numa linha. Era uma caixa 4:3 vazia
                        // — quase um ecrã de telemóvel — em duas das três lojas.
                        <div className="flex items-center gap-3 p-5 text-muted-foreground">
                          <MapPin className="h-6 w-6 shrink-0 text-primary/50" aria-hidden />
                          <p className="text-sm">{selected ? 'Esta loja ainda não tem localização no mapa. «Direcções» abre a morada no Google Maps.' : 'Seleccione uma loja.'}</p>
                        </div>
                      )}
                      {selected && (
                        <div className="flex items-center justify-between gap-3 border-t border-border p-4">
                          {/* O nome dobra em vez de ser cortado: com «Livraria Adventista — » à
                              frente, o que ficava escondido era a cidade, que é o que distingue. */}
                          <div className="min-w-0">
                            <p className="font-semibold leading-snug">{selected.name}</p>
                            <p className="text-xs text-muted-foreground">{selected.address}</p>
                          </div>
                          <Button asChild size="sm" variant="outline" className="shrink-0">
                            <a href={directionsUrl(selected)} target="_blank" rel="noopener noreferrer"><Navigation className="h-4 w-4" /> Direcções</a>
                          </Button>
                        </div>
                      )}
                    </div>
                    )}
                    {duasColunas && selected && fotos.length > 0 && (
                      <StoreGallery
                        photos={fotos}
                        storeName={selected.name}
                        // sem mapa não há o cartão com o nome por cima: é este título que diz de que loja são
                        titulo={embed ? undefined : selected.name}
                        className="rounded-2xl border border-border bg-background p-4"
                      />
                    )}
                    {/* Ao lado da lista havia só as fotografias, e metade da página vazia. */}
                    {duasColunas && selected && (
                      <>
                        <LivrosDaLoja loja={selected} className="rounded-2xl border border-border bg-background p-5" />
                        {selected.pickup_enabled && <ComoLevantar className="rounded-2xl border border-border bg-background p-5" />}
                        <EspacoAnuncio posicao="coluna" className="" />
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
