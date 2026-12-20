// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { call, NA_APP } from "@/lib/api";
import { Button, Modal } from "@/components/ui";

/** `atualizacao.aviso` (src-tauri/src/services/atualizacao.rs). */
export interface Aviso {
  versao_atual: string;
  /** a versão nova que a procura encontrou (ou nenhuma) */
  disponivel: string | null;
  /** já descarregada e conferida: instala-se sem esperar */
  pronta: boolean;
  /** as notas da versão nova, do manifesto */
  notas: string | null;
  /** quem tem a sessão tem «Atualizações» */
  pode_instalar: boolean;
  /** Windows e Mac: o KanGest volta a abrir sozinho depois de instalar */
  reabre_sozinho: boolean;
  /** instala-se sozinha quando não parar ninguém: ao abrir o KanGest, sem ninguém a usá-lo, de madrugada (1.4.13) */
  instala_sozinho?: boolean;
}

const CHAVE_ADIADA = "kangest.actualizacao.adiada";
/** «Mais tarde» esconde a faixa durante estas horas (ou até haver uma versão ainda mais nova). */
const HORAS_ADIADA = 4;

function adiada(versao: string): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_ADIADA) || "null") as { versao?: string; ate?: number } | null;
    return !!v && v.versao === versao && typeof v.ate === "number" && Date.now() < v.ate;
  } catch {
    return false;
  }
}

function adiar(versao: string) {
  try {
    localStorage.setItem(CHAVE_ADIADA, JSON.stringify({ versao, ate: Date.now() + HORAS_ADIADA * 3600_000 }));
  } catch {
    // sem armazenamento: esconde-se só até recarregar
  }
}

/**
 * A versão nova do KanGest, para a faixa e o botão do topo. Pergunta de 10 em 10 minutos e quando a janela volta a
 * ter o foco, e logo que a procura sozinha encontra (ou descarrega) uma versão nova (o aviso «actualizacao-nova»). Só no
 * programa instalado: no browser, o KanGest é o do servidor da loja, e actualiza-se lá.
 */
export function useAviso() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["atualizacao-aviso"],
    queryFn: () => call<Aviso>("atualizacao.aviso"),
    enabled: NA_APP,
    refetchInterval: 10 * 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  useEffect(() => {
    if (!NA_APP) return;
    let desligar: (() => void) | undefined;
    let fechado = false;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen("actualizacao-nova", () => void qc.invalidateQueries({ queryKey: ["atualizacao-aviso"] })).then((f) => {
        if (fechado) f();
        else desligar = f;
      }),
    );
    return () => {
      fechado = true;
      desligar?.();
    };
  }, [qc]);
  return NA_APP && data?.disponivel ? data : null;
}

/**
 * «Actualizar agora»: a confirmação, o descarregar (se a procura sozinha ainda não o fez) e o `atualizacao.agora`, que
 * faz a cópia da base, fecha o KanGest, instala a versão nova e o volta a abrir (no Windows e no Mac).
 */
export function DialogoActualizar({
  aviso,
  aberto,
  onFechar,
  ficheiro,
}: {
  aviso: Aviso;
  aberto: boolean;
  onFechar: () => void;
  /** o instalador já descarregado (Sobre o KanGest); sem ele, o que a procura sozinha deixou pronto */
  ficheiro?: string;
}) {
  const [passo, setPasso] = useState<"" | "descarregar" | "preparar" | "a-fechar">("");
  const [reabre, setReabre] = useState(aviso.reabre_sozinho);

  async function actualizar() {
    try {
      let instalador = ficheiro;
      if (!instalador && !aviso.pronta) {
        setPasso("descarregar");
        instalador = (await call<{ ficheiro: string; versao: string }>("atualizacao.descarregar")).ficheiro;
      }
      setPasso("preparar");
      const r = await call<{ versao: string; reabre: boolean }>("atualizacao.agora", instalador ? { ficheiro: instalador } : {});
      setReabre(r.reabre);
      setPasso("a-fechar");
    } catch (e) {
      setPasso("");
      toast.error((e as Error).message);
    }
  }

  if (passo === "a-fechar") {
    // o KanGest fecha daqui a um instante; até lá, nada mais se faz
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-6" role="alertdialog" aria-live="assertive">
        <div className="max-w-md rounded-2xl bg-surface p-6 text-center shadow-xl">
          <RefreshCw className="mx-auto size-8 animate-spin text-brand" />
          <p className="mt-3 text-lg font-semibold text-ink">A actualizar para a versão {aviso.disponivel}</p>
          <p className="mt-2 text-[13.5px] text-ink-2">
            {reabre
              ? "O KanGest fecha agora, instala a versão nova e volta a abrir sozinho dentro de um minuto."
              : "O KanGest fecha agora e abre o instalador: siga os passos dele."}
          </p>
        </div>
      </div>
    );
  }

  const aCorrer = passo !== "";
  return (
    <Modal
      open={aberto}
      onClose={() => !aCorrer && onFechar()}
      title={`Actualizar para a versão ${aviso.disponivel}`}
      width="max-w-lg"
      footer={
        <>
          <Button variant="secondary" disabled={aCorrer} onClick={onFechar}>
            Mais tarde
          </Button>
          <Button loading={aCorrer} onClick={() => void actualizar()}>
            <RefreshCw className="size-4" />
            {passo === "descarregar" ? "A descarregar…" : passo === "preparar" ? "A preparar…" : "Actualizar agora"}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px] text-ink-2">
        <p>
          {aviso.reabre_sozinho
            ? "O KanGest faz uma cópia de segurança da base, fecha, instala a versão nova e volta a abrir sozinho. Demora cerca de um minuto."
            : "O KanGest faz uma cópia de segurança da base, fecha e abre o instalador da versão nova."}
          {!aviso.pronta && " Primeiro descarrega-a e confere-a."}
        </p>
        <p className="rounded-lg bg-accent-50 px-3 py-2 text-accent-ink">
          Termine antes a venda que estiver a meio. Os outros computadores da loja ligados a este ficam sem ligação até o
          KanGest voltar a abrir.
        </p>
        {aviso.notas && (
          <div>
            <p className="font-medium text-ink">O que há de novo</p>
            <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-line rounded-lg bg-sunken p-3">{aviso.notas}</p>
          </div>
        )}
        <p className="text-[12.5px] text-ink-3">Está na versão {aviso.versao_atual}.</p>
      </div>
    </Modal>
  );
}

/**
 * A faixa no topo do conteúdo quando há uma versão nova do KanGest (pedido do dono a 30/11: «permita que o KanGest se
 * actualize sozinho sempre que há uma nova versão, com um botão no topo pedindo para fazer a actualização»). Quem tem
 * «Atualizações» actualiza com um clique; os outros vêem a quem pedir. «Mais tarde» esconde-a durante 4 horas; o botão
 * da barra de cima (`BotaoActualizar`) fica sempre.
 */
export function AvisoActualizacao() {
  const aviso = useAviso();
  const [oculta, setOculta] = useState(false);
  const [aberto, setAberto] = useState(false);
  if (!aviso?.disponivel || (!aberto && (oculta || adiada(aviso.disponivel)))) return null;
  const versao = aviso.disponivel;
  return (
    <>
      <div
        role="status"
        className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-brand/40 bg-brand-50 px-4 py-2.5 text-[13.5px] text-brand-700"
        data-aviso-actualizacao=""
      >
        <ArrowUpCircle className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <strong className="font-semibold">Há uma versão nova do KanGest: {versao}.</strong>{" "}
          {aviso.instala_sozinho && aviso.pronta
            ? "Instala-se sozinha quando ninguém estiver a usar o KanGest (ou de madrugada), e volta a abrir na versão nova."
            : aviso.pode_instalar
              ? aviso.pronta
                ? "Já está descarregada e conferida."
                : "Descarrega-se ao actualizar."
              : "Peça a quem gere o KanGest para actualizar neste computador."}
        </span>
        {aviso.pode_instalar && (
          <Button size="sm" onClick={() => setAberto(true)}>
            <RefreshCw className="size-4" /> Actualizar agora
          </Button>
        )}
        <button
          type="button"
          className="shrink-0 text-[13px] font-medium underline-offset-2 hover:underline"
          onClick={() => {
            adiar(versao);
            setOculta(true);
          }}
        >
          Mais tarde
        </button>
      </div>
      {aviso.pode_instalar && <DialogoActualizar aviso={aviso} aberto={aberto} onFechar={() => setAberto(false)} />}
    </>
  );
}

/**
 * A instalação sozinha a começar (o aviso «actualizacao-a-instalar» de src-tauri/src/services/atualizacao.rs): o KanGest
 * fecha daqui a uns segundos e volta a abrir na versão nova. Está na raiz do ecrã (main.tsx), por cima da entrada e do
 * ecrã bloqueado, que é quando a instalação sozinha acontece.
 */
export function AInstalarSozinho() {
  const [aInstalar, setAInstalar] = useState(false);
  useEffect(() => {
    if (!NA_APP) return;
    let desligar: (() => void) | undefined;
    let fechado = false;
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen("actualizacao-a-instalar", () => setAInstalar(true)).then((f) => {
        if (fechado) f();
        else desligar = f;
      }),
    );
    return () => {
      fechado = true;
      desligar?.();
    };
  }, []);
  if (!aInstalar) return null;
  return (
    <div className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-6" role="alertdialog" aria-live="assertive">
      <div className="max-w-md rounded-2xl bg-surface p-6 text-center shadow-xl">
        <RefreshCw className="mx-auto size-8 animate-spin text-brand" />
        <p className="mt-3 text-lg font-semibold text-ink">O KanGest está a actualizar-se</p>
        <p className="mt-2 text-[13.5px] text-ink-2">
          A versão nova instala-se agora e o KanGest volta a abrir sozinho dentro de um minuto. A venda que estiver a meio
          fica guardada.
        </p>
      </div>
    </div>
  );
}

/** O botão da barra de cima, enquanto houver uma versão nova por instalar (também com a faixa escondida). */
export function BotaoActualizar() {
  const aviso = useAviso();
  const [aberto, setAberto] = useState(false);
  if (!aviso?.disponivel || !aviso.pode_instalar) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-2.5 text-[13px] font-medium text-white shadow-sm hover:bg-brand-600"
        title={`Actualizar o KanGest para a versão ${aviso.disponivel}`}
        data-botao-actualizar=""
      >
        <ArrowUpCircle className="size-4" />
        <span className="hidden sm:inline">Actualizar</span>
      </button>
      <DialogoActualizar aviso={aviso} aberto={aberto} onFechar={() => setAberto(false)} />
    </>
  );
}
