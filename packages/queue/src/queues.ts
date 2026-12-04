import { Queue, Worker, type Job } from "bullmq";
import type { RedisConnection } from "./connection";
import { DEFAULT_JOB_OPTIONS, QUEUE_NAMES, QUEUE_PREFIX, type QueueName } from "./definitions";

export type LeadGrepQueues = { [K in keyof typeof QUEUE_NAMES]: Queue } & {
  /** Closes the queues (not the shared Redis connection, which the caller owns). */
  close(): Promise<void>;
};

export interface CreateQueuesOptions {
  /** Redis key prefix; override in tests to isolate runs. */
  prefix?: string;
}

export function createQueue(
  name: QueueName,
  connection: RedisConnection,
  options: CreateQueuesOptions = {},
): Queue {
  return new Queue(name, {
    connection,
    prefix: options.prefix ?? QUEUE_PREFIX,
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
}

/** Creates every LeadGrep queue on one shared connection. */
export function createQueues(
  connection: RedisConnection,
  options: CreateQueuesOptions = {},
): LeadGrepQueues {
  const entries = Object.entries(QUEUE_NAMES).map(
    ([key, name]) => [key, createQueue(name, connection, options)] as const,
  );
  const queues = Object.fromEntries(entries) as { [K in keyof typeof QUEUE_NAMES]: Queue };
  return {
    ...queues,
    async close() {
      await Promise.all(entries.map(([, queue]) => queue.close()));
    },
  };
}

export interface CreateQueueWorkerOptions extends CreateQueuesOptions {
  connection: RedisConnection;
  concurrency?: number;
}

/**
 * Creates a BullMQ worker for one LeadGrep queue. BullMQ duplicates the connection for its
 * blocking commands, so the given connection must be a `worker`-role connection.
 */
export function createQueueWorker(
  name: QueueName,
  processor: (job: Job) => Promise<unknown>,
  options: CreateQueueWorkerOptions,
): Worker {
  return new Worker(name, processor, {
    connection: options.connection,
    prefix: options.prefix ?? QUEUE_PREFIX,
    concurrency: options.concurrency ?? 1,
  });
}
