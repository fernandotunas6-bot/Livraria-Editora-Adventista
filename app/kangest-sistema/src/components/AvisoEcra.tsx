// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MonitorUp, RefreshCw, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { call, NA_APP } from "@/lib/api";
import { dataHora } from "@/lib/format";
import { Button, Card } from "@/components/ui";

/** Um pacote do ecrã (src-tauri/src/interface.rs, `Pacote::resumo`). */
export interface PacoteEcra {
  versao: string;
  numero: number;
  notas: string | null;
  criado_em: string | null;
  ficheiros: number;
}

/** `atualizacao.ecra` (src-tauri/src/services/atualizacao.rs). */
export interface EstadoEcra {
  versao_atual: string;
  /** o início da chave do código nativo: um pacote só serve ao programa com a mesma */
  nativo: string;
  /** o pacote em uso; sem ele, o ecrã que veio com a instalação */
  activo: PacoteEcra | null;
  /** o descarregado, à espera de se aplicar (ao abrir o KanGest, ou com «Aplicar agora») */
  pendente: PacoteEcra | null;
  pode_aplicar: boolean;
}

const CHAVE_ADIADA = "kangest.ecra.adiado";

function adiado(numero: number): boolean {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_ADIADA) || "null") as { numero?: number; ate?: number } | null;
    return !!v && v.numero === numero && typeof v.ate === "number" && Date.now() < v.ate;
  } catch {
    return false;
  }
}

/**
 * O ecrã do KanGest sem instalador (o dono, 1/12: «actualizar sem precisar de instalar uma nova versão sempre que
 * precisar»). Pergunta de 10 em 10 minutos e logo que a procura sozinha deixa um pacote à espera (o aviso
 * «interface-nova»). Só no programa instalado: no browser, o ecrã é o do servidor da loja.
 */
export function useEcra() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["atualizacao-ecra"],
    queryFn: () => call<EstadoEcra>("atualizacao.ecra"),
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
      listen("interface-nova", () => void qc.invalidateQueries({ queryKey: ["atualizacao-ecra"] })).then((f) => {
        if (fechado) f();
        else desligar = f;
      }),
    );
    return () => {
      fechado = true;
      desligar?.();
    };
  }, [qc]);
  return q;
}

/** «Aplicar agora»: o pacote à espera passa a servir o ecrã, e a janela recarrega-se (não reinicia o programa). */
async function aplicar() {
  try {
    const r = await call<{ recarregar: boolean; versao: string }>("atualizacao.ecraAplicar");
    toast.success(`Ecrã actualizado (${r.versao}). A recarregar…`);
    window.setTimeout(() => window.location.reload(), 600);
  } catch (e) {
    toast.error((e as Error).message);
  }
}

/**
 * A faixa no topo quando há melhorias do ecrã à espera. Quem tem «Atualizações» aplica-as já (a janela recarrega num
 * segundo, sem instalar nem reiniciar); senão, aplicam-se sozinhas ao abrir o KanGest da próxima vez. «Mais tarde»
 * esconde a faixa durante 4 horas.
 */
export function AvisoEcra() {
  const { data } = useEcra();
  const [oculta, setOculta] = useState(false);
  const p = data?.pendente;
  if (!NA_APP || !p || oculta || adiado(p.numero)) return null;
  return (
    <div
      role="status"
      className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-brand/40 bg-brand-50 px-4 py-2.5 text-[13.5px] text-brand-700"
      data-aviso-ecra=""
    >
      <Sparkles className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">Há melhorias no ecrã do KanGest ({p.versao}).</strong>{" "}
        {p.notas ? `${p.notas} ` : ""}
        {data.pode_aplicar
          ? "Não é preciso instalar nada: aplicam-se já, ou sozinhas ao abrir o KanGest. Termine antes a venda que estiver a meio."
          : "Aplicam-se sozinhas ao abrir o KanGest da próxima vez."}
      </span>
      {data.pode_aplicar && (
        <Button size="sm" onClick={() => void aplicar()}>
          <RefreshCw className="size-4" /> Aplicar agora
        </Button>
      )}
      <button
        type="button"
        className="shrink-0 text-[13px] font-medium underline-offset-2 hover:underline"
        onClick={() => {
          try {
            localStorage.setItem(CHAVE_ADIADA, JSON.stringify({ numero: p.numero, ate: Date.now() + 4 * 3600_000 }));
          } catch {
            // sem armazenamento: esconde-se só até recarregar
          }
          setOculta(true);
        }}
      >
        Mais tarde
      </button>
    </div>
  );
}

/** O ecrã em «Sobre o KanGest»: qual está em uso, o que está à espera, procurar, aplicar e voltar ao da instalação. */
export function EcraDoKanGest() {
  const qc = useQueryClient();
  const { data } = useEcra();
  const [aProcurar, setAProcurar] = useState(false);
  if (!NA_APP || !data) return null;
  const a = data.activo;

  async function procurar() {
    setAProcurar(true);
    try {
      const r = await call<EstadoEcra & { novo: number | null }>("atualizacao.ecraProcurar");
      qc.setQueryData(["atualizacao-ecra"], r);
      toast.success(r.novo ? "Há melhorias do ecrã prontas a aplicar." : "O ecrã já está em dia.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAProcurar(false);
    }
  }

  async function original() {
    if (!confirm("Voltar ao ecrã que veio com a instalação? As melhorias descarregadas deixam de se usar, até à próxima.")) return;
    try {
      await call("atualizacao.ecraOriginal");
      toast.success("De volta ao ecrã da instalação. A recarregar…");
      window.setTimeout(() => window.location.reload(), 600);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Card className="col-span-2 p-6" data-ecra-do-kangest="">
      <div className="mb-3 flex items-center gap-2 font-medium">
        <MonitorUp className="size-4 text-brand" /> O ecrã (sem instalador)
      </div>
      <div className="space-y-2 text-[13.5px] text-ink-2">
        <p>
          {a ? (
            <>
              Em uso: <strong className="text-ink">{a.versao}</strong>
              {a.criado_em ? `, de ${dataHora(a.criado_em)}` : ""}. As correcções do ecrã chegam sem instalar uma versão nova; o resto do programa continua o
              da versão {data.versao_atual}.
            </>
          ) : (
            <>Em uso: o ecrã que veio com a versão {data.versao_atual}.</>
          )}
        </p>
        {data.pendente && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-brand-700">
            À espera: {data.pendente.versao}. Aplica-se ao abrir o KanGest, ou já, com «Aplicar agora».
          </p>
        )}
        <p className="text-[12.5px] text-ink-3">
          Cada pacote é assinado como os instaladores e só serve a esta versão do programa (código {data.nativo}). As mudanças nas regras, na base ou na impressão
          continuam a precisar de um instalador.
        </p>
      </div>
      {data.pode_aplicar && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={aProcurar} onClick={() => void procurar()}>
            <RefreshCw className="size-4" /> Procurar melhorias do ecrã
          </Button>
          {data.pendente && (
            <Button size="sm" onClick={() => void aplicar()}>
              <Sparkles className="size-4" /> Aplicar agora
            </Button>
          )}
          {(a || data.pendente) && (
            <Button variant="ghost" size="sm" onClick={() => void original()}>
              <RotateCcw className="size-4" /> Voltar ao ecrã da instalação
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
