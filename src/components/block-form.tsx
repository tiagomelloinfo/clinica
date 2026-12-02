"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "./action-form";
import { createBlockAction } from "@/app/actions/blocks";

const KINDS: [string, string][] = [
  ["VACATION", "Férias"],
  ["DAY_OFF", "Folga"],
  ["HOLIDAY", "Feriado / clínica fechada"],
  ["OTHER", "Outro"],
];

export function BlockForm({
  professionals,
  canChooseClinic,
  defaultProfessionalId,
  today,
}: {
  professionals: { id: string; name: string }[];
  canChooseClinic: boolean;
  defaultProfessionalId: string;
  today: string;
}) {
  const [allDay, setAllDay] = useState(true);
  const [from, setFrom] = useState(today);
  return (
    <ActionForm action={createBlockAction} resetOnSuccess className="space-y-3">
      <label className="block">
        <span className="label">Agenda</span>
        <select id="block-target" name="professionalId" defaultValue={defaultProfessionalId} className="input">
          {canChooseClinic && <option value="">Clínica inteira (todos os profissionais)</option>}
          {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">Tipo</span>
        <select id="block-kind" name="kind" className="input">
          {KINDS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">De</span>
          <input id="block-from" type="date" name="from" value={from} onChange={(e) => setFrom(e.target.value)} required className="input" />
        </label>
        <label className="block">
          <span className="label">Até</span>
          <input id="block-to" type="date" name="to" min={from} defaultValue={from} className="input" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input id="block-allday" type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> Dia inteiro
      </label>
      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="label">Das</span><input id="block-start" type="time" name="startTime" required className="input" /></label>
          <label className="block"><span className="label">Até as</span><input id="block-end" type="time" name="endTime" required className="input" /></label>
        </div>
      )}
      {!allDay && <p className="text-xs text-slate-500">O horário vale do “Das” no primeiro dia até o “Até as” no último dia.</p>}
      <label className="block">
        <span className="label">Motivo (opcional)</span>
        <input id="block-reason" name="reason" className="input" placeholder="Ex.: congresso, Natal, manutenção" />
      </label>
      <SubmitButton>Criar bloqueio</SubmitButton>
    </ActionForm>
  );
}
