import type { Id, JsonObject } from "./common";
import type { ProviderId } from "./provider";

/** Allowed polling intervals, in minutes. */
export const POLLING_INTERVALS_MINUTES = [15, 30, 60, 180, 360, 720, 1440] as const;
export type PollingIntervalMinutes = (typeof POLLING_INTERVALS_MINUTES)[number];

export interface Monitor {
  id: Id;
  workspaceId: Id;
  projectId: Id;
  name: string;
  description: string | null;
  keywords: string[];
  excludedKeywords: string[];
  /**
   * When set (and there is no boolean query), a post is kept if it mentions any of these instead
   * of one of `keywords`. For providers whose search matches loosely (LinkedIn): search for
   * specific phrases, keep every result that mentions the category.
   */
  matchKeywords: string[];
  /** Websites an open-web search is limited to (bare hostnames); empty: the whole web. */
  domains: string[];
  booleanQuery: string | null;
  /** Provider ids this monitor searches. */
  platforms: ProviderId[];
  pollingIntervalMinutes: PollingIntervalMinutes;
  isActive: boolean;
  lastRunAt: Date | null;
  nextRunAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const MONITOR_RUN_STATUSES = ["queued", "running", "succeeded", "failed"] as const;
export type MonitorRunStatus = (typeof MONITOR_RUN_STATUSES)[number];

/** One execution of a monitor against one provider. */
export interface MonitorRun {
  id: Id;
  monitorId: Id;
  workspaceId: Id;
  provider: ProviderId;
  status: MonitorRunStatus;
  startedAt: Date;
  completedAt: Date | null;
  postsFetched: number;
  postsFiltered: number;
  leadsCreated: number;
  errorMessage: string | null;
  metadata: JsonObject;
}

/** Incremental-sync position for a monitor/provider pair. */
export interface DiscoveryCursor {
  id: Id;
  monitorId: Id;
  provider: ProviderId;
  cursor: string | null;
  lastSeenAt: Date | null;
  updatedAt: Date;
}
