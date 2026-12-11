import Link from "next/link";
import type { Role } from "@prisma/client";
import { Nav, type NavItem } from "@/components/nav";
import { requireUser, ROLE_LABEL } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";

const NAV: (NavItem & { roles?: Role[] })[] = [
  { href: "/dashboard", label: "Início" },
  { href: "/agenda", label: "Agenda" },
  { href: "/disponibilidade", label: "Disponibilidade", roles: ["ADMIN", "PROFESSIONAL"] },
  { href: "/bloqueios", label: "Bloqueios" },
  { href: "/confirmacoes", label: "Confirmações", roles: ["ADMIN", "RECEPTIONIST"] },
  { href: "/pacientes", label: "Clientes" },
  { href: "/estoque", label: "Estoque" },
  { href: "/financeiro", label: "Financeiro", roles: ["ADMIN"] },
  { href: "/relatorios", label: "Horas trabalhadas", roles: ["ADMIN", "PROFESSIONAL"] },
  { href: "/servicos", label: "Serviços", roles: ["ADMIN"] },
  { href: "/equipe", label: "Equipe", roles: ["ADMIN"] },
  { href: "/configuracoes", label: "Clínica", roles: ["ADMIN"] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const items = NAV.filter((i) => !i.roles || i.roles.includes(user.role)).map(({ href, label }) => ({ href, label }));

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-slate-200 bg-white p-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="mb-4 flex items-center justify-between lg:block">
          <div>
            <p className="text-xl font-bold text-teal-700">Clínica+</p>
            <p className="truncate text-xs text-slate-500">{user.clinicName}</p>
          </div>
        </div>
        <Nav items={items} />
        <div className="mt-4 border-t border-slate-200 pt-4 lg:mt-auto">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}{user.isProvider && user.role === "ADMIN" ? " · atende" : ""}</p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
            <Link href="/perfil" className="text-slate-600 hover:underline">Meu perfil</Link>
            <Link href="/clinicas" className="text-slate-600 hover:underline">Trocar clínica</Link>
            {user.isSuperAdmin && <Link href="/admin" className="text-teal-700 hover:underline">Administração do app</Link>}
            <form action={logoutAction}><button className="text-rose-600 hover:underline">Sair</button></form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 lg:p-8">{children}</main>
    </div>
  );
}
