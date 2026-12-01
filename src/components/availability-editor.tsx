"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { saveAvailabilityAction } from "@/app/actions/availability";

const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

type Slot = { start: string; end: string };

export function AvailabilityEditor({
  professionalId,
  initial,
}: {
  professionalId: string;
  initial: { weekday: number; startMinute: number; endMinute: number }[];
}) {
  const [days, setDays] = useState<Slot[][]>(() =>
    Array.from({ length: 7 }, (_, wd) =>
      initial
        .filter((a) => a.weekday === wd)
        .sort((a, b) => a.startMinute - b.startMinute)
        .map((a) => ({ start: fmt(a.startMinute), end: fmt(a.endMinute) })),
    ),
  );

  const update = (wd: number, fn: (s: Slot[]) => Slot[]) => setDays((d) => d.map((s, i) => (i === wd ? fn(s) : s)));

  function copyToWeekdays(wd: number) {
    setDays((d) => d.map((s, i) => (i >= 1 && i <= 5 ? d[wd].map((x) => ({ ...x })) : s)));
  }

  const total = days.flat().reduce((sum, s) => {
    const [sh, sm] = s.start.split(":").map(Number);
    const [eh, em] = s.end.split(":").map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    return sum + (diff > 0 ? diff : 0);
  }, 0);

  return (
    <ActionForm action={saveAvailabilityAction} className="space-y-3">
      <input type="hidden" name="professionalId" value={professionalId} />
      {ORDER.map((wd) => (
        <div key={wd} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-start">
          <div className="w-28 shrink-0 pt-2 text-sm font-medium">{DAYS[wd]}</div>
          <div className="flex-1 space-y-2">
            {days[wd].length === 0 && <p className="pt-2 text-sm text-slate-400">Indisponível</p>}
            {days[wd].map((slot, n) => (
              <div key={n} className="flex items-center gap-2">
                <input type="time" name={`slot-${wd}-${n}-start`} value={slot.start} required className="input w-32"
                  onChange={(e) => update(wd, (s) => s.map((x, i) => (i === n ? { ...x, start: e.target.value } : x)))} />
                <span className="text-slate-400">até</span>
                <input type="time" name={`slot-${wd}-${n}-end`} value={slot.end} required className="input w-32"
                  onChange={(e) => update(wd, (s) => s.map((x, i) => (i === n ? { ...x, end: e.target.value } : x)))} />
                <button type="button" className="text-sm text-rose-600 hover:underline" onClick={() => update(wd, (s) => s.filter((_, i) => i !== n))}>
                  remover
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-3 text-sm">
            {days[wd].length < 6 && (
              <button type="button" className="link" onClick={() => update(wd, (s) => [...s, s.length ? { start: "14:00", end: "18:00" } : { start: "08:00", end: "12:00" }])}>
                + faixa
              </button>
            )}
            {days[wd].length > 0 && (
              <button type="button" className="text-slate-500 hover:underline" onClick={() => copyToWeekdays(wd)}>
                copiar p/ seg–sex
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Total semanal: <strong>{Math.floor(total / 60)}h{total % 60 ? String(total % 60).padStart(2, "0") : ""}</strong>
        </p>
        <SubmitButton>Salvar disponibilidade</SubmitButton>
      </div>
    </ActionForm>
  );
}
