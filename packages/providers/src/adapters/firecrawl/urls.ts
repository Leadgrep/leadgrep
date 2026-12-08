import { createHash } from "node:crypto";

/** Query parameters that only track clicks; removed so one page has one URL. */
const TRACKING_PARAM =
  /^(?:utm_[a-z_]+|gclid|fbclid|msclkid|mc_cid|mc_eid|srsltid|ref_src|_hsenc|_hsmi)$/i;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const PRIVATE_SUFFIX = /(?:^|\.)(?:localhost|local|internal|lan|home|arpa|test|invalid)$/;

/** A public DNS name: not an IP address, not `localhost` or a private-use suffix. */
export function isPublicHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host.includes(".") &&
    !host.startsWith("[") &&
    !host.includes(":") &&
    !IPV4.test(host) &&
    !PRIVATE_SUFFIX.test(host)
  );
}

/** A result URL in a stable form, or `null` when it is not a public http(s) page. */
export function normalizeWebUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !isPublicHostname(url.hostname)) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  }
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url;
}

/** The site of a URL without `www.`: `https://www.indiehackers.com/x` → `indiehackers.com`. */
export function siteOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

/** `forum.example.com` is on `example.com`; `notexample.com` is not. */
export function isOnDomain(site: string, domain: string): boolean {
  return site === domain || site.endsWith(`.${domain}`);
}

/** Stable id of a page (hex, 32 characters). */
export function pageKey(url: URL): string {
  return createHash("sha256").update(url.href).digest("hex").slice(0, 32);
}

function isGoogleHost(hostname: string): boolean {
  return /^(?:www\.)?google\.com$/i.test(hostname);
}

/**
 * Firecrawl's search sometimes returns Google redirect links (`google.com/goto?url=…`, encrypted)
 * instead of the page's URL. The page URL is resolved without paying for a scrape: Google answers
 * with a redirect, which is read (not followed). `google.com/url?q=…` carries the URL in the open.
 * Anything else is returned as is; `null` when the link cannot be resolved.
 *
 * When Google answers with a page instead (its "verifying your request" bot check), `google` is
 * marked `challenged` and later links of the run are not resolved: LeadGrep does not try to get
 * past bot checks.
 */
export async function resolveResultUrl(
  raw: string,
  options: {
    fetch?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
    google?: { challenged: boolean };
  } = {},
): Promise<URL | null> {
  const url = normalizeWebUrl(raw);
  if (!url || !isGoogleHost(url.hostname)) return url;

  if (url.pathname === "/url") {
    const target = url.searchParams.get("q") ?? url.searchParams.get("url");
    const resolved = target ? normalizeWebUrl(target) : null;
    return resolved && !isGoogleHost(resolved.hostname) ? resolved : null;
  }
  if (url.pathname !== "/goto" || options.google?.challenged) return null;

  const timeout = AbortSignal.timeout(options.timeoutMs ?? 8_000);
  try {
    const response = await (options.fetch ?? fetch)(url.href, {
      redirect: "manual",
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    await response.body?.cancel().catch(() => undefined);
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) {
      if (options.google) options.google.challenged = true;
      return null;
    }
    const resolved = normalizeWebUrl(new URL(location, url).href);
    return resolved && !isGoogleHost(resolved.hostname) ? resolved : null;
  } catch {
    if (options.signal?.aborted) throw options.signal.reason;
    return null;
  }
}
