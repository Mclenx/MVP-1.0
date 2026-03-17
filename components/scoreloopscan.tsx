"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

function normalizeInput(raw: string) {
  const s = raw.trim();
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

function isLikelyUrl(raw: string) {
  const s = raw.trim();
  if (!s) return false;
  return /^[a-z0-9.-]+\.[a-z]{2,}/i.test(s) || /^https?:\/\//i.test(s);
}

export default function ScoreLoopScan({
  label,
  caption,
}: {
  label: string;
  caption: string;
}) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = useMemo(() => isLikelyUrl(url) && !loading, [url, loading]);

  async function runScan() {
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: normalizeInput(url) }),
      });

      const data: { id?: string; error?: string } = await res.json();

      if (!res.ok || !data.id) {
        throw new Error(data.error || "Scan failed.");
      }

      router.push(`/report/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-full w-full flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-200/80">
            {label}
          </div>
          <div className="text-[10px] text-slate-600 dark:text-slate-400">
            Multi-page SEO audit with technical and on-page analysis
          </div>
        </div>

        <div className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
          {caption}
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmit) runScan();
          }}
        >
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="example.com"
            className="w-full rounded-lg border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-slate-200 dark:border-slate-700 dark:bg-slate-900/30 dark:text-white dark:placeholder:text-slate-500 dark:focus:ring-slate-700"
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-lg px-3 py-2 text-sm font-medium border border-slate-200 bg-white/80 text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900/30 dark:text-white"
          >
            {loading ? "Scanning…" : "Scan"}
          </button>
        </form>

        {error && (
          <div className="mt-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>

      <div className="mt-3 text-[11px] text-slate-600 dark:text-slate-400">
        {loading
          ? "Fetching HTML + running checks…"
          : "Runs real technical & on-page checks."}
      </div>
    </div>
  );
}
