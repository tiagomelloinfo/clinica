import "./print.css";

/** Layout das páginas impressas: folha A4 centralizada na tela, sem menu */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-200 px-3 py-6 print:bg-white print:p-0">{children}</div>;
}
