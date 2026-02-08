import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";

export default async function ReportPage({ params }: { params: { id: string } }) {
  const scan = await prisma.scan.findUnique({ where: { id: params.id } });
  if (!scan) return notFound();

  const result = scan.result as any;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/30">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
              SEO Report
            </h1>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 break-all">
              {result.finalUrl}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Scanned {new Date(result.fetchedAt).toLocaleString()}
            </p>
          </div>

          <div className="text-right">
            <div className="text-4xl font-semibold text-slate-900 dark:text-white">
              {result.score.total}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">/ 100</div>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {Object.entries(result.score.byCategory || {}).map(([k, v]: any) => (
            <div
              key={k}
              className="rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-900/20"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-white">
                  {k}
                </span>
                <span className="text-sm text-slate-700 dark:text-slate-300">
                  {v}
                </span>
              </div>
            </div>
          ))}
        </div>

        {result.topIssues?.length > 0 && (
          <div className="mt-8">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top issues to fix
            </h2>
            <ul className="mt-3 space-y-2">
              {result.topIssues.map((i: any) => (
                <li
                  key={i.id}
                  className="rounded-xl border border-slate-200 bg-white/70 p-3 text-sm dark:border-slate-800 dark:bg-slate-900/20"
                >
                  <div className="font-medium text-slate-900 dark:text-white">
                    {i.label}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    {i.reason}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-8">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Checks
          </h2>

          <div className="mt-3 space-y-2">
            {result.checks.map((c: any) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-900/20"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white">
                      {c.label}
                      <span className="ml-2 text-xs text-slate-600 dark:text-slate-400">
                        ({c.category})
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                      {c.summary}
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={[
                        "inline-flex items-center rounded-full px-2 py-1 text-xs font-medium",
                        c.status === "pass"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200"
                          : c.status === "warn"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-200",
                      ].join(" ")}
                    >
                      {c.status.toUpperCase()}
                    </div>
                    <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {c.score}/{c.weight}
                    </div>
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-medium">Recommendation:</span>{" "}
                  {c.recommendation}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
