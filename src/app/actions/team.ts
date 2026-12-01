"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { assertUser } from "@/lib/auth";
import { run, str, optStr, type ActionState } from "@/lib/forms";

const ROLES: Role[] = ["ADMIN", "PROFESSIONAL", "RECEPTIONIST"];

function parseRole(v: string): Role {
  if (!ROLES.includes(v as Role)) throw new Error("Perfil inválido.");
  return v as Role;
}

/** Garante que a clínica continue com pelo menos um administrador ativo */
async function ensureAnotherAdmin(clinicId: string, exceptUserId: string) {
  const admins = await db.user.count({
    where: { clinicId, role: "ADMIN", active: true, id: { not: exceptUserId } },
  });
  if (admins === 0) throw new Error("A clínica precisa ter pelo menos um administrador ativo.");
}

export async function createMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const password = str(fd, "password", "Senha inicial");
    if (password.length < 8) throw new Error("A senha deve ter pelo menos 8 caracteres.");
    const email = str(fd, "email", "E-mail").toLowerCase();
    if (await db.user.findUnique({ where: { email } })) throw new Error("Este e-mail já está cadastrado.");
    await db.user.create({
      data: {
        clinicId: me.clinicId,
        name: str(fd, "name", "Nome"),
        email,
        role: parseRole(str(fd, "role", "Perfil")),
        specialty: optStr(fd, "specialty"),
        registry: optStr(fd, "registry"),
        phone: optStr(fd, "phone"),
        passwordHash: await bcrypt.hash(password, 10),
      },
    });
    revalidatePath("/equipe");
    return "Funcionário cadastrado.";
  });
}

export async function updateMemberAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser(["ADMIN"]);
    const id = str(fd, "id");
    const member = await db.user.findFirst({ where: { id, clinicId: me.clinicId } });
    if (!member) throw new Error("Funcionário não encontrado.");

    const role = parseRole(str(fd, "role", "Perfil"));
    const active = fd.get("active") === "on";
    if (member.role === "ADMIN" && (role !== "ADMIN" || !active)) {
      await ensureAnotherAdmin(me.clinicId, member.id);
    }

    const password = optStr(fd, "password");
    if (password && password.length < 8) throw new Error("A nova senha deve ter pelo menos 8 caracteres.");

    await db.user.update({
      where: { id },
      data: {
        name: str(fd, "name", "Nome"),
        email: str(fd, "email", "E-mail").toLowerCase(),
        role,
        active,
        specialty: optStr(fd, "specialty"),
        registry: optStr(fd, "registry"),
        phone: optStr(fd, "phone"),
        ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}),
      },
    });
    revalidatePath("/equipe");
    return "Dados atualizados.";
  });
}

export async function changeOwnPasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return run(async () => {
    const me = await assertUser();
    const user = await db.user.findUniqueOrThrow({ where: { id: me.id } });
    if (!(await bcrypt.compare(str(fd, "current", "Senha atual"), user.passwordHash))) {
      throw new Error("Senha atual incorreta.");
    }
    const next = str(fd, "password", "Nova senha");
    if (next.length < 8) throw new Error("A nova senha deve ter pelo menos 8 caracteres.");
    await db.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
    return "Senha alterada.";
  });
}
