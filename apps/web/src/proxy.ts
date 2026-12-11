import { hasSessionCookie } from "@leadgrep/auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { resolveSiteHosts, routeRequest, type SiteHosts } from "@/lib/site-hosts";

let hosts: SiteHosts | null | undefined;

/**
 * 1. With a separate marketing host (`MARKETING_URL`), sends app paths on it to `APP_URL` and
 *    `/` on the app host into the app.
 * 2. Optimistic redirect to sign-in when there is no session cookie at all. This is only a UX
 *    shortcut: every page and API route still validates the session and workspace membership.
 */
export function proxy(request: NextRequest) {
  hosts ??= resolveSiteHosts({
    APP_URL: process.env.APP_URL,
    MARKETING_URL: process.env.MARKETING_URL,
  });
  const route = routeRequest(hosts, {
    // Behind a proxy chain the first forwarded host is the one the browser used.
    host:
      (
        request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
        request.headers.get("host")
      )?.toLowerCase() ?? null,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    hasSession: hasSessionCookie(request),
  });
  switch (route.action) {
    case "continue":
      return NextResponse.next();
    case "redirect":
      return NextResponse.redirect(route.location, 307);
    case "sign-in": {
      const url = new URL("/sign-in", request.url);
      url.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(url);
    }
  }
}

export const config = {
  // Pages and API routes; not build assets or files such as favicon.ico.
  matcher: ["/((?!_next/static|_next/image|.*\\.[A-Za-z0-9]+$).*)"],
};
