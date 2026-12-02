import { describe, expect, it } from "vitest";
import {
  addDays,
  dayRange,
  formatDuration,
  intersectionLength,
  isoDateOf,
  localToInstant,
  mergeIntervals,
  minuteOfDay,
  parseHHMM,
  parseLocalDateTime,
  shiftMonth,
  startOfWeekISO,
  subtractIntervals,
  weekdayOf,
} from "@/lib/time";

const TZ = "America/Sao_Paulo";

describe("horários", () => {
  it("converte HH:MM em minutos e recusa valores inválidos", () => {
    expect(parseHHMM("08:30")).toBe(510);
    expect(parseHHMM("24:00")).toBe(1440);
    expect(() => parseHHMM("24:30")).toThrow();
    expect(() => parseHHMM("8h")).toThrow();
  });

  it("formata durações", () => {
    expect(formatDuration(45)).toBe("45min");
    expect(formatDuration(125)).toBe("2h05");
    expect(formatDuration(120)).toBe("2h");
  });
});

describe("fuso da clínica (São Paulo, UTC-3)", () => {
  it("converte data/hora local em instante UTC", () => {
    expect(localToInstant("2026-12-02", 9 * 60, TZ).toISOString()).toBe("2026-12-02T12:00:00.000Z");
    expect(parseLocalDateTime("2026-12-02T21:30", TZ).toISOString()).toBe("2026-12-03T00:30:00.000Z");
  });

  it("calcula o dia local de um instante perto da meia-noite UTC", () => {
    const d = new Date("2026-12-03T01:00:00Z"); // 22:00 do dia 02 em SP
    expect(isoDateOf(d, TZ)).toBe("2026-12-02");
    expect(minuteOfDay(d, TZ)).toBe(22 * 60);
  });

  it("dá o intervalo UTC de um dia local", () => {
    const { start, end } = dayRange("2026-12-02", TZ);
    expect(start.toISOString()).toBe("2026-12-02T03:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-03T03:00:00.000Z");
  });
});

describe("aritmética de datas", () => {
  it("soma dias atravessando mês e ano", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("identifica dia da semana e início da semana (segunda)", () => {
    expect(weekdayOf("2026-12-02")).toBe(3); // quarta
    expect(startOfWeekISO("2026-12-06")).toBe("2026-11-30"); // domingo -> segunda anterior
  });
  it("desloca meses", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("intervalos", () => {
  const iv = (start: number, end: number) => ({ start, end });

  it("une intervalos sobrepostos e contíguos", () => {
    expect(mergeIntervals([iv(600, 700), iv(480, 600), iv(800, 900), iv(850, 950)])).toEqual([iv(480, 700), iv(800, 950)]);
  });

  it("subtrai ocupações da disponibilidade", () => {
    expect(subtractIntervals([iv(480, 720)], [iv(540, 570), iv(700, 800)])).toEqual([iv(480, 540), iv(570, 700)]);
    expect(subtractIntervals([iv(480, 720)], [iv(400, 800)])).toEqual([]);
  });

  it("mede a interseção", () => {
    expect(intersectionLength([iv(480, 720), iv(840, 1080)], [iv(700, 900)])).toBe(20 + 60);
  });
});
