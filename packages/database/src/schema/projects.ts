import { index, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, textArray, updatedAt } from "./_columns";
import { workspaces } from "./workspaces";

export const projects = pgTable(
  "projects",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    website: text("website"),
    description: text("description"),
    productDescription: text("product_description"),
    targetAudience: text("target_audience"),
    idealCustomerProfile: text("ideal_customer_profile"),
    painPoints: textArray("pain_points"),
    competitors: textArray("competitors"),
    keywords: textArray("keywords"),
    excludedKeywords: textArray("excluded_keywords"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("projects_workspace_id_idx").on(t.workspaceId),
    // Target for composite foreign keys that pin children to the project's workspace.
    unique("projects_id_workspace_unique").on(t.id, t.workspaceId),
  ],
);
