// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Livraria → Ligação ao site (docs/SINCRONIZACAO.md): emparelhar este KanGest com o posto criado no painel do site e
 * acompanhar o envio das facturas para a base central. Sem Internet, a loja vende como sempre e a fila espera.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, CloudOff, KeyRound, Link2, PackageCheck, RefreshCw, RotateCcw, ShieldCheck, Unplug } from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import { call, NA_APP } from "@/lib/api";
import { dataHora } from "@/lib/format";
import { Badge, Button, Card, Carregando, Field, Input, Modal, PageHeader, Select, Table, Td, Th } from "@/components/ui";

interface ErroFila {
  id: number;
  documento_id: number;
  numero_doc: string | null;
  operacao: string;
  tentativas: number;
  erro: string;
}

interface EstadoSinc {
  ligada: boolean;
  ligacao: { url: string; posto_id: string; posto_nome: string; loja: string; emparelhado_em: string; ultima_sinc: string | null; ultimo_erro: string } | null;
  pendentes: number;
  com_erro: number;
  feitos: number;
  erros: ErroFila[];
  /** O stock e os artigos que mudaram e ainda não seguiram para o site (sinc/catalogo.rs). */
  catalogo?: { pendentes: number; com_erro: number };
  /** As fichas (clientes, fornecedores, artigos, utilizadores) por enviar (sinc/registos.rs). */
  registos?: { pendentes: number; com_erro: number };
  /** Quando as configurações chegaram ao site da última vez (sinc/configuracoes.rs). */
  configuracoes?: { guardadas_em: string | null; erro: string };
  intervalo: number;
  /** O site respondeu e recusou o último pedido: não é falta de ligação (sinc::erro_e_recusa). */
  recusado?: boolean;
  aviso?: string;
}

const OPERACOES: Record<string, string> = { emitido: "emissão", anulado: "anulação", facturado: "facturação" };

interface EstadoEncomendas {
  chave: { id: number; ativa: number; utilizador_id: number; utilizador: string; posto_id: number | null; posto: string | null } | null;
  utilizadores: { id: number; nome: string; login: string }[];
  postos: { id: number; descricao: string }[];
  feitas: number;
  com_erro: number;
  erros: { id: number; accao: string; erro: string; feito_em: string }[];
  por_enviar: number;
}

const ACCOES: Record<string, string> = { ne: "Nota de encomenda", fr: "Factura/Recibo", nc: "Nota de crédito", anular: "Anulação" };

/**
 * As encomendas online (docs/SINCRONIZACAO.md §Encomendas online): com «Emitir os documentos das encomendas online»
 * ligado no painel do site, este KanGest emite a NE, a FR, a NC e as anulações de cada encomenda da loja, pela própria
 * API e em nome do utilizador escolhido aqui (a chave interna «Loja online (ligação ao site)»).
 */
function EncomendasOnline() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sinc-encomendas"], queryFn: () => call<EstadoEncomendas>("sinc.encomendas"), refetchInterval: 30000 });
  const [utilizador, setUtilizador] = useState<string>("");
  const [posto, setPosto] = useState<string>("");
  const [aGuardar, setAGuardar] = useState(false);
  const e = q.data;
  if (!e) return null;
  const activa = !!e.chave && e.chave.ativa === 1;
  const uSel = utilizador || (e.chave ? String(e.chave.utilizador_id) : "");
  const pSel = posto || (e.chave?.posto_id ? String(e.chave.posto_id) : e.postos[0] ? String(e.postos[0].id) : "");
  async function guardar() {
    setAGuardar(true);
    try {
      const r = await call<EstadoEncomendas>("sinc.encomendas.configurar", { utilizador_id: Number(uSel), posto_id: Number(pSel) });
      qc.setQueryData(["sinc-encomendas"], r);
      toast.success("As encomendas online passam a ser emitidas em nome de " + (e!.utilizadores.find((u) => String(u.id) === uSel)?.nome || "") + ".");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAGuardar(false);
    }
  }
  async function desligar() {
    try {
      qc.setQueryData(["sinc-encomendas"], await call<EstadoEncomendas>("sinc.encomendas.desligar"));
      toast.success("Este KanGest deixou de emitir as encomendas online.");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  return (
    <Card>
      <div className="space-y-4 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <PackageCheck className="size-4 text-brand" />
          <h2 className="text-[15px] font-semibold text-ink">Encomendas online</h2>
          <Badge tone={activa ? "ok" : "neutral"}>{activa ? `Emitidas em nome de ${e.chave!.utilizador}` : "Ninguém emite"}</Badge>
        </div>
        <p className="text-[13px] text-ink-2">
          Com «Emitir os documentos das encomendas online» ligado no painel do site, este KanGest emite a nota de encomenda de cada
          encomenda da loja, a factura/recibo quando o pagamento for confirmado no site, a nota de crédito dos reembolsos e a anulação
          das canceladas. O utilizador escolhido tem de poder emitir esses documentos; o posto dá a série e o armazém.
        </p>
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <Field label="Em nome de">
            <Select value={uSel} onChange={(ev) => setUtilizador(ev.target.value)}>
              <option value="">Escolha…</option>
              {e.utilizadores.map((u) => <option key={u.id} value={u.id}>{u.nome} ({u.login})</option>)}
            </Select>
          </Field>
          <Field label="Posto (série e armazém)">
            <Select value={pSel} onChange={(ev) => setPosto(ev.target.value)}>
              {e.postos.map((p) => <option key={p.id} value={p.id}>{p.descricao}</option>)}
            </Select>
          </Field>
          <div className="flex gap-2">
            <Button onClick={guardar} loading={aGuardar} disabled={!uSel || !pSel}>Guardar</Button>
            {activa && <Button variant="ghost" onClick={desligar}>Deixar de emitir</Button>}
          </div>
        </div>
        <p className="text-[12.5px] text-ink-3">
          Últimos 30 dias: {e.feitas} documento(s) emitido(s){e.com_erro > 0 ? `, ${e.com_erro} com erro` : ""}{e.por_enviar > 0 ? ` · ${e.por_enviar} resultado(s) a seguir para o site` : ""}.
          Os erros aparecem também no painel do site, onde se repete depois de corrigir.
        </p>
        {e.erros.length > 0 && (
          <Table>
            <thead>
              <tr>
                <Th>Documento</Th>
                <Th>Quando</Th>
                <Th>Erro</Th>
              </tr>
            </thead>
            <tbody>
              {e.erros.map((x) => (
                <tr key={x.id}>
                  <Td className="whitespace-nowrap font-medium">{ACCOES[x.accao] || x.accao}</Td>
                  <Td className="whitespace-nowrap">{dataHora(x.feito_em)}</Td>
                  <Td className="text-danger">{x.erro}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
    </Card>
  );
}

type Loja = { id: string; name: string; province?: string | null };

/**
 * A ligação automática (pedido do dono a 27/11): quem tem «Gerir configurações» no site liga este KanGest com a sua conta,
 * sem ir ao painel nem copiar códigos. O site cria o posto e emparelha-o no mesmo pedido (src-tauri/src/sinc/mod.rs,
 * `ligar_com_a_conta`); a sessão só serve para isso e não se guarda.
 */
interface EstadoModelo {
  ligada: boolean;
  pedido?: boolean;
  em?: string | null;
  origem?: string;
  resultado?: Record<string, number> & { erro?: string };
}

const NOMES_DO_MODELO: Record<string, string> = {
  modos_pagamento: "modos de pagamento", moedas: "moedas", prazos_pagamento: "prazos", motivos_isencao: "isenções", tipos_custo: "tipos de custo",
  retencoes: "retenções", unidades: "unidades", centros_custo: "centros de custo", taxas_iva: "taxas de IVA", familias: "famílias",
  subfamilias: "subfamílias", config: "opções",
};

/**
 * As configurações de outra loja (sinc/modelo.rs): um KanGest novo traz sozinho, uma vez, as do posto que o site
 * escolheu como modelo; depois, com «Trazer as configurações». Só entra o que falta: nada se muda nem se apaga, e o que
 * é de cada loja (a facturação electrónica, o email, a rede, a impressão) não vem.
 */
function ConfiguracoesDeOutraLoja() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sinc-modelo"], queryFn: () => call<EstadoModelo>("sinc.modelo") });
  const [aTrazer, setATrazer] = useState(false);
  const m = q.data;
  if (!m?.ligada) return null;
  async function trazer() {
    setATrazer(true);
    try {
      const r = await call<EstadoModelo>("sinc.modelo.pedir");
      qc.setQueryData(["sinc-modelo"], r);
      if (r.resultado?.erro) toast.error(r.resultado.erro);
      else if (r.pedido) toast.info("Fica pedido: as configurações chegam na próxima volta com Internet.");
      else toast.success(`Configurações trazidas de «${r.origem}».`);
      qc.invalidateQueries({ queryKey: ["tabelas"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setATrazer(false);
    }
  }
  const entradas = Object.entries(m.resultado ?? {}).filter(([k, v]) => k !== "erro" && typeof v === "number" && v > 0);
  return (
    <Card>
      <div className="space-y-2 px-5 py-4">
        <h2 className="text-[15px] font-semibold text-ink">Configurações das outras lojas</h2>
        <p className="text-[13px] text-ink-3">
          Traz do site as configurações de outra loja (o modelo escolhido no painel): os modos de pagamento, as moedas, as taxas, as
          famílias, as unidades e as opções. Só entra o que falta aqui: nada se muda nem se apaga. O que é de cada loja (a facturação
          electrónica, o email, a rede, a impressão) não vem.
        </p>
        {m.em && (
          <p className="text-[13px]">
            {m.resultado?.erro ? (
              <span className="text-danger">A {dataHora(m.em)}: {m.resultado.erro}</span>
            ) : (
              <>
                Trazidas de <b>{m.origem}</b> a {dataHora(m.em)}:{" "}
                {entradas.length ? entradas.map(([k, v]) => `${v} ${NOMES_DO_MODELO[k] ?? k}`).join(", ") : "já estava tudo"}.
              </>
            )}
          </p>
        )}
        <Button size="sm" variant="secondary" loading={aTrazer} onClick={trazer} disabled={m.pedido}>
          {m.pedido ? "Pedido: chega na próxima volta" : "Trazer as configurações"}
        </Button>
      </div>
    </Card>
  );
}

interface TipoDoArranque {
  tipo: "artigo" | "entidade";
  feito_em: string | null;
  origem: string;
  mesma_loja: boolean;
  novos: number;
  existentes: number;
  com_stock: number;
  erro: string;
}

interface EstadoArranque {
  ligada: boolean;
  pedido?: boolean;
  a_trazer?: boolean;
  em?: string | null;
  resultado?: { origem?: string; saltado?: string } | null;
  tipos?: TipoDoArranque[];
}

const NOMES_DO_ARRANQUE: Record<TipoDoArranque["tipo"], string> = { artigo: "Artigos", entidade: "Clientes e fornecedores" };

/**
 * Os dados da livraria (sinc/arranque.rs): um KanGest novo, ligado e ainda sem documentos, traz sozinho da base central
 * os artigos (com o stock, se vierem da mesma loja) e os clientes e os fornecedores. Depois, à mão, com «Trazer os dados
 * da livraria»: só entra o que falta.
 */
function DadosDaLivraria() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["sinc-arranque"],
    queryFn: () => call<EstadoArranque>("sinc.arranque"),
    refetchInterval: (query) => (query.state.data?.a_trazer ? 5000 : 60000),
  });
  const [aTrazer, setATrazer] = useState(false);
  // chegou uma página: os artigos, os clientes e este cartão actualizam-se já
  useEffect(() => {
    if (!NA_APP) return;
    let desligar: (() => void) | undefined;
    let fechado = false;
    void listen("dados-da-livraria", () => void qc.invalidateQueries()).then((f) => {
      if (fechado) f();
      else desligar = f;
    });
    return () => {
      fechado = true;
      desligar?.();
    };
  }, [qc]);
  const a = q.data;
  if (!a?.ligada) return null;
  async function trazer() {
    setATrazer(true);
    try {
      const r = await call<EstadoArranque>("sinc.arranque.pedir");
      qc.setQueryData(["sinc-arranque"], r);
      if (r.a_trazer) toast.info("A trazer os dados da livraria: só entra o que falta aqui.");
      else toast.success("Os dados da livraria estão em dia.");
      qc.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setATrazer(false);
    }
  }
  const origem = a.resultado?.origem || a.tipos?.find((t) => t.origem)?.origem || "";
  const mesmaLoja = a.tipos?.some((t) => t.mesma_loja);
  return (
    <Card>
      <div className="space-y-3 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-ink">Os dados da livraria</h2>
          {a.a_trazer ? (
            <Badge tone="brand">A trazer…</Badge>
          ) : a.em && !a.resultado?.saltado ? (
            <Badge tone="ok">Em dia</Badge>
          ) : null}
        </div>
        <p className="text-[13px] text-ink-3">
          Um KanGest novo traz sozinho da base central os artigos, com as famílias e os preços, e os clientes e os fornecedores. Se vierem
          de outro computador desta loja, o stock entra como saldo inicial. Só entra o que falta aqui: nada se muda nem se apaga.
        </p>
        {a.resultado?.saltado && <p className="text-[13px] text-ink-2">{a.resultado.saltado}</p>}
        {(a.tipos ?? []).some((t) => t.novos || t.existentes || t.erro) && (
          <ul className="space-y-1 text-[13px]">
            {(a.tipos ?? []).map((t) => (
              <li key={t.tipo} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-ink">{NOMES_DO_ARRANQUE[t.tipo]}:</span>
                <span className="text-ink-2">
                  {t.novos} novo(s), {t.existentes} já estava(m)
                  {t.tipo === "artigo" && t.com_stock > 0 ? `, ${t.com_stock} com stock` : ""}
                  {!t.feito_em && a.a_trazer ? " (a trazer)" : ""}
                </span>
                {t.erro && <span className="text-danger">{t.erro}</span>}
              </li>
            ))}
          </ul>
        )}
        {origem && (
          <p className="text-[12.5px] text-ink-3">
            De <b>{origem}</b>
            {mesmaLoja ? " (esta loja)" : " (outra loja: sem o stock dela)"}
            {a.em ? ` · ${dataHora(a.em)}` : ""}
          </p>
        )}
        <Button size="sm" variant="secondary" loading={aTrazer} onClick={trazer} disabled={a.pedido}>
          <RefreshCw className="size-4" /> {a.pedido ? "A trazer: segue nas próximas voltas" : "Trazer os dados da livraria"}
        </Button>
      </div>
    </Card>
  );
}

interface EstadoSeries {
  site: string;
  diferentes: number;
  postos: { id: number; descricao: string; serie_prefixo: string; igual: boolean }[];
}

/**
 * O prefixo das séries que o site deu a este KanGest (sinc/series.rs): único em toda a rede, para duas lojas nunca
 * emitirem os mesmos números. Os postos sem prefixo usam-no sozinhos; um posto com outro prefixo (o «N» do KIGEST, um
 * escolhido à mão) fica até alguém carregar em «Usar o prefixo do site».
 */
function SeriesDaRede() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sinc-series"], queryFn: () => call<EstadoSeries>("sinc.series"), refetchInterval: 60000 });
  const [aMudar, setAMudar] = useState(false);
  const s = q.data;
  if (!s?.site) return null;
  async function usar() {
    setAMudar(true);
    try {
      const r = await call<{ mudados: number; prefixo: string }>("sinc.series.usar_do_site");
      toast.success(`As séries automáticas novas saem com ${r.prefixo} (${r.mudados} posto(s) mudado(s)).`);
      qc.invalidateQueries({ queryKey: ["sinc-series"] });
      qc.invalidateQueries({ queryKey: ["tabelas"] });
      qc.invalidateQueries({ queryKey: ["postos"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAMudar(false);
    }
  }
  const ano = new Date().getFullYear();
  return (
    <Card>
      <div className="space-y-2 px-5 py-4">
        <h2 className="text-[15px] font-semibold text-ink">Séries dos documentos na rede das lojas</h2>
        <p className="text-[13px] text-ink-3">
          O site deu a este KanGest o prefixo <b className="text-ink">{s.site}</b>: as séries automáticas saem como FR {s.site}
          {ano}/1. Assim, duas lojas com o mesmo NIF nunca emitem os mesmos números.
        </p>
        <div className="flex flex-wrap gap-2 text-[13px]">
          {s.postos.map((p) => (
            <Badge key={p.id} tone={p.igual ? "ok" : "accent"}>
              {p.descricao}: {p.serie_prefixo || "sem prefixo"}
            </Badge>
          ))}
        </div>
        {s.diferentes > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-accent-50 px-3 py-2 text-[13px] text-accent-ink">
            <AlertTriangle className="size-4 shrink-0" />
            <span className="flex-1">
              {s.diferentes === 1 ? "Um posto usa" : `${s.diferentes} postos usam`} outro prefixo, que outra loja pode usar também. Os documentos já
              emitidos ficam como estão; os novos passam a sair com {s.site}.
            </span>
            <Button size="sm" loading={aMudar} onClick={usar}>
              Usar o prefixo do site
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}

function LigacaoAutomatica({ onLigado }: { onLigado: (r: EstadoSinc) => void }) {
  const inicio = useQuery({ queryKey: ["sinc", "inicio"], queryFn: () => call<{ url: string; lojas: Loja[] }>("sinc.ligar_inicio"), retry: false });
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [pedirCodigo, setPedirCodigo] = useState(false);
  const [loja, setLoja] = useState("");
  const [aLigar, setALigar] = useState(false);
  const lojas = inicio.data?.lojas ?? [];

  async function ligar(ev: FormEvent) {
    ev.preventDefault();
    setALigar(true);
    try {
      const r = await call<EstadoSinc | { dois_passos: true }>("sinc.ligar_com_a_conta", {
        email,
        senha,
        store_id: loja,
        ...(pedirCodigo ? { codigo } : {}),
      });
      if ("dois_passos" in r) {
        setPedirCodigo(true);
        return;
      }
      setSenha("");
      setCodigo("");
      onLigado(r);
      toast.success(`Ligado à livraria como «${r.ligacao?.posto_nome || "posto"}». As facturas começam a seguir.`);
      if (r.aviso) toast.warning(r.aviso);
    } catch (x) {
      toast.error((x as Error).message);
      setCodigo("");
    } finally {
      setALigar(false);
    }
  }

  if (inicio.isError) return null;
  return (
    <form onSubmit={ligar} className="space-y-4 p-5">
      <div className="flex items-start gap-3">
        <Link2 className="mt-0.5 size-5 shrink-0 text-brand" />
        <div>
          <p className="font-medium text-ink">Ligar com a conta do site (automático)</p>
          <p className="text-ink-2">
            Entre com a conta do site de quem tem «Gerir configurações». O posto desta loja é criado e ligado sozinho, sem
            ir ao painel nem copiar códigos.
          </p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email da conta do site">
          <Input id="sinc-email" type="email" autoComplete="username" value={email} onChange={(x) => setEmail(x.target.value)} />
        </Field>
        <Field label="Senha">
          <Input id="sinc-senha" type="password" autoComplete="current-password" value={senha} onChange={(x) => setSenha(x.target.value)} />
        </Field>
      </div>
      <Field label="A loja deste computador">
        <Select id="sinc-loja" value={loja} onChange={(x) => setLoja(x.target.value)}>
          <option value="">{inicio.isLoading ? "A carregar as lojas…" : "Sem loja (só facturas e stock)"}</option>
          {lojas.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.province ? ` — ${l.province}` : ""}
            </option>
          ))}
        </Select>
      </Field>
      {pedirCodigo && (
        <Field label="Código dos dois passos (a aplicação autenticadora)">
          <Input
            id="sinc-2fa"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={codigo}
            onChange={(x) => setCodigo(x.target.value.replace(/\D/g, "").slice(0, 6))}
            className="font-mono tracking-[0.3em]"
            placeholder="000000"
          />
        </Field>
      )}
      <Button type="submit" loading={aLigar} disabled={!email.includes("@") || !senha || (pedirCodigo && codigo.length !== 6)}>
        <KeyRound className="size-4" /> Ligar automaticamente
      </Button>
    </form>
  );
}

export default function LigacaoLivraria() {
  const qc = useQueryClient();
  const estado = useQuery({ queryKey: ["sinc"], queryFn: () => call<EstadoSinc>("sinc.estado"), refetchInterval: 15000 });
  const [url, setUrl] = useState("");
  const [codigo, setCodigo] = useState("");
  const [aLigar, setALigar] = useState(false);
  const [aEnviar, setAEnviar] = useState(false);
  const [desligar, setDesligar] = useState(false);
  const e = estado.data;
  const pronto = (novo: EstadoSinc) => qc.setQueryData(["sinc"], novo);

  async function ligar(ev: FormEvent) {
    ev.preventDefault();
    setALigar(true);
    try {
      const r = await call<EstadoSinc>("sinc.emparelhar", { url, codigo });
      pronto(r);
      setCodigo("");
      toast.success(`Ligado à livraria como «${r.ligacao?.posto_nome || "posto"}». As facturas começam a seguir.`);
      if (r.aviso) toast.warning(r.aviso);
    } catch (x) {
      toast.error((x as Error).message);
    } finally {
      setALigar(false);
    }
  }

  async function agora() {
    setAEnviar(true);
    try {
      pronto(await call<EstadoSinc>("sinc.agora"));
    } catch (x) {
      toast.error((x as Error).message);
    } finally {
      setAEnviar(false);
    }
  }

  async function accao(metodo: string, ok: string) {
    try {
      pronto(await call<EstadoSinc>(metodo));
      toast.success(ok);
    } catch (x) {
      toast.error((x as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Ligação ao site" subtitle="As facturas desta loja seguem para a base central da livraria, assinadas e cifradas" />
      {!e ? (
        <Card className="max-w-3xl">
          <div className="p-6 text-ink-3">{estado.error ? (estado.error as Error).message : <Carregando />}</div>
        </Card>
      ) : !e.ligada || !e.ligacao ? (
        <Card className="max-w-3xl">
          <LigacaoAutomatica onLigado={pronto} />
          <form onSubmit={ligar} className="space-y-4 border-t border-line p-5">
            <div className="flex items-start gap-3">
              <Link2 className="mt-0.5 size-5 shrink-0 text-brand" />
              <p className="text-ink-2">
                <b>Ou com um código do painel:</b> no painel do site, em <b>Sistema → Ligação ao KanGest → Postos do KanGest Livraria</b>, crie o posto desta loja.
                O painel mostra o endereço e um código de 8 letras, que serve uma vez durante 10 minutos.
              </p>
            </div>
            <Field label="Endereço da ligação">
              <Input id="sinc-url" value={url} onChange={(x) => setUrl(x.target.value)} placeholder="https://…supabase.co/functions/v1/app" autoComplete="off" />
            </Field>
            <Field label="Código">
              <Input
                id="sinc-codigo"
                value={codigo}
                onChange={(x) => setCodigo(x.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                maxLength={9}
                autoComplete="off"
                className="font-mono tracking-[0.2em]"
              />
            </Field>
            <Button type="submit" loading={aLigar} disabled={!url.trim() || codigo.replace(/[^A-Za-z0-9]/g, "").length !== 8}>
              <KeyRound className="size-4" /> Ligar à livraria
            </Button>
            <p className="flex items-start gap-2 border-t border-line pt-4 text-[12px] text-ink-3">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" />
              Este KanGest cria a sua própria chave de assinatura. Só a parte pública vai para o site; a outra fica cifrada neste
              computador. Cada envio vai assinado por ela e cifrado para o site.
            </p>
          </form>
        </Card>
      ) : (
        <div className="max-w-5xl space-y-5">
          <Card>
            <div className="flex flex-wrap items-start gap-4 p-5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {/* a 3/12 uma recusa do site («No máximo 200 itens por lote.») aparecia como «Sem ligação ao site» */}
                  {e.ligacao.ultimo_erro && e.recusado ? (
                    <Badge tone="accent"><AlertTriangle className="mr-1 size-3.5" />Recusado pelo site</Badge>
                  ) : e.ligacao.ultimo_erro ? (
                    <Badge tone="danger"><CloudOff className="mr-1 size-3.5" />Sem ligação ao site</Badge>
                  ) : (
                    <Badge tone="ok"><CheckCircle2 className="mr-1 size-3.5" />Ligado</Badge>
                  )}
                  <span className="font-semibold text-ink">{e.ligacao.posto_nome || "Posto"}</span>
                  {e.ligacao.loja && <span className="text-ink-3">· {e.ligacao.loja}</span>}
                </div>
                <p className="text-[13px] text-ink-3">
                  Última sincronização: {dataHora(e.ligacao.ultima_sinc)} · emparelhado em {dataHora(e.ligacao.emparelhado_em)} · volta de{" "}
                  {e.intervalo} em {e.intervalo} segundos
                </p>
                {e.ligacao.ultimo_erro && (
                  <p className={`flex items-start gap-1.5 text-[13px] ${e.recusado ? "text-accent-ink" : "text-danger"}`}>
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {e.recusado
                      ? `Há ligação, mas o site recusou o último envio: ${e.ligacao.ultimo_erro} O KanGest volta a tentar sozinho.`
                      : e.ligacao.ultimo_erro}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={agora} loading={aEnviar}>
                  <RefreshCw className="size-4" /> Sincronizar agora
                </Button>
                {e.com_erro > 0 && (
                  <Button variant="secondary" onClick={() => accao("sinc.repetir", "Os documentos com erro voltaram à fila.")}>
                    <RotateCcw className="size-4" /> Repetir os com erro
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setDesligar(true)}>
                  <Unplug className="size-4" /> Desligar
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-2 border-t border-line md:grid-cols-4">
              {[
                ["Documentos por enviar", e.pendentes, e.pendentes > 0 ? "text-accent-ink" : "text-ink"],
                ["Stock e preços por enviar", e.catalogo?.pendentes ?? 0, (e.catalogo?.com_erro ?? 0) > 0 ? "text-danger" : (e.catalogo?.pendentes ?? 0) > 0 ? "text-accent-ink" : "text-ink"],
                ["Com erro", e.com_erro + (e.catalogo?.com_erro ?? 0), e.com_erro + (e.catalogo?.com_erro ?? 0) > 0 ? "text-danger" : "text-ink"],
                ["Enviados (30 dias)", e.feitos, "text-ink"],
              ].map(([rotulo, n, cor]) => (
                <div key={String(rotulo)} className="border-r border-line px-5 py-4 last:border-r-0">
                  <p className="text-[12px] text-ink-3">{rotulo}</p>
                  <p className={`text-2xl font-semibold tabular-nums ${cor}`}>{n}</p>
                </div>
              ))}
            </div>
            {/* tudo na base central (27/11): as fichas e as configurações também seguem, e esperam sem Internet */}
            <p className="border-t border-line px-5 py-3 text-[13px] text-ink-3">
              Fichas por enviar (clientes, fornecedores, artigos, utilizadores): <span className="font-medium text-ink">{e.registos?.pendentes ?? 0}</span>
              {(e.registos?.com_erro ?? 0) > 0 && <span className="text-danger"> ({e.registos?.com_erro} com erro)</span>}
              {" · "}
              {e.configuracoes?.guardadas_em
                ? `Configurações guardadas no site a ${new Date(e.configuracoes.guardadas_em).toLocaleString("pt-PT", { dateStyle: "short", timeStyle: "short" })}`
                : "Configurações: seguem na próxima volta"}
              {e.configuracoes?.erro ? <span className="text-danger"> ({e.configuracoes.erro})</span> : null}
            </p>
          </Card>

          <DadosDaLivraria />
          <SeriesDaRede />
          <ConfiguracoesDeOutraLoja />

          {e.erros.length > 0 && (
            <Card>
              <div className="px-5 pb-2 pt-4">
                <h2 className="text-[15px] font-semibold text-ink">Documentos que o site recusou</h2>
                <p className="text-[13px] text-ink-3">Voltam a tentar sozinhos, cada vez mais espaçados (até 6 horas). Depois de corrigir, use «Repetir os com erro».</p>
              </div>
              <Table>
                <thead>
                  <tr>
                    <Th>Documento</Th>
                    <Th>Operação</Th>
                    <Th>Tentativas</Th>
                    <Th>Erro</Th>
                  </tr>
                </thead>
                <tbody>
                  {e.erros.map((x) => (
                    <tr key={x.id}>
                      <Td className="whitespace-nowrap font-medium">{x.numero_doc || `#${x.documento_id}`}</Td>
                      <Td>{OPERACOES[x.operacao] || x.operacao}</Td>
                      <Td className="tabular-nums">{x.tentativas}</Td>
                      <Td className="text-danger">{x.erro}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          <EncomendasOnline />

          <p className="flex items-start gap-2 text-[12px] text-ink-3">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand" />
            As facturas continuam a ser emitidas e assinadas aqui, mesmo sem Internet (AGT). O site guarda uma cópia que não se altera,
            confere a cadeia de assinaturas e cifra os dados dos clientes. Endereço: {e.ligacao.url}
          </p>
        </div>
      )}

      <Modal
        open={desligar}
        onClose={() => setDesligar(false)}
        title="Desligar da livraria?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDesligar(false)}>Cancelar</Button>
            <Button
              variant="danger"
              onClick={async () => {
                setDesligar(false);
                await accao("sinc.desligar", "Desligado. Revogue também este posto no painel do site.");
              }}
            >
              <Unplug className="size-4" /> Desligar
            </Button>
          </>
        }
      >
        <p className="text-ink-2">
          A chave deste posto é apagada e as facturas que ainda não seguiram ficam por enviar. As que já chegaram ao site ficam lá.
          No painel do site, revogue também este posto.
        </p>
      </Modal>
    </>
  );
}
