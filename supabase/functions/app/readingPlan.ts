// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O calendário dos planos de leitura: um ficheiro iCalendar que o Google Calendar, o iPhone e o Outlook subscrevem por um
 * endereço só da conta. Como a conta do que falta se refaz todos os dias, o calendário mostra sempre a parte certa.
 * A mesma regra está em private.reading_plan_part (base de dados) e em app/web/src/lib/planoDeLeitura.js.
 */
export type Plan = {
  id: string; title: string; kind: string; unit: string; total: number; progress: number; weekdays: number[];
  start_date: string; end_date: string; remind_at: string | null;
};

const paraData = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const addDays = (iso: string, n: number) => { const d = paraData(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekday = (iso: string) => paraData(iso).getUTCDay();
export const todayInLuanda = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Luanda", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export type Part = { day: string; from?: number; to?: number; minutes?: number };

/** O que falta ler, dia a dia, de `today` ao fim do plano. */
export function schedule(plan: Plan, today: string, max = 400): Part[] {
  const out: Part[] = [];
  let progress = plan.progress;
  let day = today > plan.start_date ? today : plan.start_date;
  const end = plan.end_date > day ? plan.end_date : day;
  let left = 0;
  for (let d = day; d <= end; d = addDays(d, 1)) if (plan.weekdays.includes(weekday(d))) left += 1;
  for (; day <= end && out.length < max; day = addDays(day, 1)) {
    if (!plan.weekdays.includes(weekday(day))) continue;
    if (plan.unit === "minutos") {
      if (day <= plan.end_date) out.push({ day, minutes: plan.total });
      continue;
    }
    const falta = plan.total - progress;
    if (falta <= 0) break;
    const n = Math.ceil(falta / Math.max(left, 1));
    out.push({ day, from: progress + 1, to: progress + n });
    progress += n;
    left -= 1;
  }
  return out;
}

const texto = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** Uma linha de iCalendar tem no máximo 75 octetos; o resto continua na seguinte, com um espaço. */
export function fold(linha: string): string {
  const enc = new TextEncoder();
  let out = "";
  let n = 0;
  for (const c of linha) {
    const b = enc.encode(c).length;
    if (n + b > 74) { out += "\r\n "; n = 1; }
    out += c;
    n += b;
  }
  return out;
}
const junto = (iso: string) => iso.replace(/-/g, "");

export function calendar(plans: Plan[], opts: { site: string; now?: Date }): string {
  const now = opts.now ?? new Date();
  const hoje = todayInLuanda(now);
  const carimbo = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const l = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Livraria Adventista//Planos de leitura//PT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Leitura · Livraria Adventista", "X-WR-TIMEZONE:Africa/Luanda", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    // Luanda está sempre uma hora à frente de UTC, sem hora de verão.
    "BEGIN:VTIMEZONE", "TZID:Africa/Luanda", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0100", "TZNAME:WAT", "END:STANDARD", "END:VTIMEZONE",
  ];
  for (const p of plans) {
    for (const x of schedule(p, hoje)) {
      const parte = x.minutes ? `${x.minutes} minutos` : x.from === x.to ? `página ${x.from}` : `páginas ${x.from} a ${x.to}`;
      l.push("BEGIN:VEVENT", `UID:${p.id}-${junto(x.day)}@livrariaadventista`, `DTSTAMP:${carimbo}`);
      if (p.remind_at) {
        const h = p.remind_at.slice(0, 5).replace(":", "");
        const fim = Math.min(Number(h.slice(0, 2)) * 60 + Number(h.slice(2)) + 30, 23 * 60 + 59);
        const f = `${String(Math.floor(fim / 60)).padStart(2, "0")}${String(fim % 60).padStart(2, "0")}`;
        l.push(`DTSTART;TZID=Africa/Luanda:${junto(x.day)}T${h}00`, `DTEND;TZID=Africa/Luanda:${junto(x.day)}T${f}00`);
        l.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Hora de ler", "TRIGGER:PT0M", "END:VALARM");
      } else {
        l.push(`DTSTART;VALUE=DATE:${junto(x.day)}`, `DTEND;VALUE=DATE:${junto(addDays(x.day, 1))}`, "TRANSP:TRANSPARENT");
      }
      l.push(`SUMMARY:${texto(`Ler: ${p.title} (${parte})`)}`, `DESCRIPTION:${texto(`Abra o seu plano: ${opts.site}/leitura`)}`, `URL:${opts.site}/leitura`, "END:VEVENT");
    }
  }
  l.push("END:VCALENDAR");
  return `${l.map(fold).join("\r\n")}\r\n`;
}
