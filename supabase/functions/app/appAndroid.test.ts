// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { CAMINHO_DO_APK, recusaDaApp, versaoDaApp } from "./appAndroid.ts";

describe("recusaDaApp", () => {
  it("a equipa e o colportor activo recebem a app", () => {
    expect(recusaDaApp("admin", null)).toBeNull();
    expect(recusaDaApp("manager", null)).toBeNull();
    expect(recusaDaApp("customer", "activo")).toBeNull();
    // Um gestor que é também colportor, com a ficha parada, continua a ser da equipa.
    expect(recusaDaApp("manager", "suspenso")).toBeNull();
  });

  it("o cliente, o candidato e a ficha parada ficam de fora, cada um com a sua razão", () => {
    expect(recusaDaApp("customer", null)?.codigo).toBe("nao_e_colportor");
    expect(recusaDaApp(undefined, undefined)?.codigo).toBe("nao_e_colportor");
    expect(recusaDaApp("customer", "recusado")?.codigo).toBe("nao_e_colportor");
    expect(recusaDaApp("customer", "candidatura")?.codigo).toBe("candidatura");
    expect(recusaDaApp("customer", "em_analise")?.mensagem).toContain("em análise");
    expect(recusaDaApp("customer", "suspenso")?.codigo).toBe("ficha_parada");
    expect(recusaDaApp("customer", "inactivo")?.mensagem).toContain("Fale com a livraria");
    // Um papel desconhecido não passa por equipa.
    expect(recusaDaApp("staff", null)?.codigo).toBe("nao_e_colportor");
  });
});

describe("versaoDaApp", () => {
  it("lê o que o workflow escreve", () => {
    expect(versaoDaApp({ version: "1.0.0", build: 57, tag: "android-v1.0.0-b57", published_at: "2026-12-03T10:00:00Z", sha256: "x" }))
      .toEqual({ version: "1.0.0", build: 57, tag: "android-v1.0.0-b57", published_at: "2026-12-03T10:00:00Z" });
    expect(versaoDaApp({ build: "58" })).toEqual({ version: "", build: 58, tag: "", published_at: "" });
  });

  it("sem build válido não há versão", () => {
    for (const mau of [null, undefined, "x", 3, {}, { build: 0 }, { build: -1 }, { build: "abc" }]) expect(versaoDaApp(mau)).toBeNull();
  });

  it("o APK vive numa pasta própria do balde", () => {
    expect(CAMINHO_DO_APK).toBe("android/livraria-adventista.apk");
  });
});
