import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import Link from "next/link";
import PrintReportButton from "@/components/printreportbutton";

function formatPageFromId(id: string) {
  const parts = id.split(":");

  if (parts.length < 2) return "";

  const slug = parts[1];

  if (slug === "home") return "Homepage";

  return slug.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const scan = await prisma.scan.findUnique({
    where: { id },
  });

  if (!scan) return notFound();

  const result = scan.result as any;

  const priorityCounts = (result.checks || []).reduce(
    (acc: { high: number; medium: number; low: number }, check: any) => {
      const priority = check.priority || "low";
      if (priority === "high") acc.high += 1;
      else if (priority === "medium") acc.medium += 1;
      else acc.low += 1;
      return acc;
    },
    { high: 0, medium: 0, low: 0 },
  );

  const checksByPage: Record<string, any[]> = (result.checks || []).reduce(
    (acc: Record<string, any[]>, check: any) => {
      const key = check.pageLabel || "Site-wide";
      if (!acc[key]) acc[key] = [];
      acc[key].push(check);
      return acc;
    },
    {},
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="print-card rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/30">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
              SEO Report
            </h1>
            <div className="print-hide mb-4 flex items-center justify-between gap-3">
              <Link
                href="/"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-sm text-slate-900 hover:bg-white dark:border-slate-700 dark:bg-slate-900/30 dark:text-white"
              >
                ← Review another site
              </Link>

              <PrintReportButton />
            </div>
            <p className="mt-1 break-all text-sm text-slate-700 dark:text-slate-300">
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
            <div className="text-xs text-slate-600 dark:text-slate-400">
              / 100
            </div>
          </div>
        </div>

        <div className="print-section mt-8">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Priority summary
          </h2>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 dark:border-rose-900/40 dark:bg-rose-900/10">
              <div className="text-xs font-medium text-rose-700 dark:text-rose-300">
                High priority
              </div>
              <div className="mt-1 text-2xl font-semibold text-rose-800 dark:text-rose-200">
                {priorityCounts.high}
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-900/40 dark:bg-amber-900/10">
              <div className="text-xs font-medium text-amber-700 dark:text-amber-300">
                Medium priority
              </div>
              <div className="mt-1 text-2xl font-semibold text-amber-800 dark:text-amber-200">
                {priorityCounts.medium}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/20">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Low priority
              </div>
              <div className="mt-1 text-2xl font-semibold text-slate-800 dark:text-slate-200">
                {priorityCounts.low}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {Object.entries(
            (result.score.byCategory as Record<string, number>) || {},
          ).map(([k, v]) => (
            <div
              key={k}
              className="print-card rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-900/20"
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
          <div className="print-section mt-8">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top issues to fix
            </h2>

            <ul className="mt-3 space-y-2">
              {result.topIssues.map((i: any, index: number) => (
                <li
                  key={`${i.id}-${index}`}
                  className="print-card rounded-xl border border-slate-200 bg-white/70 p-3 text-sm dark:border-slate-800 dark:bg-slate-900/20"
                >
                  <div className="font-medium text-slate-900 dark:text-white">
                    {i.label}
                    <span className="ml-2 text-xs text-slate-500">
                      — {formatPageFromId(i.id)}
                    </span>
                  </div>

                  {i.priority && (
                    <div
                      className={[
                        "mt-1 inline-flex items-center rounded-full px-2 py-1 text-[10px] font-medium",
                        i.priority === "high"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-200"
                          : i.priority === "medium"
                            ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200"
                            : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                      ].join(" ")}
                    >
                      {i.priority.toUpperCase()} PRIORITY
                    </div>
                  )}

                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    {i.reason}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {result.pages?.length > 0 && (
          <div className="print-section mt-8">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pages analyzed
            </h2>

            <ul className="mt-3 space-y-1 text-xs text-slate-700 dark:text-slate-300">
              {result.pages.map((url: string, index: number) => {
                const label =
                  new URL(url).pathname === "/"
                    ? "Homepage"
                    : new URL(url).pathname
                        .replace(/^\/+/, "")
                        .replace(/[-_]/g, " ")
                        .replace(/\b\w/g, (c) => c.toUpperCase());

                return (
                  <li
                    key={`${url}-${index}`}
                    className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                  >
                    <span>{label}</span>
                    <span className="text-[10px] text-slate-500 truncate max-w-[50%]">
                      {url}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <div className="print-section mt-8">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Checks
          </h2>

          <div className="mt-3 space-y-6">
            {Object.entries(checksByPage as Record<string, any[]>).map(
              ([pageLabel, pageChecks]) => (
                <div key={pageLabel} className="print-section">
                  <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
                    {pageLabel}
                  </h3>

                  <div className="space-y-2">
                    {pageChecks.map((c: any, index: number) => (
                      <div
                        key={`${c.id}-${index}`}
                        className="print-card rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-900/20"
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
                            <div
                              className={[
                                "mt-1 inline-flex items-center rounded-full px-2 py-1 text-[10px] font-medium",
                                c.priority === "high"
                                  ? "bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-200"
                                  : c.priority === "medium"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200"
                                    : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                              ].join(" ")}
                            >
                              {(c.priority || "low").toUpperCase()} PRIORITY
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
              ),
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
