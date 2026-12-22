// KanGest e Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

export type Natal = { activo?: boolean; de?: string | null; ate?: string | null };
export type Epoca = { saudacao: string; epoca: number };
export function diaEmLuanda(agora?: Date): string;
export function epocaDeNatal(cfg?: Natal | null, agora?: Date): Epoca | null;
export function saudacaoDeNatal(epoca: Epoca | null, nome?: string): string;
