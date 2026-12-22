// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, BookOpen, Building2, Check, ChevronRight, Copy, DatabaseBackup, Globe, GraduationCap, KeyRound, RefreshCw, ShieldCheck, Store } from "@/icones";
import { NA_APP, abrirExterno, call } from "@/lib/api";
import type { Sessao } from "@/lib/types";
import { useSession } from "@/store/session";
import { Button, cn } from "@/components/ui";
import { CampoAcesso, InputAcesso, InputSenha, SeloProteccao } from "@/components/Acesso";
import { Logo } from "@/components/Logo";
import { Orbita, type NoDaOrbita } from "@/components/Orbita";
import { inicioDe } from "@/components/Sessao";
import { ouvirRetornoDoNavegador, recusaDoNavegador, type ViaNavegador } from "@/lib/entradaNavegador";
import { useNatal } from "@/lib/natal";
import { LogoGoogle } from "@/pages/Login";
import Setup from "@/pages/Setup";

const PAGINA_DO_SITE = "https://livrariaadventista.ao/kangest";

type Loja = { id: string; nome: string; provincia?: string | null };
type Organizacao = { id: string; nome: string; lojas: Loja[] };
type Autorizacao = { numero: string; nome: string; versao?: string; saudacao?: string };
type Instalado = {
  sessao: Sessao;
  autorizacao: Autorizacao | null;
  organizacao: { nome: string; loja: string | null } | null;
  outros_computadores?: { nome: string }[];
  aviso?: string | null;
  recurso?: { login: string; senha: string } | null;
};
type Recusado = { recusado: string; perfil: string | null; lojas_permitidas: string[] };
type Resposta = Instalado | Recusado | { dois_passos: true };
type Passo = { id: "configuracoes" | "artigos" | "entidades"; feito: boolean; novos: number; existentes?: number; origem: string; erro: string };
type Progresso = { ligada: boolean; passos?: Passo[]; pronto?: boolean; erro?: string };

type Cena = "organizacao" | "entrar" | "codigo" | "recusado" | "dentro";
/** O que se configura à mão: a empresa, a escola, ou trazer uma cópia. */
type AMao = "loja" | "escola" | "copia";

/**
 * O primeiro arranque do KanGest Livraria (pedido do dono a 22/12): quem o descarrega no site escolhe a organização,
 * entra com a sua conta e tudo o resto chega sozinho (a empresa, a loja, as configurações, os artigos e os clientes),
 * com a autorização em seu nome. Quem não é da livraria configura a sua empresa ou escola, como sempre
 * (src-tauri/src/sinc/primeiro.rs; docs/KANGEST-AUTORIZACAO.md).
 */
export default function Comecar({ onDone, onDentro }: { onDone: () => void; onDentro: () => void }) {
  const [aMao, setAMao] = useState<AMao | null>(null);
  const [cena, setCena] = useState<Cena>("organizacao");
  const [loja, setLoja] = useState<Loja | null>(null);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [recusa, setRecusa] = useState<Recusado | null>(null);
  const [instalado, setInstalado] = useState<Instalado | null>(null);
  // a entrada pelo navegador que está a decorrer, e o estado dela à espera do código dos dois passos
  const [espera, setEspera] = useState<ViaNavegador | null>(null);
  const [estadoNavegador, setEstadoNavegador] = useState<string | null>(null);
  const esperaRef = useRef<ViaNavegador | null>(null);
  const lojaRef = useRef<Loja | null>(null);
  useEffect(() => {
    esperaRef.current = espera;
    lojaRef.current = loja;
  }, [espera, loja]);
  const setSessao = useSession((s) => s.setSessao);
  const nav = useNavigate();
  const natal = useNatal();

  const inicio = useQuery({
    queryKey: ["primeiro-organizacoes"],
    queryFn: () => call<{ organizacoes: Organizacao[]; navegador: boolean }>("primeiro.organizacoes"),
    retry: 1,
    staleTime: Infinity,
  });
  const progresso = useQuery({
    queryKey: ["primeiro-progresso"],
    queryFn: () => call<Progresso>("primeiro.progresso"),
    enabled: !!instalado,
    refetchInterval: (q) => (q.state.data?.pronto ? false : 1500),
  });

  const receber = useCallback(
    (r: Resposta) => {
      if ("dois_passos" in r) {
        setCodigo("");
        setCena("codigo");
      } else if ("recusado" in r) {
        setRecusa(r);
        setCena("recusado");
      } else {
        // a sessão já está aberta: quem fecha este ecrã é a pessoa, depois de ver a autorização
        setInstalado(r);
        setSenha("");
        setCena("dentro");
        onDentro();
      }
    },
    [onDentro],
  );

  async function pedir(metodo: string, params: object, falhou?: () => void) {
    setBusy(true);
    setErro("");
    try {
      receber(await call<Resposta>(metodo, params));
    } catch (e) {
      setErro((e as Error).message);
      falhou?.();
    } finally {
      setBusy(false);
    }
  }

  function comSenha(ev?: FormEvent, outra?: Loja) {
    ev?.preventDefault();
    if (!email.trim() || !senha) return setErro("Escreva o email e a senha da sua conta do site.");
    void pedir("primeiro.entrar", { store_id: (outra ?? loja)?.id, email, senha, codigo: codigo || undefined }, () => setCodigo(""));
  }

  function comCodigo(ev: FormEvent) {
    ev.preventDefault();
    if (codigo.replace(/\D/g, "").length !== 6) return setErro("O código tem 6 algarismos.");
    if (estadoNavegador) {
      void pedir("primeiro.concluir", { store_id: loja?.id, estado: estadoNavegador, codigo }, () => {
        setEstadoNavegador(null);
        setCena("entrar");
      });
    } else comSenha();
  }

  async function peloNavegador(via: ViaNavegador) {
    setErro("");
    setBusy(true);
    try {
      await call("primeiro.navegador", { via });
      setEspera(via);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function desistirDoNavegador() {
    void call("auth.google_cancelar").catch(() => {});
    setEspera(null);
  }

  useEffect(
    () =>
      ouvirRetornoDoNavegador((r) => {
        const via = esperaRef.current;
        if (!via) return;
        setEspera(null);
        if (r.erro || !r.code) return setErro(recusaDoNavegador(via, r.erro));
        setEstadoNavegador(r.estado);
        void pedir("primeiro.concluir", { store_id: lojaRef.current?.id, estado: r.estado, code: r.code });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function escolherLoja(l: Loja) {
    setLoja(l);
    setErro("");
    setCena("entrar");
  }

  function voltar() {
    if (espera) desistirDoNavegador();
    setErro("");
    setCodigo("");
    setEstadoNavegador(null);
    setRecusa(null);
    setCena(cena === "codigo" ? "entrar" : "organizacao");
  }

  function terminar() {
    if (!instalado) return;
    setSessao(instalado.sessao);
    nav(inicioDe(instalado.sessao), { replace: true });
    onDone();
  }

  if (aMao) return <Setup onDone={onDone} comeco={aMao} onVoltar={() => setAMao(null)} />;

  const org = inicio.data?.organizacoes[0];
  const passos = progresso.data?.passos ?? [];
  const feito = (id: Passo["id"]) => passos.some((p) => p.id === id && p.feito);
  const ligados: NoDaOrbita[] = [
    ...(org ? (["site"] as const) : []),
    ...(loja ? (["loja"] as const) : []),
    ...(instalado ? (["conta"] as const) : []),
    ...(feito("configuracoes") ? (["documentos"] as const) : []),
    ...(feito("artigos") ? (["artigos"] as const) : []),
    ...(feito("entidades") ? (["clientes"] as const) : []),
  ];

  return (
    <div className="relative grid h-full min-h-0 bg-bg md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {natal && <div className="natal-luzes inset-x-0 top-0 z-10" aria-hidden />}
      <aside className="relative hidden min-h-0 flex-col overflow-hidden bg-nav text-white md:flex">
        <div className="kg-aurora pointer-events-none absolute -inset-1/4" />
        {natal && <div className="natal-ceu" />}
        <div className="relative flex items-center gap-3 px-10 pt-9">
          <Logo className="size-10 rounded-[22%] ring-1 ring-white/15" />
          <span className="text-[20px] font-semibold tracking-tight">KanGest</span>
        </div>
        <div className="relative grid min-h-0 flex-1 place-items-center px-8 py-6">
          <Orbita ligados={ligados} progresso={ligados.length / 6} aTrabalhar={busy || !!espera || (!!instalado && !progresso.data?.pronto)} />
        </div>
        <p className="relative px-10 pb-8 text-center text-[17px] font-medium text-white/90">{natal ? natal.saudacao : "O site e a loja, no mesmo KanGest."}</p>
        <div className="relative px-10 pb-6">
          <SeloProteccao />
        </div>
      </aside>

      <section className="relative flex min-h-0 flex-col overflow-y-auto">
        <div className="flex items-center gap-2.5 bg-nav px-5 py-3 text-white md:hidden">
          <Logo className="size-8 rounded-[22%] ring-1 ring-white/15" />
          <span className="font-semibold">KanGest</span>
        </div>
        <div className="flex flex-1 items-start justify-center px-6 pb-10 pt-[max(2rem,9vh)] md:px-12">
          <div key={cena} className="kg-cena w-full max-w-[460px]">
            {cena === "organizacao" && (
              <EscolherOrganizacao
                org={org}
                aCarregar={inicio.isPending}
                erro={inicio.error as Error | null}
                onRepetir={() => void inicio.refetch()}
                onLoja={escolherLoja}
                onAMao={setAMao}
              />
            )}

            {(cena === "entrar" || cena === "codigo") && loja && (
              <>
                <Voltar onClick={voltar}>{cena === "codigo" ? "Voltar" : "Outra organização"}</Voltar>
                <Titulo antes={org?.nome ?? "Livraria"} texto={cena === "codigo" ? "Escreva o código de 6 algarismos que a aplicação de autenticação mostra agora." : "Entre com a sua conta do site. A loja, os artigos e os clientes chegam sozinhos."}>
                  {loja.nome}
                </Titulo>
                {cena === "codigo" ? (
                  <form noValidate onSubmit={comCodigo} className="space-y-5">
                    <CampoAcesso label="Código dos dois passos">
                      <InputAcesso
                        autoFocus
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={codigo}
                        onChange={(e) => setCodigo(e.target.value.slice(0, 7))}
                        className="text-center font-mono text-[20px] tracking-[0.3em]"
                        placeholder="000000"
                      />
                    </CampoAcesso>
                    <Button variant="accent" size="lg" className="h-12 w-full text-[15px]" loading={busy}>
                      Confirmar <ArrowRight className="size-4" />
                    </Button>
                  </form>
                ) : espera ? (
                  <div className="rounded-xl border border-brand/30 bg-brand-50/60 p-5 text-center" role="status">
                    <Globe className="mx-auto size-8 text-brand" />
                    <p className="mt-3 text-[15px] font-medium">Continue no navegador</p>
                    <p className="mt-1 text-[13.5px] text-ink-2">Confirme a entrada na janela que abriu. O KanGest continua sozinho quando voltar.</p>
                    <Button type="button" variant="secondary" className="mt-4" onClick={desistirDoNavegador}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <form noValidate onSubmit={comSenha} className="space-y-4">
                    {NA_APP && (
                      <>
                        <Button type="button" variant="accent" size="lg" className="h-12 w-full text-[15px]" loading={busy} onClick={() => void peloNavegador("site")}>
                          <Globe className="size-[18px]" /> Continuar com a minha sessão do site
                        </Button>
                        <Button type="button" variant="secondary" size="lg" className="h-12 w-full text-[15px]" disabled={busy} onClick={() => void peloNavegador("google")}>
                          <LogoGoogle /> Entrar com o Google
                        </Button>
                        <div className="flex items-center gap-3 py-1 text-[12.5px] text-ink-3">
                          <span className="h-px flex-1 bg-line" /> ou com o email e a senha <span className="h-px flex-1 bg-line" />
                        </div>
                      </>
                    )}
                    <CampoAcesso label="Email da conta do site">
                      <InputAcesso type="email" autoFocus={!NA_APP} autoComplete="username" autoCapitalize="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
                    </CampoAcesso>
                    <CampoAcesso label="Senha">
                      <InputSenha autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
                    </CampoAcesso>
                    <Button variant={NA_APP ? "secondary" : "accent"} size="lg" className="h-12 w-full text-[15px]" loading={busy}>
                      Entrar <ArrowRight className="size-4" />
                    </Button>
                  </form>
                )}
                <p className="mt-6 flex gap-2 text-[12.5px] leading-relaxed text-ink-3">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
                  A sessão do site fica só na memória do programa. A base de dados deste computador é cifrada.
                </p>
              </>
            )}

            {cena === "recusado" && recusa && (
              <SemAcesso
                recusa={recusa}
                lojas={(org?.lojas ?? []).filter((l) => recusa.lojas_permitidas.includes(l.id))}
                onLoja={(l) => {
                  setLoja(l);
                  setRecusa(null);
                  setCena("entrar");
                  // com a senha ainda escrita, segue logo; pelo navegador, volta-se a carregar no botão
                  if (senha) comSenha(undefined, l);
                }}
                onAMao={setAMao}
                onVoltar={() => {
                  setSenha("");
                  setRecusa(null);
                  setCena("entrar");
                }}
              />
            )}

            {cena === "dentro" && instalado && <Dentro instalado={instalado} progresso={progresso.data} onContinuar={terminar} />}

            {erro && (
              <p className="mt-4 rounded-lg bg-danger-50 px-3 py-2 text-[13px] text-danger" role="alert">
                {erro}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Voltar({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="-ml-1 mb-5 inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-[13.5px] text-ink-3 hover:text-ink">
      <ArrowLeft className="size-4" /> {children}
    </button>
  );
}

function Titulo({ antes, texto, children }: { antes: string; texto: string; children: ReactNode }) {
  return (
    <div className="mb-7">
      <p className="text-[15px] text-ink-2">{antes}</p>
      <h1 className="mt-0.5 text-[32px] font-bold leading-[1.1] tracking-tight text-brand">{children}</h1>
      <p className="mt-3 text-[14.5px] leading-relaxed text-ink-2">{texto}</p>
    </div>
  );
}

/** Uma linha que se escolhe: o ícone, o nome, uma frase e a seta. */
function Escolha({ icone, nome, texto, onClick, aberta }: { icone: ReactNode; nome: string; texto?: string; onClick: () => void; aberta?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={aberta} className="group flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-sunken/60">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{nome}</span>
        {texto && <span className="block text-[13px] leading-snug text-ink-3">{texto}</span>}
      </span>
      <ChevronRight className={cn("size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5", aberta && "rotate-90")} />
    </button>
  );
}

function EscolherOrganizacao({
  org,
  aCarregar,
  erro,
  onRepetir,
  onLoja,
  onAMao,
}: {
  org?: Organizacao;
  aCarregar: boolean;
  erro: Error | null;
  onRepetir: () => void;
  onLoja: (l: Loja) => void;
  onAMao: (m: AMao) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const lojas = org?.lojas ?? [];
  const plural = lojas.length === 1 ? "1 loja" : `${lojas.length} lojas`;
  // sem lojas criadas no site, entra-se na livraria sem loja (a sede)
  const abrir = () => (lojas.length === 0 ? onLoja({ id: "", nome: org?.nome ?? "Livraria" }) : lojas.length === 1 ? onLoja(lojas[0]) : setAberta((v) => !v));
  return (
    <>
      <Titulo antes="Bem-vindo ao KanGest" texto="Escolha a sua. Se já tem conta no site da livraria, não precisa de configurar nada.">
        Qual é a sua organização?
      </Titulo>

      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        {aCarregar ? (
          <div className="flex items-center gap-3.5 px-4 py-3.5" role="status" aria-label="A procurar a livraria">
            <span className="size-10 animate-pulse rounded-lg bg-sunken" />
            <span className="flex-1 space-y-2">
              <span className="block h-3.5 w-2/3 animate-pulse rounded bg-sunken" />
              <span className="block h-3 w-1/2 animate-pulse rounded bg-sunken" />
            </span>
          </div>
        ) : org ? (
          <>
            <Escolha icone={<BookOpen className="size-5" />} nome={org.nome} texto={lojas.length ? `${plural} · entra com a sua conta do site` : "Entra com a sua conta do site"} onClick={abrir} aberta={lojas.length > 1 ? aberta : undefined} />
            {aberta && (
              <ul className="kg-cena max-h-64 overflow-y-auto border-t border-line bg-sunken/40 py-1.5" aria-label="Lojas">
                {lojas.map((l) => (
                  <li key={l.id}>
                    <button type="button" onClick={() => onLoja(l)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14.5px] hover:bg-surface">
                      <Store className="ml-2.5 size-[18px] shrink-0 text-brand" />
                      <span className="min-w-0 flex-1 truncate font-medium">{l.nome}</span>
                      {l.provincia && !l.nome.includes(l.provincia) && <span className="text-[12.5px] text-ink-3">{l.provincia}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="px-4 py-4 text-[13.5px]">
            <p className="font-medium text-ink">Não foi possível falar com o site da livraria</p>
            <p className="mt-0.5 text-ink-3">{erro?.message ?? "Confirme a Internet deste computador."}</p>
            <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={onRepetir}>
              <RefreshCw className="size-4" /> Tentar outra vez
            </Button>
          </div>
        )}
      </div>

      <p className="mb-2 mt-7 text-[13px] text-ink-3">Ou use o KanGest noutro sítio</p>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        <Escolha icone={<Building2 className="size-5" />} nome="A minha empresa" onClick={() => onAMao("loja")} />
        <Escolha icone={<GraduationCap className="size-5" />} nome="A minha escola" onClick={() => onAMao("escola")} />
        <Escolha icone={<DatabaseBackup className="size-5" />} nome="Já uso o KanGest" texto="Restaurar uma cópia de segurança ou trazer os dados" onClick={() => onAMao("copia")} />
      </div>
    </>
  );
}

/** A conta entrou, mas não pode ligar este computador: as lojas dela, ou o pedido de acesso. */
function SemAcesso({ recusa, lojas, onLoja, onAMao, onVoltar }: { recusa: Recusado; lojas: Loja[]; onLoja: (l: Loja) => void; onAMao: (m: AMao) => void; onVoltar: () => void }) {
  return (
    <>
      <Voltar onClick={onVoltar}>Entrar com outra conta</Voltar>
      <Titulo antes="A sua conta entrou" texto={recusa.recusado}>
        {lojas.length ? "Escolha a sua loja" : "Falta-lhe o acesso"}
      </Titulo>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {lojas.map((l) => (
          <Escolha key={l.id} icone={<Store className="size-5" />} nome={l.nome} onClick={() => onLoja(l)} />
        ))}
        {!recusa.perfil && (
          <>
            <Escolha icone={<Globe className="size-5" />} nome="Pedir acesso à livraria" texto="Na página do KanGest, no site" onClick={() => void abrirExterno(PAGINA_DO_SITE)} />
            <Escolha icone={<Building2 className="size-5" />} nome="Usar na minha empresa" onClick={() => onAMao("loja")} />
            <Escolha icone={<GraduationCap className="size-5" />} nome="Usar na minha escola" onClick={() => onAMao("escola")} />
          </>
        )}
      </div>
    </>
  );
}

const NOME_DO_PASSO: Record<Passo["id"], [string, string, string]> = {
  configuracoes: ["Configurações da livraria", "configuração", "configurações"],
  artigos: ["Artigos e stock", "artigo", "artigos"],
  entidades: ["Clientes e fornecedores", "ficha", "fichas"],
};

/** Dentro: a saudação, a autorização em nome da pessoa e os dados a chegar. */
function Dentro({ instalado, progresso, onContinuar }: { instalado: Instalado; progresso?: Progresso; onContinuar: () => void }) {
  const { autorizacao, organizacao, recurso, aviso } = instalado;
  const nome = instalado.sessao.nome;
  const primeiro = nome.trim().split(/\s+/)[0] || nome;
  const saudacao = (autorizacao?.saudacao ?? "Bem-vindo").split(",")[0];
  const passos = progresso?.passos ?? [];
  const pronto = !!progresso?.pronto;
  const [guardada, setGuardada] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(recurso?.senha ?? "");
      setGuardada(true);
      toast.success("Senha copiada: guarde-a num sítio seguro.");
    } catch {
      toast.error("Não foi possível copiar: escreva-a num papel.");
    }
  };
  return (
    <>
      <p className="text-[17px] text-ink">{saudacao},</p>
      <h1 className="text-[40px] font-bold leading-[1.05] tracking-tight text-brand">{primeiro}</h1>

      {autorizacao && (
        <div className="relative mt-6 overflow-hidden rounded-xl border border-accent/40 bg-surface p-5 shadow-card" data-autorizacao="">
          <span className="absolute inset-y-0 left-0 w-1 bg-accent" aria-hidden />
          <p className="flex items-center gap-2 text-[13px] font-medium text-accent-ink">
            <ShieldCheck className="size-4" /> Este KanGest está autorizado em seu nome
          </p>
          <p className="mt-2 text-[17px] font-semibold text-ink">{autorizacao.nome}</p>
          <p className="text-[13.5px] text-ink-2">{[organizacao?.loja ?? organizacao?.nome, autorizacao.versao && `versão ${autorizacao.versao}`].filter(Boolean).join(" · ")}</p>
          <p className="mt-2 font-mono text-[13px] tracking-wide text-ink-3">{autorizacao.numero}</p>
        </div>
      )}

      <ul className="mt-6 space-y-3" aria-label="Os dados da livraria">
        {passos.map((p) => {
          const [titulo, um, varios] = NOME_DO_PASSO[p.id];
          const total = p.novos + (p.existentes ?? 0);
          return (
            <li key={p.id} className="flex items-center gap-3 text-[14px]">
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-500", p.feito ? "bg-ok text-white" : "bg-sunken text-ink-3")}>
                {p.feito ? <Check className="size-3.5" /> : <RefreshCw className="size-3.5 animate-spin" />}
              </span>
              <span className="flex-1 text-ink">{titulo}</span>
              <span className="num text-[13px] text-ink-3">{total > 0 ? `${total.toLocaleString("pt-PT")} ${total === 1 ? um : varios}` : p.feito ? "sem dados novos" : "a chegar"}</span>
            </li>
          );
        })}
      </ul>
      {(aviso || progresso?.erro) && (
        <p className="mt-4 rounded-lg bg-accent-50 px-3 py-2 text-[13px] text-accent-ink">{aviso || "Sem ligação ao site neste momento: os dados continuam a chegar sozinhos quando ela voltar."}</p>
      )}

      {recurso && (
        <div className="mt-6 rounded-xl border border-line bg-surface p-4">
          <p className="flex items-center gap-2 text-[14px] font-semibold">
            <KeyRound className="size-4 text-brand" /> Guarde esta senha de recurso
          </p>
          <p className="mt-1 text-[13px] text-ink-2">Serve para entrar sem Internet, com o utilizador «{recurso.login}». Só aparece agora.</p>
          <div className="mt-3 flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg bg-sunken px-3 py-2 font-mono text-[14px]">{recurso.senha}</code>
            <Button type="button" variant="secondary" onClick={() => void copiar()}>
              {guardada ? <Check className="size-4" /> : <Copy className="size-4" />} {guardada ? "Copiada" : "Copiar"}
            </Button>
          </div>
        </div>
      )}

      <Button type="button" variant="accent" size="lg" className="mt-7 h-12 w-full text-[15px]" onClick={onContinuar}>
        {pronto ? "Começar a trabalhar" : "Começar enquanto os dados chegam"} <ArrowRight className="size-4" />
      </Button>
    </>
  );
}
