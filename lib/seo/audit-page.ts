import * as cheerio from "cheerio";
import { points } from "@/lib/seo/fetch";

function formatPageLabel(pageUrl: string) {
  const pathname = new URL(pageUrl).pathname;

  if (pathname === "/" || pathname === "") return "Homepage";

  return pathname
    .replace(/^\/+/, "")
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
function getPriority(
  status: "pass" | "warn" | "fail",
  weight: number,
  pageUrl: string
): "high" | "medium" | "low" {
  const pathname = new URL(pageUrl).pathname.toLowerCase();

  const isCorePage =
    pathname === "/" ||
    pathname.includes("service") ||
    pathname.includes("contact") ||
    pathname.includes("product");

  // HIGH
  if (status === "fail" && (weight >= 6 || isCorePage)) {
    return "high";
  }

  // MEDIUM
  if (
    status === "warn" ||
    (status === "fail" && weight < 6)
  ) {
    return "medium";
  }

  // LOW
  return "low";
}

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

export function extractPageSignals(html: string) {
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim();
  const metaDesc = $('meta[name="description"]').attr("content")?.trim() || "";
  const canon = $('link[rel="canonical"]').attr("href")?.trim() || "";
  const robotsMeta =
    $('meta[name="robots"]').attr("content")?.toLowerCase() || "";

  const h1s = $("h1");
  const h2s = $("h2");
  const h3s = $("h3");

  const imgs = $("img").toArray().slice(0, 20);
  const imageAltCount = imgs.filter((el) => {
    const alt = $(el).attr("alt");
    return !!alt && alt.trim().length > 0;
  }).length;

  const links = $("a[href]").toArray();

  const rawText = $("body").text().replace(/\s+/g, " ").trim();
  const wordCount = rawText ? rawText.split(" ").filter(Boolean).length : 0;

  return {
    title,
    metaDesc,
    canon,
    robotsMeta,
    h1Count: h1s.length,
    h2Count: h2s.length,
    h3Count: h3s.length,
    imageSampleCount: imgs.length,
    imageAltCount,
    links,
    wordCount,
  };
}

export function buildPageChecks(
  signals: ReturnType<typeof extractPageSignals>,
  pageUrl: string,
): CheckResult[] {
  const checks: CheckResult[] = [];
  const pageId = new URL(pageUrl).pathname || "home";
  const prefix = pageId === "/" ? "home" : pageId.replace(/\//g, "_");
  {
    const weight = 12;
    let status: CheckStatus = "pass";
    if (!signals.title) status = "fail";
    else if (signals.title.length < 30 || signals.title.length > 60)
      status = "warn";

    checks.push({
      id: `title:${prefix}`,
      label: "Title tag",
      category: "OnPage",
      weight,
      status,
      score: points(status, weight),
      summary: signals.title
        ? `Found (${signals.title.length} chars).`
        : "Missing title tag.",
      evidence: { length: signals.title.length },
      recommendation:
        "Use a descriptive, unique title around 30–60 characters.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 8;
    let status: CheckStatus = "pass";
    if (!signals.metaDesc) status = "fail";
    else if (signals.metaDesc.length < 70 || signals.metaDesc.length > 160) {
      status = "warn";
    }

    checks.push({
      id: `meta_description:${prefix}`,
      label: "Meta description",
      category: "OnPage",
      weight,
      status,
      score: points(status, weight),
      summary: signals.metaDesc
        ? `Found (${signals.metaDesc.length} chars).`
        : "Missing meta description.",
      evidence: { length: signals.metaDesc.length },
      recommendation: "Write a clear description around 70–160 characters.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 8;
    const count = signals.h1Count;
    let status: CheckStatus = "pass";
    if (count === 0) status = "fail";
    else if (count > 1) status = "warn";

    checks.push({
      id: `h1:${prefix}`,
      label: "H1 tag",
      category: "OnPage",
      weight,
      status,
      score: points(status, weight),
      summary: `Found ${count} H1.`,
      evidence: { count },
      recommendation:
        "Use exactly one H1 describing the main topic of the page.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 7;
    let status: CheckStatus = "pass";
    const hasH1 = signals.h1Count > 0;
    const hasH2 = signals.h2Count > 0;
    const hasH3 = signals.h3Count > 0;

    if (hasH1 && !hasH2 && hasH3) status = "fail";
    else if (!hasH2) status = "warn";

    checks.push({
      id: `heading_structure:${prefix}`,
      label: "Heading structure",
      category: "OnPage",
      weight,
      status,
      score: points(status, weight),
      summary: `H1: ${signals.h1Count}, H2: ${signals.h2Count}, H3: ${signals.h3Count}`,
      recommendation: "Use H2s for main sections; nest H3s under H2s.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 8;
    let status: CheckStatus = "pass";

    if (!signals.canon) {
      status = "fail";
    } else {
      try {
        const canonUrl = new URL(signals.canon, pageUrl);
        const final = new URL(pageUrl);
        if (canonUrl.hostname !== final.hostname) status = "warn";
      } catch {
        status = "warn";
      }
    }

    checks.push({
      id: `canonical:${prefix}`,
      label: "Canonical tag",
      category: "Indexing",
      weight,
      status,
      score: points(status, weight),
      summary: signals.canon ? "Found canonical." : "Missing canonical tag.",
      evidence: { canonical: signals.canon },
      recommendation:
        "Set a canonical URL to the preferred version of the page.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 10;
    let status: CheckStatus = "pass";
    if (signals.robotsMeta.includes("noindex")) status = "fail";
    else if (!signals.robotsMeta) status = "warn";

    checks.push({
      id: `robots_meta:${prefix}`,
      label: "Indexability (robots meta)",
      category: "Indexing",
      weight,
      status,
      score: points(status, weight),
      summary: signals.robotsMeta
        ? `robots="${signals.robotsMeta}"`
        : "No robots meta tag found.",
      recommendation: "Avoid noindex on pages you want to rank.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 6;
    const total = signals.imageSampleCount;
    const pct = total === 0 ? 1 : signals.imageAltCount / total;
    let status: CheckStatus = "pass";

    if (total > 0 && pct < 0.5) status = "fail";
    else if (total > 0 && pct < 0.9) status = "warn";

    checks.push({
      id: `image_alt:${prefix}`,
      label: "Image alt coverage",
      category: "Content",
      weight,
      status,
      score: points(status, weight),
      summary:
        total === 0
          ? "No images detected."
          : `${Math.round(pct * 100)}% of sampled images have alt text.`,
      evidence: { sampled: total, withAlt: signals.imageAltCount },
      recommendation:
        "Add descriptive alt text to meaningful images (especially hero/service images).",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 6;

    const internalLinks = signals.links.filter((el) => {
      const href = (el.attribs?.href || "").trim();
      if (!href || href.startsWith("#")) return false;
      if (
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("javascript:")
      ) {
        return false;
      }
      if (href.startsWith("/")) return true;

      try {
        const u = new URL(href, pageUrl);
        const f = new URL(pageUrl);
        return u.hostname === f.hostname;
      } catch {
        return false;
      }
    }).length;

    let status: CheckStatus = "pass";
    if (internalLinks < 3) status = "fail";
    else if (internalLinks <= 10) status = "warn";

    checks.push({
      id: `internal_links:${prefix}`,
      label: "Internal links",
      category: "Content",
      weight,
      status,
      score: points(status, weight),
      summary: `Found ${internalLinks} internal links on the homepage.`,
      evidence: { count: internalLinks },
      recommendation:
        "Link to core services, locations, FAQs, and your contact/booking page.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  {
    const weight = 8;
    let status: CheckStatus = "pass";
    if (signals.wordCount < 150) status = "fail";
    else if (signals.wordCount < 300) status = "warn";

    checks.push({
      id: `content_length:${prefix}`,
      label: "Content length",
      category: "Content",
      weight,
      status,
      score: points(status, weight),
      summary: `~${signals.wordCount} words detected.`,
      evidence: { wordCount: signals.wordCount },
      recommendation:
        "Add enough on-page copy to clearly explain services, trust signals, and next steps.",
      pageUrl,
      pageLabel: formatPageLabel(pageUrl),
      priority: getPriority(status, weight, pageUrl),
    });
  }

  return checks;
}
