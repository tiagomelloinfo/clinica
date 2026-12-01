export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-teal-50 via-white to-sky-50 p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="text-3xl font-bold text-teal-700">Clínica+</span>
          <p className="mt-1 text-sm text-slate-500">Gestão completa para clínicas de saúde</p>
        </div>
        {children}
      </div>
    </main>
  );
}
