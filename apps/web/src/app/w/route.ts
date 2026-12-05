import { connection } from "next/server";
import { getContainer } from "@/server/runtime";

/** `/w`: sends the user to their first workspace, to onboarding, or to sign-in. */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const container = getContainer();
  const session = await container.sessions.getSession(request.headers);
  const target = !session
    ? "/sign-in"
    : await container.memberships
        .listUserWorkspaces(session.user.id)
        .then((workspaces) => (workspaces[0] ? `/w/${workspaces[0].slug}` : "/onboarding"));
  // A relative Location: behind Docker or a proxy, request.url holds the server's bind address
  // (e.g. http://0.0.0.0:3000), not the address the browser used.
  return new Response(null, { status: 307, headers: { location: target } });
}
