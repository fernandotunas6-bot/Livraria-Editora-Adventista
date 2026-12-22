// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { expect, it } from "vitest";
import { calendar, fold, type Plan, schedule, todayInLuanda } from "./readingPlan.ts";

const plano: Plan = { id: "p1", title: "Caminho a Cristo; edição, nova", kind: "livro", unit: "paginas", total: 88, progress: 0, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: "2026-12-22", end_date: "2026-12-31", remind_at: "06:30:00" };

it("reparte o livro pelos dias que faltam e acaba na última página", () => {
  const s = schedule(plano, "2026-12-22");
  expect(s).toHaveLength(10);
  expect(s[0]).toEqual({ day: "2026-12-22", from: 1, to: 9 });
  expect(s.at(-1)?.to).toBe(88);
});
it("quem se atrasa recebe a conta refeita, sem perder o plano", () => {
  const s = schedule({ ...plano, progress: 9 }, "2026-12-27");
  expect(s).toHaveLength(5);
  expect(s[0]).toEqual({ day: "2026-12-27", from: 10, to: 25 });
  expect(s.at(-1)?.to).toBe(88);
});
it("depois da data, o que falta fica para hoje", () => {
  expect(schedule({ ...plano, progress: 80 }, "2027-01-04")).toEqual([{ day: "2027-01-04", from: 81, to: 88 }]);
});
it("só nos dias escolhidos; por minutos até à data", () => {
  expect(schedule({ ...plano, weekdays: [6] }, "2026-12-22").map((x) => x.day)).toEqual(["2026-12-26"]);
  expect(schedule({ ...plano, unit: "minutos", total: 20 }, "2026-12-30").map((x) => x.minutes)).toEqual([20, 20]);
});
it("o ficheiro do calendário tem hora de Luanda, aviso e texto protegido", () => {
  const ics = calendar([plano], { site: "https://exemplo.ao", now: new Date("2026-12-22T08:00:00Z") });
  expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(10);
  expect(ics).toContain("DTSTART;TZID=Africa/Luanda:20261222T063000");
  expect(ics).toContain("DTEND;TZID=Africa/Luanda:20261222T070000");
  expect(ics.replace(/\r\n /g, "")).toContain("SUMMARY:Ler: Caminho a Cristo\\; edição\\, nova (páginas 1 a 9)");
  expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
});
it("sem hora marcada é o dia inteiro", () => {
  expect(calendar([{ ...plano, remind_at: null }], { site: "https://exemplo.ao", now: new Date("2026-12-22T08:00:00Z") })).toContain("DTSTART;VALUE=DATE:20261222\r\nDTEND;VALUE=DATE:20261223");
});
it("o dia é o de Luanda", () => {
  expect(todayInLuanda(new Date("2026-12-22T23:30:00Z"))).toBe("2026-12-23");
  expect(fold("a".repeat(80))).toBe(`${"a".repeat(74)}\r\n ${"a".repeat(6)}`);
});
