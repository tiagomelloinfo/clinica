import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const account = await requireAccount();
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/clinicas" className="text-xl font-bold text-teal-700">Clínica+</Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/clinicas" className="text-slate-600 hover:text-slate-900">Minhas clínicas</Link>
            <Link href="/perfil" className="text-slate-600 hover:text-slate-900">Meu perfil</Link>
            {account.isSuperAdmin && <Link href="/admin" className="font-medium text-teal-700 hover:underline">Administração do app</Link>}
            <span className="text-slate-400">{account.name}</span>
            <form action={logoutAction}><button className="text-rose-600 hover:underline">Sair</button></form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4 lg:p-8">{children}</main>
    </div>
  );
}
