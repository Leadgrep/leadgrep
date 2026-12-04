import { z } from "zod";
import { nullableText, stringList, websiteUrl } from "./common";

const keywordList = stringList({ maxItems: 50, maxLength: 100 });
const shortList = stringList({ maxItems: 20, maxLength: 200 });

/** Field rules shared by create and update. No defaults here — updates must not reset fields. */
const projectFields = {
  name: z.string().trim().min(1, "Name is required").max(120),
  website: websiteUrl,
  description: nullableText(2000),
  productDescription: nullableText(4000),
  targetAudience: nullableText(2000),
  idealCustomerProfile: nullableText(2000),
  painPoints: shortList,
  competitors: shortList,
  keywords: keywordList,
  excludedKeywords: keywordList,
};

export const createProjectSchema = z.object({
  ...projectFields,
  website: projectFields.website.default(null),
  description: projectFields.description.default(null),
  productDescription: projectFields.productDescription.default(null),
  targetAudience: projectFields.targetAudience.default(null),
  idealCustomerProfile: projectFields.idealCustomerProfile.default(null),
  painPoints: projectFields.painPoints.default([]),
  competitors: projectFields.competitors.default([]),
  keywords: projectFields.keywords.default([]),
  excludedKeywords: projectFields.excludedKeywords.default([]),
});

export const updateProjectSchema = z
  .object(projectFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, "No fields to update");

/** What callers send (fields with defaults are optional). */
export type CreateProjectInput = z.input<typeof createProjectSchema>;
/** Validated, normalized result of parsing `CreateProjectInput`. */
export type CreateProjectData = z.output<typeof createProjectSchema>;
/** What callers send (fields with defaults are optional). */
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;
/** Validated, normalized result of parsing `UpdateProjectInput`. */
export type UpdateProjectData = z.output<typeof updateProjectSchema>;
