// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { CalendarRange, ChevronDown, ChevronRight, Hand, Keyboard, KeyRound, LayoutDashboard, Lock, LogOut, Menu as IconeMenu, Monitor, MonitorSmartphone, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, ShieldCheck, ShoppingCart, Star, Sun, UserRound, Wallet, X, type IconeTipo } from "@/icones";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call, NA_APP } from "@/lib/api";
import { dividirItens, menuDoModo, type GrupoMenu, type ItemMenu } from "@/lib/menu";
import { IconeModulo } from "@/components/IconeModulo";
import { destinoActual, destinoPorEndereco, useNavegacao, type Destino } from "@/lib/navegacao";
import { useAparencia, type Densidade, type Tema, type Toque } from "@/lib/aparencia";
import { useSession } from "@/store/session";
import { Button, Field, Input, MenuItem, Modal, Popover, Segmentado, cn } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { bloquearSessao } from "@/components/Sessao";
import { AvisoLicenca, EtiquetaLicenca } from "@/components/AvisoLicenca";
import { AvisoIdentidade } from "@/components/AvisoIdentidade";
import { CapasDoSite } from "@/components/CapasDoSite";
import { EstadoLivraria } from "@/components/EstadoLivraria";
import { AvisoActualizacao, BotaoActualizar } from "@/components/AvisoActualizacao";
import { AvisoEcra } from "@/components/AvisoEcra";
import { PaletaComandos } from "@/components/Comandos";
import DocumentoModal from "@/components/DocumentoModal";
import DoisPassos from "@/components/DoisPassos";
import AparelhosSessao from "@/components/AparelhosSessao";
import MeuPerfil, { Avatar } from "@/components/MeuPerfil";
import { useMeuPerfil } from "@/lib/perfil";
import { useTabelas } from "@/lib/hooks";
import { useEmpresa } from "@/components/PrintCabecalho";
import { useQuery } from "@tanstack/react-query";
import { modoPorId } from "@/lib/modos";
import type { Sessao } from "@/lib/types";
import { BotaoAjuda, CentroAjuda, SinoAvisos } from "@/components/Ajuda";
import { BarraDeActividade, LimiteDoEcra, PaginaCarregando } from "@/components/Carregamentos";
import { useCamada } from "@/lib/camadas";

const CHAVE_ABERTO = "kangest.menu.aberto";
const CHAVE_RECOLHIDO = "kangest.menu.recolhido";

function lerLocal(chave: string, omissao: string): string {
  try {
    return localStorage.getItem(chave) ?? omissao;
  } catch {
    return omissao;
  }
}
function gravarLocal(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    /* armazenamento indisponível */
  }
}

/** Documentos que se criam a partir do botão «Novo» da barra superior (os mais usados, como no Odoo e no Primavera). */
const NOVOS = ["/documentos/novo/FT", "/documentos/novo/FR", "/documentos/novo/PP", "/documentos/novo/OR", "/recibos/novo", "/documentos/novo/FC", "/pagamentos/novo", "/documentos/novo/ES"];
/** Na escola: receber, facturar um emolumento e pagar (as matrículas fazem-se em Alunos). */
const NOVOS_ESCOLA = ["/recibos/novo", "/documentos/novo/FR", "/documentos/novo/FT", "/pagamentos/novo"];


const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export default function AppShell() {
  const { sessao, setSessao, pode, tem } = useSession();
  const nav = useNavigate();
  // as ligações kangest:// do painel do site (src-tauri/src/ligacoes.rs): o destino espera pela sessão e abre aqui
  useEffect(() => {
    if (!NA_APP) return;
    const ir = async () => {
      const d = await call<string | null>("ligacao.pendente").catch(() => null);
      if (d) nav(d);
    };
    void ir();
    let desligar: (() => void) | undefined;
    let fechado = false;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen("kangest-ligacao", () => void ir()).then((f) => {
        if (fechado) f();
        else desligar = f;
      }),
    );
    return () => {
      fechado = true;
      desligar?.();
    };
  }, [nav]);
  const loc = useLocation();
  const qc = useQueryClient();
  const [senha, setSenha] = useState(false);
  const [doisPassos, setDoisPassos] = useState(false);
  const [aparelhos, setAparelhos] = useState(false);
  const [meuPerfil, setMeuPerfil] = useState(false);
  const [paleta, setPaleta] = useState(false);
  const [docAberto, setDocAberto] = useState<number | null>(null);
  // "?" = nunca escolhido neste computador: abre-se o primeiro módulo do tipo de gestão (vendas na loja, propinas na escola)
  const [aberto, setAberto] = useState<string | null>(() => lerLocal(CHAVE_ABERTO, "?") || null);
  const [recolhido, setRecolhido] = useState(() => lerLocal(CHAVE_RECOLHIDO, "0") === "1");
  // ecrãs estreitos (telemóvel, tablet ao alto): o menu abre por cima, como uma gaveta
  const [gaveta, setGaveta] = useState(false);
  // aberta, só ela recebe o toque e o Tab (lib/camadas.ts)
  const camadaGaveta = useRef<HTMLDivElement>(null);
  useCamada(camadaGaveta, gaveta);
  const { favoritos, iniciar, alternarFavorito, registarVisita } = useNavegacao();

  // tipo de gestão (loja ou escola): há grupos do menu que só existem num deles
  const modo = modoPorId(useTabelas().data?.modo);
  const escola = modo.id === "escola";
  const empresa = useEmpresa();
  const doModo = (g?: GrupoMenu) => !g?.modos || g.modos.includes(modo.id);
  const visivelItem = (i: ItemMenu) => (!i.perm || tem(i.perm)) && (!i.minPerfil || pode(i.minPerfil));
  const visivel = (d: Destino) => (d.to === "/" ? pode("GESTOR") : doModo(d.grupo) && (!d.item || visivelItem(d.item)));
  const destino = destinoActual(loc.pathname, loc.search);
  const ativo = (to?: string) => !!to && destino?.to === to;

  useEffect(() => iniciar(sessao?.login ?? null), [sessao?.login, iniciar]);

  // abre o grupo da página actual e guarda a visita (para «Abertos recentemente» na pesquisa)
  useEffect(() => {
    if (destino?.grupo) setAberto(destino.grupo.id);
    if (destino && destinoPorEndereco(destino.to)) registarVisita(destino.to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino?.to]);

  useEffect(() => {
    if (aberto !== "?") gravarLocal(CHAVE_ABERTO, aberto ?? "");
  }, [aberto]);
  useEffect(() => setGaveta(false), [loc.pathname, loc.search]);
  useEffect(() => gravarLocal(CHAVE_RECOLHIDO, recolhido ? "1" : "0"), [recolhido]);

  // Ctrl+K (⌘K no Mac) em qualquer ecrã: pesquisa global
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        if (useSession.getState().sessao?.bloqueada) return;
        e.preventDefault();
        setPaleta((p) => !p);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  async function sair() {
    await call("auth.logout");
    qc.clear();
    setSessao(null);
  }

  const grupos = menuDoModo(modo.id)
    .map((g) => ({ ...g, itens: g.itens.filter((i) => i.to && !i.emBreve && visivelItem(i)) }))
    .filter((g) => g.itens.length);
  // o título do módulo no modo actual (na escola, «Vendas» é «Facturação»)
  const tituloDo = (g?: GrupoMenu) => (g ? (grupos.find((x) => x.id === g.id)?.titulo ?? g.titulos?.[modo.id] ?? g.titulo) : "");
  // a acção principal: o POS numa loja; na escola, receber (propinas, emolumentos)
  const accao = escola
    ? { to: "/recibos/novo", label: "Receber pagamento", icon: Wallet, titulo: "Recibo de um encarregado: propinas, emolumentos e multas" }
    : { to: "/pos", label: "Abrir POS", icon: ShoppingCart, titulo: "Abrir o ponto de venda (F12)" };
  const favs = favoritos.map(destinoPorEndereco).filter((d): d is Destino => !!d && visivel(d));

  /** Menu lateral completo (no ecrã largo ao lado; nos estreitos, numa gaveta por cima). */
  const menuCompleto = (naGaveta: boolean) => (
    <aside className={cn("flex shrink-0 flex-col border-r border-line bg-surface", naGaveta ? "h-full w-[280px] max-w-[85vw]" : "w-[264px]")}>
      <div className="flex h-14 shrink-0 items-center gap-2.5 pl-4 pr-2">
        <Logo className="size-8 rounded-[22%]" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[14px] font-semibold text-ink">KanGest</div>
          <div className="truncate text-[11.5px] text-ink-3" title={empresa?.nome}>
            {empresa?.nome || modo.subtitulo}
          </div>
        </div>
        {naGaveta ? (
          <button onClick={() => setGaveta(false)} title="Fechar o menu" aria-label="Fechar o menu" className="rounded-md p-2 text-ink-3 hover:bg-sunken hover:text-ink">
            <X className="size-5" />
          </button>
        ) : (
          <button onClick={() => setRecolhido(true)} title="Recolher o menu (mais espaço para as tabelas)" className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink">
            <PanelLeftClose className="size-[18px]" />
          </button>
        )}
      </div>

      <div className="px-3 pb-1 pt-1">
        <button
          onClick={() => nav(accao.to)}
          title={accao.titulo}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand px-3 text-[13.5px] font-semibold text-white shadow-sm transition hover:bg-brand-600"
        >
          <accao.icon className="size-[17px]" /> {accao.label}
        </button>
      </div>

      <nav className="mt-2 flex-1 overflow-y-auto px-2.5 pb-4" aria-label="Módulos">
        {pode("GESTOR") && (
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              cn("mb-0.5 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13.5px] transition", isActive ? "bg-brand-50 font-medium text-brand-700" : "text-ink-2 hover:bg-sunken hover:text-ink")
            }
          >
            <IconeModulo icon={LayoutDashboard} cor="petroleo" /> {escola ? "Painel da escola" : "Painel"}
          </NavLink>
        )}

        {favs.length > 0 && (
          <div className="mb-1 mt-3">
            <div className="flex items-center gap-1.5 px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-3">
              <Star className="size-3" /> Favoritos
            </div>
            {favs.map((d) => (
              <ItemNav key={d.to} d={d} ativo={ativo(d.to)} favorito onFavorito={() => alternarFavorito(d.to)} />
            ))}
          </div>
        )}

        <div className="mt-3 px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-ink-3">Módulos</div>
        {grupos.map((g, i) => {
          const estaAberto = aberto === "?" ? i === 0 : aberto === g.id;
          const temAtivo = g.itens.some((i) => ativo(i.to));
          return (
            <div key={g.id} className="mb-0.5">
              <button
                onClick={() => setAberto(estaAberto ? null : g.id)}
                aria-expanded={estaAberto}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-ink-2 transition hover:bg-sunken hover:text-ink",
                  (temAtivo || estaAberto) && "text-ink",
                )}
              >
                <IconeModulo icon={g.icon} cor={g.cor} />
                <span className={cn("flex-1 truncate text-[13.5px]", (temAtivo || estaAberto) && "font-medium")}>{g.titulo}</span>
                {temAtivo && !estaAberto && <span className="size-1.5 rounded-full bg-brand" />}
                <ChevronDown className={cn("size-4 text-ink-3 transition-transform", estaAberto && "rotate-180")} />
              </button>
              {estaAberto && (
                <ItensDoModulo
                  grupo={g}
                  ativo={ativo}
                  favorito={(to) => favoritos.includes(to)}
                  onFavorito={alternarFavorito}
                />
              )}
            </div>
          );
        })}
      </nav>
      <EtiquetaLicenca />
    </aside>
  );

  return (
    <div className="flex h-full">
      <div className="hidden lg:flex">
        {recolhido ? (
          <MenuRecolhido grupos={grupos} favoritos={favs} ativo={ativo} painel={pode("GESTOR")} accao={accao} onExpandir={() => setRecolhido(false)} onAccao={() => nav(accao.to)} />
        ) : (
          menuCompleto(false)
        )}
      </div>
      {gaveta && (
        <div ref={camadaGaveta} tabIndex={-1} className="fixed inset-0 z-50 flex outline-none lg:hidden">
          <div className="absolute inset-0 bg-scrim backdrop-blur-[1px]" onClick={() => setGaveta(false)} />
          <div className="relative h-full shadow-pop">{menuCompleto(true)}</div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 sm:gap-2 sm:px-4">
          {/* a barra fina dos carregamentos, por cima da linha do cabeçalho (components/Carregamentos.tsx) */}
          <BarraDeActividade className="absolute inset-x-0 -bottom-px" />
          <button onClick={() => setGaveta(true)} className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunken hover:text-ink lg:hidden" aria-label="Abrir o menu" title="Menu">
            <IconeMenu className="size-5" />
          </button>
          <nav aria-label="Localização" className="flex min-w-0 flex-1 items-center gap-2 text-[13px]">
            {destino?.grupo ? (
              <>
                <IconeModulo icon={destino.grupo.icon} cor={destino.grupo.cor} tamanho="sm" className="hidden sm:grid" />
                {/* sem espaço para os dois, encolhe o módulo (o ícone já o diz) e não o nome da página */}
                <span className="hidden min-w-0 shrink-[99] truncate text-ink-3 xl:inline">{tituloDo(destino.grupo)}</span>
                <ChevronRight className="hidden size-3.5 shrink-0 text-ink-3/70 xl:block" />
              </>
            ) : (
              destino?.to === "/" && <IconeModulo icon={LayoutDashboard} cor="petroleo" tamanho="sm" className="hidden sm:grid" />
            )}
            <span className="truncate font-medium text-ink">{destino?.to === "/" && escola ? "Painel da escola" : (destino?.label ?? "KanGest")}</span>
            {destino && destino.to !== "/" && destinoPorEndereco(destino.to) && (
              <button
                onClick={() => alternarFavorito(destino.to)}
                title={favoritos.includes(destino.to) ? "Remover dos favoritos" : "Adicionar aos favoritos (fica no topo do menu)"}
                className="rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-accent-ink"
              >
                <Star className={cn("size-4", favoritos.includes(destino.to) && "fill-accent text-accent")} />
              </button>
            )}
          </nav>

          <button
            onClick={() => setPaleta(true)}
            className="grid size-10 place-items-center rounded-lg text-ink-2 hover:bg-sunken hover:text-ink md:hidden"
            aria-label="Pesquisar"
            title="Pesquisar ecrãs, documentos, clientes e artigos"
          >
            <Search className="size-[18px]" />
          </button>
          <button
            onClick={() => setPaleta(true)}
            className="hidden h-8 w-[220px] items-center gap-2 rounded-lg border border-line bg-bg px-2.5 text-[13px] text-ink-3 transition hover:border-line-strong hover:text-ink-2 md:flex xl:w-[260px] 2xl:w-[300px]"
            title="Pesquisar ecrãs, documentos, clientes e artigos"
          >
            <Search className="size-4" />
            <span className="min-w-0 flex-1 truncate text-left">Pesquisar ou ir para…</span>
            <kbd>{mac ? "⌘" : "Ctrl"}</kbd>
            <kbd>K</kbd>
          </button>

          {/* na escola, o ano lectivo em curso, sempre à vista (abre as turmas e o ano lectivo) */}
          {escola && <AnoLectivo />}
          {/* os avisos e a ajuda (também a tecla F1): components/Ajuda.tsx */}
          <SinoAvisos />
          <BotaoAjuda />
          {/* uma versão nova do KanGest: «Actualizar» num clique (components/AvisoActualizacao.tsx) */}
          <BotaoActualizar />
          <EstadoLivraria />
          <MenuNovo enderecos={escola ? NOVOS_ESCOLA : NOVOS} titulo={tituloDo} visivel={(to) => !!destinoPorEndereco(to) && visivel(destinoPorEndereco(to)!)} />
          <span className="hidden sm:contents">
            <BotaoTema />
          </span>
          <MenuUtilizador sessao={sessao} onPerfil={() => setMeuPerfil(true)} onSenha={() => setSenha(true)} onDoisPassos={() => setDoisPassos(true)} onAparelhos={() => setAparelhos(true)} onSair={sair} />
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5 lg:px-7 lg:py-6">
            <AvisoActualizacao />
            {/* melhorias do ecrã sem instalador (components/AvisoEcra.tsx, src-tauri/src/interface.rs) */}
            <AvisoEcra />
            {loc.pathname !== "/licenca" && <AvisoLicenca />}
            <AvisoIdentidade />
            {/* as capas dos livros do site como fotografias dos artigos, sozinhas (components/CapasDoSite.tsx) */}
            <CapasDoSite automatico />
            {/* um ecrã a abrir espera só aqui dentro, e um erro num ecrã fica nele (o menu e o cabeçalho continuam) */}
            <LimiteDoEcra chave={loc.pathname}>
              <Suspense fallback={<PaginaCarregando />}>
                <Outlet />
              </Suspense>
            </LimiteDoEcra>
          </div>
        </main>
      </div>

      <PaletaComandos
        aberta={paleta}
        onFechar={() => setPaleta(false)}
        onAbrirDocumento={setDocAberto}
        onAlterarSenha={() => setSenha(true)}
        onSair={sair}
        visivel={visivel}
      />
      <DocumentoModal id={docAberto} onClose={() => setDocAberto(null)} />
      {senha && <AlterarSenha onClose={() => setSenha(false)} />}
      {doisPassos && <DoisPassos onClose={() => setDoisPassos(false)} />}
      {aparelhos && <AparelhosSessao onClose={() => setAparelhos(false)} />}
      {meuPerfil && <MeuPerfil onClose={() => setMeuPerfil(false)} />}
      <CentroAjuda />
    </div>
  );
}

/** Uma entrada do menu, com a estrela para a pôr (ou tirar) dos favoritos. */
/**
 * Os itens de um módulo aberto: os de todos os dias e, atrás de «Mais», os outros (`menos` em lib/menu.ts). Abre sozinho quando
 * a página actual é um deles.
 */
function ItensDoModulo({ grupo, ativo, favorito, onFavorito }: { grupo: GrupoMenu; ativo: (to?: string) => boolean; favorito: (to: string) => boolean; onFavorito: (to: string) => void }) {
  const { dia, mais } = dividirItens(grupo.itens);
  const actualEmMais = mais.some((i) => ativo(i.to));
  const [aberto, setAberto] = useState(actualEmMais);
  useEffect(() => {
    if (actualEmMais) setAberto(true);
  }, [actualEmMais]);
  const item = (i: ItemMenu) => (
    <ItemNav key={i.label} d={{ to: i.to!, label: i.label, grupo, item: i }} ativo={ativo(i.to)} favorito={favorito(i.to!)} onFavorito={() => onFavorito(i.to!)} />
  );
  return (
    <div className="mb-1.5 ml-[21px] mt-0.5 border-l border-line pl-2">
      {dia.map(item)}
      {aberto && mais.map(item)}
      {mais.length > 0 && (
        <button
          onClick={() => setAberto(!aberto)}
          aria-expanded={aberto}
          className="flex w-full items-center gap-1.5 rounded-md py-1.5 pl-2.5 pr-1.5 text-left text-[13px] text-ink-3 transition hover:bg-sunken hover:text-ink"
        >
          {aberto ? "Menos" : `Mais ${mais.length}`}
          <ChevronDown className={cn("size-3.5 transition-transform", aberto && "rotate-180")} />
        </button>
      )}
    </div>
  );
}

function ItemNav({ d, ativo, favorito, onFavorito }: { d: Destino; ativo: boolean; favorito: boolean; onFavorito: () => void }) {
  // a página actual sempre à vista, mesmo num módulo do fundo da lista
  const linha = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ativo) linha.current?.scrollIntoView({ block: "nearest" });
  }, [ativo]);
  return (
    <div ref={linha} className="group/item relative scroll-my-10">
      <NavLink
        to={d.to}
        className={cn(
          "block rounded-md py-1.5 pl-2.5 text-[13px] transition",
          favorito ? "pr-7" : "pr-1.5",
          ativo ? "bg-brand-50 font-medium text-brand-700" : "text-ink-2 hover:bg-sunken hover:text-ink",
        )}
      >
        {d.label}
      </NavLink>
      <button
        onClick={onFavorito}
        title={favorito ? "Remover dos favoritos" : "Adicionar aos favoritos"}
        className={cn(
          "absolute right-1 top-1/2 -translate-y-1/2 rounded bg-surface p-1 transition hover:bg-line",
          favorito ? "text-accent opacity-90" : "text-ink-3 opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100",
        )}
      >
        <Star className={cn("size-3.5", favorito && "fill-accent")} />
      </button>
    </div>
  );
}

/** Menu recolhido: um trilho de ícones, cada módulo na sua cor; cada um abre ao lado ao passar o rato (ou ao clicar). */
function MenuRecolhido({
  grupos,
  favoritos,
  ativo,
  painel,
  accao,
  onExpandir,
  onAccao,
}: {
  grupos: GrupoMenu[];
  favoritos: Destino[];
  ativo: (to?: string) => boolean;
  painel: boolean;
  accao: { label: string; icon: IconeTipo; titulo: string };
  onExpandir: () => void;
  onAccao: () => void;
}) {
  const [lado, setLado] = useState<{ id: string; top: number } | null>(null);
  const fecho = useRef<ReturnType<typeof setTimeout>>(undefined);
  const abrir = (id: string, el: HTMLElement) => {
    clearTimeout(fecho.current);
    setLado({ id, top: el.getBoundingClientRect().top });
  };
  const agendarFecho = () => {
    clearTimeout(fecho.current);
    fecho.current = setTimeout(() => setLado(null), 180);
  };
  useEffect(() => () => clearTimeout(fecho.current), []);

  const grupo = grupos.find((x) => x.id === lado?.id);
  const conteudo =
    lado?.id === "favoritos"
      ? { titulo: "Favoritos", itens: favoritos }
      : grupo
        ? { titulo: grupo.titulo, itens: grupo.itens.map((i) => ({ to: i.to!, label: i.label })) }
        : null;
  const alturaEstimada = conteudo ? 48 + conteudo.itens.length * 33 : 0;
  const top = lado ? Math.max(8, Math.min(lado.top - 8, window.innerHeight - 8 - alturaEstimada)) : 0;

  const botao = "grid size-10 place-items-center rounded-xl transition";
  return (
    <aside className="flex w-[64px] shrink-0 flex-col items-center border-r border-line bg-surface">
      <button onClick={onExpandir} title="Expandir o menu" className="grid h-14 place-items-center">
        <Logo className="size-8 rounded-[22%]" />
      </button>
      <button onClick={onAccao} title={accao.titulo} aria-label={accao.label} className="grid size-10 place-items-center rounded-xl bg-brand text-white shadow-sm hover:bg-brand-600">
        <accao.icon className="size-[18px]" />
      </button>
      <nav className="mt-3 flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto pb-3" aria-label="Módulos">
        {painel && (
          <NavLink to="/" end title="Painel" className={({ isActive }) => cn(botao, isActive ? "bg-sunken ring-1 ring-line" : "hover:bg-sunken")}>
            <IconeModulo icon={LayoutDashboard} cor="petroleo" />
          </NavLink>
        )}
        {favoritos.length > 0 && (
          <button
            title="Favoritos"
            onMouseEnter={(e) => abrir("favoritos", e.currentTarget)}
            onMouseLeave={agendarFecho}
            onClick={(e) => abrir("favoritos", e.currentTarget)}
            className={cn(botao, "text-ink-3", lado?.id === "favoritos" ? "bg-sunken text-ink" : "hover:bg-sunken hover:text-ink")}
          >
            <Star className="size-[18px]" />
          </button>
        )}
        <div className="my-1 h-px w-8 bg-line" />
        {grupos.map((g) => {
          const temAtivo = g.itens.some((i) => ativo(i.to));
          return (
            <button
              key={g.id}
              title={g.titulo}
              aria-label={g.titulo}
              onMouseEnter={(e) => abrir(g.id, e.currentTarget)}
              onMouseLeave={agendarFecho}
              onClick={(e) => abrir(g.id, e.currentTarget)}
              className={cn(botao, "relative", temAtivo ? "bg-sunken ring-1 ring-line" : lado?.id === g.id ? "bg-sunken" : "hover:bg-sunken")}
            >
              <IconeModulo icon={g.icon} cor={g.cor} />
              {temAtivo && <span className="absolute -left-[11px] top-2 h-6 w-[3px] rounded-r-full bg-brand" aria-hidden />}
            </button>
          );
        })}
      </nav>
      <button onClick={onExpandir} title="Expandir o menu" className="mb-3 grid size-10 place-items-center rounded-lg text-ink-3 hover:bg-sunken hover:text-ink">
        <PanelLeftOpen className="size-[18px]" />
      </button>

      {lado && conteudo && (
        <div
          className="fixed left-[70px] z-40 max-h-[calc(100vh-16px)] w-64 overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-ink shadow-pop"
          style={{ top }}
          onMouseEnter={() => clearTimeout(fecho.current)}
          onMouseLeave={agendarFecho}
        >
          <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-1.5">
            {grupo ? <IconeModulo icon={grupo.icon} cor={grupo.cor} tamanho="sm" /> : <Star className="size-4 text-ink-3" />}
            <span className="text-[12.5px] font-semibold text-ink">{conteudo.titulo}</span>
          </div>
          {conteudo.itens.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              onClick={() => setLado(null)}
              className={cn("block rounded-lg px-3 py-1.5 text-[13px] transition", ativo(i.to) ? "bg-brand-50 font-medium text-brand-700" : "text-ink-2 hover:bg-sunken hover:text-ink")}
            >
              {i.label}
            </NavLink>
          ))}
        </div>
      )}
    </aside>
  );
}

/** Na escola: o ano lectivo em curso, no cabeçalho (abre as turmas e o ano lectivo). */
function AnoLectivo() {
  const nav = useNavigate();
  const tem = useSession((s) => s.tem);
  const anos = useQuery({
    queryKey: ["escola-anos"],
    queryFn: () => call<{ id: number; designacao: string; corrente?: boolean }[]>("escola.anos"),
    staleTime: 300_000,
    enabled: tem("escola") || tem("escola.pedagogica"),
  });
  const ano = anos.data?.find((a) => a.corrente) ?? anos.data?.[0];
  if (!ano) return null;
  return (
    <button
      onClick={() => nav("/escola?vista=turmas")}
      title="Ano lectivo em curso: abrir as turmas, o plano e o ano lectivo"
      className="hidden h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12.5px] text-ink-2 transition hover:border-line-strong hover:text-ink md:inline-flex"
    >
      <CalendarRange className="size-4 text-mod-indigo" /> <span className="hidden 2xl:inline">Ano lectivo</span> <b className="font-semibold text-ink">{ano.designacao}</b>
    </button>
  );
}

/** «Novo»: criar os documentos mais usados sem procurar no menu. */
function MenuNovo({ enderecos, visivel, titulo }: { enderecos: string[]; visivel: (to: string) => boolean; titulo: (g?: GrupoMenu) => string }) {
  const nav = useNavigate();
  const itens = enderecos.filter(visivel).map((to) => destinoPorEndereco(to)!);
  if (!itens.length) return null;
  return (
    <Popover
      className="w-64"
      botao={({ alternar }) => (
        <Button size="sm" onClick={alternar} className="h-8 max-sm:px-2.5" aria-label="Novo documento" title="Novo documento">
          <Plus className="size-4" /> <span className="max-sm:hidden">Novo</span> <ChevronDown className="size-3.5 opacity-80 max-sm:hidden" />
        </Button>
      )}
    >
      {(fechar) =>
        itens.map((d, k) => (
          <div key={d.to}>
            {(k === 0 || itens[k - 1].grupo?.id !== d.grupo?.id) && (
              <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">{titulo(d.grupo)}</div>
            )}
            <MenuItem
              icon={d.grupo?.icon}
              onClick={() => {
                fechar();
                nav(d.to);
              }}
            >
              {d.label}
            </MenuItem>
          </div>
        ))
      }
    </Popover>
  );
}

function BotaoTema() {
  const { temaEfectivo, setTema } = useAparencia();
  const escuro = temaEfectivo === "escuro";
  return (
    <button
      onClick={() => setTema(escuro ? "claro" : "escuro")}
      title={escuro ? "Tema claro" : "Tema escuro"}
      className="grid size-8 place-items-center rounded-lg text-ink-2 transition hover:bg-sunken hover:text-ink"
    >
      {escuro ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  );
}

const TEMAS: { id: Tema; label: string; icon: typeof Sun }[] = [
  { id: "claro", label: "Claro", icon: Sun },
  { id: "escuro", label: "Escuro", icon: Moon },
  { id: "sistema", label: "Sistema", icon: Monitor },
];
const TOQUES: { id: Toque; label: string }[] = [
  { id: "auto", label: "Automático" },
  { id: "sim", label: "Ligado" },
  { id: "nao", label: "Desligado" },
];
const DENSIDADES: { id: Densidade; label: string }[] = [
  { id: "confortavel", label: "Confortável" },
  { id: "compacta", label: "Compacta" },
];

function MenuUtilizador({
  sessao,
  onPerfil,
  onSenha,
  onDoisPassos,
  onAparelhos,
  onSair,
}: {
  sessao: Sessao | null;
  onPerfil: () => void;
  onSenha: () => void;
  onDoisPassos: () => void;
  onAparelhos: () => void;
  onSair: () => void;
}) {
  const nav = useNavigate();
  const { tema, setTema, densidade, setDensidade, toque, setToque } = useAparencia();
  const foto = useMeuPerfil().data?.foto;
  return (
    <Popover
      className="w-72"
      botao={({ alternar, aberto }) => (
        <button onClick={alternar} className={cn("flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition hover:bg-sunken", aberto && "bg-sunken")} title="Conta e aparência">
          <Avatar nome={sessao?.nome} foto={foto} className="size-7 text-[12px]" />
          <span className="hidden max-w-[150px] truncate text-[13px] font-medium text-ink sm:inline">{sessao?.nome}</span>
          <ChevronDown className="hidden size-3.5 text-ink-3 sm:block" />
        </button>
      )}
    >
      {(fechar) => (
        <>
          <div className="flex items-center gap-3 px-3 pb-3 pt-2">
            <Avatar nome={sessao?.nome} foto={foto} className="size-10 text-[15px]" />
            <div className="min-w-0 leading-tight">
              <div className="truncate font-medium">{sessao?.nome}</div>
              <div className="truncate text-[12px] text-ink-3">
                {sessao?.perfil_descricao ?? sessao?.perfil} · {sessao?.login}
              </div>
            </div>
          </div>
          <div className="my-1 h-px bg-line" />
          <MenuItem
            icon={UserRound}
            onClick={() => {
              fechar();
              onPerfil();
            }}
          >
            O meu perfil
          </MenuItem>
          <MenuItem
            icon={KeyRound}
            onClick={() => {
              fechar();
              onSenha();
            }}
          >
            Alterar senha
          </MenuItem>
          <MenuItem
            icon={ShieldCheck}
            onClick={() => {
              fechar();
              onDoisPassos();
            }}
          >
            Verificação em dois passos
          </MenuItem>
          <MenuItem
            icon={MonitorSmartphone}
            onClick={() => {
              fechar();
              onAparelhos();
            }}
          >
            Aparelhos com sessão
          </MenuItem>
          <MenuItem
            icon={Lock}
            onClick={() => {
              fechar();
              bloquearSessao();
            }}
          >
            Bloquear sessão
          </MenuItem>
          <MenuItem
            icon={Keyboard}
            onClick={() => {
              fechar();
              nav("/sobre?vista=manual");
            }}
          >
            Manual e atalhos
          </MenuItem>
          <div className="my-1 h-px bg-line" />
          <div className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">Tema</div>
          <Segmentado className="mx-2" valor={tema} opcoes={TEMAS} onChange={setTema} />
          <div className="px-3 pb-1.5 pt-3 text-[11px] font-medium uppercase tracking-wide text-ink-3">Tabelas</div>
          <Segmentado className="mx-2" valor={densidade} opcoes={DENSIDADES} onChange={setDensidade} />
          <div className="flex items-center gap-1.5 px-3 pb-1.5 pt-3 text-[11px] font-medium uppercase tracking-wide text-ink-3">
            <Hand className="size-3.5" /> Ecrã táctil
          </div>
          <Segmentado className="mx-2 mb-2" valor={toque} opcoes={TOQUES} onChange={setToque} />
          <div className="my-1 h-px bg-line" />
          <MenuItem icon={LogOut} perigo onClick={onSair}>
            Terminar sessão
          </MenuItem>
        </>
      )}
    </Popover>
  );
}

function AlterarSenha({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ atual: "", nova: "", confirmar: "" });
  const setSessao = useSession((s) => s.setSessao);
  async function guardar() {
    if (f.nova !== f.confirmar) return toast.error("As senhas não coincidem.");
    try {
      setSessao(await call<Sessao>("auth.alterarSenha", { atual: f.atual, nova: f.nova }));
      toast.success("Senha alterada.");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <Modal open onClose={onClose} title="Alterar senha" width="max-w-sm" footer={<Button onClick={guardar}>Guardar</Button>}>
      <div className="space-y-4">
        <Field label="Senha actual">
          <Input autoFocus type="password" value={f.atual} onChange={(e) => setF({ ...f, atual: e.target.value })} />
        </Field>
        <Field label="Nova senha">
          <Input type="password" value={f.nova} onChange={(e) => setF({ ...f, nova: e.target.value })} />
        </Field>
        <Field label="Confirmar nova senha">
          <Input type="password" value={f.confirmar} onChange={(e) => setF({ ...f, confirmar: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
