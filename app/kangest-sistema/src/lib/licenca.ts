// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call } from "@/lib/api";
import { useSession } from "@/store/session";

/** O nível do aviso do fim da assinatura (licenca.rs, `nivel_do_aviso`). */
export type NivelAviso = "NENHUM" | "LEMBRETE" | "AVISO" | "URGENTE" | "BLOQUEADO";

export interface LicencaEstado {
  modo: "EXPERIENCIA" | "ACTIVA" | "TOLERANCIA" | "EXPIRADA" | "RELOGIO" | "INVALIDA" | "ALTERADO" | "DEPURADOR";
  pode_emitir: boolean;
  /** dias até deixar de poder emitir */
  dias: number;
  /** a faixa aparece em todos os ecrãs: faltam 30 dias ou menos, ou está na tolerância */
  aviso: boolean;
  /** LEMBRETE a partir dos 90 dias, AVISO a partir dos 30, URGENTE a partir dos 7 (e na tolerância), BLOQUEADO.
   * Um servidor da rede de antes da 1.4.12 não o manda: ver `nivelDoAviso`. */
  nivel?: NivelAviso;
  /** o marco de aviso em que a assinatura está (90, 60, 30, 15, 7, 3 ou 1 dias) */
  marco?: number | null;
  mensagem: string;
  fim: string | null;
  plano: string;
  /** postos permitidos (0 = sem limite) */
  postos: number;
  licenca_id: string | null;
  empresa: string | null;
  nif: string | null;
  maquina: string;
  /** código que o cliente envia ao produtor para pedir a licença */
  pedido: string;
  /** registado no servidor de licenças (a licença renova-se sozinha) */
  registada: boolean;
  sincronizada_em: string | null;
  /** porque falhou a última tentativa de falar com o servidor, e quando (vazio depois de uma que correu bem) */
  sincronizacao_erro: string | null;
  sincronizacao_erro_em: string | null;
  email_registo: string | null;
  /** selo de integridade do executável (SEM_SELO: compilação não oficial) */
  selo: "VALIDO" | "SEM_SELO" | "A_CONFIRMAR" | "ALTERADO";
}

export interface Sincronizacao {
  mudou: boolean;
  mensagem?: string | null;
  estado: LicencaEstado;
}

/** Onde se pede ou renova a licença (página de contacto do site, com o assunto já escolhido). */
export const urlPedirLicenca = (e?: LicencaEstado | null) =>
  `https://kangest.pages.dev/contacto?assunto=${encodeURIComponent(e?.licenca_id ? "Renovar a licença do KanGest" : "Licença do KanGest")}`;

export const NOMES_PLANO: Record<string, string> = {
  EXPERIENCIA: "Experiência",
  ESSENCIAL: "Essencial",
  COMERCIO: "Comércio",
  EMPRESA: "Empresa",
  LIVRARIA: "Edição da Livraria",
};

/** O plano da licença da edição da livraria (licenca.rs, PLANO_LIVRARIA): sem prazo e sem servidor de licenças. */
export const PLANO_LIVRARIA = "LIVRARIA";

/** O nível do aviso, também com um servidor da rede de antes da 1.4.12 (sem `nivel`, só com o `aviso` dos 15 dias). */
export function nivelDoAviso(e: LicencaEstado): NivelAviso {
  if (e.nivel) return e.nivel;
  if (!e.pode_emitir) return "BLOQUEADO";
  if (e.modo === "TOLERANCIA") return "URGENTE";
  if (!e.aviso) return "NENHUM";
  return e.dias <= 7 ? "URGENTE" : "AVISO";
}

/** Quanto tempo se pode adiar a faixa de cada nível. O URGENTE e o BLOQUEADO não se adiam. */
export const ADIAR_AVISO: Partial<Record<NivelAviso, { ms: number; texto: string }>> = {
  LEMBRETE: { ms: 7 * 24 * 3600_000, texto: "Lembrar daqui a uma semana" },
  AVISO: { ms: 24 * 3600_000, texto: "Lembrar amanhã" },
};

const CHAVE_ADIADO = "kangest.licenca.aviso_adiado";
/** O adiamento vale para esta assinatura e este nível: quando o nível sobe, ou chega uma licença nova, a faixa volta. */
const chaveDoAviso = (e: LicencaEstado, nivel: NivelAviso) => `${e.licenca_id ?? "experiencia"}|${e.fim ?? ""}|${nivel}`;

export function avisoAdiado(e: LicencaEstado, nivel: NivelAviso, agora = Date.now()): boolean {
  if (!ADIAR_AVISO[nivel]) return false;
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_ADIADO) || "null") as { chave?: string; ate?: number } | null;
    return !!v && v.chave === chaveDoAviso(e, nivel) && agora < Number(v.ate);
  } catch {
    return false;
  }
}

export function adiarAviso(e: LicencaEstado, nivel: NivelAviso, agora = Date.now()) {
  const a = ADIAR_AVISO[nivel];
  if (!a) return;
  try {
    localStorage.setItem(CHAVE_ADIADO, JSON.stringify({ chave: chaveDoAviso(e, nivel), ate: agora + a.ms }));
  } catch {
    // sem armazenamento: a faixa volta na próxima abertura
  }
}

export function useLicenca() {
  const sessao = useSession((s) => s.sessao);
  return useQuery({
    queryKey: ["licenca"],
    queryFn: () => call<LicencaEstado>("licenca.estado"),
    enabled: !!sessao && !sessao.bloqueada && !sessao.mudar_senha,
    staleTime: 5 * 60_000,
    refetchInterval: 30 * 60_000,
  });
}

let ultimaTentativa = 0;

/**
 * Num KanGest registado, pergunta ao servidor de licenças se há licença nova (por exemplo, depois de um pagamento).
 * O servidor só é contactado a cada 12 horas (o KanGest controla isso); sem internet, não faz nada.
 */
export function useSincronizarLicenca() {
  const { data: e } = useLicenca();
  const qc = useQueryClient();
  const registada = !!e?.registada;
  useEffect(() => {
    if (!registada || Date.now() - ultimaTentativa < 60 * 60_000) return;
    ultimaTentativa = Date.now();
    call<Sincronizacao>("licenca.sincronizar")
      .then((r) => {
        qc.setQueryData(["licenca"], r.estado);
        if (r.mudou) toast.success(r.estado.mensagem || "Licença actualizada.");
      })
      .catch(() => {}); // sem internet ou servidor indisponível: tenta-se mais tarde
  }, [registada, qc]);
}
