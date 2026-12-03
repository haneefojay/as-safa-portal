/** BullMQ queues (ADR-0003). Feature code enqueues only through JobQueue. */
export const QUEUE_NAMES = ['sms', 'pdf', 'exports', 'maintenance'] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

const DAY_SECONDS = 24 * 60 * 60;

export const DEFAULT_JOB_OPTIONS = {
  removeOnComplete: { age: 7 * DAY_SECONDS, count: 1000 },
  removeOnFail: { age: 30 * DAY_SECONDS },
} as const;

/** Redis key the worker refreshes; the API health check reads it. */
export const WORKER_HEARTBEAT_KEY = 'worker:heartbeat';
export const WORKER_HEARTBEAT_TTL_SECONDS = 60;
