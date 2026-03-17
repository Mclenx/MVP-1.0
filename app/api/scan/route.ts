import { NextResponse } from "next/server";
import {
  extractInternalUrls,
  extractUrlsFromSitemapXml,
  mergeDiscoveredUrls,
  selectPagesToAudit,
} from "@/lib/seo/discovery";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

import { normalizeUrl, timedFetch, points } from "@/lib/seo/fetch";
import { extractPageSignals, buildPageChecks } from "@/lib/seo/audit-page";

type CheckStatus = "pass" | "warn" | "fail";
type Category = "Indexing" | "OnPage" | "Content" | "Technical";

type CheckResult = {
  id: string;
  label: string;
  category: Category;
  weight: number;
  status: CheckStatus;
  score: number;
  summary: string;
  recommendation: string;
  evidence?: Record<string, unknown>;
  pageUrl?: string;
  pageLabel?: string;
  priority?: "high" | "medium" | "low";
};

type TopIssue = {
  id: string;
  label: string;
  reason: string;
  priority?: "high" | "medium" | "low";
  pageLabel?: string;
  pageUrl?: string;
};

type ScanResult = {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  http: {
    status: number;
    https: boolean;
    ttfbMs: number;
    totalMs: number;
    wallMs: number;
  };
  score: { total: number; byCategory: Record<Category, number> };
  checks: CheckResult[];
  topIssues: TopIssue[];
  pages: string[];
};

export async function POST(req: Request) {
  try {
    const { url: input } = await req.json();
    const url = normalizeUrl(String(input || ""));

    const main = await timedFetch(url, 10000);
    const status = main.res.status;
    const finalUrl = main.res.url || url;

    if (!main.res.ok || !main.text) {
      const result: ScanResult = {
        url,
        finalUrl,
        fetchedAt: new Date().toISOString(),
        http: {
          status,
          https: finalUrl.startsWith("https://"),
          ...main.timings,
        },
        score: {
          total: 0,
          byCategory: {
            Indexing: 0,
            OnPage: 0,
            Content: 0,
            Technical: 0,
          },
        },
        checks: [],
        topIssues: [
          {
            id: "fetch_failed",
            label: "Page fetch failed",
            reason: `Could not fetch HTML (status ${status}).`,
          },
        ],
        pages: [],
      };

      const saved = await prisma.scan.create({
        data: { url, finalUrl, result: result as Prisma.InputJsonValue },
      });

      return NextResponse.json({ id: saved.id });
    }

    const signals = extractPageSignals(main.text);
    const checks: CheckResult[] = buildPageChecks(signals, finalUrl);

    const homepageUrls = extractInternalUrls(signals.links, finalUrl);

    const origin = new URL(finalUrl).origin;
    const robotsUrl = `${origin}/robots.txt`;
    const sitemapUrl = `${origin}/sitemap.xml`;

    const [robotsRes, sitemapRes] = await Promise.allSettled([
      timedFetch(robotsUrl, 6000),
      timedFetch(sitemapUrl, 6000),
    ]);

    const robotsOk =
      robotsRes.status === "fulfilled"
        ? robotsRes.value.res.status === 200
        : false;

    const sitemapOk =
      sitemapRes.status === "fulfilled"
        ? sitemapRes.value.res.status === 200
        : false;

    const sitemapUrls =
      sitemapRes.status === "fulfilled" && sitemapRes.value.text
        ? extractUrlsFromSitemapXml(sitemapRes.value.text)
        : [];

    const discoveredUrls = mergeDiscoveredUrls(homepageUrls, sitemapUrls);
    const selectedPages = selectPagesToAudit(finalUrl, discoveredUrls);

    for (const page of selectedPages) {
      if (page.url === finalUrl) continue;

      try {
        const pageFetch = await timedFetch(page.url, 8000);

        if (!pageFetch.res.ok || !pageFetch.text) continue;

        const pageSignals = extractPageSignals(pageFetch.text);
        const pageChecks = buildPageChecks(pageSignals, page.url);

        checks.push(...pageChecks);
      } catch {
        continue;
      }
    }

    {
      const weight = 6;
      const checkStatus: CheckStatus = robotsOk ? "pass" : "fail";

      checks.push({
        id: "robots_txt",
        label: "robots.txt",
        category: "Indexing",
        weight,
        status: checkStatus,
        priority: checkStatus === "fail" ? "high" : "low",
        score: points(checkStatus, weight),
        summary: robotsOk
          ? "Found robots.txt (200)."
          : "robots.txt not found (or not reachable).",
        recommendation:
          "Make sure /robots.txt is accessible and not blocking important pages.",
      });
    }

    {
      const weight = 6;
      const checkStatus: CheckStatus = sitemapOk ? "pass" : "fail";

      checks.push({
        id: "sitemap_xml",
        label: "sitemap.xml",
        category: "Indexing",
        weight,
        status: checkStatus,
        priority: checkStatus === "fail" ? "high" : "low",
        score: points(checkStatus, weight),
        summary: sitemapOk
          ? "Found sitemap.xml (200)."
          : "sitemap.xml not found (or not reachable).",
        recommendation:
          "Generate /sitemap.xml and submit it in Google Search Console.",
      });
    }

    {
      const weight = 8;
      const https = finalUrl.startsWith("https://");
      const checkStatus: CheckStatus = https ? "pass" : "fail";

      checks.push({
        id: "https",
        label: "HTTPS",
        category: "Technical",
        weight,
        status: checkStatus,
        priority: checkStatus === "fail" ? "high" : "low",
        score: points(checkStatus, weight),
        summary: https ? "Site uses HTTPS." : "Site is not using HTTPS.",
        recommendation:
          "Serve the site over HTTPS (TLS) for security and trust.",
      });
    }

    {
      const weight = 4;
      let checkStatus: CheckStatus = "pass";
      if (status >= 400) checkStatus = "fail";
      else if (status >= 300) checkStatus = "warn";

      checks.push({
        id: "http_status",
        label: "HTTP status",
        category: "Technical",
        weight,
        status: checkStatus,
        priority:
          checkStatus === "fail"
            ? "high"
            : checkStatus === "warn"
              ? "medium"
              : "low",
        score: points(checkStatus, weight),
        summary: `Homepage returned ${status}.`,
        evidence: { status },
        recommendation:
          "Ensure the homepage returns 200 and avoids redirect chains.",
      });
    }

    {
      const weight = 3;
      const totalMs = main.timings.totalMs;
      let checkStatus: CheckStatus = "pass";
      if (totalMs > 4000) checkStatus = "fail";
      else if (totalMs > 2000) checkStatus = "warn";

      checks.push({
        id: "timing",
        label: "Load timing (basic)",
        category: "Technical",
        weight,
        status: checkStatus,
        priority:
          checkStatus === "fail"
            ? "medium"
            : checkStatus === "warn"
              ? "low"
              : "low",
        score: points(checkStatus, weight),
        summary: `TTFB ${main.timings.ttfbMs}ms • Total ${totalMs}ms`,
        evidence: main.timings,
        recommendation:
          "Improve server response time, compress images, and reduce render-blocking scripts.",
      });
    }

    const earned = checks.reduce((a, c) => a + c.score, 0);
    const possible = checks.reduce((a, c) => a + c.weight, 0);

    const total = possible > 0 ? Math.round((earned / possible) * 100) : 0;

    const byCategory = (
      ["Indexing", "OnPage", "Content", "Technical"] as Category[]
    ).reduce(
      (acc, category) => {
        const categoryChecks = checks.filter((c) => c.category === category);
        const categoryEarned = categoryChecks.reduce(
          (sum, c) => sum + c.score,
          0,
        );
        const categoryPossible = categoryChecks.reduce(
          (sum, c) => sum + c.weight,
          0,
        );

        acc[category] =
          categoryPossible > 0
            ? Math.round((categoryEarned / categoryPossible) * 100)
            : 0;

        return acc;
      },
      {
        Indexing: 0,
        OnPage: 0,
        Content: 0,
        Technical: 0,
      } as Record<Category, number>,
    );

    const topIssues: TopIssue[] = checks
      .filter((c) => c.status !== "pass")
      .sort((a, b) => {
        const sev = (x: CheckResult) => (x.status === "fail" ? 0 : 1);
        if (sev(a) !== sev(b)) return sev(a) - sev(b);
        return b.weight - a.weight;
      })
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        label: c.label,
        reason: c.summary,
        priority: c.priority,
        pageLabel: c.pageLabel,
        pageUrl: c.pageUrl,
      }));

    const result: ScanResult = {
      url,
      finalUrl,
      fetchedAt: new Date().toISOString(),
      http: {
        status,
        https: finalUrl.startsWith("https://"),
        ...main.timings,
      },
      score: { total, byCategory },
      checks,
      topIssues,
      pages: selectedPages.map((p) => p.url),
    };

    const saved = await prisma.scan.create({
      data: { url, finalUrl, result: result as Prisma.InputJsonValue },
    });

    return NextResponse.json({ id: saved.id });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Scan failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
