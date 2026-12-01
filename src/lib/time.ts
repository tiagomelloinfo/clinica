import { TZDate } from "@date-fns/tz";

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const pad = (n: number) => String(n).padStart(2, "0");

/** "HH:MM" -> minutos desde meia-noite */
export function parseHHMM(value: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) throw new Error(`Horário inválido: ${value}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) throw new Error(`Horário inválido: ${value}`);
  return h * 60 + min;
}

export function formatMinutes(total: number): string {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Duração legível: 125 -> "2h05" */
export function formatDuration(totalMinutes: number): string {
  const sign = totalMinutes < 0 ? "-" : "";
  const abs = Math.round(Math.abs(totalMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m}min`;
  return `${sign}${h}h${m ? pad(m) : ""}`;
}

/** "YYYY-MM-DD" -> {y, m, d} */
export function parseISODate(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) throw new Error(`Data inválida: ${value}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** Instante UTC correspondente a uma data/hora local no fuso da clínica */
export function localToInstant(isoDate: string, minuteOfDay: number, tz: string): Date {
  const { y, m, d } = parseISODate(isoDate);
  return new Date(new TZDate(y, m - 1, d, 0, minuteOfDay, tz).getTime());
}

/** Início (inclusive) e fim (exclusivo) do dia local em UTC */
export function dayRange(isoDate: string, tz: string) {
  return { start: localToInstant(isoDate, 0, tz), end: localToInstant(addDays(isoDate, 1), 0, tz) };
}

export function toLocal(date: Date, tz: string) {
  return new TZDate(date.getTime(), tz);
}

export function isoDateOf(date: Date, tz: string): string {
  const z = toLocal(date, tz);
  return `${z.getFullYear()}-${pad(z.getMonth() + 1)}-${pad(z.getDate())}`;
}

export function minuteOfDay(date: Date, tz: string): number {
  const z = toLocal(date, tz);
  return z.getHours() * 60 + z.getMinutes();
}

export function todayISO(tz: string): string {
  return isoDateOf(new Date(), tz);
}

/** Aritmética de datas puras (sem fuso) sobre "YYYY-MM-DD" */
export function addDays(isoDate: string, days: number): string {
  const { y, m, d } = parseISODate(isoDate);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function weekdayOf(isoDate: string): number {
  const { y, m, d } = parseISODate(isoDate);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function diffDays(fromISO: string, toISO: string): number {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

export function startOfWeekISO(isoDate: string): string {
  const wd = weekdayOf(isoDate);
  return addDays(isoDate, wd === 0 ? -6 : 1 - wd); // semana começa na segunda
}

export function monthRangeISO(month: string) {
  // month = "YYYY-MM"
  const [y, m] = month.split("-").map(Number);
  const first = `${y}-${pad(m)}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { first, last: addDays(next, -1), next };
}

export function currentMonth(tz: string) {
  return todayISO(tz).slice(0, 7);
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

export function formatDateBR(isoDate: string): string {
  const { y, m, d } = parseISODate(isoDate);
  return `${pad(d)}/${pad(m)}/${y}`;
}

export function formatDateTimeBR(date: Date, tz: string): string {
  return `${formatDateBR(isoDateOf(date, tz))} ${formatMinutes(minuteOfDay(date, tz))}`;
}

export const MONTHS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function formatMonthBR(month: string) {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} de ${y}`;
}

export type Interval = { start: number; end: number };

/** Une intervalos sobrepostos/contíguos */
export function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end);
    else out.push({ ...i });
  }
  return out;
}

export function totalLength(list: Interval[]): number {
  return list.reduce((s, i) => s + (i.end - i.start), 0);
}

/** Tamanho da interseção entre dois conjuntos de intervalos (já unidos) */
export function intersectionLength(a: Interval[], b: Interval[]): number {
  const A = mergeIntervals(a);
  const B = mergeIntervals(b);
  let i = 0;
  let j = 0;
  let total = 0;
  while (i < A.length && j < B.length) {
    const s = Math.max(A[i].start, B[j].start);
    const e = Math.min(A[i].end, B[j].end);
    if (e > s) total += e - s;
    if (A[i].end < B[j].end) i++;
    else j++;
  }
  return total;
}

/** Subtrai B de A */
export function subtractIntervals(a: Interval[], b: Interval[]): Interval[] {
  const B = mergeIntervals(b);
  const out: Interval[] = [];
  for (const iv of mergeIntervals(a)) {
    let cur = iv.start;
    for (const x of B) {
      if (x.end <= cur || x.start >= iv.end) continue;
      if (x.start > cur) out.push({ start: cur, end: x.start });
      cur = Math.max(cur, x.end);
    }
    if (cur < iv.end) out.push({ start: cur, end: iv.end });
  }
  return out;
}

/** "YYYY-MM-DDTHH:MM" (input datetime-local, horário da clínica) -> instante UTC */
export function parseLocalDateTime(value: string, tz: string): Date {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value.trim());
  if (!m) throw new Error(`Data/hora inválida: ${value}`);
  return localToInstant(m[1], parseHHMM(m[2]), tz);
}

/** Instante -> valor para <input type="datetime-local"> no fuso da clínica */
export function toDateTimeLocal(date: Date | null | undefined, tz: string): string {
  if (!date) return "";
  return `${isoDateOf(date, tz)}T${formatMinutes(minuteOfDay(date, tz))}`;
}

/** dd/mm/aaaa HH:mm:ss no fuso da clínica */
export function formatDateTimeFull(date: Date, tz: string): string {
  const z = toLocal(date, tz);
  return `${formatDateTimeBR(date, tz)}:${pad(z.getSeconds())}`;
}
