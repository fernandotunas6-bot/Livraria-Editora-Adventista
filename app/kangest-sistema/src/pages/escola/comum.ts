// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os tipos e as pequenas contas que os ecrãs da escola partilham (services/escola*.rs).

export interface Ano {
  id: number;
  designacao: string;
  inicio: string;
  fim: string;
  corrente: number;
  alunos: number;
}

export interface Turma {
  id: number;
  ano_lectivo_id: number;
  classe: string;
  turma: string;
  propina: number;
  ativo: number;
  alunos: number;
  turno: string;
  sala: string;
  capacidade: number;
  director_id: number | null;
  director: string | null;
  escala_max: number;
  nota_minima: number;
  disciplinas: number;
}

export interface Disciplina {
  id: number;
  nome: string;
  sigla: string;
  ordem: number;
  ativo: number;
  turmas: number;
}

export interface LinhaPlano {
  id: number;
  turma_id: number;
  disciplina_id: number;
  professor_id: number | null;
  carga_semanal: number;
  exame: number;
  obrigatoria_positiva: number;
  disciplina: string;
  sigla: string;
  professor: string | null;
}

export interface Professor {
  id: number;
  numero: string | null;
  nome: string;
  telefone: string | null;
  utilizador_id: number | null;
  utilizador: string | null;
  login: string | null;
  ativo: number;
  disciplinas: number;
  turmas: string | null;
}

export interface ConfigEscola {
  dia_limite: number;
  multa_tipo: "PERCENTAGEM" | "VALOR";
  multa_valor: number;
  multa_carencia: number;
  multa_automatica: number;
  irmaos_automatico: number;
  desconto_irmao2: number;
  desconto_irmao3: number;
  peso_mac: number;
  peso_npp: number;
  peso_npt: number;
  peso_exame: number;
  max_negativas: number;
  faltas_limite: number;
  declaracoes_devedores: "PERMITIR" | "AVISAR" | "BLOQUEAR";
  processo_prefixo: string;
  director: string;
  director_cargo: string;
  aviso_mensagem: string;
  portal_activo: number;
  portal_texto: string;
  emolumentos: { id: number; referencia: string; descricao: string; preco: number }[];
}

export const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const MESES_LONGOS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** «2026-09» → «Set 26». */
export const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

/** «2026-09» → «Setembro de 2026». */
export const mesLongo = (m: string) => `${MESES_LONGOS[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}`;

/** Uma nota como se escreve na pauta: uma casa decimal, com vírgula; «—» sem ela. */
export function nota(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return (Math.round(v * 10) / 10).toLocaleString("pt-PT", { maximumFractionDigits: 1 });
}

/** A nota escrita no campo («12,5», «12.5», vazio) → número ou null. */
export function lerNota(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** A turma como se mostra: «7.ª classe A». */
export const rotuloTurma = (t: Pick<Turma, "classe" | "turma">) => `${t.classe} ${t.turma}`;

/** O resultado do ano como se lê. */
export const RESULTADO: Record<string, string> = { TRANSITA: "Transita", NAO_TRANSITA: "Não transita" };

/** Os tipos de declaração. */
export const DECLARACOES: { id: string; label: string }[] = [
  { id: "MATRICULA", label: "Declaração de matrícula" },
  { id: "FREQUENCIA", label: "Declaração de frequência" },
  { id: "TRANSFERENCIA", label: "Declaração de transferência" },
  { id: "HABILITACOES", label: "Certificado de habilitações" },
  { id: "CONCLUSAO", label: "Declaração de conclusão" },
];

/** A idade feita numa data (anos completos). */
export function idade(nascimento: string | null | undefined, em = new Date()): number | null {
  if (!nascimento) return null;
  const [a, m, d] = nascimento.split("-").map(Number);
  if (!a || !m || !d) return null;
  let anos = em.getFullYear() - a;
  if (em.getMonth() + 1 < m || (em.getMonth() + 1 === m && em.getDate() < d)) anos--;
  return anos;
}

/** Reduz uma fotografia a um lado máximo (o processo do aluno guarda até 600 KB) e devolve-a em base64 (JPEG). */
export async function reduzirFoto(ficheiro: File, lado = 480): Promise<{ tipo: string; dados: string }> {
  const url = URL.createObjectURL(ficheiro);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new Error("Não consegui abrir a fotografia."));
      i.src = url;
    });
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    const dados = c.toDataURL("image/jpeg", 0.85);
    return { tipo: "image/jpeg", dados: dados.slice(dados.indexOf(",") + 1) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
