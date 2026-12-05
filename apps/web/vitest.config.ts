import path from "node:path";
import { createVitestConfig } from "@leadgrep/config/vitest";

const base = createVitestConfig(import.meta.dirname);
const alias = {
  "@": path.join(import.meta.dirname, "src"),
  "server-only": path.join(import.meta.dirname, "src/test/server-only-stub.ts"),
};

/** The shared unit/integration projects, plus the `@/` path alias and a `server-only` stub. */
export default {
  ...base,
  test: {
    ...base.test,
    projects: base.test?.projects?.map((project: unknown) =>
      typeof project === "object" ? { ...project, resolve: { alias } } : project,
    ),
  },
} satisfies ReturnType<typeof createVitestConfig>;
