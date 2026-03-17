"use client";

export default function PrintReportButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex items-center rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm text-slate-900 hover:bg-white dark:border-slate-700 dark:bg-slate-900/30 dark:text-white"
    >
      Print / Save PDF
    </button>
  );
}