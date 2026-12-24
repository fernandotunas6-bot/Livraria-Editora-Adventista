// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { MAX_PROOF_BYTES, proofKey, proofKind, proofName, proofPath, readProof } from "./comprovativo.ts";

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const texto = (s: string) => btoa(s);

describe("o comprovativo da transferência", () => {
  it("reconhece o ficheiro pelo conteúdo", () => {
    expect(readProof(b64([0xff, 0xd8, 0xff, 0xe0, 1]))).toMatchObject({ type: "image/jpeg", extension: "jpg" });
    expect(readProof(b64([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]))).toMatchObject({ type: "image/png", extension: "png" });
    expect(readProof(texto("RIFF1234WEBPVP8 "))).toMatchObject({ type: "image/webp" });
    expect(readProof(`data:application/pdf;base64,${texto("%PDF-1.7 …".replace("…", ""))}`)).toMatchObject({ type: "application/pdf", extension: "pdf" });
  });

  it("recusa o que não é fotografia nem PDF, diga o navegador o que disser", () => {
    expect(readProof(`data:image/png;base64,${texto("<svg onload=alert(1)>")}`)).toMatch(/fotografia \(JPG ou PNG\) ou em PDF/);
    expect(readProof(texto("<html><script></script>"))).toMatch(/PDF/);
    expect(readProof("não é base64!")).toMatch(/Escolha-o outra vez/);
    expect(readProof("")).toMatch(/Escolha a fotografia/);
    expect(readProof({ a: 1 })).toMatch(/Escolha a fotografia/);
  });

  it("recusa um ficheiro acima dos 5 MB sem o descodificar", () => {
    expect(readProof("A".repeat(Math.ceil(MAX_PROOF_BYTES / 3) * 4 + 4))).toMatch(/5 MB/);
  });

  it("o nome fica numa linha, sem pastas nem truques de direcção do texto", () => {
    expect(proofName("C:\\fotos\\transferência BAI.pdf", "pdf")).toBe("transferência BAI.pdf");
    expect(proofName("a\u202Efdp.exe\n", "pdf")).toBe("afdp.exe");
    expect(proofName("  ", "jpg")).toBe("comprovativo.jpg");
    expect(proofName("x".repeat(300), "jpg")).toHaveLength(120);
  });

  it("o caminho é o da encomenda, e a chave é o SHA-256", async () => {
    expect(proofPath("abc123", "pdf", "0F-9a")).toBe("abc123/comprovativo-0f-9a.pdf");
    expect(await proofKey(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(proofKind("application/pdf")).toBe("PDF");
    expect(proofKind("image/jpeg")).toBe("fotografia");
  });
});
