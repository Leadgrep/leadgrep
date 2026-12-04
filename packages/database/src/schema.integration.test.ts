import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  leadEvents,
  leads,
  monitors,
  projects,
  users,
  workspaceMembers,
  workspaces,
} from "./index";
import { createTestDatabase, type TestDatabase } from "./testing";

/** Postgres error code of a failed query (drizzle wraps driver errors in `cause`). */
async function pgErrorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return cause?.code ?? (error as { code?: string }).code;
  }
  return undefined;
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";

describe.skipIf(!process.env.DATABASE_URL)("database schema (integration)", () => {
  let testDb: TestDatabase;

  beforeAll(async () => {
    testDb = await createTestDatabase();
  });

  afterAll(async () => {
    await testDb?.drop();
  });

  async function seedWorkspace(label: string) {
    const { db } = testDb;
    const [user] = await db
      .insert(users)
      .values({ name: label, email: `${label}-${crypto.randomUUID()}@example.test` })
      .returning();
    const [workspace] = await db
      .insert(workspaces)
      .values({
        name: label,
        slug: `${label}-${crypto.randomUUID().slice(0, 8)}`,
        ownerId: user!.id,
      })
      .returning();
    await db
      .insert(workspaceMembers)
      .values({ workspaceId: workspace!.id, userId: user!.id, role: "owner" });
    const [project] = await db
      .insert(projects)
      .values({ workspaceId: workspace!.id, name: `${label} product`, keywords: ["crm"] })
      .returning();
    const [monitor] = await db
      .insert(monitors)
      .values({
        workspaceId: workspace!.id,
        projectId: project!.id,
        name: `${label} monitor`,
        keywords: ["crm alternative"],
        platforms: ["hackernews"],
      })
      .returning();
    return { user: user!, workspace: workspace!, project: project!, monitor: monitor! };
  }

  const leadValues = (
    seed: Awaited<ReturnType<typeof seedWorkspace>>,
    externalId: string,
  ): typeof leads.$inferInsert => ({
    workspaceId: seed.workspace.id,
    projectId: seed.project.id,
    monitorId: seed.monitor.id,
    provider: "hackernews",
    externalId,
    sourceUrl: `https://news.ycombinator.com/item?id=${externalId}`,
    content: "Looking for a CRM alternative",
  });

  it("applies defaults (arrays, status, timestamps, uuid ids)", async () => {
    const seed = await seedWorkspace("defaults");
    expect(seed.project.painPoints).toEqual([]);
    expect(seed.monitor.pollingIntervalMinutes).toBe(60);
    expect(seed.monitor.isActive).toBe(true);
    const [lead] = await testDb.db.insert(leads).values(leadValues(seed, "1")).returning();
    expect(lead).toMatchObject({
      status: "new",
      buyingSignals: [],
      metadata: {},
      intentScore: null,
    });
    expect(lead!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(lead!.discoveredAt).toBeInstanceOf(Date);
  });

  it("rejects the same source item twice in one project", async () => {
    const seed = await seedWorkspace("dedup");
    await testDb.db.insert(leads).values(leadValues(seed, "42"));
    expect(await pgErrorCode(testDb.db.insert(leads).values(leadValues(seed, "42")))).toBe(
      UNIQUE_VIOLATION,
    );

    const inserted = await testDb.db
      .insert(leads)
      .values(leadValues(seed, "42"))
      .onConflictDoNothing({ target: [leads.projectId, leads.provider, leads.externalId] })
      .returning();
    expect(inserted).toHaveLength(0);

    // Same external id from another provider is a different item.
    await testDb.db.insert(leads).values({ ...leadValues(seed, "42"), provider: "reddit" });
  });

  it("allows the same source item in different projects", async () => {
    const a = await seedWorkspace("project-a");
    const b = await seedWorkspace("project-b");
    await testDb.db.insert(leads).values(leadValues(a, "77"));
    await testDb.db.insert(leads).values(leadValues(b, "77"));
  });

  it("enforces workspace isolation at the database level", async () => {
    const a = await seedWorkspace("tenant-a");
    const b = await seedWorkspace("tenant-b");

    // Lead in workspace A pointing at workspace B's project.
    expect(
      await pgErrorCode(
        testDb.db
          .insert(leads)
          .values({ ...leadValues(a, "x1"), projectId: b.project.id, monitorId: null }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);

    // Monitor in workspace A attached to workspace B's project.
    expect(
      await pgErrorCode(
        testDb.db.insert(monitors).values({
          workspaceId: a.workspace.id,
          projectId: b.project.id,
          name: "cross-tenant",
          platforms: ["hackernews"],
        }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);

    // Lead event in workspace B for workspace A's lead.
    const [lead] = await testDb.db.insert(leads).values(leadValues(a, "x2")).returning();
    expect(
      await pgErrorCode(
        testDb.db
          .insert(leadEvents)
          .values({ leadId: lead!.id, workspaceId: b.workspace.id, eventType: "created" }),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
  });

  it("validates intent score range and polling interval", async () => {
    const seed = await seedWorkspace("checks");
    expect(
      await pgErrorCode(
        testDb.db.insert(leads).values({ ...leadValues(seed, "c1"), intentScore: 11 }),
      ),
    ).toBe(CHECK_VIOLATION);
    expect(
      await pgErrorCode(
        testDb.db
          .update(monitors)
          .set({ pollingIntervalMinutes: 7 as 15 })
          .where(eq(monitors.id, seed.monitor.id)),
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it("keeps leads when their monitor is deleted", async () => {
    const seed = await seedWorkspace("monitor-delete");
    const [lead] = await testDb.db.insert(leads).values(leadValues(seed, "m1")).returning();
    await testDb.db.delete(monitors).where(eq(monitors.id, seed.monitor.id));
    const [after] = await testDb.db.select().from(leads).where(eq(leads.id, lead!.id));
    expect(after?.monitorId).toBeNull();
  });

  it("cascades workspace deletion to all workspace data", async () => {
    const seed = await seedWorkspace("cascade");
    const [lead] = await testDb.db.insert(leads).values(leadValues(seed, "d1")).returning();
    await testDb.db
      .insert(leadEvents)
      .values({ leadId: lead!.id, workspaceId: seed.workspace.id, eventType: "created" });

    await testDb.db.delete(workspaces).where(eq(workspaces.id, seed.workspace.id));

    const remaining = await testDb.db.execute<{ count: number }>(sql`
      select
        (select count(*) from projects where workspace_id = ${seed.workspace.id})::int +
        (select count(*) from monitors where workspace_id = ${seed.workspace.id})::int +
        (select count(*) from leads where workspace_id = ${seed.workspace.id})::int +
        (select count(*) from lead_events where workspace_id = ${seed.workspace.id})::int +
        (select count(*) from workspace_members where workspace_id = ${seed.workspace.id})::int
        as count`);
    expect(remaining[0]?.count).toBe(0);
  });

  it("refuses to delete a user who still owns a workspace", async () => {
    const seed = await seedWorkspace("owner");
    expect(await pgErrorCode(testDb.db.delete(users).where(eq(users.id, seed.user.id)))).toBe(
      FOREIGN_KEY_VIOLATION,
    );
  });

  it("updates updatedAt on change", async () => {
    const seed = await seedWorkspace("updated-at");
    await new Promise((resolve) => setTimeout(resolve, 10));
    const [updated] = await testDb.db
      .update(projects)
      .set({ name: "Renamed" })
      .where(and(eq(projects.id, seed.project.id), eq(projects.workspaceId, seed.workspace.id)))
      .returning();
    expect(updated!.updatedAt.getTime()).toBeGreaterThan(seed.project.updatedAt.getTime());
  });
});
