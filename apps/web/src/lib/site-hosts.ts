/**
 * Optional split between the marketing site and the app, e.g. marketing on `example.com` and the
 * app on `app.example.com`. Enabled when `MARKETING_URL` is set to a different host than
 * `APP_URL`; otherwise one host serves everything (the default for self-hosting).
 */
export interface SiteHosts {
  app: URL;
  /** Null when there is no separate marketing host. */
  marketing: URL | null;
}

/** Paths that belong to the app. Everything else (the landing page, assets) is marketing. */
const APP_PATH_PREFIXES = ["/w", "/onboarding", "/sign-in", "/sign-up", "/api"];

/** Served on every host: container and load-balancer health checks use whatever host they like. */
const ANY_HOST_PATHS = new Set(["/api/health"]);

/** Paths that need a session cookie; without one the user is sent to sign-in. */
const SIGNED_IN_PATH = /^\/(w\/.+|onboarding)$/;

function parseUrl(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

/** Reads `APP_URL` and `MARKETING_URL`. Returns null when `APP_URL` is missing or invalid. */
export function resolveSiteHosts(env: {
  APP_URL?: string;
  MARKETING_URL?: string;
}): SiteHosts | null {
  const app = parseUrl(env.APP_URL);
  if (!app) return null;
  const marketing = parseUrl(env.MARKETING_URL);
  return { app, marketing: marketing && marketing.host !== app.host ? marketing : null };
}

/** The same path and query on another origin. Set field by field, so no path can change the host. */
function onHost(origin: URL, pathname: string, search: string): string {
  const url = new URL(origin.origin);
  url.pathname = pathname;
  url.search = search;
  return url.href;
}

export function isAppPath(pathname: string): boolean {
  return APP_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export type SiteRoute =
  { action: "continue" } | { action: "redirect"; location: string } | { action: "sign-in" };

/**
 * What to do with a request, given the host the browser used (`Host` or `X-Forwarded-Host`).
 * Requests on any other host (an IP address, a container name) are never moved between hosts.
 */
export function routeRequest(
  hosts: SiteHosts | null,
  request: { host: string | null; pathname: string; search: string; hasSession: boolean },
): SiteRoute {
  const { host, pathname, search } = request;
  const marketing = hosts?.marketing;
  if (hosts && marketing && host && !ANY_HOST_PATHS.has(pathname)) {
    if (host === marketing.host && isAppPath(pathname)) {
      return { action: "redirect", location: onHost(hosts.app, pathname, search) };
    }
    // The app host opens the app: `/w` picks the workspace, onboarding or sign-in.
    if (host === hosts.app.host && pathname === "/") {
      return { action: "redirect", location: onHost(hosts.app, "/w", search) };
    }
  }
  if (SIGNED_IN_PATH.test(pathname) && !request.hasSession) return { action: "sign-in" };
  return { action: "continue" };
}
