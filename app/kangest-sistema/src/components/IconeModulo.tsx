// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import type { LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import { COR_MODULO, type CorModulo } from "@/lib/menu";

/** O quadradinho do ícone de um módulo, na cor dele (lib/menu.ts, COR_MODULO): no menu, no cabeçalho e no título das páginas. */
export function IconeModulo({ icon: Icon, cor, tamanho = "md", className }: { icon: LucideIcon; cor: CorModulo; tamanho?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-lg", tamanho === "sm" ? "size-6 rounded-md" : tamanho === "lg" ? "size-10 rounded-xl" : "size-7", COR_MODULO[cor], className)}>
      <Icon className={tamanho === "sm" ? "size-3.5" : tamanho === "lg" ? "size-5" : "size-4"} strokeWidth={2.1} />
    </span>
  );
}
