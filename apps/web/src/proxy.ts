import { hasSessionCookie } from "@leadgrep/auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic redirect to sign-in when there is no session cookie at all. This is only a UX
 * shortcut: every page and API route still validates the session and workspace membership.
 */
export function proxy(request: NextRequest) {
  if (hasSessionCookie(request)) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  url.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/w/:path+", "/onboarding"],
};
