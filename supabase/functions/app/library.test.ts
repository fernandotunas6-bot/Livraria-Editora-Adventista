// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { describe, expect, it } from "vitest";
import { areaOf, copyAllowed, isPdf, languageOf, oaiEmpty, oaiError, parseArchive, parseOai, personName, type Source, sourceUrl } from "./library.ts";

const fonte: Source = { id: "kerygma", kind: "oai", url: "https://revistas.unasp.edu.br/kerygma/oai", language: "pt", area: "", only_adventist: false, since: "2026-12-20" };
const registo = (x: string) => `<record><header></header><metadata><oai_dc:dc>${x}</oai_dc:dc></metadata></record>`;
const artigo = registo(`<dc:title xml:lang="en-US">The sabbath in the book of Hebrews</dc:title><dc:title xml:lang="pt-BR">O sábado no livro de Hebreus &amp;amp; a esperança.</dc:title>
<dc:creator>SOUZA, MARIA DA</dc:creator><dc:creator>Paroschi, Wilson</dc:creator><dc:date>2026-12-21</dc:date><dc:language>por</dc:language><dc:format>application/pdf</dc:format>
<dc:relation>http://revistas.unasp.edu.br/kerygma/article/view/1700/1602</dc:relation><dc:rights>https://creativecommons.org/licenses/by/4.0</dc:rights>
<dc:source>Kerygma; v. 21 n. 2 (2026); 1-20</dc:source>`);

describe("as fontes da Biblioteca", () => {
  it("lê um artigo do catálogo OAI", () => {
    const { items, next } = parseOai(`<OAI-PMH>${artigo}<resumptionToken cursor="0">abc&amp;1</resumptionToken></OAI-PMH>`, fonte);
    expect(items).toEqual([{
      title: "O sábado no livro de Hebreus & a esperança", author: "Maria da Souza, Wilson Paroschi", area: "sabado", language: "pt", year: 2026,
      url: "https://revistas.unasp.edu.br/kerygma/article/download/1700/1602", license: "cc-by", edition: "v. 21 n. 2",
    }]);
    expect(next).toBe("abc&1");
  });
  it("deixa de fora editoriais, artigos sem PDF, apagados e endereços de outra casa", () => {
    const fora = [
      artigo.replace(/<dc:title[\s\S]*<\/dc:title>/, "<dc:title>Expediente da revista</dc:title>"),
      artigo.replace("application/pdf", "text/html"),
      artigo.replace("<header>", '<header status="deleted">'),
      artigo.replace("http://revistas.unasp.edu.br", "https://mau.example"),
    ].join("");
    expect(parseOai(fora, fonte).items).toEqual([]);
  });
  it("numa revista de educação geral, só o que é da casa", () => {
    const geral = artigo.replace(/<dc:title[\s\S]*<\/dc:title>/, "<dc:title>O ensino da matemática no quinto ano</dc:title>");
    expect(parseOai(geral, { ...fonte, only_adventist: true }).items).toEqual([]);
    expect(parseOai(geral, fonte).items).toHaveLength(1);
  });
  it("sem novidades não é erro; uma página de aviso é", () => {
    expect(oaiEmpty('<OAI-PMH><error code="noRecordsMatch">No</error></OAI-PMH>')).toBe(true);
    expect(oaiError('<OAI-PMH><error code="noRecordsMatch">No</error></OAI-PMH>')).toBe("");
    expect(oaiError('<OAI-PMH><error code="badArgument">Data inválida</error></OAI-PMH>')).toBe("Data inválida");
    expect(oaiError("<html>Just a moment</html>")).toMatch(/não devolveu/);
  });
  it("Internet Archive: só o que é novo, em português, espanhol ou inglês", () => {
    const docs = [
      { identifier: "historyoforiginp00olse", title: "A history of the origin and progress of Seventh-day Adventists", creator: "Olsen, M. Ellsworth (Mahlon Ellsworth), 1873-1952", language: "eng", year: 1925, addeddate: "2026-12-21T10:00:00Z" },
      { identifier: "antigo", title: "An older upload", creator: "X", language: "eng", year: 1900, addeddate: "2021-01-01T00:00:00Z" },
      { identifier: "russo", title: "Egovisty", language: "rus", year: 1914, addeddate: "2026-12-22T00:00:00Z" },
      { identifier: "../mau", title: "Caminho estranho", language: "eng", addeddate: "2026-12-22T00:00:00Z" },
    ];
    const r = parseArchive({ response: { docs } }, { ...fonte, kind: "arquivo", area: "doutrina" });
    expect(r).toEqual([{ title: docs[0].title, author: "M. Ellsworth Olsen", area: "historia", language: "en", year: 1925,
      url: "https://archive.org/download/historyoforiginp00olse/historyoforiginp00olse.pdf", license: "", edition: "" }]);
    expect(parseArchive(null, fonte)).toEqual([]);
  });
  it("pede só desde a última leitura", () => {
    expect(sourceUrl(fonte)).toBe("https://revistas.unasp.edu.br/kerygma/oai?verb=ListRecords&metadataPrefix=oai_dc&from=2026-12-20");
    expect(sourceUrl(fonte, "a/b=")).toContain("resumptionToken=a%2Fb%3D");
  });
  it("nomes, línguas e áreas", () => {
    expect(personName("CARMO, FELIPE")).toBe("Felipe Carmo");
    expect(languageOf("La misión de la iglesia en el mundo", "pt")).toBe("es");
    expect(languageOf("Kerygma", "pt")).toBe("pt");
    expect(areaOf("A música na adoração")).toBe("adoracao");
    expect(areaOf("Um tema sem palavras conhecidas", "biblia")).toBe("biblia");
  });
});

describe("as cópias", () => {
  it("só das casas da lista, por https", () => {
    expect(copyAllowed("https://www.aplib.org/files/x.pdf")).toBe(true);
    for (const u of ["http://www.aplib.org/x.pdf", "https://www.aplib.org.mau.example/x.pdf", "https://aplib.org@mau.example/x", "https://www.aplib.org:8443/x", "https://169.254.169.254/x", "nada"]) {
      expect(copyAllowed(u), u).toBe(false);
    }
  });
  it("um ficheiro que não é PDF não entra", () => {
    const pdf = new Uint8Array(2000); pdf.set([0x25, 0x50, 0x44, 0x46]);
    expect(isPdf(pdf)).toBe(true);
    expect(isPdf(new TextEncoder().encode("<html>".padEnd(2000, " ")))).toBe(false);
  });
});
