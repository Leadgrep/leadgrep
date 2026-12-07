import { z } from "zod";
import { JOB_NAMES, type JobName } from "./definitions";

const id = z.uuid();
const trigger = z.literal(["scheduled", "manual"]);
const providerId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);

export const scheduleDueMonitorsPayloadSchema = z.object({}).strict();

const backfillDays = z.number().int().min(1).max(30).optional();

export const monitorRunPayloadSchema = z
  .object({ workspaceId: id, monitorId: id, trigger, backfillDays })
  .strict();

export const providerSearchPayloadSchema = z
  .object({
    workspaceId: id,
    monitorId: id,
    runId: id,
    provider: providerId,
    trigger,
    backfillDays,
  })
  .strict();

export const failStaleRunsPayloadSchema = z.object({}).strict();

export const JOB_PAYLOAD_SCHEMAS = {
  [JOB_NAMES.scheduleDueMonitors]: scheduleDueMonitorsPayloadSchema,
  [JOB_NAMES.dispatchMonitorRun]: monitorRunPayloadSchema,
  [JOB_NAMES.searchProvider]: providerSearchPayloadSchema,
  [JOB_NAMES.failStaleRuns]: failStaleRunsPayloadSchema,
} as const satisfies Record<JobName, z.ZodType>;

export type JobPayload<N extends JobName> = z.infer<(typeof JOB_PAYLOAD_SCHEMAS)[N]>;

/** Thrown for jobs whose name or payload is invalid. Such jobs must not be retried. */
export class InvalidJobPayloadError extends Error {
  override readonly name = "InvalidJobPayloadError";
  constructor(
    readonly jobName: string,
    readonly issues: string[],
  ) {
    super(`Invalid payload for job "${jobName}": ${issues.join("; ")}`);
  }
}

export function isJobName(name: string): name is JobName {
  return Object.hasOwn(JOB_PAYLOAD_SCHEMAS, name);
}

/** Validates a job payload (on enqueue and again in the worker, since Redis data is untrusted). */
export function parseJobPayload<N extends JobName>(name: N, data: unknown): JobPayload<N> {
  const result = JOB_PAYLOAD_SCHEMAS[name].safeParse(data);
  if (!result.success) {
    throw new InvalidJobPayloadError(
      name,
      result.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
    );
  }
  return result.data as JobPayload<N>;
}
