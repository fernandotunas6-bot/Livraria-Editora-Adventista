// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import type { ReactNode } from "react";
import { Check, FileText, Globe, Package, ShieldCheck, Store, Users } from "@/icones";
import { cn } from "@/components/ui";
import { Logo } from "@/components/Logo";

export type NoDaOrbita = "site" | "loja" | "conta" | "artigos" | "clientes" | "documentos";

/** Os seis pontos: em que anel andam, em que ângulo começam e o que são. */
const NOS: { id: NoDaOrbita; anel: 0 | 1; angulo: number; icone: typeof Globe; nome: string }[] = [
  { id: "site", anel: 0, angulo: -90, icone: Globe, nome: "O site" },
  { id: "loja", anel: 0, angulo: 30, icone: Store, nome: "A loja" },
  { id: "conta", anel: 0, angulo: 150, icone: ShieldCheck, nome: "A sua conta" },
  { id: "artigos", anel: 1, angulo: -30, icone: Package, nome: "Artigos" },
  { id: "clientes", anel: 1, angulo: 90, icone: Users, nome: "Clientes" },
  { id: "documentos", anel: 1, angulo: 210, icone: FileText, nome: "Configurações" },
];
const RAIO = [27, 43]; // % do lado

/**
 * O KanGest no meio e, à volta, o que se liga a ele: o site, a loja, a conta, os artigos, os clientes e as
 * configurações. Gira devagar; cada ponto acende quando fica ligado, e o anel de fora mostra quanto falta. Com
 * «reduzir movimento» no sistema, fica parado (index.css, .kg-orbita).
 */
export function Orbita({ ligados, progresso, aTrabalhar, children }: { ligados: NoDaOrbita[]; progresso: number; aTrabalhar?: boolean; children?: ReactNode }) {
  const volta = 2 * Math.PI * 48;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[460px]" aria-hidden>
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
        <circle cx="50" cy="50" r="48" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="0.5" />
        <circle
          cx="50"
          cy="50"
          r="48"
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="0.7"
          strokeLinecap="round"
          strokeDasharray={volta}
          strokeDashoffset={volta * (1 - Math.min(1, Math.max(0, progresso)))}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
        {RAIO.map((r) => (
          <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="0.25" strokeDasharray="0.8 1.6" />
        ))}
      </svg>

      <div className={cn("absolute inset-[33%] rounded-full bg-accent/20 blur-2xl", aTrabalhar && "kg-respira")} />
      <Logo className="absolute left-1/2 top-1/2 size-[21%] -translate-x-1/2 -translate-y-1/2 rounded-[22%] shadow-2xl ring-1 ring-white/15" />

      {[0, 1].map((anel) => (
        <div key={anel} className={cn("kg-orbita absolute inset-0", anel === 1 && "kg-orbita-contra")}>
          {NOS.filter((n) => n.anel === anel).map((n) => {
            const ligado = ligados.includes(n.id);
            const rad = (n.angulo * Math.PI) / 180;
            return (
              <div
                key={n.id}
                className="absolute size-0"
                style={{ left: `${50 + RAIO[anel] * Math.cos(rad)}%`, top: `${50 + RAIO[anel] * Math.sin(rad)}%` }}
              >
                {/* o ponto roda ao contrário do anel, para o ícone ficar sempre direito */}
                <div className={cn("kg-orbita-no absolute -left-6 -top-6 size-12", anel === 1 && "kg-orbita-no-contra")}>
                  <div
                    className={cn(
                      "relative grid size-12 place-items-center rounded-full border backdrop-blur transition-all duration-700",
                      ligado ? "border-accent/70 bg-accent/20 text-white shadow-[0_0_24px_rgb(var(--rgb-accent)/0.35)]" : "border-white/15 bg-white/[0.07] text-white/55",
                    )}
                  >
                    <n.icone className="size-[22px]" />
                    <span
                      className={cn(
                        "absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full bg-accent text-on-accent transition-transform duration-500",
                        ligado ? "scale-100" : "scale-0",
                      )}
                    >
                      <Check className="size-3" />
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      {children}
    </div>
  );
}
