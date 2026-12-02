import { connection, NextResponse } from "next/server";

/** Liveness probe for Docker/orchestrators. Dependency checks (DB, Redis) are added with those layers. */
export async function GET() {
  // Opt out of prerendering: a health check must reflect the running process.
  await connection();
  return NextResponse.json({ status: "ok", service: "leadgrep-web" });
}
