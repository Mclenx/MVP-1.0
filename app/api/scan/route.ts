import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { prisma } from "@/lib/prisma";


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
};

type TopIssue = { id: string; label: string; reason: string };

type ScanResult = {
  url: string;
  finalUrl: string;
  fetchedAt: string;
  http: { status: number; https: boolean; ttfbMs: number; totalMs: number; wallMs: number };
  score: { total: number; byCategory: Record<Category, number> };
  checks: CheckResult[];
  topIssues: TopIssue[];
};


function isPrivateHost(host: string) {
  // MVP SSRF guard: block localhost + common private ranges
  const blocked = ["localhost", "127.0.0.1", "0.0.0.0"];
  if (blocked.includes(host)) return true;
  // You can extend with DNS/IP resolution later; keep MVP simple & safe.
  return false;
}

function normalizeUrl(input: string) {
  const trimmed = input.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = new URL(withProto);
  if (isPrivateHost(url.hostname)) throw new Error("That URL isn’t allowed.");
  return url.toString();
}

async function timedFetch(url: string, timeoutMs = 10000) {
  const controller = new AbortController();
  const t0 = Date.now();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const tStart = Date.now();
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent":
          "EEBWebDev-SEOCrawler/1.0 (+https://eebweb.dev) fetch; homepage checks",
        "accept": "text/html,application/xhtml+xml",
      },
    });
    const tHeaders = Date.now();
    const contentType = res.headers.get("content-type") || "";
    const text = contentType.includes("text/html") ? await res.text() : "";
    const tEnd = Date.now();

    return {
      res,
      text,
      timings: {
        ttfbMs: tHeaders - tStart,
        totalMs: tEnd - tStart,
        wallMs: Date.now() - t0,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function points(status: "pass" | "warn" | "fail", weight: number) {
  if (status === "pass") return weight;
  if (status === "warn") return Math.round(weight * 0.5);
  return 0;
}

export async function POST(req: Request) {
  try {
    const { url: input } = await req.json();
    const url = normalizeUrl(String(input || ""));

    const main = await timedFetch(url, 10000);
    const status = main.res.status;
    const finalUrl = main.res.url || url;

    if (!main.res.ok || !main.text) {
      const result = {
        url,
        finalUrl,
        fetchedAt: new Date().toISOString(),
        http: { status, https: finalUrl.startsWith("https://"), ...main.timings },
        score: { total: 0, byCategory: {} },
        checks: [],
        topIssues: [
          {
            id: "fetch_failed",
            label: "Page fetch failed",
            reason: `Could not fetch HTML (status ${status}).`,
          },
        ],
      };

      const saved = await prisma.scan.create({
        data: { url, finalUrl, result },
      });

      return NextResponse.json({ id: saved.id });
    }

    const $ = cheerio.load(main.text);

    // Extract basics
    const title = $("title").first().text().trim();
    const metaDesc = $('meta[name="description"]').attr("content")?.trim() || "";
    const canon = $('link[rel="canonical"]').attr("href")?.trim() || "";
    const robotsMeta = $('meta[name="robots"]').attr("content")?.toLowerCase() || "";

    const h1s = $("h1");
    const h2s = $("h2");
    const h3s = $("h3");

    const imgs = $("img").toArray().slice(0, 20);
    const imgWithAlt = imgs.filter((el) => {
      const alt = $(el).attr("alt");
      return alt && alt.trim().length > 0;
    }).length;

    const links = $("a[href]").toArray();
    const internalLinks = links.filter((el) => {
      const href = ($(el).attr("href") || "").trim();
      if (!href || href.startsWith("#")) return false;
      if (href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:"))
        return false;
      if (href.startsWith("/")) return true;
      try {
        const u = new URL(href, finalUrl);
        const f = new URL(finalUrl);
        return u.hostname === f.hostname;
      } catch {
        return false;
      }
    }).length;

    const rawText = $("body").text().replace(/\s+/g, " ").trim();
    const wordCount = rawText ? rawText.split(" ").length : 0;

    // robots.txt & sitemap.xml (same origin)
    const origin = new URL(finalUrl).origin;
    const robotsUrl = `${origin}/robots.txt`;
    const sitemapUrl = `${origin}/sitemap.xml`;

    const [robotsRes, sitemapRes] = await Promise.allSettled([
      timedFetch(robotsUrl, 6000),
      timedFetch(sitemapUrl, 6000),
    ]);

    const robotsOk =
      robotsRes.status === "fulfilled" ? robotsRes.value.res.status === 200 : false;
    const sitemapOk =
      sitemapRes.status === "fulfilled" ? sitemapRes.value.res.status === 200 : false;

    // Build checks
    const checks = [];

    // Title
    {
      const weight = 12;
      let status: any = "pass";
      if (!title) status = "fail";
      else if (title.length < 30 || title.length > 60) status = "warn";
      checks.push({
        id: "title",
        label: "Title tag",
        category: "OnPage",
        weight,
        status,
        score: points(status, weight),
        summary: title ? `Found (${title.length} chars).` : "Missing title tag.",
        evidence: { length: title.length },
        recommendation: "Use a descriptive, unique title around 30–60 characters.",
      });
    }

    // Meta description
    {
      const weight = 8;
      let status: any = "pass";
      if (!metaDesc) status = "fail";
      else if (metaDesc.length < 70 || metaDesc.length > 160) status = "warn";
      checks.push({
        id: "meta_description",
        label: "Meta description",
        category: "OnPage",
        weight,
        status,
        score: points(status, weight),
        summary: metaDesc ? `Found (${metaDesc.length} chars).` : "Missing meta description.",
        evidence: { length: metaDesc.length },
        recommendation: "Write a clear description around 70–160 characters.",
      });
    }

    // H1 count
    {
      const weight = 8;
      const count = h1s.length;
      let status: any = "pass";
      if (count === 0) status = "fail";
      else if (count > 1) status = "warn";
      checks.push({
        id: "h1",
        label: "H1 tag",
        category: "OnPage",
        weight,
        status,
        score: points(status, weight),
        summary: `Found ${count} H1.`,
        evidence: { count },
        recommendation: "Use exactly one H1 describing the main topic of the page.",
      });
    }

    // Heading structure
    {
      const weight = 7;
      let status: any = "pass";
      const hasH1 = h1s.length > 0;
      const hasH2 = h2s.length > 0;
      const hasH3 = h3s.length > 0;
      if (hasH1 && !hasH2 && hasH3) status = "fail";
      else if (!hasH2) status = "warn";
      checks.push({
        id: "heading_structure",
        label: "Heading structure",
        category: "OnPage",
        weight,
        status,
        score: points(status, weight),
        summary: `H1: ${h1s.length}, H2: ${h2s.length}, H3: ${h3s.length}`,
        recommendation: "Use H2s for main sections; nest H3s under H2s.",
      });
    }

    // Canonical
    {
      const weight = 8;
      let status: any = "pass";
      if (!canon) status = "fail";
      else {
        try {
          const canonUrl = new URL(canon, finalUrl);
          const final = new URL(finalUrl);
          if (canonUrl.hostname !== final.hostname) status = "warn";
        } catch {
          status = "warn";
        }
      }
      checks.push({
        id: "canonical",
        label: "Canonical tag",
        category: "Indexing",
        weight,
        status,
        score: points(status, weight),
        summary: canon ? "Found canonical." : "Missing canonical tag.",
        evidence: { canonical: canon },
        recommendation: "Set a canonical URL to the preferred version of the page.",
      });
    }

    // Robots meta indexability
    {
      const weight = 10;
      let status: any = "pass";
      if (robotsMeta.includes("noindex")) status = "fail";
      else if (!robotsMeta) status = "warn";
      checks.push({
        id: "robots_meta",
        label: "Indexability (robots meta)",
        category: "Indexing",
        weight,
        status,
        score: points(status, weight),
        summary: robotsMeta ? `robots="${robotsMeta}"` : "No robots meta tag found.",
        recommendation: "Avoid noindex on pages you want to rank.",
      });
    }

    // robots.txt
    {
      const weight = 6;
      const status: any = robotsOk ? "pass" : "fail";
      checks.push({
        id: "robots_txt",
        label: "robots.txt",
        category: "Indexing",
        weight,
        status,
        score: points(status, weight),
        summary: robotsOk ? "Found robots.txt (200)." : "robots.txt not found (or not reachable).",
        recommendation: "Make sure /robots.txt is accessible and not blocking important pages.",
      });
    }

    // sitemap.xml
    {
      const weight = 6;
      const status: any = sitemapOk ? "pass" : "fail";
      checks.push({
        id: "sitemap_xml",
        label: "sitemap.xml",
        category: "Indexing",
        weight,
        status,
        score: points(status, weight),
        summary: sitemapOk ? "Found sitemap.xml (200)." : "sitemap.xml not found (or not reachable).",
        recommendation: "Generate /sitemap.xml and submit it in Google Search Console.",
      });
    }

    // Image alt coverage
    {
      const weight = 6;
      const total = imgs.length;
      const pct = total === 0 ? 1 : imgWithAlt / total;
      let status: any = "pass";
      if (total > 0 && pct < 0.5) status = "fail";
      else if (total > 0 && pct < 0.9) status = "warn";
      checks.push({
        id: "image_alt",
        label: "Image alt coverage",
        category: "Content",
        weight,
        status,
        score: points(status, weight),
        summary: total === 0 ? "No images detected." : `${Math.round(pct * 100)}% of sampled images have alt text.`,
        evidence: { sampled: total, withAlt: imgWithAlt },
        recommendation: "Add descriptive alt text to meaningful images (especially hero/service images).",
      });
    }

    // Internal links
    {
      const weight = 6;
      let status: any = "pass";
      if (internalLinks < 3) status = "fail";
      else if (internalLinks <= 10) status = "warn";
      checks.push({
        id: "internal_links",
        label: "Internal links",
        category: "Content",
        weight,
        status,
        score: points(status, weight),
        summary: `Found ${internalLinks} internal links on the homepage.`,
        evidence: { count: internalLinks },
        recommendation: "Link to core services, locations, FAQs, and your contact/booking page.",
      });
    }

    // Content length
    {
      const weight = 8;
      let status: any = "pass";
      if (wordCount < 150) status = "fail";
      else if (wordCount < 300) status = "warn";
      checks.push({
        id: "content_length",
        label: "Content length",
        category: "Content",
        weight,
        status,
        score: points(status, weight),
        summary: `~${wordCount} words detected.`,
        evidence: { wordCount },
        recommendation: "Add enough on-page copy to clearly explain services, trust signals, and next steps.",
      });
    }

    // HTTPS
    {
      const weight = 8;
      const https = finalUrl.startsWith("https://");
      const status: any = https ? "pass" : "fail";
      checks.push({
        id: "https",
        label: "HTTPS",
        category: "Technical",
        weight,
        status,
        score: points(status, weight),
        summary: https ? "Site uses HTTPS." : "Site is not using HTTPS.",
        recommendation: "Serve the site over HTTPS (TLS) for security and trust.",
      });
    }

    // HTTP status
    {
      const weight = 4;
      let s: any = "pass";
      if (status >= 400) s = "fail";
      else if (status >= 300) s = "warn";
      checks.push({
        id: "http_status",
        label: "HTTP status",
        category: "Technical",
        weight,
        status: s,
        score: points(s, weight),
        summary: `Homepage returned ${status}.`,
        evidence: { status },
        recommendation: "Ensure the homepage returns 200 and avoids redirect chains.",
      });
    }

    // Timing
    {
      const weight = 3;
      const totalMs = main.timings.totalMs;
      let s: any = "pass";
      if (totalMs > 4000) s = "fail";
      else if (totalMs > 2000) s = "warn";
      checks.push({
        id: "timing",
        label: "Load timing (basic)",
        category: "Technical",
        weight,
        status: s,
        score: points(s, weight),
        summary: `TTFB ${main.timings.ttfbMs}ms • Total ${totalMs}ms`,
        evidence: main.timings,
        recommendation: "Improve server response time, compress images, and reduce render-blocking scripts.",
      });
    }

    // Score totals
    const total = checks.reduce((a: number, c: any) => a + c.score, 0);
    const byCategory = checks.reduce((acc: any, c: any) => {
      acc[c.category] = (acc[c.category] || 0) + c.score;
      return acc;
    }, {});

    const topIssues = checks
      .filter((c: any) => c.status !== "pass")
      .sort((a: any, b: any) => {
        const sev = (x: any) => (x.status === "fail" ? 0 : 1);
        if (sev(a) !== sev(b)) return sev(a) - sev(b);
        return b.weight - a.weight;
      })
      .slice(0, 5)
      .map((c: any) => ({
        id: c.id,
        label: c.label,
        reason: c.summary,
      }));

    const result = {
      url,
      finalUrl,
      fetchedAt: new Date().toISOString(),
      http: { status, https: finalUrl.startsWith("https://"), ...main.timings },
      score: { total, byCategory },
      checks,
      topIssues,
    };

    const saved = await prisma.scan.create({
      data: { url, finalUrl, result },
    });

    return NextResponse.json({ id: saved.id });
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Scan failed." },
      { status: 400 }
    );
  }
}
