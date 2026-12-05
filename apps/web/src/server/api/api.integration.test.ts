import { randomBytes } from "node:crypto";
import { noopLogger, type DiscoveryQueue } from "@leadgrep/core";
import { createRepositories, workspaceMembers } from "@leadgrep/database";
import { createTestDatabase, type TestDatabase } from "@leadgrep/database/testing";
import { createMemoryRateLimiter } from "@leadgrep/security";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as meRoute from "@/app/api/v1/me/route";
import * as systemRoute from "@/app/api/v1/system/route";
import * as leadEventsRoute from "@/app/api/v1/workspaces/[workspaceId]/leads/[leadId]/events/route";
import * as leadRoute from "@/app/api/v1/workspaces/[workspaceId]/leads/[leadId]/route";
import * as leadsRoute from "@/app/api/v1/workspaces/[workspaceId]/leads/route";
import * as pauseRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/[monitorId]/pause/route";
import * as resumeRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/[monitorId]/resume/route";
import * as monitorRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/[monitorId]/route";
import * as runRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/[monitorId]/run/route";
import * as runsRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/[monitorId]/runs/route";
import * as monitorsRoute from "@/app/api/v1/workspaces/[workspaceId]/monitors/route";
import * as projectRoute from "@/app/api/v1/workspaces/[workspaceId]/projects/[projectId]/route";
import * as projectsRoute from "@/app/api/v1/workspaces/[workspaceId]/projects/route";
import * as credentialsRoute from "@/app/api/v1/workspaces/[workspaceId]/providers/[providerId]/credentials/route";
import * as providersRoute from "@/app/api/v1/workspaces/[workspaceId]/providers/route";
import * as workspaceRoute from "@/app/api/v1/workspaces/[workspaceId]/route";
import * as statsRoute from "@/app/api/v1/workspaces/[workspaceId]/stats/route";
import * as workspacesRoute from "@/app/api/v1/workspaces/route";
import { createServerContainer, type ServerContainer } from "../container";
import { setContainerForTesting } from "../runtime";

// Handlers are called directly, outside a Next.js request, where `connection()` (which only opts the
// route out of build-time prerendering) would throw. Everything else in `next/server` is real.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));

const APP_URL = "http://localhost:3000";

type Handler = (request: Request, context: { params: Promise<never> }) => Promise<Response>;

interface CallOptions {
  method?: string;
  path?: string;
  params?: Record<string, string>;
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  contentType?: string;
}

async function call(handler: unknown, options: CallOptions = {}) {
  const method = options.method ?? "GET";
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (method !== "GET" && options.origin !== null) headers.set("origin", options.origin ?? APP_URL);
  let body: string | undefined;
  if (options.body !== undefined) {
    headers.set("content-type", options.contentType ?? "application/json");
    body = typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }
  const response = await (handler as Handler)(
    new Request(`${APP_URL}${options.path ?? "/api/v1/test"}`, { method, headers, body }),
    { params: Promise.resolve((options.params ?? {}) as never) },
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    json: text ? JSON.parse(text) : null,
  };
}

async function signUp(name: string, email: string): Promise<string> {
  const response = await authRoute.POST(
    new Request(`${APP_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: APP_URL },
      body: JSON.stringify({ name, email, password: "correct horse battery staple" }),
    }),
  );
  expect(response.status).toBe(200);
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

describe.skipIf(!process.env.DATABASE_URL)("REST API (integration)", () => {
  let testDb: TestDatabase;
  let container: ServerContainer;
  const enqueueMonitorRun = vi.fn<DiscoveryQueue["enqueueMonitorRun"]>(async () => ({
    jobId: "job-1",
    deduplicated: false,
  }));

  let ada: string; // owner of workspace A
  let bob: string; // owner of workspace B, later a plain member of A
  let workspaceA: string;
  let workspaceB: string;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    container = createServerContainer({
      db: testDb.db,
      authSecret: randomBytes(32).toString("base64"),
      appUrl: APP_URL,
      encryptionKey: randomBytes(32).toString("base64"),
      ai: { AI_PROVIDER: "gemini" },
      enableMockProvider: false,
      queue: { enqueueMonitorRun, enqueueProviderSearch: vi.fn() },
      writeRateLimiter: createMemoryRateLimiter({ limit: 10_000, windowMs: 60_000 }),
      logger: noopLogger,
      authRateLimit: false,
    });
    setContainerForTesting(container);

    ada = await signUp("Ada", "ada@example.test");
    bob = await signUp("Bob", "bob@example.test");
    workspaceA = (
      await call(workspacesRoute.POST, { method: "POST", cookie: ada, body: { name: "Acme" } })
    ).json.data.id;
    workspaceB = (
      await call(workspacesRoute.POST, { method: "POST", cookie: bob, body: { name: "Bobco" } })
    ).json.data.id;
  });

  afterAll(async () => {
    setContainerForTesting(undefined);
    await testDb?.drop();
  });

  beforeEach(() => enqueueMonitorRun.mockClear());

  describe("authentication and workspaces", () => {
    it("rejects requests without a session", async () => {
      const response = await call(meRoute.GET);
      expect(response.status).toBe(401);
      expect(response.json).toEqual({
        error: { code: "unauthenticated", message: "Authentication required" },
      });
    });

    it("returns the user with their workspaces and roles", async () => {
      const { json } = await call(meRoute.GET, { cookie: ada });
      expect(json.data.user).toMatchObject({ name: "Ada", email: "ada@example.test" });
      expect(json.data.workspaces).toEqual([
        expect.objectContaining({ id: workspaceA, name: "Acme", slug: "acme", role: "owner" }),
      ]);
      const workspace = await call(workspaceRoute.GET, {
        cookie: ada,
        params: { workspaceId: workspaceA },
      });
      expect(workspace.json.data.permissions).toContain("providers:manage");
    });

    it("hides other workspaces behind 404, including malformed ids", async () => {
      for (const workspaceId of [workspaceB, "not-a-uuid"]) {
        const response = await call(projectsRoute.GET, { cookie: ada, params: { workspaceId } });
        expect(response.status).toBe(404);
        expect(response.json.error.code).toBe("workspace_not_found");
      }
    });

    it("reports AI status without any key material", async () => {
      const { json } = await call(systemRoute.GET, { cookie: ada });
      expect(json.data).toEqual({
        ai: { configured: false, provider: "gemini", reason: "GEMINI_API_KEY is not set" },
        mockProviderEnabled: false,
      });
    });
  });

  describe("request safety", () => {
    it("rejects cross-site writes, wrong content types and bad JSON", async () => {
      const base = { method: "POST", cookie: ada, params: { workspaceId: workspaceA } };
      const crossSite = await call(projectsRoute.POST, {
        ...base,
        body: { name: "X" },
        origin: "https://evil.example",
      });
      expect(crossSite.status).toBe(403);
      expect(crossSite.json.error.code).toBe("forbidden_origin");

      const form = await call(projectsRoute.POST, {
        ...base,
        body: "name=X",
        contentType: "text/plain",
      });
      expect(form.status).toBe(415);

      const broken = await call(projectsRoute.POST, { ...base, body: "{" });
      expect(broken.status).toBe(400);
      expect(broken.json.error.code).toBe("invalid_json");
    });

    it("rate-limits writes per user", async () => {
      setContainerForTesting({
        ...container,
        writeRateLimiter: createMemoryRateLimiter({ limit: 1, windowMs: 60_000 }),
      });
      try {
        const request = {
          method: "POST",
          cookie: ada,
          params: { workspaceId: workspaceA },
          body: { name: "P" },
        };
        expect((await call(projectsRoute.POST, request)).status).toBe(201);
        const limited = await call(projectsRoute.POST, request);
        expect(limited.status).toBe(429);
        expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
      } finally {
        setContainerForTesting(container);
      }
    });
  });

  describe("projects and monitors", () => {
    let projectId: string;
    let monitorId: string;
    const ws = () => ({ cookie: ada, params: { workspaceId: workspaceA } });

    it("validates and creates projects", async () => {
      const invalid = await call(projectsRoute.POST, {
        ...ws(),
        method: "POST",
        body: { name: " " },
      });
      expect(invalid.status).toBe(400);
      expect(invalid.json.error.fields.name).toEqual(["Name is required"]);

      const created = await call(projectsRoute.POST, {
        ...ws(),
        method: "POST",
        body: { name: "Pipeline CRM", website: "pipeline.example", keywords: ["crm", "CRM", " "] },
      });
      expect(created.status).toBe(201);
      expect(created.json.data).toMatchObject({
        name: "Pipeline CRM",
        website: "https://pipeline.example",
        keywords: ["crm"],
      });
      projectId = created.json.data.id;

      const updated = await call(projectRoute.PATCH, {
        cookie: ada,
        method: "PATCH",
        params: { workspaceId: workspaceA, projectId },
        body: { productDescription: "A simple CRM" },
      });
      expect(updated.json.data.productDescription).toBe("A simple CRM");

      const list = await call(projectsRoute.GET, ws());
      expect(list.json.pagination).toMatchObject({ page: 1, total: 2 });
    });

    it("rejects invalid boolean queries and unknown providers with field errors", async () => {
      const body = { projectId, name: "CRM", keywords: ["crm"], platforms: ["hackernews"] };
      const badQuery = await call(monitorsRoute.POST, {
        ...ws(),
        method: "POST",
        body: { ...body, booleanQuery: '("crm" OR' },
      });
      expect(badQuery.status).toBe(422);
      expect(Object.keys(badQuery.json.error.fields)).toEqual(["booleanQuery"]);

      const unknown = await call(monitorsRoute.POST, {
        ...ws(),
        method: "POST",
        body: { ...body, platforms: ["myspace"] },
      });
      expect(unknown.status).toBe(422);
      expect(unknown.json.error.fields.platforms).toEqual(["Unknown provider: myspace"]);
    });

    it("creates, pauses, resumes and runs a monitor", async () => {
      const created = await call(monitorsRoute.POST, {
        ...ws(),
        method: "POST",
        body: {
          projectId,
          name: "CRM",
          keywords: ["crm alternative"],
          platforms: ["hackernews"],
          isActive: false,
        },
      });
      expect(created.status).toBe(201);
      monitorId = created.json.data.id;
      const params = { workspaceId: workspaceA, monitorId };

      expect(
        (await call(resumeRoute.POST, { cookie: ada, method: "POST", params })).json.data.isActive,
      ).toBe(true);
      expect(
        (await call(pauseRoute.POST, { cookie: ada, method: "POST", params })).json.data,
      ).toMatchObject({
        isActive: false,
        nextRunAt: null,
      });

      const run = await call(runRoute.POST, { cookie: ada, method: "POST", params });
      expect(run.status).toBe(202);
      expect(enqueueMonitorRun).toHaveBeenCalledWith({
        workspaceId: workspaceA,
        monitorId,
        trigger: "manual",
      });

      const runs = await call(runsRoute.GET, { cookie: ada, params });
      expect(runs.json).toEqual({
        data: [],
        pagination: { page: 1, pageSize: 25, total: 0, totalPages: 1 },
      });

      const filtered = await call(monitorsRoute.GET, {
        ...ws(),
        path: `/x?projectId=${projectId}&isActive=false`,
      });
      expect(filtered.json.data.map((m: { id: string }) => m.id)).toEqual([monitorId]);
    });

    it("returns 404 for unknown and malformed ids", async () => {
      for (const id of [crypto.randomUUID(), "1 or 1=1"]) {
        const response = await call(monitorRoute.GET, {
          cookie: ada,
          params: { workspaceId: workspaceA, monitorId: id },
        });
        expect(response.status).toBe(404);
        expect(response.json.error).toEqual({ code: "not_found", message: "Monitor not found" });
      }
    });

    describe("leads", () => {
      let leadId: string;

      beforeAll(async () => {
        const [lead] = await createRepositories(testDb.db).leads.insertMany([
          {
            workspaceId: workspaceA,
            projectId,
            monitorId,
            provider: "hackernews",
            externalId: "hn-1",
            sourceUrl: "https://news.ycombinator.com/item?id=1",
            authorName: "pg",
            authorHandle: "pg",
            authorProfileUrl: null,
            title: null,
            content: "Looking for a CRM alternative",
            publishedAt: new Date(),
            intentScore: 8,
            intentCategory: "seeking_recommendation",
            intentReason: "Asks for recommendations",
            painPointSummary: null,
            buyingSignals: ["asks for recommendations"],
            relevanceSummary: null,
            metadata: {},
          },
        ]);
        leadId = lead!.id;
      });

      it("filters the inbox", async () => {
        const high = await call(leadsRoute.GET, {
          ...ws(),
          path: "/x?minScore=7&providers=hackernews&sort=score",
        });
        expect(high.json.data.map((l: { id: string }) => l.id)).toEqual([leadId]);
        const none = await call(leadsRoute.GET, { ...ws(), path: "/x?minScore=9" });
        expect(none.json.pagination.total).toBe(0);
        const invalid = await call(leadsRoute.GET, { ...ws(), path: "/x?minScore=11" });
        expect(invalid.status).toBe(400);
      });

      it("changes status and records who did it", async () => {
        const params = { workspaceId: workspaceA, leadId };
        const updated = await call(leadRoute.PATCH, {
          cookie: ada,
          method: "PATCH",
          params,
          body: { status: "contacted" },
        });
        expect(updated.json.data.status).toBe("contacted");

        const invalid = await call(leadRoute.PATCH, {
          cookie: ada,
          method: "PATCH",
          params,
          body: { status: "sold" },
        });
        expect(invalid.status).toBe(400);

        const events = await call(leadEventsRoute.GET, { cookie: ada, params });
        expect(events.json.data).toEqual([
          expect.objectContaining({
            eventType: "status_changed",
            metadata: { from: "new", to: "contacted" },
          }),
        ]);
      });

      it("never exposes a lead to another workspace", async () => {
        const response = await call(leadRoute.GET, {
          cookie: bob,
          params: { workspaceId: workspaceA, leadId },
        });
        expect(response.status).toBe(404);
      });
    });

    it("reports zero-filled statistics and rejects unknown time zones", async () => {
      const stats = await call(statsRoute.GET, { ...ws(), path: "/x?timezone=Europe/Berlin" });
      expect(stats.json.data).toMatchObject({
        totalLeads: 1,
        highIntentLeads: 1,
        activeMonitors: 0,
      });
      expect(stats.json.data.scoreDistribution).toHaveLength(10);
      expect((await call(statsRoute.GET, { ...ws(), path: "/x?timezone=Mars/Base" })).status).toBe(
        400,
      );
    });

    it("deletes a project with its monitors", async () => {
      const params = { workspaceId: workspaceA, projectId };
      expect(
        (await call(projectRoute.DELETE, { cookie: ada, method: "DELETE", params })).status,
      ).toBe(204);
      expect(
        (
          await call(monitorRoute.GET, {
            cookie: ada,
            params: { workspaceId: workspaceA, monitorId },
          })
        ).status,
      ).toBe(404);
    });
  });

  describe("providers and roles", () => {
    it("lists providers without secrets and refuses credentials for keyless providers", async () => {
      const { json } = await call(providersRoute.GET, {
        cookie: ada,
        params: { workspaceId: workspaceA },
      });
      expect(json.data).toEqual([
        expect.objectContaining({
          id: "hackernews",
          requiresCredentials: false,
          connection: expect.objectContaining({ connected: false }),
        }),
      ]);
      const put = await call(credentialsRoute.PUT, {
        cookie: ada,
        method: "PUT",
        params: { workspaceId: workspaceA, providerId: "hackernews" },
        body: { apiKey: "secret-value-123" },
      });
      expect(put.status).toBe(422);
      expect(JSON.stringify(put.json)).not.toContain("secret-value-123");
    });

    it("lets members read but not manage providers or the workspace", async () => {
      await testDb.db.insert(workspaceMembers).values({
        workspaceId: workspaceA,
        userId: (await call(meRoute.GET, { cookie: bob })).json.data.user.id,
        role: "member",
      });
      const params = { workspaceId: workspaceA };

      expect((await call(projectsRoute.GET, { cookie: bob, params })).status).toBe(200);
      const manage = await call(credentialsRoute.DELETE, {
        cookie: bob,
        method: "DELETE",
        params: { ...params, providerId: "hackernews" },
      });
      expect(manage.status).toBe(403);
      expect(manage.json.error.code).toBe("forbidden");
      const rename = await call(workspaceRoute.PATCH, {
        cookie: bob,
        method: "PATCH",
        params,
        body: { name: "Mine" },
      });
      expect(rename.status).toBe(403);
    });
  });
});
