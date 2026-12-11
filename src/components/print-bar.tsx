"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** Barra de ações da página de impressão (não sai no papel) */
export function PrintBar({ backHref, backLabel, extra }: { backHref: string; backLabel: string; extra?: ReactNode }) {
  return (
    <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
      <Link href={backHref} className="btn-secondary">← {backLabel}</Link>
      <div className="flex flex-wrap gap-2">
        {extra}
        <button type="button" onClick={() => window.print()} className="btn-primary">Imprimir / salvar PDF</button>
      </div>
    </div>
  );
}
