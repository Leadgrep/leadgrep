import { createServer, type Server } from "node:http";

export type HealthCheck = () => Promise<boolean>;

export interface HealthReport {
  status: "ok" | "degraded" | "shutting_down";
  checks: Record<string, "ok" | "failing">;
}

const CHECK_TIMEOUT_MS = 3_000;

async function runCheck(check: HealthCheck): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      check(),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), CHECK_TIMEOUT_MS);
      }),
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function evaluateHealth(
  checks: Record<string, HealthCheck>,
  shuttingDown: boolean,
): Promise<HealthReport> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => [name, await runCheck(check)] as const),
  );
  const healthy = entries.every(([, ok]) => ok);
  return {
    status: shuttingDown ? "shutting_down" : healthy ? "ok" : "degraded",
    checks: Object.fromEntries(entries.map(([name, ok]) => [name, ok ? "ok" : "failing"])),
  };
}

/**
 * Minimal HTTP health endpoint for container orchestrators:
 * `GET /health` → 200 when every dependency answers, 503 otherwise (or while shutting down).
 * Responses contain only check names and states — never connection details.
 */
export function createHealthServer(options: {
  checks: Record<string, HealthCheck>;
  isShuttingDown: () => boolean;
}): Server {
  return createServer((request, response) => {
    const path = request.url?.split("?")[0];
    if (request.method !== "GET" || (path !== "/health" && path !== "/healthz")) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "not_found" }));
      return;
    }
    void evaluateHealth(options.checks, options.isShuttingDown()).then((report) => {
      response.writeHead(report.status === "ok" ? 200 : 503, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      response.end(JSON.stringify(report));
    });
  });
}
