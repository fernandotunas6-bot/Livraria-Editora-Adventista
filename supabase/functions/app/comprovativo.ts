// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O comprovativo da transferência que o cliente envia (POST /order/payment-proof). Quem o manda só provou que conhece o
// número e o contacto da encomenda: o ficheiro confere-se pelo conteúdo, nunca pelo nome nem pelo tipo que o navegador diz.

/** O maior ficheiro que se aceita: o mesmo limite do balde «comprovativos». */
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
/** O corpo do pedido leva o ficheiro em base64 (mais um terço) e os dados da encomenda. */
export const MAX_PROOF_BODY = Math.ceil(MAX_PROOF_BYTES * 4 / 3) + 4_000;

export type ProofFile = { bytes: Uint8Array; type: string; extension: string };

const TYPES: { type: string; extension: string; test: (b: Uint8Array) => boolean }[] = [
  { type: "image/jpeg", extension: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: "image/png", extension: "png", test: (b) => startsWith(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { type: "image/webp", extension: "webp", test: (b) => startsWith(b, 0, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, 8, [0x57, 0x45, 0x42, 0x50]) },
  { type: "application/pdf", extension: "pdf", test: (b) => startsWith(b, 0, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
];

function startsWith(b: Uint8Array, at: number, expected: number[]) {
  return b.length >= at + expected.length && expected.every((v, i) => b[at + i] === v);
}

/** Lê o ficheiro em base64 (com ou sem o prefixo `data:`). Devolve o ficheiro conferido, ou a frase para o cliente. */
export function readProof(value: unknown): ProofFile | string {
  const raw = typeof value === "string" ? value.replace(/^data:[^,]{0,100},/, "") : "";
  if (!raw) return "Escolha a fotografia ou o PDF do comprovativo.";
  if (raw.length > Math.ceil(MAX_PROOF_BYTES / 3) * 4) return "O comprovativo é grande de mais (no máximo 5 MB).";
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  } catch {
    return "Não conseguimos ler o ficheiro. Escolha-o outra vez.";
  }
  if (bytes.length > MAX_PROOF_BYTES) return "O comprovativo é grande de mais (no máximo 5 MB).";
  const kind = TYPES.find((t) => t.test(bytes));
  if (!kind) return "Envie o comprovativo em fotografia (JPG ou PNG) ou em PDF.";
  return { bytes, type: kind.type, extension: kind.extension };
}

/** O nome que o ficheiro trazia, só para a equipa o reconhecer: uma linha, sem pastas nem caracteres de controlo. */
export function proofName(value: unknown, extension: string): string {
  const name = String(value ?? "").split(/[\\/]/).pop()!
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  return name || `comprovativo.${extension}`;
}

/** Onde fica: a pasta da encomenda e um nome que não se adivinha. */
export function proofPath(orderId: string, extension: string, id: string): string {
  return `${orderId}/comprovativo-${id.toLowerCase().replace(/[^a-z0-9-]/g, "")}.${extension}`;
}

/** O SHA-256 em hexadecimal: reconhece o mesmo documento noutra encomenda. */
export async function proofKey(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** «fotografia» ou «PDF», como a equipa e o cliente lêem. */
export const proofKind = (type: unknown) => type === "application/pdf" ? "PDF" : "fotografia";
