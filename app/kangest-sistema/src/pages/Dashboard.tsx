// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart3, Boxes, CalendarClock, CalendarDays, CalendarX2, CheckCircle2, ChevronDown, ChevronRight, CircleDollarSign, Eye, EyeOff, FileClock, GraduationCap, HandCoins, Hourglass, MonitorPlay, PackageMinus, Receipt, RefreshCw, Repeat, Send, ShieldAlert, TrendingUp, Truck, Unplug, UsersRound, type IconeTipo } from "@/icones";
import { call } from "@/lib/api";
import { data, dataHora, hojeISO, numero, qtd } from "@/lib/format";
import { useKz, useOcultarValores } from "@/lib/privacidade";
import { datasDe, iso, linkPronto, periodoComparado, PERIODOS, type Periodo } from "@/lib/construtor";
import { useTabelas } from "@/lib/hooks";
import { modoPorId } from "@/lib/modos";
import { useSession } from "@/store/session";
import { saudacaoDeNatal, useNatal } from "@/lib/natal";
import { Badge, BlocoCarregando, Button, Card, PageHeader, Popover, Segmentado, Table, Td, Th, cn } from "@/components/ui";
import { InputData } from "@/components/InputData";
import { BarraParte, ColunasAgrupadas, GraficoEvolucao, Rosca, type PontoEvolucao } from "@/components/Graficos";
import PainelEscola from "@/pages/escola/PainelEscola";
import { CartaoKpi, CartaoPainel, LigacaoCartao } from "@/components/Painel";
import DocumentoModal from "@/components/DocumentoModal";
import Inteligencia from "@/components/Inteligencia";

interface Antiguidade {
  por_vencer: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  mais_90: number;
  docs_vencidos: number;
}

interface Alertas {
  proformas_a_expirar: number;
  lotes_expirados: number;
  lotes_a_expirar: number;
  fe_pendentes: number;
  fe_rejeitadas: number;
  compras_vencidas: number;
  valor_compras_vencidas: number;
  avencas_por_facturar?: number;
  /** alunos com propinas por facturar (modo escola) */
  propinas_por_facturar?: number;
  /** chaves da API sem contacto há mais de 3 horas e webhooks com 3 falhas seguidas (a loja online parou?) */
  integracoes_paradas?: number;
}

interface Dash {
  vendas_hoje: number;
  docs_hoje: number;
  vendas_mes: number;
  docs_mes: number;
  iva_mes: number;
  ticket_medio: number;
  a_receber: number;
  a_pagar: number;
  stock_baixo: number;
  // os campos seguintes não existem num servidor de rede com uma versão anterior
  vendas_ontem?: number;
  vendas_mes_anterior?: number;
  antiguidade?: Antiguidade;
  alertas?: Alertas;
  por_modo?: { descricao: string; total: number }[];
  serie: { dia: string; total: number; docs: number }[];
  top_artigos: { referencia: string; descricao: string; quantidade: number; total: number }[];
  ultimos: { id: number; numero_doc: string; entidade_nome: string; total: number; data_hora: string; estado: string }[];
}

type VistaPainel = "geral" | "vendas" | "clientes" | "produtos";
const VISTAS_PAINEL: { id: VistaPainel; label: string }[] = [
  { id: "geral", label: "Visão geral" },
  { id: "vendas", label: "Vendas" },
  { id: "clientes", label: "Clientes" },
  { id: "produtos", label: "Produtos" },
];
const CHAVE_PERIODO = "kangest.painel.periodo";
const CHAVE_AUTO = "kangest.painel.automatico";

/** Uma linha de relatorios.vendas (o que vem depende do agrupamento). */
interface LinhaVendas {
  chave: string;
  docs?: number;
  quantidade?: number;
  liquido?: number;
  total: number;
  lucro?: number;
}

interface EscolhaPeriodo {
  periodo: Periodo;
  de: string;
  ate: string;
}

function lerPeriodo(): EscolhaPeriodo {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_PERIODO) ?? "null") as EscolhaPeriodo | null;
    if (p?.periodo && p.periodo !== "personalizado") {
      const d = datasDe(p.periodo);
      if (d) return { periodo: p.periodo, de: d[0], ate: d[1] };
    }
    if (p?.periodo === "personalizado" && /^\d{4}-\d{2}-\d{2}$/.test(p.de) && /^\d{4}-\d{2}-\d{2}$/.test(p.ate)) return p;
  } catch {
    /* sem armazenamento ou valor antigo */
  }
  const [de, ate] = datasDe("mes")!;
  return { periodo: "mes", de, ate };
}

const dataLonga = (s: string, comAno = true) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("pt-PT", { day: "numeric", month: "long", ...(comAno ? { year: "numeric" } : {}) });
/** «1 a 20 de dezembro de 2026», «20 de dezembro de 2026», «1 de novembro a 20 de dezembro de 2026». */
function intervaloLegivel(de: string, ate: string) {
  if (de === ate) return dataLonga(de);
  if (de.slice(0, 7) === ate.slice(0, 7)) return `${Number(de.slice(8, 10))} a ${dataLonga(ate)}`;
  if (de.slice(0, 4) === ate.slice(0, 4)) return `${dataLonga(de, false)} a ${dataLonga(ate)}`;
  return `${dataLonga(de)} a ${dataLonga(ate)}`;
}
const diasEntre = (de: string, ate: string) => Math.round((new Date(`${ate}T12:00:00`).getTime() - new Date(`${de}T12:00:00`).getTime()) / 86_400_000) + 1;
const somarDias = (s: string, n: number) => iso(new Date(new Date(`${s}T12:00:00`).getTime() + n * 86_400_000));
const soma = (l: LinhaVendas[] | undefined, k: keyof LinhaVendas = "total") => (l ?? []).reduce((s, x) => s + (Number(x[k]) || 0), 0);
/** Os clientes com nome (o consumidor final não conta). */
const clientesIdentificados = (l: LinhaVendas[] | undefined) => (l ?? []).filter((c) => !/\(999999999\)|^Consumidor Final/i.test(c.chave)).length;

/** O painel: na escola, o da escola; nas lojas, o comercial. */
export default function Dashboard() {
  const t = useTabelas();
  if (!t.data) return <BlocoCarregando linhas={6} />;
  return modoPorId(t.data.modo).id === "escola" ? <PainelEscola /> : <PainelLoja />;
}

function PainelLoja() {
  const nav = useNavigate();
  const qc = useQueryClient();
  // com a permissão de relatórios, cada indicador abre o relatório pronto que o explica (construtor de relatórios)
  const analisa = useSession((s) => s.tem)("relatorios.ver");
  const nomeDaPessoa = useSession((s) => s.sessao?.nome ?? "");
  const natal = useNatal();
  const [doc, setDoc] = useState<number | null>(null);
  const [vista, setVista] = useState<VistaPainel>("geral");
  const [escolha, setEscolhaEstado] = useState<EscolhaPeriodo>(lerPeriodo);
  const [automatico, setAutomaticoEstado] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_AUTO) !== "0";
    } catch {
      return true;
    }
  });
  const setEscolha = (e: EscolhaPeriodo) => {
    setEscolhaEstado(e);
    try {
      localStorage.setItem(CHAVE_PERIODO, JSON.stringify(e));
    } catch {
      /* vale até fechar */
    }
  };
  const setAutomatico = (v: boolean) => {
    setAutomaticoEstado(v);
    try {
      localStorage.setItem(CHAVE_AUTO, v ? "1" : "0");
    } catch {
      /* vale até fechar */
    }
  };
  const intervalo: number | false = automatico ? 60_000 : false;
  const { data: d } = useQuery({ queryKey: ["dashboard"], queryFn: () => call<Dash>("dashboard"), refetchInterval: intervalo });
  // «Ocultar valores» (escolhido aqui ou no ecrã de entrada): os kwanzas aparecem como ••••••
  const kz = useKz();
  const [ocultar, setOcultar] = useOcultarValores();

  const { de, ate, periodo } = escolha;
  const [deA, ateA] = periodoComparado(de, ate, "anterior", periodo);
  const nDias = diasEntre(de, ate);
  const vendas = (a: string, b: string, agrupar: string, canal?: string, ligado = true) => ({
    queryKey: ["painel-vendas", a, b, agrupar, canal ?? ""],
    queryFn: () => call<LinhaVendas[]>("relatorios.vendas", { de: a, ate: b, agrupar, canal: canal ?? null }),
    enabled: analisa && ligado,
    refetchInterval: intervalo,
    placeholderData: (x: LinhaVendas[] | undefined) => x,
  });
  // por dia até 62 dias; num ano, por mês (365 pontos não se lêem)
  const porMes = nDias > 62;
  // um dia só (hoje, ontem): a evolução mostra os 14 dias que acabam nele
  const [evDe, evAte] = nDias <= 1 ? [somarDias(ate, -13), ate] : [de, ate];
  const [evDeA, evAteA] = nDias <= 1 ? [evDe, evAte] : [deA, ateA];
  const qDia = useQuery(vendas(de, ate, "dia"));
  const qDiaA = useQuery(vendas(deA, ateA, "dia"));
  const qEv = useQuery(vendas(evDe, evAte, porMes ? "mes" : "dia"));
  const qEvA = useQuery(vendas(evDeA, evAteA, porMes ? "mes" : "dia", undefined, nDias > 1));
  const qCli = useQuery(vendas(de, ate, "cliente"));
  const qCliA = useQuery(vendas(deA, ateA, "cliente"));
  const qArt = useQuery(vendas(de, ate, "artigo", undefined, vista === "geral" || vista === "produtos"));
  const qPag = useQuery(vendas(de, ate, "pagamento", undefined, vista !== "clientes"));
  const qBalcao = useQuery(vendas(de, ate, "mes", "balcao", vista === "geral"));
  const qApi = useQuery(vendas(de, ate, "mes", "api", vista === "geral"));
  const qKigest = useQuery(vendas(de, ate, "mes", "kigest", vista === "geral"));
  const qOper = useQuery(vendas(de, ate, "operador", undefined, vista === "vendas"));
  const qFam = useQuery(vendas(de, ate, "familia", undefined, vista === "produtos"));

  const receita = soma(qDia.data);
  const receitaA = soma(qDiaA.data);
  const docs = soma(qDia.data, "docs");
  const docsA = soma(qDiaA.data, "docs");
  const ticket = docs ? Math.round(receita / docs) : 0;
  const ticketA = docsA ? Math.round(receitaA / docsA) : 0;
  const clientes = clientesIdentificados(qCli.data);
  const clientesA = clientesIdentificados(qCliA.data);
  const carregou = !!qDia.data;

  // a evolução: os pontos do período (dias sem vendas = 0), alinhados com os do período anterior
  const evolucao = useMemo<PontoEvolucao[]>(() => {
    const mapa = (l?: LinhaVendas[]) => new Map((l ?? []).map((x) => [x.chave, x.total] as [string, number]));
    const atual = mapa(qEv.data);
    const ant = mapa(qEvA.data);
    const comparar = nDias > 1 && !!qEvA.data;
    if (porMes) {
      const meses: string[] = [];
      for (let m = evDe.slice(0, 7); m <= evAte.slice(0, 7); ) {
        meses.push(m);
        const [a, mm] = m.split("-").map(Number);
        m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`;
      }
      const mesesA: string[] = [];
      for (let m = evDeA.slice(0, 7); m <= evAteA.slice(0, 7); ) {
        mesesA.push(m);
        const [a, mm] = m.split("-").map(Number);
        m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`;
      }
      return meses.map((m, i) => ({
        chave: new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-PT", { month: "long", year: "numeric" }),
        rotulo: new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-PT", { month: "short" }).replace(".", ""),
        valor: atual.get(m) ?? 0,
        anterior: comparar && mesesA[i] ? (ant.get(mesesA[i]) ?? 0) : undefined,
      }));
    }
    const n = diasEntre(evDe, evAte);
    return Array.from({ length: n }, (_, i) => {
      const dia = somarDias(evDe, i);
      const diaA = somarDias(evDeA, i);
      return {
        chave: new Date(`${dia}T12:00:00`).toLocaleDateString("pt-PT", { weekday: "short", day: "numeric", month: "short" }),
        rotulo: `${dia.slice(8, 10)}/${dia.slice(5, 7)}`,
        valor: atual.get(dia) ?? 0,
        anterior: comparar && diaA <= evAteA ? (ant.get(diaA) ?? 0) : undefined,
      };
    });
  }, [qEv.data, qEvA.data, porMes, evDe, evAte, evDeA, evAteA, nDias]);

  const canais = [
    { nome: "Balcão e POS", valor: soma(qBalcao.data) },
    { nome: "Loja online", valor: soma(qApi.data) },
    { nome: "Histórico importado", valor: soma(qKigest.data) },
  ];
  const pagamentos = (qPag.data ?? []).map((p) => ({ nome: p.chave, valor: p.total }));
  const artigos = qArt.data ?? [];

  const actualizar = () => {
    void qc.invalidateQueries({ queryKey: ["painel-vendas"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
    void qc.invalidateQueries({ queryKey: ["painel-top"] });
  };

  const cartoes = analisa ? (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      <CartaoKpi rotulo="Receita total" icon={CircleDollarSign} tom="azul" valor={receita} anterior={receitaA} formatar={kz} carregou={carregou} onAnalisar={() => nav(linkPronto("vendas_dia", periodo === "personalizado" ? undefined : periodo))} />
      <CartaoKpi rotulo="Documentos de venda" icon={Receipt} tom="ciano" valor={docs} anterior={docsA} formatar={(v) => qtd(v)} carregou={carregou} />
      <CartaoKpi rotulo="Ticket médio" icon={TrendingUp} tom="rosa" valor={ticket} anterior={ticketA} formatar={kz} carregou={carregou} />
      <CartaoKpi rotulo="Clientes identificados" icon={UsersRound} tom="violeta" valor={clientes} anterior={clientesA} formatar={(v) => qtd(v)} carregou={!!qCli.data} dica="sem contar o consumidor final" />
    </div>
  ) : (
    <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
      <CartaoKpi rotulo="Vendas de hoje" icon={CircleDollarSign} tom="azul" valor={d?.vendas_hoje ?? 0} anterior={d?.vendas_ontem ?? 0} formatar={kz} carregou={!!d} nomeAnterior="Ontem" />
      <CartaoKpi rotulo="Vendas do mês" icon={TrendingUp} tom="ciano" valor={d?.vendas_mes ?? 0} anterior={d?.vendas_mes_anterior ?? 0} formatar={kz} carregou={!!d} nomeAnterior="Mês anterior" />
      <CartaoKpi rotulo="A receber de clientes" icon={HandCoins} tom="rosa" valor={d?.a_receber ?? 0} formatar={kz} carregou={!!d} />
      <CartaoKpi rotulo="A pagar a fornecedores" icon={Truck} tom="violeta" valor={d?.a_pagar ?? 0} formatar={kz} carregou={!!d} />
    </div>
  );

  const cartaoEvolucao = (
    <CartaoPainel
      titulo={porMes ? "Evolução mensal da receita" : nDias <= 1 ? "Receita dos últimos 14 dias" : "Evolução diária da receita"}
      subtitulo={nDias <= 1 ? `Até ${dataLonga(ate)}` : `${intervaloLegivel(evDe, evAte)} · com IVA, líquida de notas de crédito`}
      accoes={
        analisa && (
          <Button variant="ghost" size="sm" onClick={() => nav(linkPronto("vendas_dia", periodo === "personalizado" ? undefined : periodo))} title="Abrir no construtor de relatórios: agrupar, comparar, exportar">
            <BarChart3 className="size-4" /> Analisar
          </Button>
        )
      }
    >
      {analisa ? (
        qEv.data ? (
          <GraficoEvolucao dados={evolucao} formatar={kz} ocultarEixo={ocultar} nomeAtual={porMes || nDias > 1 ? "Este período" : "Receita"} />
        ) : (
          <div className="h-[260px] animate-pulse rounded-lg bg-sunken/60" />
        )
      ) : d ? (
        <GraficoEvolucao dados={serie30(d).map((s) => ({ chave: s.chave, rotulo: s.rotulo, valor: s.valor }))} formatar={kz} ocultarEixo={ocultar} />
      ) : (
        <div className="h-[260px] animate-pulse rounded-lg bg-sunken/60" />
      )}
    </CartaoPainel>
  );

  return (
    <>
      <PageHeader
        title="Painel"
        subtitle={natal ? saudacaoDeNatal(natal, nomeDaPessoa) : "Visão geral do seu negócio"}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setOcultar(!ocultar)} title={ocultar ? "Mostrar os valores do painel" : "Ocultar os valores do painel"} aria-label={ocultar ? "Mostrar valores" : "Ocultar valores"}>
              {ocultar ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => nav("/tv")} title="O painel de vendas em ecrã inteiro, para uma televisão" aria-label="Modo TV">
              <MonitorPlay className="size-4" />
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAutomatico(!automatico)}
              aria-pressed={automatico}
              title={automatico ? "Actualiza sozinho a cada minuto (clique para parar)" : "Actualizar sozinho a cada minuto"}
              className={cn(automatico && "border-brand/40 bg-brand-50 text-brand-700 hover:bg-brand-50")}
            >
              <Repeat className="size-4" /> Automático
            </Button>
            <Button size="sm" onClick={actualizar} title="Ler outra vez os números">
              <RefreshCw className="size-4" /> Actualizar
            </Button>
          </>
        }
      />

      {analisa && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-line bg-surface p-2 shadow-card md:flex-row md:items-center">
          <EscolherPeriodo escolha={escolha} onEscolher={setEscolha} />
          <Segmentado className="md:w-[420px]" valor={vista} opcoes={VISTAS_PAINEL} onChange={setVista} />
          <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1 text-[12.5px] text-ink-3 md:justify-end">
            <CalendarDays className="size-4 shrink-0" />
            <span className="truncate" title={`${intervaloLegivel(de, ate)}, comparado com ${intervaloLegivel(deA, ateA)}`}>
              {de === ate ? data(de) : `${data(de)} – ${data(ate)}`}
              <span className="hidden xl:inline"> · comparado com {deA === ateA ? data(deA) : `${data(deA)} – ${data(ateA)}`}</span>
            </span>
          </div>
        </div>
      )}

      {vista === "produtos" && analisa ? (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <CartaoKpi rotulo="Unidades vendidas" icon={Boxes} tom="azul" valor={soma(artigos, "quantidade")} formatar={(v) => qtd(v)} carregou={!!qArt.data} />
          <CartaoKpi rotulo="Artigos diferentes" icon={Receipt} tom="ciano" valor={artigos.filter((a) => (a.quantidade ?? 0) > 0).length} formatar={(v) => qtd(v)} carregou={!!qArt.data} />
          <CartaoKpi rotulo="Lucro bruto (estimado)" icon={TrendingUp} tom="rosa" valor={soma(artigos, "lucro")} formatar={kz} carregou={!!qArt.data} dica="vendas sem IVA menos o custo de cada linha" />
          <CartaoKpi
            rotulo="Margem média"
            icon={CircleDollarSign}
            tom="violeta"
            valor={soma(artigos, "liquido") ? Math.round((soma(artigos, "lucro") / soma(artigos, "liquido")) * 1000) / 10 : 0}
            formatar={(v) => `${numero(v, 1)}%`}
            carregou={!!qArt.data}
            dica="lucro sobre as vendas sem IVA"
          />
        </div>
      ) : (
        cartoes
      )}

      {vista === "geral" && (
        <>
          {/* o ecossistema (KANGEST ONE): o servidor central, o que espera para ir para o site, as encomendas e o livro de stock */}
          <div className="mt-4 empty:hidden">
            <Ecossistema />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            {cartaoEvolucao}
            {analisa ? (
              <CartaoCanais canais={canais} pagamentos={pagamentos} formatar={kz} carregou={!!qBalcao.data && !!qPag.data} />
            ) : (
              <CartaoAtencao d={d} />
            )}
          </div>
          {analisa && (
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <DesempenhoProdutos artigos={artigos} carregou={!!qArt.data} formatar={kz} ocultar={ocultar} n={6} />
              <ClassificacaoProdutos artigos={artigos} carregou={!!qArt.data} formatar={kz} n={7} />
            </div>
          )}
          <div className={cn("mt-4 grid grid-cols-1 gap-4", analisa && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]")}>
            {analisa && <CartaoAtencao d={d} />}
            <UltimosDocumentos d={d} onAbrir={setDoc} />
          </div>
        </>
      )}

      {vista === "vendas" && analisa && (
        <>
          <div className="mt-4">{cartaoEvolucao}</div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <CartaoPainel titulo="Por meio de pagamento" subtitulo="O que entrou no período, por meio">
              {qPag.data ? <Rosca fatias={pagamentos} formatar={kz} rotuloCentro="Recebido" /> : <Esqueleto />}
            </CartaoPainel>
            <CartaoPainel titulo="Por operador" subtitulo="Quem emitiu as vendas do período">
              {qOper.data ? <ListaBarras linhas={qOper.data.map((o) => ({ nome: o.chave, valor: o.total }))} vazio="Sem vendas no período." /> : <Esqueleto />}
            </CartaoPainel>
            <CartaoPainel titulo="Antiguidade de saldos" subtitulo="A receber, por dias desde o vencimento" accoes={<LigacaoCartao onClick={() => nav("/avisos")}>Ver avisos</LigacaoCartao>}>
              {!d ? <Esqueleto /> : d.antiguidade ? <ListaBarras linhas={faixasDe(d.antiguidade)} total={d.a_receber} vazio="Nenhum valor por receber." /> : <SoComServidorNovo />}
            </CartaoPainel>
          </div>
          {/* KanGest inteligente: resumo de ontem, previsões e alertas, calculados neste computador */}
          <Inteligencia />
        </>
      )}

      {vista === "clientes" && analisa && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ClassificacaoClientes clientes={qCli.data} formatar={kz} />
          <div className="space-y-4">
            <CartaoPainel titulo="A receber de clientes" subtitulo="Por dias desde o vencimento" accoes={<LigacaoCartao onClick={() => nav("/contas/receber")}>Contas a receber</LigacaoCartao>}>
              {!d ? <Esqueleto /> : d.antiguidade ? <ListaBarras linhas={faixasDe(d.antiguidade)} total={d.a_receber} vazio="Nenhum valor por receber." /> : <SoComServidorNovo />}
            </CartaoPainel>
            <TopPainel tipoInicial="clientes" chave="kangest.painel.top.clientes" />
          </div>
        </div>
      )}

      {vista === "produtos" && analisa && (
        <>
          <div className="mt-4">
            <DesempenhoProdutos artigos={artigos} carregou={!!qArt.data} formatar={kz} ocultar={ocultar} n={10} largo />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <ClassificacaoProdutos artigos={artigos} carregou={!!qArt.data} formatar={kz} n={20} margem />
            <div className="space-y-4">
              <CartaoPainel titulo="Famílias" subtitulo="A parte de cada família nas vendas">
                {qFam.data ? <Rosca fatias={qFam.data.map((f) => ({ nome: f.chave, valor: f.total }))} formatar={kz} /> : <Esqueleto />}
              </CartaoPainel>
              <TopPainel tipoInicial="sem_vendas" chave="kangest.painel.top.produtos" />
            </div>
          </div>
        </>
      )}

      {!analisa && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
          {cartaoEvolucao}
          <UltimosDocumentos d={d} onAbrir={setDoc} />
        </div>
      )}

      <DocumentoModal id={doc} onClose={() => setDoc(null)} />
    </>
  );
}

/** Os 30 dias do `dashboard` (sem a permissão de relatórios), com os dias sem vendas a zero. */
function serie30(d: Dash) {
  const mapa = new Map<string, number>(d.serie.map((s) => [s.dia, s.total] as [string, number]));
  const fim = hojeISO();
  return Array.from({ length: 30 }, (_, k) => {
    const dia = somarDias(fim, k - 29);
    return { chave: data(dia), rotulo: `${dia.slice(8, 10)}/${dia.slice(5, 7)}`, valor: mapa.get(dia) ?? 0 };
  });
}

function faixasDe(ant: Antiguidade) {
  return [
    { nome: "Por vencer", valor: ant.por_vencer },
    { nome: "1–30 dias", valor: ant.d1_30 },
    { nome: "31–60 dias", valor: ant.d31_60 },
    { nome: "61–90 dias", valor: ant.d61_90 },
    { nome: "Mais de 90 dias", valor: ant.mais_90 },
  ];
}

/** O período do painel: os atalhos (hoje, este mês…) e as datas à escolha. */
function EscolherPeriodo({ escolha, onEscolher }: { escolha: EscolhaPeriodo; onEscolher: (e: EscolhaPeriodo) => void }) {
  const [de, setDe] = useState(escolha.de);
  const [ate, setAte] = useState(escolha.ate);
  const nome = PERIODOS.find(([p]) => p === escolha.periodo)?.[1] ?? "Período";
  return (
    <Popover
      alinhar="esquerda"
      className="w-[300px]"
      botao={({ alternar, aberto }) => (
        <button
          type="button"
          onClick={() => {
            setDe(escolha.de);
            setAte(escolha.ate);
            alternar();
          }}
          aria-expanded={aberto}
          className={cn("flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-[13px] font-medium text-ink transition hover:border-line-strong", aberto && "border-line-strong bg-sunken")}
        >
          <CalendarDays className="size-4 text-ink-3" /> {nome} <ChevronDown className="size-3.5 text-ink-3" />
        </button>
      )}
    >
      {(fechar) => (
        <div>
          <div className="grid grid-cols-2 gap-1 p-1">
            {PERIODOS.filter(([p]) => p !== "personalizado").map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  const [a, b] = datasDe(p)!;
                  onEscolher({ periodo: p, de: a, ate: b });
                  fechar();
                }}
                className={cn("rounded-md px-2.5 py-1.5 text-left text-[13px] transition hover:bg-sunken", escolha.periodo === p ? "bg-brand-50 font-medium text-brand-700" : "text-ink-2")}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-1 border-t border-line p-2.5">
            <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">Personalizado</div>
            <div className="grid grid-cols-2 gap-2">
              <InputData tamanho="sm" value={de} max={ate} onChange={(e) => setDe(e.target.value)} title="Desde" />
              <InputData tamanho="sm" value={ate} min={de} max={hojeISO()} onChange={(e) => setAte(e.target.value)} title="Até" />
            </div>
            <Button
              size="sm"
              className="mt-2.5 w-full"
              disabled={!de || !ate || de > ate}
              onClick={() => {
                onEscolher({ periodo: "personalizado", de, ate });
                fechar();
              }}
            >
              Aplicar
            </Button>
          </div>
        </div>
      )}
    </Popover>
  );
}

/** As vendas por canal (balcão, loja online, histórico) ou por meio de pagamento, à escolha. */
function CartaoCanais({ canais, pagamentos, formatar, carregou }: { canais: { nome: string; valor: number }[]; pagamentos: { nome: string; valor: number }[]; formatar: (v: number) => string; carregou: boolean }) {
  const [por, setPor] = useState<"canal" | "pagamento">("canal");
  return (
    <CartaoPainel
      titulo={por === "canal" ? "Vendas por canal" : "Recebimentos por meio"}
      subtitulo={por === "canal" ? "Balcão, loja online e histórico" : "Numerário, Multicaixa, transferência…"}
      accoes={
        <Segmentado
          className="w-[150px]"
          valor={por}
          opcoes={[
            { id: "canal", label: "Canal" },
            { id: "pagamento", label: "Meio" },
          ]}
          onChange={setPor}
        />
      }
    >
      {carregou ? <Rosca fatias={por === "canal" ? canais : pagamentos} formatar={formatar} rotuloCentro={por === "canal" ? "Vendas" : "Recebido"} /> : <Esqueleto />}
    </CartaoPainel>
  );
}

/** O desempenho dos artigos: três números e as colunas da receita e do lucro dos que mais venderam. */
function DesempenhoProdutos({ artigos, carregou, formatar, ocultar, n, largo }: { artigos: LinhaVendas[]; carregou: boolean; formatar: (v: number) => string; ocultar: boolean; n: number; largo?: boolean }) {
  const top = [...artigos].sort((a, b) => b.total - a.total).slice(0, n);
  const nome = (c: string) => c.split(" — ").slice(1).join(" — ") || c;
  const mini = [
    { rotulo: "Receita", valor: formatar(soma(artigos)), tom: "bg-mod-azul/10 text-mod-azul" },
    { rotulo: "Unidades", valor: qtd(soma(artigos, "quantidade")), tom: "bg-mod-esmeralda/10 text-mod-esmeralda" },
    { rotulo: "Lucro bruto", valor: formatar(soma(artigos, "lucro")), tom: "bg-mod-violeta/10 text-mod-violeta" },
  ];
  return (
    <CartaoPainel titulo="Desempenho dos produtos" subtitulo={`Receita e lucro bruto dos ${n} que mais venderam`}>
      {!carregou ? (
        <Esqueleto />
      ) : !top.length ? (
        <p className="py-10 text-center text-[13px] text-ink-3">Sem vendas de artigos no período.</p>
      ) : (
        <>
          <div className={cn("mb-4 grid grid-cols-3 gap-2", largo && "sm:max-w-[640px]")}>
            {mini.map((m) => (
              <div key={m.rotulo} className={cn("rounded-lg px-3 py-2", m.tom)}>
                <div className="num truncate text-[14px] font-semibold">{m.valor}</div>
                <div className="text-[11.5px] text-ink-2">{m.rotulo}</div>
              </div>
            ))}
          </div>
          <ColunasAgrupadas
            grupos={top.map((a) => ({ chave: nome(a.chave), rotulo: nome(a.chave), valores: [a.total, a.lucro ?? 0] }))}
            series={["Receita", "Lucro bruto"]}
            formatar={formatar}
            ocultarEixo={ocultar}
            altura={largo ? 260 : 220}
          />
        </>
      )}
    </CartaoPainel>
  );
}

/** A classificação dos artigos: posição, quantidade, receita (e a margem) com a parte de cada um no total. */
function ClassificacaoProdutos({ artigos, carregou, formatar, n, margem }: { artigos: LinhaVendas[]; carregou: boolean; formatar: (v: number) => string; n: number; margem?: boolean }) {
  const total = soma(artigos);
  const top = [...artigos].sort((a, b) => b.total - a.total).slice(0, n);
  const nome = (c: string) => c.split(" — ").slice(1).join(" — ") || c;
  return (
    <Card className="min-w-0">
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-4 sm:px-5">
        <div>
          <div className="font-semibold text-ink">Classificação de produtos</div>
          <div className="mt-0.5 text-[12.5px] text-ink-3">{artigos.length ? `${qtd(artigos.length)} artigos vendidos no período` : "Os artigos pela receita"}</div>
        </div>
        {!!total && <div className="num text-right text-[12.5px] text-ink-3">{formatar(total)}</div>}
      </div>
      {!carregou ? (
        <div className="px-5 pb-5">
          <Esqueleto />
        </div>
      ) : !top.length ? (
        <p className="py-10 text-center text-[13px] text-ink-3">Sem vendas de artigos no período.</p>
      ) : (
        <Table expandir={false}>
          <thead>
            <tr>
              <Th className="w-10">#</Th>
              <Th>Produto</Th>
              <Th className="text-right">Qtd.</Th>
              <Th className="text-right">Receita</Th>
              {margem && <Th className="text-right">Margem</Th>}
              <Th className="w-[110px]">Parte</Th>
            </tr>
          </thead>
          <tbody>
            {top.map((a, i) => (
              <tr key={a.chave}>
                <Td className="num text-ink-3">{i + 1}</Td>
                <Td className="max-w-[260px] truncate font-medium" title={nome(a.chave)}>
                  {nome(a.chave)}
                </Td>
                <Td className="num text-right">{qtd(a.quantidade ?? 0)}</Td>
                <Td className="num text-right font-medium">{formatar(a.total)}</Td>
                {margem && <Td className="num text-right text-ink-2">{a.liquido ? `${numero(((a.lucro ?? 0) / a.liquido) * 100, 1)}%` : "—"}</Td>}
                <Td>
                  <BarraParte parte={total ? a.total / total : 0} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/** A classificação dos clientes do período (o consumidor final à parte, no fim). */
function ClassificacaoClientes({ clientes, formatar }: { clientes?: LinhaVendas[]; formatar: (v: number) => string }) {
  const lista = clientes ?? [];
  const total = soma(lista);
  const ordem = [...lista].sort((a, b) => b.total - a.total).slice(0, 15);
  return (
    <Card className="min-w-0">
      <div className="px-4 pb-2 pt-4 sm:px-5">
        <div className="font-semibold text-ink">Classificação de clientes</div>
        <div className="mt-0.5 text-[12.5px] text-ink-3">Os que mais compraram no período</div>
      </div>
      {!clientes ? (
        <div className="px-5 pb-5">
          <Esqueleto />
        </div>
      ) : !ordem.length ? (
        <p className="py-10 text-center text-[13px] text-ink-3">Sem vendas no período.</p>
      ) : (
        <Table expandir={false}>
          <thead>
            <tr>
              <Th className="w-10">#</Th>
              <Th>Cliente</Th>
              <Th className="text-right">Documentos</Th>
              <Th className="text-right">Total</Th>
              <Th className="w-[110px]">Parte</Th>
            </tr>
          </thead>
          <tbody>
            {ordem.map((c, i) => (
              <tr key={c.chave}>
                <Td className="num text-ink-3">{i + 1}</Td>
                <Td className="max-w-[320px] truncate font-medium" title={c.chave}>
                  {c.chave}
                </Td>
                <Td className="num text-right">{qtd(c.docs ?? 0)}</Td>
                <Td className="num text-right font-medium">{formatar(c.total)}</Td>
                <Td>
                  <BarraParte parte={total ? c.total / total : 0} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/** «A sua atenção»: só o que tem alguma coisa para fazer, do mais grave para o menos grave. */
function CartaoAtencao({ d }: { d?: Dash }) {
  const nav = useNavigate();
  const kz = useKz();
  const ant = d?.antiguidade;
  const vencido = ant ? ant.d1_30 + ant.d31_60 + ant.d61_90 + ant.mais_90 : 0;
  const al = d?.alertas;
  const atencao: { n: number; texto: [string, string]; valor?: number; to: string; tom: "danger" | "accent" | "neutral"; icon: IconeTipo }[] = d
    ? (
        [
          { n: ant?.docs_vencidos ?? 0, texto: ["documento de cliente vencido", "documentos de clientes vencidos"], valor: vencido, to: "/avisos", tom: "danger", icon: CalendarClock },
          { n: al?.compras_vencidas ?? 0, texto: ["pagamento a fornecedor em atraso", "pagamentos a fornecedores em atraso"], valor: al?.valor_compras_vencidas, to: "/contas/pagar", tom: "danger", icon: Truck },
          { n: al?.integracoes_paradas ?? 0, texto: ["integração sem sincronizar há mais de 3 horas", "integrações sem sincronizar há mais de 3 horas"], to: "/integracoes", tom: "danger", icon: Unplug },
          { n: al?.fe_rejeitadas ?? 0, texto: ["factura rejeitada pela AGT", "facturas rejeitadas pela AGT"], to: "/facturacao-electronica", tom: "danger", icon: ShieldAlert },
          { n: al?.lotes_expirados ?? 0, texto: ["lote expirado ainda com stock", "lotes expirados ainda com stock"], to: "/relatorios/stock?situacao=validade", tom: "danger", icon: CalendarX2 },
          { n: al?.fe_pendentes ?? 0, texto: ["factura por validar na AGT", "facturas por validar na AGT"], to: "/facturacao-electronica", tom: "accent", icon: Send },
          { n: al?.propinas_por_facturar ?? 0, texto: ["aluno com propinas por facturar", "alunos com propinas por facturar"], to: "/escola", tom: "accent", icon: GraduationCap },
          { n: al?.avencas_por_facturar ?? 0, texto: ["avença por facturar", "avenças por facturar"], to: "/avencas", tom: "accent", icon: Repeat },
          { n: d.stock_baixo, texto: ["artigo no mínimo ou abaixo", "artigos no mínimo ou abaixo"], to: "/stock", tom: "accent", icon: PackageMinus },
          { n: al?.lotes_a_expirar ?? 0, texto: ["lote perto da validade", "lotes perto da validade"], to: "/relatorios/stock?situacao=validade", tom: "accent", icon: Hourglass },
          { n: al?.proformas_a_expirar ?? 0, texto: ["proforma ou orçamento expira em 7 dias", "proformas e orçamentos expiram em 7 dias"], to: "/documentos?grupo=VENDAS", tom: "neutral", icon: FileClock },
        ] as const
      )
        .filter((a) => a.n > 0)
        .map((a) => ({ ...a, texto: [...a.texto] as [string, string] }))
    : [];
  return (
    <CartaoPainel titulo="A sua atenção" accoes={atencao.length > 0 && <Badge tone="danger">{atencao.length}</Badge>}>
      {!d ? (
        <Esqueleto />
      ) : atencao.length ? (
        <ul className="-mx-2 space-y-0.5">
          {atencao.map((a) => (
            <li key={a.texto[1]}>
              <button onClick={() => nav(a.to)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-sunken">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", a.tom === "danger" ? "bg-danger-50 text-danger" : a.tom === "accent" ? "bg-accent-50 text-accent-ink" : "bg-sunken text-ink-2")}>
                  <a.icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1 text-[13.5px] leading-snug">
                  <b className="num font-semibold">{a.n}</b> {a.n === 1 ? a.texto[0] : a.texto[1]}
                  {!!a.valor && <span className="num block text-[12px] text-ink-3">{kz(a.valor)}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center">
          <span className="rounded-2xl bg-ok-50 p-3 text-ok">
            <CheckCircle2 className="size-6" />
          </span>
          <p className="font-medium">Está tudo em dia</p>
          <p className="max-w-[240px] text-[13px] text-ink-3">Sem documentos vencidos, stock em falta, lotes a expirar nem facturas pendentes na AGT.</p>
        </div>
      )}
    </CartaoPainel>
  );
}

function UltimosDocumentos({ d, onAbrir }: { d?: Dash; onAbrir: (id: number) => void }) {
  const nav = useNavigate();
  const kz = useKz();
  return (
    <Card className="min-w-0">
      <div className="flex items-center justify-between px-4 pb-2 pt-4 sm:px-5">
        <div className="font-semibold">Últimos documentos</div>
        <Button variant="ghost" size="sm" onClick={() => nav("/documentos")}>
          Ver todos
        </Button>
      </div>
      <Table expandir={false}>
        <thead>
          <tr>
            <Th>Documento</Th>
            <Th>Cliente</Th>
            <Th>Data</Th>
            <Th className="text-right">Total</Th>
          </tr>
        </thead>
        <tbody>
          {d?.ultimos.map((u) => (
            <tr key={u.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => onAbrir(u.id)}>
              <Td className="font-medium">
                <span className="inline-flex items-center gap-2">
                  <Receipt className="size-4 text-ink-3" /> {u.numero_doc}
                  {u.estado === "A" && <Badge tone="danger">Anulado</Badge>}
                </span>
              </Td>
              <Td className="max-w-[220px] truncate">{u.entidade_nome}</Td>
              <Td className="text-ink-2">{dataHora(u.data_hora)}</Td>
              <Td className="num text-right font-medium">{kz(u.total)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {d && !d.ultimos.length && <p className="py-8 text-center text-ink-3">Ainda não foram emitidos documentos.</p>}
    </Card>
  );
}

function Esqueleto() {
  return <div className="h-[150px] animate-pulse rounded-lg bg-sunken/60" />;
}

/** Posto ligado a um servidor de rede com uma versão anterior do KanGest (sem estes dados). */
function SoComServidorNovo() {
  return <p className="py-8 text-center text-[13px] text-ink-3">Disponível depois de actualizar o KanGest no servidor.</p>;
}

/**
 * Lista de barras: nome, barra e valor em cada linha, com as barras alinhadas numa só grelha (uma só cor;
 * a ordem é a dos dados — faixas de antiguidade pela ordem natural, meios de pagamento do maior para o menor).
 */
function ListaBarras({ linhas, total, vazio }: { linhas: { nome: string; valor: number }[]; total?: number; vazio: string }) {
  const kz = useKz();
  const max = Math.max(0, ...linhas.map((l) => l.valor));
  const soma = total ?? linhas.reduce((s, l) => s + l.valor, 0);
  if (!max) return <p className="py-8 text-center text-[13px] text-ink-3">{vazio}</p>;
  return (
    <div className="grid grid-cols-[minmax(0,6.75rem)_minmax(40px,1fr)_auto_auto] items-center gap-x-3 gap-y-2.5 text-[13px]">
      {linhas.map((l) => (
        <div key={l.nome} className="contents" title={`${l.nome}: ${kz(l.valor)}`}>
          <span className="truncate text-ink-2">{l.nome}</span>
          <span className="h-2 rounded-full bg-brand-50">
            {l.valor > 0 && <span className="block h-2 rounded-full bg-chart" style={{ width: `${Math.max(3, (l.valor / max) * 100)}%` }} />}
          </span>
          <span className="num text-right font-medium">{kz(l.valor)}</span>
          <span className="num w-9 text-right text-[12px] text-ink-3">{soma > 0 ? `${Math.round((l.valor / soma) * 100)}%` : ""}</span>
        </div>
      ))}
    </div>
  );
}

type TipoTop = "artigos" | "clientes" | "familias" | "vendedores" | "operadores" | "sem_vendas";
type PeriodoTop = "hoje" | "semana" | "mes" | "30dias" | "ano";
interface PrefTop {
  tipo: TipoTop;
  periodo: PeriodoTop;
  ordem: "valor" | "quantidade";
  /** os que mais venderam (por omissão) ou os que menos venderam */
  sentido?: "desc" | "asc";
}
const TIPOS_TOP: Record<TipoTop, { titulo: string; unidade: string }> = {
  artigos: { titulo: "Artigos mais vendidos", unidade: "unid." },
  clientes: { titulo: "Melhores clientes", unidade: "documentos" },
  familias: { titulo: "Famílias que mais vendem", unidade: "unid." },
  vendedores: { titulo: "Vendedores", unidade: "documentos" },
  operadores: { titulo: "Quem mais vendeu", unidade: "documentos" },
  sem_vendas: { titulo: "Com stock e sem vendas", unidade: "em stock" },
};
const PERIODOS_TOP: Record<PeriodoTop, string> = { hoje: "hoje", semana: "7 dias", mes: "este mês", "30dias": "30 dias", ano: "este ano" };
const CHAVE_TOP = "kangest.painel.top";

/** Os «tops» do painel, à escolha de cada utilizador (fica neste aparelho): o quê, o período e a ordem. */
function TopPainel({ tipoInicial = "artigos", chave = CHAVE_TOP }: { tipoInicial?: TipoTop; chave?: string }) {
  const kz = useKz();
  const [pref, setPref] = useState<PrefTop>(() => {
    try {
      return { tipo: tipoInicial, periodo: "mes", ordem: "valor", ...JSON.parse(localStorage.getItem(chave) ?? "{}") };
    } catch {
      return { tipo: tipoInicial, periodo: "mes", ordem: "valor" };
    }
  });
  const mudar = (p: Partial<PrefTop>) => {
    const n = { ...pref, ...p };
    setPref(n);
    try {
      localStorage.setItem(chave, JSON.stringify(n));
    } catch {
      /* sem armazenamento: vale até fechar */
    }
  };
  const q = useQuery({
    queryKey: ["painel-top", pref],
    queryFn: () => call<{ total_periodo: number; linhas: { chave: string | number; nome: string; quantidade: number; total: number }[] }>("relatorios.top", { ...pref, n: 6 }),
    refetchInterval: 60_000,
    placeholderData: (x) => x,
  });
  const linhas = q.data?.linhas ?? [];
  // os artigos parados: o que conta é o stock (não há valor vendido)
  const parados = pref.tipo === "sem_vendas";
  const pelaQuantidade = parados || pref.ordem === "quantidade";
  const maior = Math.max(1, ...linhas.map((l) => (pelaQuantidade ? l.quantidade : l.total)));
  const sel = "rounded-md border border-line bg-surface px-1.5 py-0.5 text-[12.5px] font-normal text-ink-2 outline-none hover:border-line-strong focus:border-brand";
  return (
    <Card className={cn("p-5 transition-opacity", q.isFetching && "opacity-80")}>
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <select aria-label="O quê" className={cn(sel, "font-semibold text-ink")} value={pref.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoTop })}>
          {Object.entries(TIPOS_TOP).map(([k, v]) => (
            <option key={k} value={k}>
              {v.titulo}
            </option>
          ))}
        </select>
        <select aria-label="Período" className={sel} value={pref.periodo} onChange={(e) => mudar({ periodo: e.target.value as PeriodoTop })}>
          {Object.entries(PERIODOS_TOP).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {!parados && (
          <>
            <select aria-label="Os que mais ou os que menos venderam" className={sel} value={pref.sentido ?? "desc"} onChange={(e) => mudar({ sentido: e.target.value as PrefTop["sentido"] })}>
              <option value="desc">os que mais venderam</option>
              <option value="asc">os que menos venderam</option>
            </select>
            <select aria-label="Ordenar por" className={sel} value={pref.ordem} onChange={(e) => mudar({ ordem: e.target.value as PrefTop["ordem"] })}>
              <option value="valor">por valor</option>
              <option value="quantidade">por {TIPOS_TOP[pref.tipo].unidade === "unid." ? "quantidade" : "n.º de documentos"}</option>
            </select>
          </>
        )}
      </div>
      {linhas.length ? (
        <ol className="space-y-2.5">
          {linhas.map((a, i) => {
            const v = pelaQuantidade ? a.quantidade : a.total;
            return (
              <li key={`${a.chave}-${i}`} className="flex items-center gap-3">
                <span className="num grid size-6 shrink-0 place-items-center rounded-md bg-sunken text-[12px] text-ink-2">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px]">{a.nome}</div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-sunken">
                    <div className="h-full rounded-full bg-brand/70" style={{ width: `${Math.max(4, (v / maior) * 100)}%` }} />
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-3">
                    {qtd(a.quantidade)} {TIPOS_TOP[pref.tipo].unidade === "documentos" && a.quantidade === 1 ? "documento" : TIPOS_TOP[pref.tipo].unidade}
                    {!parados && q.data && q.data.total_periodo > 0 && ` · ${Math.round((a.total / q.data.total_periodo) * 100)}% das vendas`}
                  </div>
                </div>
                {!parados && <span className="num text-[13.5px] font-medium">{kz(a.total)}</span>}
              </li>
            );
          })}
        </ol>
      ) : q.data ? (
        <p className="py-8 text-center text-ink-3">{parados ? `Todos os artigos com stock venderam ${PERIODOS_TOP[pref.periodo]}.` : `Sem vendas ${PERIODOS_TOP[pref.periodo]}.`}</p>
      ) : (
        <Esqueleto />
      )}
    </Card>
  );
}

type EstadoEcossistema = {
  ligado: boolean;
  posto?: string;
  loja?: string;
  ultima_sinc?: string | null;
  em_linha?: boolean;
  erro?: string;
  /** o site respondeu e recusou o último pedido: não é falta de ligação (sinc::erro_e_recusa) */
  recusado?: boolean;
  por_enviar?: number;
  encomendas?: { novas: number; por_entregar: number; levantamento: number };
  livro?: { aberto: boolean; abertura: number; fila: number; com_erro: number };
  desactualizado?: string | null;
  versao?: string;
};

/**
 * O ecossistema no painel inicial (KANGEST ONE, fase G): só num KanGest ligado ao site. Quatro cartões com os estados
 * partilhados com o site (packages/marca/tokens.css): o servidor central, o que espera para ir para o site, as
 * encomendas do site por tratar e o livro de stock.
 */
function Ecossistema() {
  const nav = useNavigate();
  const { data: e } = useQuery({
    queryKey: ["dashboard", "ecossistema"],
    queryFn: () => call<EstadoEcossistema>("dashboard.ecossistema"),
    refetchInterval: 60_000,
  });
  if (!e?.ligado) return null;
  const tom = (t: "ok" | "aviso" | "erro") =>
    t === "ok" ? "bg-estado-ok-fundo text-estado-ok" : t === "aviso" ? "bg-estado-aviso-fundo text-estado-aviso" : "bg-estado-erro-fundo text-estado-erro";
  const servidor: "ok" | "aviso" | "erro" = e.desactualizado ? "erro" : e.em_linha && !e.recusado ? "ok" : "aviso";
  const fila = e.por_enviar ?? 0;
  const enc = e.encomendas ?? { novas: 0, por_entregar: 0, levantamento: 0 };
  const livro = e.livro;
  const cartoes: { titulo: string; estado: "ok" | "aviso" | "erro"; valor: string; texto: string; ir?: string }[] = [
    {
      titulo: "Servidor central",
      estado: servidor,
      // a 3/12 uma recusa do site («No máximo 200 itens por lote.») aparecia aqui como «Sem ligação»
      valor: e.desactualizado ? "Actualizar" : e.recusado ? "Recusado" : e.em_linha ? "Ligado" : "Sem ligação",
      texto: e.desactualizado
        ? `O site pede o KanGest ${e.desactualizado} ou mais recente`
        : e.recusado
          ? `Há ligação, mas o site recusou o último envio${e.erro ? ` (${e.erro.replace(/\.$/, "")})` : ""}. Volta a tentar sozinho.`
          : `${e.posto ?? ""}${e.loja ? ` · ${e.loja}` : ""} · ${e.ultima_sinc ? `última volta ${dataHora(e.ultima_sinc)}` : "ainda sem volta"}`,
      ir: e.desactualizado ? "/sobre" : "/ligacao-site",
    },
    {
      titulo: "Por enviar ao site",
      estado: fila > 50 ? "aviso" : "ok",
      valor: qtd(fila),
      texto: fila ? "documentos, catálogo, fechos e movimentos à espera da volta seguinte" : "tudo enviado",
    },
    {
      titulo: "Encomendas do site",
      estado: enc.novas > 0 ? "aviso" : "ok",
      valor: qtd(enc.novas),
      texto: `novas · ${qtd(enc.por_entregar)} por entregar${enc.levantamento ? ` · ${qtd(enc.levantamento)} para levantar` : ""}`,
      ir: "/loja-online",
    },
    {
      titulo: "Livro de stock",
      estado: livro?.com_erro ? "erro" : livro?.aberto ? "ok" : "aviso",
      valor: !livro?.aberto ? "À espera" : livro.com_erro ? `${qtd(livro.com_erro)} recusado(s)` : "Em dia",
      texto: !livro?.aberto ? "a abertura segue na volta seguinte" : `${qtd(livro.fila)} movimento(s) na fila${livro.abertura ? ` · ${qtd(livro.abertura)} abertura(s) por enviar` : ""}`,
    },
  ];
  return (
    <section aria-label="O ecossistema" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cartoes.map((c) => (
        <button
          key={c.titulo}
          type="button"
          disabled={!c.ir}
          onClick={c.ir ? () => nav(c.ir!) : undefined}
          className="rounded-cartao border border-line bg-surface p-4 text-left shadow-card transition-colors duration-200 enabled:hover:border-line-strong disabled:cursor-default"
        >
          <div className="flex items-center justify-between gap-2 text-[12.5px] text-ink-3">
            <span>{c.titulo}</span>
            <span className={cn("size-2 rounded-pilula", c.estado === "ok" ? "bg-estado-ok" : c.estado === "aviso" ? "bg-estado-aviso" : "bg-estado-erro")} aria-hidden />
          </div>
          <div className={cn("mt-1 inline-flex rounded-campo px-1.5 text-[17px] font-semibold", tom(c.estado))}>{c.valor}</div>
          <p className="mt-1 text-legenda text-ink-3">{c.texto}</p>
        </button>
      ))}
    </section>
  );
}
