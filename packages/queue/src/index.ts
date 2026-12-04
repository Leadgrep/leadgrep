/**
 * @leadgrep/queue — BullMQ queues, job payload schemas, de-duplication and job schedulers.
 * Processors live in the worker app; this package only defines and enqueues work.
 */
export {
  createRedisConnection,
  pingRedis,
  type RedisConnection,
  type RedisConnectionOptions,
} from "./connection";
export {
  DEFAULT_JOB_OPTIONS,
  JOB_NAMES,
  QUEUE_NAMES,
  QUEUE_PREFIX,
  SCHEDULER_IDS,
  type JobName,
  type QueueName,
} from "./definitions";
export {
  createDiscoveryQueue,
  monitorRunDeduplicationId,
  providerSearchJobId,
} from "./discovery-queue";
export {
  failStaleRunsPayloadSchema,
  InvalidJobPayloadError,
  isJobName,
  JOB_PAYLOAD_SCHEMAS,
  monitorRunPayloadSchema,
  parseJobPayload,
  providerSearchPayloadSchema,
  scheduleDueMonitorsPayloadSchema,
  type JobPayload,
} from "./payloads";
export {
  createQueue,
  createQueues,
  createQueueWorker,
  type CreateQueuesOptions,
  type CreateQueueWorkerOptions,
  type LeadGrepQueues,
} from "./queues";
/** BullMQ types/classes processors need, re-exported so apps share this package's BullMQ copy. */
export { UnrecoverableError, type Job, type Worker } from "bullmq";
export { registerJobSchedulers, type JobSchedulerOptions } from "./schedulers";
