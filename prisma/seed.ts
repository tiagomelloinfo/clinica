/* Dados de demonstração: npm run db:seed */
import { PrismaClient, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { TZDate } from "@date-fns/tz";

const db = new PrismaClient();
const TZ = "America/Sao_Paulo";

function at(daysFromToday: number, hour: number, minute = 0) {
  const now = new TZDate(Date.now(), TZ);
  return new Date(new TZDate(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday, hour, minute, TZ).getTime());
}

/** n-ésimo dia (passado se n<0, futuro se n>0) cujo dia da semana está em `days` */
function nthDay(n: number, days: number[]) {
  const now = new TZDate(Date.now(), TZ);
  let offset = 0;
  let count = 0;
  const dir = n < 0 ? -1 : 1;
  if (n === 0) return 0;
  while (count < Math.abs(n)) {
    offset += dir;
    const wd = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offset)).getUTCDay();
    if (days.includes(wd)) count++;
  }
  return offset;
}
const WEEK = [1, 2, 3, 4, 5];
const MWF = [1, 3, 5];

async function main() {
  const existing = await db.user.findUnique({ where: { email: "admin@demo.com" } });
  if (existing) {
    console.log("Seed já aplicado (admin@demo.com existe).");
    return;
  }
  const passwordHash = await bcrypt.hash("demo1234", 10);
  const clinic = await db.clinic.create({ data: { name: "Clínica Demo Saúde", document: "00.000.000/0001-00", timezone: TZ } });
  const c = clinic.id;

  const mk = (name: string, email: string, extra: Partial<Prisma.UserCreateInput> = {}) =>
    db.user.create({ data: { name, email, passwordHash, ...extra } });
  const admin = await mk("Ana Administradora", "admin@demo.com");
  const recep = await mk("Rita Recepção", "recepcao@demo.com");
  const drCarlos = await mk("Dr. Carlos Lima", "carlos@demo.com", { isProfessional: true, specialty: "Clínico geral", registry: "CRM 12345" });
  const draBia = await mk("Dra. Beatriz Souza", "beatriz@demo.com", { isProfessional: true, specialty: "Fisioterapia", registry: "CREFITO 6789", bio: "Fisioterapeuta ortopédica." });
  // Profissional com perfil próprio, ainda sem vínculo com clínica
  // Administrador master do app: precisa estar em SUPERADMIN_EMAILS
  await mk("Administrador do App", "master@demo.com");
  await mk("Dr. Paulo Nunes", "paulo@demo.com", { isProfessional: true, specialty: "Nutrição", registry: "CRN 1111" });

  const link = (userId: string, clinicId: string, role: "ADMIN" | "PROFESSIONAL" | "RECEPTIONIST") =>
    db.membership.create({ data: { userId, clinicId, role, acceptedAt: new Date() } });
  await link(admin.id, c, "ADMIN");
  await link(recep.id, c, "RECEPTIONIST");
  await link(drCarlos.id, c, "PROFESSIONAL");
  await link(draBia.id, c, "PROFESSIONAL");

  // Segunda clínica: Beatriz também atende lá; pacientes de uma clínica não aparecem na outra
  const clinicB = await db.clinic.create({ data: { name: "Clínica Bem-Estar (B)", timezone: TZ } });
  const adminB = await mk("Bruno Admin B", "adminb@demo.com");
  await link(adminB.id, clinicB.id, "ADMIN");
  await link(draBia.id, clinicB.id, "PROFESSIONAL");
  for (const wd of [2, 4]) {
    await db.availability.create({ data: { clinicId: clinicB.id, professionalId: draBia.id, weekday: wd, startMinute: 9 * 60, endMinute: 17 * 60 } });
  }
  await db.patient.create({ data: { clinicId: clinicB.id, name: "Paciente Exclusivo da Clínica B", phone: "(11) 90000-0000" } });

  // Disponibilidade: Carlos seg–sex 08–12 e 14–18; Beatriz seg/qua/sex 09–17
  const avail: Prisma.AvailabilityCreateManyInput[] = [];
  for (let wd = 1; wd <= 5; wd++) {
    avail.push({ clinicId: c, professionalId: drCarlos.id, weekday: wd, startMinute: 8 * 60, endMinute: 12 * 60 });
    avail.push({ clinicId: c, professionalId: drCarlos.id, weekday: wd, startMinute: 14 * 60, endMinute: 18 * 60 });
  }
  for (const wd of [1, 3, 5]) avail.push({ clinicId: c, professionalId: draBia.id, weekday: wd, startMinute: 9 * 60, endMinute: 17 * 60 });
  await db.availability.createMany({ data: avail });

  // Bloqueios: Natal com a clínica fechada e uma folga do Dr. Carlos no 3º dia útil à frente
  const year = new TZDate(Date.now(), TZ).getFullYear();
  await db.scheduleBlock.create({
    data: {
      clinicId: c, kind: "HOLIDAY", reason: "Natal", createdById: admin.id,
      startsAt: new Date(new TZDate(year, 11, 25, 0, 0, TZ).getTime()), endsAt: new Date(new TZDate(year, 11, 26, 0, 0, TZ).getTime()),
    },
  });
  await db.scheduleBlock.create({
    data: { clinicId: c, professionalId: drCarlos.id, kind: "DAY_OFF", reason: "Congresso", createdById: drCarlos.id, startsAt: at(nthDay(3, WEEK), 0), endsAt: at(nthDay(3, WEEK) + 1, 0) },
  });

  const consulta = await db.service.create({ data: { clinicId: c, name: "Consulta", durationMin: 30, price: 200 } });
  const retorno = await db.service.create({ data: { clinicId: c, name: "Retorno", durationMin: 30, price: 0 } });
  const fisio = await db.service.create({ data: { clinicId: c, name: "Sessão de fisioterapia", durationMin: 60, price: 150 } });

  const names = ["João Pereira", "Maria Oliveira", "Pedro Santos", "Juliana Costa", "Lucas Almeida", "Fernanda Rocha", "Rafael Martins", "Camila Ribeiro"];
  const patients = [];
  for (const [i, name] of names.entries()) {
    patients.push(await db.patient.create({ data: { clinicId: c, name, ...(i < 6 ? { consentAt: at(-30, 9), consentRecordedById: recep.id } : {}), phone: `(11) 9${String(8000_0000 + i * 1111).slice(0, 4)}-${String(1000 + i * 37)}` } }));
  }

  const alcool = await db.product.create({ data: { clinicId: c, name: "Álcool 70%", unit: "ml", quantity: 0, minQuantity: 500 } });
  const algodao = await db.product.create({ data: { clinicId: c, name: "Algodão", unit: "pct", quantity: 0, minQuantity: 3 } });
  const luvas = await db.product.create({ data: { clinicId: c, name: "Luvas descartáveis", unit: "par", quantity: 0, minQuantity: 50 } });

  async function purchase(productId: string, qty: number, total: number, label: string) {
    const m = await db.stockMovement.create({
      data: { clinicId: c, productId, type: "PURCHASE", quantity: qty, unitCost: total / qty, totalCost: total, userId: admin.id, occurredAt: at(-10, 10), note: "Fornecedor Demo" },
    });
    await db.product.update({ where: { id: productId }, data: { quantity: qty, avgCost: total / qty } });
    await db.transaction.create({
      data: { clinicId: c, type: "EXPENSE", category: "Compra de insumos", description: `Compra: ${label}`, amount: total, paymentMethod: "PIX", stockMovementId: m.id, userId: admin.id, occurredAt: at(-10, 10) },
    });
  }
  await purchase(alcool.id, 5000, 90, "5000 ml de Álcool 70%");
  await purchase(algodao.id, 10, 45, "10 pct de Algodão");
  await purchase(luvas.id, 200, 120, "200 pares de luvas");
  await db.transaction.create({ data: { clinicId: c, type: "EXPENSE", category: "Aluguel", description: "Aluguel da sala", amount: 2500, paymentMethod: "BANK_TRANSFER", userId: admin.id, occurredAt: at(-5, 9) } });

  // Agendamentos: passados (atendidos/faltas) e futuros
  const plan: [number, number, number, typeof drCarlos, typeof consulta, "COMPLETED" | "NO_SHOW" | "SCHEDULED" | "CONFIRMED"][] = [
    [nthDay(-3, WEEK), 8, 0, drCarlos, consulta, "COMPLETED"],
    [nthDay(-3, WEEK), 9, 0, drCarlos, consulta, "COMPLETED"],
    [nthDay(-3, WEEK), 14, 30, drCarlos, retorno, "NO_SHOW"],
    [nthDay(-2, MWF), 10, 0, draBia, fisio, "COMPLETED"],
    [nthDay(-2, MWF), 11, 0, draBia, fisio, "COMPLETED"],
    [nthDay(-1, MWF), 9, 0, draBia, fisio, "COMPLETED"],
    [nthDay(-2, WEEK), 10, 0, drCarlos, consulta, "COMPLETED"],
    [nthDay(-1, WEEK), 15, 0, drCarlos, consulta, "COMPLETED"],
    [nthDay(1, WEEK), 9, 0, drCarlos, consulta, "CONFIRMED"],
    [nthDay(1, WEEK), 16, 0, drCarlos, consulta, "SCHEDULED"],
    [nthDay(1, MWF), 10, 0, draBia, fisio, "SCHEDULED"],
    [nthDay(2, WEEK), 8, 30, drCarlos, retorno, "SCHEDULED"],
  ];
  for (const [i, [d, h, m, prof, svc, status]] of plan.entries()) {
    const startsAt = at(d, h, m);
    const endsAt = new Date(startsAt.getTime() + svc.durationMin * 60000);
    const min = (n: number) => n * 60000;
    const done = status === "COMPLETED";
    const patient = patients[i % patients.length];
    const appt = await db.appointment.create({
      data: {
        clinicId: c, professionalId: prof.id, patientId: patient.id, serviceId: svc.id,
        startsAt, endsAt, status, price: svc.price, createdById: recep.id,
        createdAt: new Date(startsAt.getTime() - min(60 * 24 * 5)),
        confirmedAt: done || status === "CONFIRMED" ? new Date(startsAt.getTime() - min(60 * 24)) : null,
        noShowAt: status === "NO_SHOW" ? new Date(startsAt.getTime() + min(20)) : null,
        startedAt: done ? new Date(startsAt.getTime() + min(3)) : null,
        endedAt: done ? new Date(endsAt.getTime() + min(2)) : null,
      },
    });
    await db.auditLog.create({
      data: {
        clinicId: c, entity: "APPOINTMENT", entityId: appt.id, action: "Agendou", patientId: patient.id, appointmentId: appt.id,
        userId: recep.id, userName: recep.name, userRole: "RECEPTIONIST", createdAt: appt.createdAt,
        changes: [{ field: "startsAt", label: "Início agendado", from: null, to: startsAt.toISOString() }],
      },
    });
    if (done) {
      const rec = await db.consultationRecord.create({
        data: {
          clinicId: c, appointmentId: appt.id, patientId: patient.id, createdById: prof.id, updatedById: prof.id,
          analysis: prof.id === draBia.id ? "Dor lombar mecânica, sem irradiação. Mobilidade reduzida em flexão." : "Paciente estável, PA 12x8, sem queixas agudas.",
          treatment: prof.id === draBia.id ? "Cinesioterapia e liberação miofascial." : "Manter conduta atual.",
          prescription: prof.id === draBia.id ? null : "Dipirona 500 mg, 1 comprimido de 6/6h se dor, por até 3 dias.",
          referral: prof.id === draBia.id ? "Retorno em 7 dias. Exercícios domiciliares orientados." : "Solicitado hemograma completo. Retorno em 30 dias.",
          createdAt: endsAt, updatedAt: endsAt,
        },
      });
      await db.auditLog.create({
        data: {
          clinicId: c, entity: "CONSULTATION_RECORD", entityId: rec.id, action: "Registrou a consulta", patientId: patient.id, appointmentId: appt.id,
          userId: prof.id, userName: prof.name, userRole: "PROFESSIONAL", createdAt: endsAt,
          changes: [{ field: "analysis", label: "Análise / avaliação", from: null, to: rec.analysis }],
        },
      });
    }
    if (status === "COMPLETED") {
      if (Number(svc.price) > 0) {
        await db.transaction.create({ data: { clinicId: c, type: "INCOME", category: "Consulta / procedimento", description: `${svc.name} — ${patients[i % patients.length].name}`, amount: svc.price, paymentMethod: "PIX", appointmentId: appt.id, userId: recep.id, occurredAt: startsAt } });
      }
      // consumo de insumos
      for (const [prod, q] of [[alcool, 20], [algodao, 0.2], [luvas, 1]] as const) {
        const p = await db.product.findUniqueOrThrow({ where: { id: prod.id } });
        await db.stockMovement.create({ data: { clinicId: c, productId: p.id, type: "USAGE", quantity: q, unitCost: p.avgCost, totalCost: p.avgCost.mul(q).toDecimalPlaces(2), appointmentId: appt.id, userId: prof.id, occurredAt: startsAt } });
        await db.product.update({ where: { id: p.id }, data: { quantity: p.quantity.sub(q) } });
      }
    }
  }
  const a = await db.anamnesis.create({
    data: {
      clinicId: c, patientId: patients[0].id, createdById: drCarlos.id, updatedById: drCarlos.id,
      chiefComplaint: "Cefaleia frequente há 2 meses.", medicalHistory: "Hipertensão arterial controlada.",
      allergies: "Penicilina.", medications: "Losartana 50 mg 1x/dia.", habits: "Não fumante. Caminhada 3x/semana.",
      familyHistory: "Pai com diabetes tipo 2.",
    },
  });
  await db.auditLog.create({
    data: {
      clinicId: c, entity: "ANAMNESIS", entityId: a.id, action: "Preencheu a ficha de anamnese", patientId: patients[0].id,
      userId: drCarlos.id, userName: drCarlos.name, userRole: "PROFESSIONAL",
      changes: [{ field: "chiefComplaint", label: "Queixa principal", from: null, to: a.chiefComplaint }, { field: "allergies", label: "Alergias", from: null, to: a.allergies }],
    },
  });
  console.log("Seed concluído. Logins (senha demo1234): admin@demo.com, recepcao@demo.com, carlos@demo.com, beatriz@demo.com (2 clínicas), adminb@demo.com (clínica B), paulo@demo.com (sem clínica), master@demo.com (administrador do app, se estiver em SUPERADMIN_EMAILS)");
}

main().finally(() => db.$disconnect());
