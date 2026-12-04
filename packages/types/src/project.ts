import type { Id } from "./common";

/** A product or service the user wants to find leads for. */
export interface Project {
  id: Id;
  workspaceId: Id;
  name: string;
  website: string | null;
  /** Short internal description of the project. */
  description: string | null;
  /** What the product does — used as context for AI intent scoring. */
  productDescription: string | null;
  targetAudience: string | null;
  idealCustomerProfile: string | null;
  painPoints: string[];
  competitors: string[];
  keywords: string[];
  excludedKeywords: string[];
  createdAt: Date;
  updatedAt: Date;
}
