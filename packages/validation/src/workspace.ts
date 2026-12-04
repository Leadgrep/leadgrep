import { WORKSPACE_ROLES } from "@leadgrep/types";
import { z } from "zod";

export const workspaceSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens");

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  slug: workspaceSlugSchema.optional(),
});

export const updateWorkspaceSchema = createWorkspaceSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "No fields to update");

export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);

/** Validates an IANA timezone name using the runtime's Intl database. */
export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Unknown timezone");

export const updateUserSettingsSchema = z
  .object({
    timezone: timezoneSchema,
    preferences: z.record(z.string().max(64), z.unknown()),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "No fields to update");

/** Turns a display name into a URL-safe slug candidate (uniqueness is checked by the caller). */
export function slugify(input: string): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug.length >= 2 ? slug : "workspace";
}

/** What callers send (fields with defaults are optional). */
export type CreateWorkspaceInput = z.input<typeof createWorkspaceSchema>;
/** Validated, normalized result of parsing `CreateWorkspaceInput`. */
export type CreateWorkspaceData = z.output<typeof createWorkspaceSchema>;
/** What callers send (fields with defaults are optional). */
export type UpdateWorkspaceInput = z.input<typeof updateWorkspaceSchema>;
/** Validated, normalized result of parsing `UpdateWorkspaceInput`. */
export type UpdateWorkspaceData = z.output<typeof updateWorkspaceSchema>;
/** What callers send (fields with defaults are optional). */
export type UpdateUserSettingsInput = z.input<typeof updateUserSettingsSchema>;
/** Validated, normalized result of parsing `UpdateUserSettingsInput`. */
export type UpdateUserSettingsData = z.output<typeof updateUserSettingsSchema>;
