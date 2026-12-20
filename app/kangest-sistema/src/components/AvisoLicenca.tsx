// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BellRing, Clock, KeyRound } from "lucide-react";
import { ADIAR_AVISO, adiarAviso, avisoAdiado, nivelDoAviso, useLicenca, useSincronizarLicenca } from "@/lib/licenca";
import { cn } from "@/components/ui";

/**
 * Faixa de aviso da licença (o dono, 1/12: «notificar faltando 90 dias»). Sobe de nível à medida que o fim chega
 * (licenca.rs, `nivel_do_aviso`):
 * - **lembrete** a partir dos 90 dias: discreta, adia-se uma semana, e não aparece no POS;
 * - **aviso** a partir dos 30: adia-se um dia;
 * - **urgente** a partir dos 7, e na tolerância: não se adia, e aparece também no POS;
 * - **bloqueado** quando já não emite (modo de consulta, relógio atrasado, licença de outra empresa).
 */
export function AvisoLicenca({ compacto = false, className }: { compacto?: boolean; className?: string }) {
  const { data: e } = useLicenca();
  useSincronizarLicenca();
  const [, setAdiado] = useState(0);
  if (!e) return null;
  const nivel = nivelDoAviso(e);
  if (nivel === "NENHUM" || (compacto && nivel === "LEMBRETE") || avisoAdiado(e, nivel)) return null;
  const grave = nivel === "BLOQUEADO" || nivel === "URGENTE";
  const Icone = nivel === "BLOQUEADO" ? AlertTriangle : nivel === "LEMBRETE" ? BellRing : e.modo === "EXPERIENCIA" ? Clock : KeyRound;
  const adiar = ADIAR_AVISO[nivel];
  return (
    <div
      role={grave ? "alert" : "status"}
      data-nivel={nivel}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-[13.5px]",
        grave
          ? "border-danger/30 bg-danger-50 text-danger"
          : nivel === "AVISO"
            ? "border-accent/40 bg-accent-50 text-accent-ink"
            : "border-brand/20 bg-brand-50 text-brand-700",
        !compacto && "mb-5",
        className,
      )}
    >
      <Icone className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{e.mensagem}</span>
      {adiar && (
        <button
          type="button"
          className="shrink-0 text-[12.5px] opacity-80 underline-offset-2 hover:underline"
          onClick={() => {
            adiarAviso(e, nivel);
            setAdiado((n) => n + 1);
          }}
        >
          {adiar.texto}
        </button>
      )}
      <Link to="/licenca" className="shrink-0 font-semibold underline underline-offset-2">
        {e.modo === "EXPERIENCIA" ? "Activar licença" : nivel === "BLOQUEADO" ? "Resolver" : "Renovar"}
      </Link>
    </div>
  );
}
