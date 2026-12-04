import type { Id, Workspace } from "@leadgrep/types";
import {
  createWorkspaceSchema,
  slugify,
  updateWorkspaceSchema,
  type CreateWorkspaceInput,
  type UpdateWorkspaceInput,
} from "@leadgrep/validation";
import { ConflictError, NotFoundError } from "../errors";
import type { CoreDependencies } from "./dependencies";

const MAX_SLUG_ATTEMPTS = 20;

export function createWorkspaceService(deps: Pick<CoreDependencies, "repositories">) {
  const { workspaces } = deps.repositories;

  async function findAvailableSlug(base: string): Promise<string> {
    if (!(await workspaces.isSlugTaken(base))) return base;
    for (let suffix = 2; suffix <= MAX_SLUG_ATTEMPTS; suffix += 1) {
      const candidate = `${base.slice(0, 44)}-${suffix}`;
      if (!(await workspaces.isSlugTaken(candidate))) return candidate;
    }
    return `${base.slice(0, 40)}-${crypto.randomUUID().slice(0, 6)}`;
  }

  return {
    /** Creates a workspace owned by `ownerId`. Without an explicit slug, a free one is derived from the name. */
    async createWorkspace(ownerId: Id, input: CreateWorkspaceInput): Promise<Workspace> {
      const data = createWorkspaceSchema.parse(input);
      let slug: string;
      if (data.slug) {
        if (await workspaces.isSlugTaken(data.slug)) {
          throw new ConflictError("This workspace URL is already taken");
        }
        slug = data.slug;
      } else {
        slug = await findAvailableSlug(slugify(data.name));
      }
      return workspaces.createWithOwner({ name: data.name, slug, ownerId });
    },

    async getWorkspace(workspaceId: Id): Promise<Workspace> {
      const workspace = await workspaces.findById(workspaceId);
      if (!workspace) throw new NotFoundError("Workspace");
      return workspace;
    },

    async updateWorkspace(workspaceId: Id, input: UpdateWorkspaceInput): Promise<Workspace> {
      const data = updateWorkspaceSchema.parse(input);
      const current = await workspaces.findById(workspaceId);
      if (!current) throw new NotFoundError("Workspace");
      if (data.slug && data.slug !== current.slug && (await workspaces.isSlugTaken(data.slug))) {
        throw new ConflictError("This workspace URL is already taken");
      }
      const updated = await workspaces.update(workspaceId, data);
      if (!updated) throw new NotFoundError("Workspace");
      return updated;
    },
  };
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>;
