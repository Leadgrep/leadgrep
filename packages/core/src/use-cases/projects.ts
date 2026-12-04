import type { Id, Page, PageRequest, Project } from "@leadgrep/types";
import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type UpdateProjectInput,
} from "@leadgrep/validation";
import { NotFoundError } from "../errors";
import type { CoreDependencies } from "./dependencies";

export function createProjectService(deps: Pick<CoreDependencies, "repositories">) {
  const { projects } = deps.repositories;

  return {
    async createProject(workspaceId: Id, input: CreateProjectInput): Promise<Project> {
      return projects.create(workspaceId, createProjectSchema.parse(input));
    },

    async getProject(workspaceId: Id, projectId: Id): Promise<Project> {
      const project = await projects.findById(workspaceId, projectId);
      if (!project) throw new NotFoundError("Project");
      return project;
    },

    listProjects(workspaceId: Id, page: PageRequest): Promise<Page<Project>> {
      return projects.list(workspaceId, page);
    },

    async updateProject(
      workspaceId: Id,
      projectId: Id,
      input: UpdateProjectInput,
    ): Promise<Project> {
      const updated = await projects.update(
        workspaceId,
        projectId,
        updateProjectSchema.parse(input),
      );
      if (!updated) throw new NotFoundError("Project");
      return updated;
    },

    /** Deletes the project with its monitors and leads. */
    async deleteProject(workspaceId: Id, projectId: Id): Promise<void> {
      if (!(await projects.delete(workspaceId, projectId))) throw new NotFoundError("Project");
    },
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;
