"use client";

import { useEffect, useState, useTransition } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { createAppointmentAction, freeSlotsAction } from "@/app/actions/appointments";

type Opt = { id: string; name: string };
type ServiceOpt = Opt & { durationMin: number; price: number };

const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function AppointmentForm(props: {
  professionals: Opt[];
  patients: Opt[];
  services: ServiceOpt[];
  defaults: { professionalId?: string; date: string; time?: number; patientId?: string };
}) {
  const [professionalId, setProfessionalId] = useState(props.defaults.professionalId ?? props.professionals[0]?.id ?? "");
  const [date, setDate] = useState(props.defaults.date);
  const [serviceId, setServiceId] = useState("");
  const [duration, setDuration] = useState(30);
  const [price, setPrice] = useState("");
  const [slots, setSlots] = useState<number[] | null>(null);
  const [time, setTime] = useState(props.defaults.time !== undefined ? fmt(props.defaults.time) : "");
  const [manual, setManual] = useState(false);
  const [loading, startTransition] = useTransition();

  useEffect(() => {
    if (!professionalId || !date || !duration) return;
    startTransition(async () => {
      const result = await freeSlotsAction(professionalId, date, duration);
      setSlots(result);
    });
  }, [professionalId, date, duration]);

  function onService(id: string) {
    setServiceId(id);
    const s = props.services.find((x) => x.id === id);
    if (s) {
      setDuration(s.durationMin);
      setPrice(s.price.toFixed(2).replace(".", ","));
    }
  }

  const selectedInSlots = slots?.some((s) => fmt(s) === time);

  return (
    <ActionForm action={createAppointmentAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="label">Profissional</span>
          <select name="professionalId" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)} className="input" required>
            {props.professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Cliente</span>
          <select name="patientId" defaultValue={props.defaults.patientId ?? ""} className="input" required>
            <option value="" disabled>Selecione...</option>
            {props.patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Serviço</span>
          <select name="serviceId" value={serviceId} onChange={(e) => onService(e.target.value)} className="input">
            <option value="">— Sem serviço específico —</option>
            {props.services.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.durationMin} min)</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="label">Duração (min)</span>
            <input name="durationMin" type="number" min={5} max={600} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="input" required />
          </label>
          <label className="block">
            <span className="label">Valor (R$)</span>
            <input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" className="input" />
          </label>
        </div>
        <label className="block">
          <span className="label">Data</span>
          <input name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" required />
        </label>
        <label className="block">
          <span className="label">Horário</span>
          <input name="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} readOnly={!manual} className="input" required />
        </label>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label mb-0">Horários livres do profissional</span>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
            Encaixe (digitar horário fora da disponibilidade)
          </label>
        </div>
        {loading || slots === null ? (
          <p className="text-sm text-slate-500">Carregando horários...</p>
        ) : slots.length === 0 ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Nenhum horário livre nesta data para a duração escolhida. Escolha outra data ou use “Encaixe”.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {slots.map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setTime(fmt(s))}
                className={`rounded-md border px-2.5 py-1 text-sm ${fmt(s) === time ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 bg-white hover:border-teal-500"}`}
              >
                {fmt(s)}
              </button>
            ))}
          </div>
        )}
        {time && slots && !selectedInSlots && !loading && (
          <p className="mt-2 text-xs text-amber-700">O horário {time} está fora dos horários livres (será um encaixe).</p>
        )}
      </div>

      <label className="block">
        <span className="label">Observações</span>
        <textarea name="notes" rows={2} className="input" />
      </label>
      <SubmitButton>Agendar</SubmitButton>
    </ActionForm>
  );
}
