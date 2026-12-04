import {
  INTENT_CATEGORIES,
  LEAD_EVENT_TYPES,
  LEAD_STATUSES,
  MONITOR_RUN_STATUSES,
  PROVIDER_CREDENTIAL_STATUSES,
  WORKSPACE_ROLES,
} from "@leadgrep/types";
import { pgEnum } from "drizzle-orm/pg-core";

// Enum values come from @leadgrep/types so TypeScript and PostgreSQL never drift apart.
// Provider ids are intentionally NOT an enum: other distributions register additional providers.
export const workspaceRole = pgEnum("workspace_role", WORKSPACE_ROLES);
export const leadStatus = pgEnum("lead_status", LEAD_STATUSES);
export const intentCategory = pgEnum("intent_category", INTENT_CATEGORIES);
export const leadEventType = pgEnum("lead_event_type", LEAD_EVENT_TYPES);
export const monitorRunStatus = pgEnum("monitor_run_status", MONITOR_RUN_STATUSES);
export const providerCredentialStatus = pgEnum(
  "provider_credential_status",
  PROVIDER_CREDENTIAL_STATUSES,
);
