/**
 * Local development seed: a login, a "Development" workspace, a clearly labelled example project
 * and a PAUSED example monitor. It creates no leads: leads only ever come from real discovery.
 *
 * Idempotent: re-running reuses existing records. Refuses to run when NODE_ENV=production.
 *
 *   pnpm db:migrate && pnpm db:seed
 *
 * Optional: SEED_USER_EMAIL, SEED_USER_PASSWORD (defaults below are for local use only).
 */
import { createAuth } from "@leadgrep/auth";
import { createMonitorService, createProjectService, createWorkspaceService } from "@leadgrep/core";
import {
  and,
  createDatabase,
  createRepositories,
  eq,
  monitors,
  projects,
  users,
  workspaces,
} from "@leadgrep/database";
import { parseServerEnv } from "@leadgrep/env";

const WORKSPACE_NAME = "Development";
const PROJECT_NAME = "Example project (seed data)";
const MONITOR_NAME = "Example monitor (paused)";

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to seed: NODE_ENV is 'production'. The seed is for local development only.",
    );
  }
  const env = parseServerEnv(process.env);
  const email = (process.env.SEED_USER_EMAIL ?? "dev@example.com").toLowerCase();
  const password = process.env.SEED_USER_PASSWORD ?? "leadgrep-dev-password";

  const { db, close } = createDatabase(env.DATABASE_URL, {
    max: 2,
    applicationName: "leadgrep-seed",
  });
  try {
    const repositories = createRepositories(db);

    // 1. Login (through Better Auth, so the password is hashed exactly as on sign-up).
    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    let createdUser = false;
    if (!user) {
      const auth = createAuth({
        db,
        secret: env.AUTH_SECRET,
        baseURL: env.APP_URL,
        rateLimit: false,
      });
      await auth.api.signUpEmail({ body: { name: "Developer", email, password } });
      [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      createdUser = true;
    }
    if (!user) throw new Error("Could not create the development user");

    // 2. Workspace owned by the user.
    let [workspace] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.ownerId, user.id), eq(workspaces.name, WORKSPACE_NAME)))
      .limit(1);
    workspace ??= await createWorkspaceService({ repositories }).createWorkspace(user.id, {
      name: WORKSPACE_NAME,
    });

    // 3. Example project, labelled as seed data.
    let [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.workspaceId, workspace.id), eq(projects.name, PROJECT_NAME)))
      .limit(1);
    project ??= await createProjectService({ repositories }).createProject(workspace.id, {
      name: PROJECT_NAME,
      description:
        "Seed data for local development. Describe your real product here, or delete this project.",
      targetAudience: "Small teams evaluating tools in this space",
      painPoints: ["Too expensive", "Hard to set up"],
      competitors: [],
      keywords: ["looking for a tool", "alternative to"],
      excludedKeywords: ["hiring"],
    });

    // 4. Paused monitor: nothing runs until you review and resume it.
    let [monitor] = await db
      .select()
      .from(monitors)
      .where(and(eq(monitors.projectId, project.id), eq(monitors.name, MONITOR_NAME)))
      .limit(1);
    monitor ??= await createMonitorService({ repositories }).createMonitor(workspace.id, {
      projectId: project.id,
      name: MONITOR_NAME,
      description: "Seed data. Edit the keywords for your product, then resume.",
      keywords: ["alternative to"],
      excludedKeywords: ["hiring"],
      platforms: ["hackernews"],
      pollingIntervalMinutes: 60,
      isActive: false,
    });

    console.log(
      [
        "LeadGrep development seed complete.",
        `  Login:     ${email}${createdUser ? ` / ${password}` : " (existing user, password unchanged)"}`,
        `  Workspace: ${workspace.name} (/${workspace.slug})`,
        `  Project:   ${project.name}`,
        `  Monitor:   ${monitor.name} [${monitor.isActive ? "active" : "paused"}]`,
        "  No leads were created: leads come only from real discovery runs.",
      ].join("\n"),
    );
  } finally {
    await close();
  }
}

seed().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
