export function extractUrlsFromSitemapXml(xml: string): string[] {
  const matches = [...xml.matchAll(/<loc>(.*?)<\/loc>/gi)];
  return matches
    .map((m) => m[1]?.trim())
    .filter(Boolean);
}

export function mergeDiscoveredUrls(...groups: string[][]): string[] {
  const seen = new Set<string>();

  for (const group of groups) {
    for (const url of group) {
      try {
        const parsed = new URL(url);
        parsed.hash = "";

        let normalized = parsed.toString();
        if (normalized.endsWith("/") && parsed.pathname !== "/") {
          normalized = normalized.slice(0, -1);
        }

        seen.add(normalized);
      } catch {
        continue;
      }
    }
  }

  return Array.from(seen);
}
export type PageType =
  | "home"
  | "about"
  | "contact"
  | "services"
  | "service"
  | "location"
  | "blog"
  | "other";

type SelectedPage = {
  url: string;
  pageType: PageType;
};

function isSkippablePath(pathname: string) {
  const p = pathname.toLowerCase();

  return (
    p.includes("/wp-admin") ||
    p.includes("/admin") ||
    p.includes("/login") ||
    p.includes("/cart") ||
    p.includes("/checkout") ||
    p.includes("/account") ||
    p.includes("/privacy") ||
    p.includes("/terms") ||
    p.endsWith(".pdf") ||
    p.endsWith(".jpg") ||
    p.endsWith(".jpeg") ||
    p.endsWith(".png") ||
    p.endsWith(".webp") ||
    p.endsWith(".svg")
  );
}

export function extractInternalUrls(
  links: Array<{ attribs?: { href?: string } }>,
  finalUrl: string
): string[] {
  const base = new URL(finalUrl);
  const seen = new Set<string>();

  for (const el of links) {
    const href = (el.attribs?.href || "").trim();

    if (!href) continue;
    if (href.startsWith("#")) continue;
    if (href.startsWith("mailto:")) continue;
    if (href.startsWith("tel:")) continue;
    if (href.startsWith("javascript:")) continue;

    try {
      const url = new URL(href, finalUrl);

      if (url.hostname !== base.hostname) continue;
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      if (isSkippablePath(url.pathname)) continue;

      url.hash = "";

      let normalized = url.toString();
      if (normalized.endsWith("/") && url.pathname !== "/") {
        normalized = normalized.slice(0, -1);
      }

      seen.add(normalized);
    } catch {
      continue;
    }
  }

  return Array.from(seen);
}

export function classifyPageType(url: string, homeUrl: string): PageType {
  const current = new URL(url);
  const home = new URL(homeUrl);

  if (current.pathname === "/" || current.pathname === home.pathname) {
    return "home";
  }

  const p = current.pathname.toLowerCase();

  if (p === "/about" || p.includes("/about-")) return "about";
  if (p === "/contact" || p.includes("/contact-")) return "contact";
  if (p === "/services" || p.includes("/services")) return "services";
  if (p.includes("/service/") || p.startsWith("/service-")) return "service";
  if (p.includes("/location") || p.includes("/locations") || p.includes("/areas")) {
    return "location";
  }
  if (p.includes("/blog") || p.includes("/news") || p.includes("/articles")) {
    return "blog";
  }

  return "other";
}

export function selectPagesToAudit(homeUrl: string, urls: string[]): SelectedPage[] {
  const selected: SelectedPage[] = [];
  const selectedUrls = new Set<string>();

  function add(url: string, pageType: PageType) {
    if (selectedUrls.has(url)) return;
    selected.push({ url, pageType });
    selectedUrls.add(url);
  }

  add(homeUrl, "home");

  const typed = urls.map((url) => ({
    url,
    pageType: classifyPageType(url, homeUrl),
  }));

  const firstOfType = (type: PageType) => typed.find((p) => p.pageType === type);

  const about = firstOfType("about");
  const contact = firstOfType("contact");
  const services = firstOfType("services");

  if (about) add(about.url, about.pageType);
  if (contact) add(contact.url, contact.pageType);
  if (services) add(services.url, services.pageType);

  const servicePages = typed.filter((p) => p.pageType === "service").slice(0, 2);
  for (const page of servicePages) add(page.url, page.pageType);

  const locationPages = typed.filter((p) => p.pageType === "location").slice(0, 1);
  for (const page of locationPages) add(page.url, page.pageType);

  const others = typed.filter((p) => p.pageType === "other").slice(0, 2);
  for (const page of others) {
    if (selected.length >= 6) break;
    add(page.url, page.pageType);
  }

  return selected.slice(0, 6);
}