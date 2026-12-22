// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Clock, KeyRound, X } from "@/icones";
import { ADIAR_AVISO, adiarAviso, avisoAdiado, nivelDoAviso, useLicenca, useSincronizarLicenca } from "@/lib/licenca";
import { cn } from "@/components/ui";

/**
 * Faixa de aviso da licença (o dono, 1/12: «notificar faltando 90 dias»). Sobe de nível à medida que o fim chega
 * (licenca.rs, `nivel_do_aviso`):
 * - **lembrete** a partir dos 90 dias: não é faixa, é uma linha no fundo do menu (`EtiquetaLicenca`), que se adia uma
 *   semana e não aparece no POS;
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
  if (nivel === "NENHUM" || nivel === "LEMBRETE" || avisoAdiado(e, nivel)) return null;
  const grave = nivel === "BLOQUEADO" || nivel === "URGENTE";
  const Icone = nivel === "BLOQUEADO" ? AlertTriangle : e.modo === "EXPERIENCIA" ? Clock : KeyRound;
  const adiar = ADIAR_AVISO[nivel];
  return (
    <div
      role={grave ? "alert" : "status"}
      data-nivel={nivel}
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-[13.5px]",
        grave ? "border-danger/30 bg-danger-50 text-danger" : "border-accent/40 bg-accent-50 text-accent-ink",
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

/**
 * O lembrete (a mais de 30 dias do fim) no fundo do menu: os dias que faltam, que abrem a licença, e o «×» que o adia uma
 * semana. Era uma faixa em todos os ecrãs, durante a experiência inteira.
 */
export function EtiquetaLicenca() {
  const { data: e } = useLicenca();
  const [, setAdiado] = useState(0);
  if (!e || nivelDoAviso(e) !== "LEMBRETE" || avisoAdiado(e, "LEMBRETE")) return null;
  return (
    <div className="flex shrink-0 items-center border-t border-line px-2.5 py-2 text-[12.5px] text-ink-2" data-nivel="LEMBRETE">
      <Link to="/licenca" title={e.mensagem} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-sunken hover:text-ink">
        <Clock className="size-4 shrink-0" />
        <span className="truncate">
          {e.modo === "EXPERIENCIA" ? "Experiência" : "Licença"}: faltam {e.dias} dias
        </span>
      </Link>
      <button
        type="button"
        title={ADIAR_AVISO.LEMBRETE?.texto}
        aria-label={ADIAR_AVISO.LEMBRETE?.texto}
        className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink"
        onClick={() => {
          adiarAviso(e, "LEMBRETE");
          setAdiado((n) => n + 1);
        }}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
