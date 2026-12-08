import { z } from "zod";
import { ProviderError } from "../../errors/provider-errors";
import type { ExplainStatus, ServiceHttp } from "../../http/service-http";

/**
 * Firecrawl API v2 (https://docs.firecrawl.dev): `POST /v2/search` (2 credits per 10 results),
 * `POST /v2/scrape` (1 credit per page) and `GET /v2/team/credit-usage` for the key check, with
 * `Authorization: Bearer <key>`.
 */
export const FIRECRAWL_API_BASE = "https://api.firecrawl.dev/v2";
const PROVIDER_ID = "firecrawl";

const text = z.string().nullish().catch(undefined);

const webResultSchema = z.object({ url: z.string().min(1), title: text, description: text });

// The documented shape is `data: { web: [...] }`; one docs example shows a bare array.
const searchSchema = z.object({
  success: z.literal(true),
  data: z.union([z.array(z.unknown()), z.object({ web: z.array(z.unknown()).nullish() })]),
});

const scrapeSchema = z.object({
  success: z.literal(true),
  data: z.object({
    markdown: text,
    metadata: z.record(z.string(), z.unknown()).nullish().catch(undefined),
  }),
});

const creditsSchema = z.object({
  success: z.literal(true),
  data: z.object({ remainingCredits: z.number().finite() }),
});

export interface WebResult {
  url: string;
  title?: string;
  description?: string;
}

export interface ScrapedPage {
  markdown: string;
  /** Page metadata: `title`, `url`, `statusCode`, `language`, meta tags (e.g. `publishedTime`). */
  metadata: Record<string, unknown>;
}

export const explainFirecrawlStatus: ExplainStatus = (status) => {
  if (status === 401) return { kind: "authentication", message: "Firecrawl rejected the API key." };
  if (status === 402) {
    return {
      kind: "invalid_request",
      message: "Your Firecrawl credits are used up. Add credits at firecrawl.dev.",
    };
  }
  if (status === 403) {
    return { kind: "invalid_request", message: "Firecrawl does not support this request or site." };
  }
  if (status === 400 || status === 422) {
    return {
      kind: "invalid_request",
      message: "Firecrawl rejected the request. Try simpler keywords.",
    };
  }
  if (status === 408) return { kind: "unavailable", message: "Firecrawl timed out." };
  return undefined;
};

function unexpected(): ProviderError {
  // Not retried: a format change does not fix itself, and a retried run pays again.
  return new ProviderError({
    kind: "unavailable",
    providerId: PROVIDER_ID,
    message: "Firecrawl returned an unexpected response",
    retryable: false,
  });
}

/** `MM/DD/YYYY` (UTC), the date format of Google's custom range. */
function usDate(date: Date): string {
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${date.getUTCFullYear()}`;
}

/**
 * Firecrawl's (Google's) time filter. Monitoring runs use the narrowest of past day, week and
 * month that reaches back to `since` (never under a day: search engines index pages late); a
 * backfill and longer windows use a custom date range.
 */
export function timeFilterFor(since: Date | undefined, now: Date, backfill: boolean): string {
  if (!since) return "qdr:w";
  const hours = (now.getTime() - since.getTime()) / 3_600_000;
  if (!backfill) {
    if (hours <= 24) return "qdr:d";
    if (hours <= 24 * 7) return "qdr:w";
    if (hours <= 24 * 31) return "qdr:m";
  }
  return `cdr:1,cd_min:${usDate(since)},cd_max:${usDate(now)}`;
}

function cleanTerm(term: string): string {
  return term
    .replace(/\b(?:site|inurl|allinurl|intitle|allintitle|filetype|related):/gi, " ")
    .replace(/["()]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * One web search per keyword: the keyword as an exact phrase, minus up to 5 excluded words, e.g.
 * `"crm alternative" -jobs -"free trial"`. Search operators in keywords are removed.
 */
export function toWebQuery(keyword: string, excluded: string[] = []): string {
  const phrase = cleanTerm(keyword);
  if (phrase.length < 3) return "";
  const minus = [...new Set(excluded.map(cleanTerm))]
    .filter((word) => word.length >= 2 && word.length <= 40)
    .slice(0, 5)
    .map((word) => (word.includes(" ") ? `-"${word}"` : `-${word}`));
  return [`"${phrase}"`, ...minus].join(" ");
}

export async function searchWeb(
  http: ServiceHttp,
  request: {
    query: string;
    limit: number;
    tbs: string;
    includeDomains?: string[];
    excludeDomains?: string[];
  },
): Promise<WebResult[]> {
  const body = {
    query: request.query,
    limit: request.limit,
    sources: ["web"],
    tbs: request.tbs,
    ignoreInvalidURLs: true,
    timeout: 30_000,
    ...(request.includeDomains?.length ? { includeDomains: request.includeDomains } : {}),
    ...(request.excludeDomains?.length && !request.includeDomains?.length
      ? { excludeDomains: request.excludeDomains }
      : {}),
  };
  const parsed = searchSchema.safeParse(
    await http(new URL(`${FIRECRAWL_API_BASE}/search`), { method: "POST", body }),
  );
  if (!parsed.success) throw unexpected();
  const rows = Array.isArray(parsed.data.data) ? parsed.data.data : (parsed.data.data.web ?? []);
  return rows.flatMap((row) => {
    const result = webResultSchema.safeParse(row);
    if (!result.success) return [];
    const { url, title, description } = result.data;
    return [{ url, title: title ?? undefined, description: description ?? undefined }];
  });
}

/**
 * Reads one page as markdown (main content only). `proxy: "basic"`: LeadGrep does not use
 * Firecrawl's stealth proxies to get past sites that block robots.
 */
export async function scrapePage(http: ServiceHttp, url: string): Promise<ScrapedPage> {
  const parsed = scrapeSchema.safeParse(
    await http(new URL(`${FIRECRAWL_API_BASE}/scrape`), {
      method: "POST",
      body: {
        url,
        formats: ["markdown"],
        onlyMainContent: true,
        proxy: "basic",
        blockAds: true,
        removeBase64Images: true,
        timeout: 30_000,
      },
    }),
  );
  if (!parsed.success) throw unexpected();
  return {
    markdown: parsed.data.data.markdown ?? "",
    metadata: parsed.data.data.metadata ?? {},
  };
}

/** Remaining credits; also checks the key. */
export async function remainingCredits(http: ServiceHttp): Promise<number> {
  const parsed = creditsSchema.safeParse(
    await http(new URL(`${FIRECRAWL_API_BASE}/team/credit-usage`)),
  );
  if (!parsed.success) throw unexpected();
  return parsed.data.data.remainingCredits;
}
