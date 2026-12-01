"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { MembershipStatus, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";

const ROLES: Role[] = ["ADMIN", "PROFESSIONAL", "RECEPTIONIST"];

function parseRole(v: string): Role {
  if (!ROLES.includes(v as Role)) throw new Error("Perfil inválido.");
  return v as Role;
}

/** Garante que a clínica continue com pelo menos um administrador ativo */
async function ensureAnotherAdmin(clinicId: string, exceptMembershipId: string) {
  const admins = await db.membership.count({
    where: { clinicId, role: "ADMIN", status: "ACTIVE", id: { not: exceptMembershipId } },
  });
  if (admins === 0) throw new Error("A clínica precisa ter pelo menos um administrador ativo.");
}

/**
 * Vincula alguém à clínica pelo e-mail.
 * - Conta já existente: cria um convite pendente; a pessoa precisa aceitar.
 * - Conta inexistente: cria a conta com senha inicial e o vínculo já ativo.
 */
export async function inviteMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const email = str(fd, "email", "E-mail").toLowerCase();
    const role = parseRole(str(fd, "role", "Perfil"));
    const existing = await db.user.findUnique({
      where: { email },
      include: { memberships: { where: { clinicId: me.clinicId } } },
    });

    if (existing) {
      const m = existing.memberships[0];
      if (m?.status === "ACTIVE") throw new Error("Esta pessoa já está vinculada à clínica.");
      if (m) {
        await db.membership.update({ where: { id: m.id }, data: { role, status: "PENDING", invitedById: me.id, acceptedAt: null } });
      } else {
        await db.membership.create({ data: { userId: existing.id, clinicId: me.clinicId, role, status: "PENDING", invitedById: me.id } });
      }
      revalidatePath("/equipe");
      return `${existing.name} já tem conta. O convite ficará pendente até ser aceito em “Minhas clínicas”.`;
    }

    const password = str(fd, "password", "Senha inicial");
    if (password.length < 8) throw new Error("A senha inicial deve ter pelo menos 8 caracteres.");
    await db.user.create({
      data: {
        name: str(fd, "name", "Nome"),
        email,
        passwordHash: await bcrypt.hash(password, 10),
        isProfessional: role === "PROFESSIONAL",
        specialty: optStr(fd, "specialty"),
        registry: optStr(fd, "registry"),
        phone: optStr(fd, "phone"),
        memberships: { create: { clinicId: me.clinicId, role, status: "ACTIVE", invitedById: me.id, acceptedAt: new Date() } },
      },
    });
    revalidatePath("/equipe");
    return "Conta criada e vinculada à clínica.";
  });
}

/** Altera o vínculo (perfil de acesso, se atende, ativo/desvinculado). Dados pessoais pertencem à conta. */
export async function updateMembershipAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const m = await db.membership.findFirst({ where: { id: str(fd, "membershipId"), clinicId: me.clinicId } });
    if (!m) throw new Error("Vínculo não encontrado.");
    if (m.status === "PENDING") throw new Error("Convite pendente: aguarde o aceite ou cancele o convite.");

    const role = parseRole(str(fd, "role", "Perfil"));
    const status: MembershipStatus = fd.get("active") === "on" ? "ACTIVE" : "INACTIVE";
    if (m.role === "ADMIN" && m.status === "ACTIVE" && (role !== "ADMIN" || status !== "ACTIVE")) {
      await ensureAnotherAdmin(me.clinicId, m.id);
    }
    await db.membership.update({
      where: { id: m.id },
      data: { role, status, attends: role === "ADMIN" && fd.get("attends") === "on" },
    });
    revalidatePath("/equipe");
    return status === "INACTIVE" ? "Vínculo encerrado. A pessoa perdeu o acesso aos dados desta clínica." : "Vínculo atualizado.";
  });
}

export async function cancelInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const m = await db.membership.findFirst({ where: { id: str(fd, "membershipId"), clinicId: me.clinicId, status: "PENDING" } });
    if (!m) throw new Error("Convite não encontrado.");
    await db.membership.delete({ where: { id: m.id } });
    revalidatePath("/equipe");
    return "Convite cancelado.";
  });
}
