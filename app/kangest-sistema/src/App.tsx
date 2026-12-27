// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { Logo } from "@/components/Logo";
import { Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, Route, Routes } from "react-router-dom";
import { call, EVENTO_DESLIGADO, ligacaoWeb, MODO_WEB, NA_APP } from "@/lib/api";
import LigarWeb from "@/pages/LigarWeb";
import { useSession } from "@/store/session";
import type { Sessao } from "@/lib/types";
import { Button } from "@/components/ui";
import AppShell from "@/components/layout/AppShell";
import Setup from "@/pages/Setup";
import Comecar from "@/pages/Comecar";
import { useAparencia } from "@/lib/aparencia";
import type { Cores } from "@/lib/cores";
import Login from "@/pages/Login";
import { ESCOLAS } from "@/lib/edicao";
import Dashboard from "@/pages/Dashboard";
import Pos from "@/pages/Pos";
import { AprovacaoPin } from "@/components/AprovacaoPin";
import { EcraBloqueado, MudarSenhaObrigatoria, usePolitica, useInatividade } from "@/components/Sessao";
import { PaginaCarregando } from "@/components/Carregamentos";
import { RotaDoPainel } from "@/components/RotaDoPainel";
import { anteciparEcras, carregavel } from "@/lib/carregavel";

// os ecrãs carregam-se quando se abrem (lib/carregavel.ts); a entrada, a configuração inicial, a caixa e o painel
// ficam no arranque, porque são os primeiros que se vêem
const Tv = carregavel(() => import("@/pages/Tv"));
const Artigos = carregavel(() => import("@/pages/Artigos"));
const Entidades = carregavel(() => import("@/pages/Entidades"));
const Documentos = carregavel(() => import("@/pages/Documentos"));
const AnularFactura = carregavel(() => import("@/pages/AnularFactura"));
const QuadroPropostas = carregavel(() => import("@/pages/QuadroPropostas"));
const NovoDocumento = carregavel(() => import("@/pages/NovoDocumento"));
const Recibo = carregavel(() => import("@/pages/Recibo"));
const Stock = carregavel(() => import("@/pages/Stock"));
const Caixa = carregavel(() => import("@/pages/Caixa"));
const Relatorios = carregavel(() => import("@/pages/Relatorios"));
const ConstrutorRelatorios = carregavel(() => import("@/pages/ConstrutorRelatorios"));
const RelatorioGeral = carregavel(() => import("@/pages/RelatorioGeral"));
const QualidadeDados = carregavel(() => import("@/pages/QualidadeDados"));
const FechoPeriodos = carregavel(() => import("@/pages/FechoPeriodos"));
const ConciliacaoBancaria = carregavel(() => import("@/pages/ConciliacaoBancaria"));
const RegrasAprovacao = carregavel(() => import("@/pages/RegrasAprovacao"));
const Configuracoes = carregavel(() => import("@/pages/Configuracoes"));
const Tesouraria = carregavel(() => import("@/pages/Tesouraria"));
const TesourariaConfig = carregavel(() => import("@/pages/TesourariaConfig"));
const Contas = carregavel(() => import("@/pages/Contas"));
const Inventario = carregavel(() => import("@/pages/Inventario"));
const Importar = carregavel(() => import("@/pages/Importar"));
const Lotes = carregavel(() => import("@/pages/Lotes"));
const Moedas = carregavel(() => import("@/pages/Moedas"));
const Series = carregavel(() => import("@/pages/Series"));
const RelatoriosStock = carregavel(() => import("@/pages/RelatoriosStock"));
const Rastreio = carregavel(() => import("@/pages/Rastreio"));
const MapaFornecedor = carregavel(() => import("@/pages/MapaFornecedor"));
const AvisoVencimento = carregavel(() => import("@/pages/AvisoVencimento"));
const Estorno = carregavel(() => import("@/pages/Estorno"));
const Adiantamento = carregavel(() => import("@/pages/Adiantamento"));
const Etiquetas = carregavel(() => import("@/pages/Etiquetas"));
const Promocoes = carregavel(() => import("@/pages/Promocoes"));
const SugestaoEncomendas = carregavel(() => import("@/pages/SugestaoEncomendas"));
const Contabilidade = carregavel(() => import("@/pages/Contabilidade"));
const Fidelizacao = carregavel(() => import("@/pages/Fidelizacao"));
const Sobre = carregavel(() => import("@/pages/Sobre"));
const Parametrizacao = carregavel(() => import("@/pages/Parametrizacao"));
const FacturacaoElectronica = carregavel(() => import("@/pages/FacturacaoElectronica"));
const RecalculoStock = carregavel(() => import("@/pages/RecalculoStock"));
const Funcionarios = carregavel(() => import("@/pages/rh/Funcionarios"));
const Salarios = carregavel(() => import("@/pages/rh/Salarios"));
const FeriasFaltas = carregavel(() => import("@/pages/rh/Ferias"));
const ConfigRH = carregavel(() => import("@/pages/rh/ConfigRH"));
const Honorarios = carregavel(() => import("@/pages/rh/Honorarios"));
const Comissoes = carregavel(() => import("@/pages/rh/Comissoes"));
const Avencas = carregavel(() => import("@/pages/Avencas"));
const Escola = carregavel(() => import("@/pages/Escola"));
const Viaturas = carregavel(() => import("@/pages/oficina/Viaturas"));
const Ordens = carregavel(() => import("@/pages/oficina/Ordens"));
const Utilizadores = carregavel(() => import("@/pages/Utilizadores"));
const Licenca = carregavel(() => import("@/pages/Licenca"));
const Integracoes = carregavel(() => import("@/pages/Integracoes"));
const CentroIntegracoes = carregavel(() => import("@/pages/CentroIntegracoes"));
const Internet = carregavel(() => import("@/pages/Internet"));
const LigacaoLivraria = carregavel(() => import("@/pages/LigacaoLivraria"));
const LojaOnline = carregavel(() => import("@/pages/LojaOnline"));

/** Em desenvolvimento, o browser pode falar com um servidor indicado nas variáveis VITE_RPC_*. */
const PONTE_DEV = import.meta.env.DEV && !!import.meta.env.VITE_RPC_HTTP;
const ligadoAgora = () => !MODO_WEB || PONTE_DEV || !!ligacaoWeb();

/** No browser, primeiro liga-se o aparelho ao servidor KanGest (chave de rede); depois tudo igual. */
export default function App() {
  const [ligado, setLigado] = useState(ligadoAgora);
  const qc = useQueryClient();
  const setSessao = useSession((s) => s.setSessao);
  useEffect(() => {
    const f = () => {
      if (ligadoAgora()) return;
      setSessao(null);
      qc.clear();
      setLigado(false);
    };
    window.addEventListener(EVENTO_DESLIGADO, f);
    return () => window.removeEventListener(EVENTO_DESLIGADO, f);
  }, [qc, setSessao]);
  if (!ligado) {
    return (
      <LigarWeb
        onLigado={() => {
          qc.clear();
          setLigado(true);
        }}
      />
    );
  }
  return <Principal />;
}

/**
 * A sessão deste aparelho mudou de pessoa noutra janela (as abas do mesmo browser partilham a ligação ao servidor):
 * como a «Incompatibilidade de conta» do Claude, pergunta-se antes de continuar com a conta nova.
 */
function ContaMudou({ anterior, nova, onContinuar, onSair }: { anterior: string; nova: string; onContinuar: () => void; onSair: () => void }) {
  return (
    <div className="grid h-full place-items-center bg-bg p-8">
      <div className="w-full max-w-[460px] rounded-2xl border border-line bg-surface p-8 text-center shadow-pop">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">Incompatibilidade de conta</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Esta janela estava com a conta de <b className="text-ink">{anterior}</b>, mas entretanto entrou <b className="text-ink">{nova}</b> neste
          aparelho (noutra janela ou aba). O que fizer aqui fica em nome de {nova}.
        </p>
        <div className="mt-7 flex justify-center gap-2">
          <Button variant="secondary" onClick={onSair}>
            Sair e trocar de conta
          </Button>
          <Button onClick={onContinuar}>Continuar como {nova}</Button>
        </div>
      </div>
    </div>
  );
}

function Principal() {
  const { sessao, setSessao, pode } = useSession();
  // a sessão deste aparelho mudou noutra janela (outra conta entrou, ou terminou noutro aparelho): confere-se ao
  // voltar a esta janela e de minuto a minuto
  const [mudou, setMudou] = useState<Sessao | null>(null);
  const [aComecar, setAComecar] = useState(false);
  useEffect(() => {
    if (!sessao) return;
    const conferir = async () => {
      try {
        const s = await call<Sessao | null>("auth.sessao");
        if (!s) setSessao(null);
        else if (s.id !== sessao.id) setMudou(s);
        // bloqueada fora deste ecrã (a janela foi para a bandeja: src-tauri/src/servico.rs)
        else if (s.bloqueada && !sessao.bloqueada) setSessao(s);
      } catch {
        /* sem ligação: confere-se na próxima volta */
      }
    };
    const aoVoltar = () => document.visibilityState === "visible" && void conferir();
    document.addEventListener("visibilitychange", aoVoltar);
    const t = setInterval(conferir, 60_000);
    // a janela foi para a bandeja: o programa bloqueou a sessão e avisa logo (src-tauri/src/servico.rs)
    let desligar: (() => void) | undefined;
    let fechado = false;
    if (NA_APP)
      void import("@tauri-apps/api/event").then(({ listen }) =>
        listen("sessao-bloqueada", () => void conferir()).then((f) => {
          if (fechado) f();
          else desligar = f;
        }),
      );
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      clearInterval(t);
      fechado = true;
      desligar?.();
    };
  }, [sessao, setSessao]);
  const politica = usePolitica();
  useInatividade(politica.data?.inatividade_min ?? 0, !!sessao && !sessao.bloqueada && !sessao.mudar_senha);
  // depois da entrada, com o programa parado, os outros ecrãs carregam-se um a um (lib/carregavel.ts)
  const comSessao = !!sessao && !sessao.bloqueada;
  useEffect(() => (comSessao ? anteciparEcras() : undefined), [comSessao]);
  const estado = useQuery({
    queryKey: ["setup"],
    queryFn: async () => {
      const e = await call<{ inicializado: boolean; empresa: string | null; cores?: Cores | null }>("setup.estado");
      // as cores da empresa valem desde o ecrã de entrada (e ficam no aparelho para o próximo arranque)
      useAparencia.getState().setCores(e.cores ?? null);
      const s = await call<Sessao | null>("auth.sessao");
      setSessao(s);
      return e;
    },
  });

  if (estado.isLoading) {
    // arranque: o logótipo e uma barra fina, em vez de um «A carregar…» solto
    return (
      <div className="grid h-full place-items-center" role="status" aria-label="A carregar o KanGest">
        <div className="flex flex-col items-center gap-4">
          <Logo className="size-14 animate-pulse" />
          <div className="text-[15px] font-semibold tracking-tight text-ink">KanGest</div>
          <div className="h-1 w-32 overflow-hidden rounded-full bg-sunken">
            <div className="h-full w-1/3 animate-[kg-arranque_1.1s_ease-in-out_infinite] rounded-full bg-brand" />
          </div>
        </div>
      </div>
    );
  }
  if (estado.error) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div>
          <p className="text-lg font-semibold">Não foi possível iniciar</p>
          <p className="mt-1 text-ink-3">{(estado.error as Error).message}</p>
        </div>
      </div>
    );
  }
  // no KanGest Livraria, a organização e a conta do site primeiro (Comecar.tsx); fica até a pessoa carregar em «Começar»,
  // mesmo com a sessão já aberta e os dados a chegar
  if (!estado.data?.inicializado || aComecar)
    return ESCOLAS ? (
      <Setup onDone={() => estado.refetch()} />
    ) : (
      <Comecar
        onDentro={() => setAComecar(true)}
        onDone={() => {
          setAComecar(false);
          void estado.refetch();
        }}
      />
    );
  if (!sessao) return <Login empresa={estado.data.empresa} />;
  if (sessao.mudar_senha) return <MudarSenhaObrigatoria />;
  if (mudou && mudou.id !== sessao.id) {
    return (
      <ContaMudou
        anterior={sessao.nome}
        nova={mudou.nome}
        onContinuar={() => {
          setSessao(mudou);
          setMudou(null);
        }}
        onSair={() => {
          setMudou(null);
          void call("auth.logout").finally(() => setSessao(null));
        }}
      />
    );
  }

  return (
    <>
    <Routes>
      <Route path="/pos" element={<Pos />} />
      <Route
        path="/tv"
        element={
          pode("GESTOR") ? (
            <Suspense fallback={<div className="p-8"><PaginaCarregando /></div>}>
              <Tv />
            </Suspense>
          ) : (
            <Navigate to="/pos" replace />
          )
        }
      />
      <Route element={<AppShell />}>
        <Route path="/" element={pode("GESTOR") ? <Dashboard /> : <Navigate to="/pos" replace />} />
        <Route path="/artigos" element={<Artigos />} />
        <Route path="/clientes" element={<Entidades tipo="C" />} />
        <Route path="/fornecedores" element={<Entidades tipo="F" />} />
        <Route path="/documentos" element={<Documentos />} />
        <Route path="/documentos/novo/:tipo" element={<NovoDocumento />} />
        <Route path="/documentos/quadro" element={<QuadroPropostas />} />
        <Route path="/documentos/anular" element={<AnularFactura />} />
        <Route path="/recibos/novo" element={<Recibo tipo="RC" />} />
        <Route path="/pagamentos/novo" element={<Recibo tipo="VRC" />} />
        <Route path="/adiantamentos/novo" element={<Adiantamento />} />
        <Route path="/recibos/estorno" element={<Estorno tipo="RC" />} />
        <Route path="/pagamentos/estorno" element={<Estorno tipo="VRC" />} />
        <Route path="/stock" element={<Stock />} />
        <Route path="/inventario" element={<Inventario />} />
        <Route path="/tesouraria" element={<Tesouraria />} />
        <Route path="/tesouraria/configuracao" element={<TesourariaConfig />} />
        <Route path="/tesouraria/conciliacao" element={<ConciliacaoBancaria />} />
        <Route path="/contas/:tipo" element={<Contas />} />
        <Route path="/avisos" element={<AvisoVencimento />} />
        <Route path="/importar" element={<Importar />} />
        <Route path="/qualidade" element={<QualidadeDados />} />
        <Route path="/periodos" element={<FechoPeriodos />} />
        <Route path="/caixa" element={<Caixa />} />
        <Route path="/relatorios" element={<Relatorios />} />
        <Route path="/relatorios/construtor" element={<ConstrutorRelatorios />} />
        <Route path="/relatorios/geral" element={<RelatorioGeral />} />
        <Route path="/relatorios/stock" element={<RelatoriosStock />} />
        <Route path="/relatorios/rastreio" element={<Rastreio />} />
        <Route path="/relatorios/fornecedores" element={<MapaFornecedor />} />
        <Route path="/configuracoes" element={<Configuracoes />} />
        <Route path="/integracoes" element={<Integracoes />} />
        <Route path="/centro-integracoes" element={<CentroIntegracoes />} />
        <Route path="/internet" element={<Internet />} />
        <Route path="/ligacao-site" element={<LigacaoLivraria />} />
        <Route path="/loja-online" element={<LojaOnline />} />
        <Route path="/lotes" element={<Lotes />} />
        <Route path="/etiquetas" element={<Etiquetas />} />
        <Route path="/promocoes" element={<Promocoes />} />
        <Route path="/compras/sugestao" element={<SugestaoEncomendas />} />
        <Route path="/contabilidade" element={<Contabilidade />} />
        <Route path="/fidelizacao" element={<Fidelizacao />} />
        <Route path="/sobre" element={<Sobre />} />
        <Route path="/parametrizacao" element={<Parametrizacao />} />
        <Route path="/facturacao-electronica" element={<FacturacaoElectronica />} />
        <Route path="/stock/recalculo" element={<RecalculoStock />} />
        <Route path="/moedas" element={<Moedas />} />
        <Route path="/series" element={<Series />} />
        <Route path="/rh/funcionarios" element={<Funcionarios />} />
        <Route path="/rh/salarios" element={<Salarios />} />
        <Route path="/rh/ferias" element={<FeriasFaltas />} />
        <Route path="/rh/configuracao" element={<ConfigRH />} />
        <Route path="/rh/honorarios" element={<Honorarios />} />
        <Route path="/rh/comissoes" element={<Comissoes />} />
        <Route path="/avencas" element={<Avencas />} />
        <Route path="/escola" element={<Escola />} />
        <Route path="/oficina/viaturas" element={<Viaturas />} />
        <Route path="/oficina/ordens" element={<Ordens />} />
        <Route path="/utilizadores" element={<Utilizadores />} />
        <Route path="/aprovacoes" element={<RegrasAprovacao />} />
        <Route path="/licenca" element={<Licenca />} />
        {/* os endereços do painel do site (/admin?tab=…) abertos aqui, no ecrã do KanGest que faz o mesmo
            (lib/ligacoesInternas.ts); o que o KanGest não tem abre no painel do site */}
        <Route path="/painel" element={<RotaDoPainel />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <AprovacaoPin />
    {sessao.bloqueada && <EcraBloqueado />}
    </>
  );
}
