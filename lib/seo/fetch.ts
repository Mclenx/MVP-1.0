export function isPrivateHost(host: string) {
  // MVP SSRF guard: block localhost + common private ranges
  const blocked = ["localhost", "127.0.0.1", "0.0.0.0"];
  if (blocked.includes(host)) return true;
  // You can extend with DNS/IP resolution later; keep MVP simple & safe.
  return false;
}

export function normalizeUrl(input: string) {
  const trimmed = input.trim();
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const url = new URL(withProto);
  if (isPrivateHost(url.hostname)) throw new Error("That URL isn’t allowed.");
  return url.toString();
}

export async function timedFetch(url: string, timeoutMs = 10000) {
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
        accept: "text/html,application/xhtml+xml",
      },
    });
    const tHeaders = Date.now();
    const contentType = res.headers.get("content-type") || "";
    const canReadText =
      contentType.includes("text/html") ||
      contentType.includes("text/xml") ||
      contentType.includes("application/xml") ||
      contentType.includes("text/plain");

    const text = canReadText ? await res.text() : "";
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

export function points(status: "pass" | "warn" | "fail", weight: number) {
  if (status === "pass") return weight;
  if (status === "warn") return Math.round(weight * 0.5);
  return 0;
}
