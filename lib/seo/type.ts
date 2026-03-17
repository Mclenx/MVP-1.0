export type CheckStatus = "pass" | "warn" | "fail";
export type Category = "Indexing" | "OnPage" | "Content" | "Technical";
export type PageType =
  | "home"
  | "about"
  | "contact"
  | "services"
  | "service"
  | "location"
  | "blog"
  | "other";

export type CheckResult = {
  id: string;
  label: string;
  category: Category;
  weight: number;
  status: CheckStatus;
  score: number;
  summary: string;
  recommendation: string;
  pageUrl?: string;
  pageType?: PageType;
  siteLevel?: boolean;
  evidence?: Record<string, unknown>;
};

export type TopIssue = {
  id: string;
  label: string;
  reason: string;
};

export type PageAudit = {
  url: string;
  pageType: PageType;
  title: string;
  metaDescription: string;
  h1Count: number;
  h2Count: number;
  h3Count: number;
  wordCount: number;
  internalLinks: number;
  checks: CheckResult[];
};

export type SiteFiles = {
  robotsTxt: boolean;
  sitemapXml: boolean;
  sitemapDeclaredInRobots: boolean;
  robotsText?: string;
};

export type DiscoveryResult = {
  internalUrls: string[];
  pagesDiscovered: number;
  auditedPages: Array<{
    url: string;
    pageType: PageType;
  }>;
};

export type ScanResult = {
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
  discovery: {
    pagesDiscovered: number;
    pagesAudited: number;
    auditedPages: Array<{
      url: string;
      pageType: PageType;
    }>;
  };
  siteFiles: SiteFiles;
  pageAudits: PageAudit[];
  score: {
    total: number;
    byCategory: Record<Category, number>;
  };
  checks: CheckResult[];
  topIssues: TopIssue[];
  quickWins: string[];
  outreachAngle: string;
};