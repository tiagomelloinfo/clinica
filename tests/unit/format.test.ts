import { describe, expect, it } from "vitest";
import { money, parseDecimal } from "@/lib/format";
import { diff } from "@/lib/audit";

describe("valores em reais", () => {
  it("aceita formatos brasileiros e com ponto decimal", () => {
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("R$ 200,00")).toBe(200);
    expect(parseDecimal("12,5")).toBe(12.5);
    expect(parseDecimal("10.5")).toBe(10.5);
  });
  it("recusa vazio e texto", () => {
    expect(() => parseDecimal("", "valor")).toThrow("Informe o valor.");
    expect(() => parseDecimal("abc")).toThrow();
  });
  it("formata em BRL", () => {
    expect(money(1234.5).replace(/\s/g, " ")).toBe("R$ 1.234,50");
  });
});

type Row = Record<string, string | Date | null>;

describe("diff da auditoria", () => {
  const labels = { name: "Nome", phone: "Telefone", when: "Quando" };
  it("lista só os campos alterados, com antes e depois", () => {
    expect(diff<Row>({ name: "Ana", phone: "1" }, { name: "Ana", phone: "2" }, labels)).toEqual([
      { field: "phone", label: "Telefone", from: "1", to: "2" },
    ]);
  });
  it("trata vazio e nulo como iguais e normaliza datas", () => {
    expect(diff<Row>({ phone: null }, { phone: "" }, labels)).toEqual([]);
    const d = new Date("2026-12-02T12:00:00Z");
    expect(diff<Row>(null, { when: d }, labels)).toEqual([{ field: "when", label: "Quando", from: null, to: d.toISOString() }]);
  });
});
