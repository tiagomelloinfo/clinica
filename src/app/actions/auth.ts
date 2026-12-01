"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, deleteSession } from "@/lib/session";
import { run, str, optStr, type ActionState } from "@/lib/forms";

export async function signupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const result = await run(async () => {
    const clinicName = str(fd, "clinicName", "Nome da clínica");
    const name = str(fd, "name", "Seu nome");
    const email = str(fd, "email", "E-mail").toLowerCase();
    const password = str(fd, "password", "Senha");
    if (password.length < 8) throw new Error("A senha deve ter pelo menos 8 caracteres.");
    if (await db.user.findUnique({ where: { email } })) throw new Error("Este e-mail já está cadastrado.");

    const passwordHash = await bcrypt.hash(password, 10);
    // Toda clínica nasce com um administrador
    const clinic = await db.clinic.create({
      data: {
        name: clinicName,
        document: optStr(fd, "document"),
        users: { create: { name, email, passwordHash, role: "ADMIN" } },
      },
      include: { users: true },
    });
    const admin = clinic.users[0];
    await createSession({ userId: admin.id, clinicId: clinic.id, role: admin.role });
  });
  if (result?.error) return result;
  redirect("/dashboard");
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const result = await run(async () => {
    const email = str(fd, "email", "E-mail").toLowerCase();
    const password = str(fd, "password", "Senha");
    const user = await db.user.findUnique({ where: { email } });
    const ok = user && user.active && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw new Error("E-mail ou senha inválidos.");
    await createSession({ userId: user.id, clinicId: user.clinicId, role: user.role });
  });
  if (result?.error) return result;
  redirect("/dashboard");
}

export async function logoutAction() {
  await deleteSession();
  redirect("/login");
}
