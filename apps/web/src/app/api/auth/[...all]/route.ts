import { getContainer } from "@/server/runtime";

/** Better Auth endpoints (sign-up, sign-in, sign-out, session). CSRF/origin checks are built in. */
export function GET(request: Request): Promise<Response> {
  return getContainer().auth.handler(request);
}

export function POST(request: Request): Promise<Response> {
  return getContainer().auth.handler(request);
}
