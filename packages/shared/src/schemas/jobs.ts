import { z } from 'zod';

// ------------------------------------- background jobs: BE-5.2 (queue `pdf`), BE-9.3 (`exports`)

/** `POST /classes/:classId/terms/:termId/report-cards/bulk-pdf` and `POST /exports/full` → 202. */
export const jobStartedSchema = z.object({ jobId: z.uuid() });
export type JobStarted = z.infer<typeof jobStartedSchema>;

/**
 * `waiting` (queued), `active`, `completed` (file ready), `failed` (start a new job),
 * `expired` (completed, but the file was deleted after 24 hours).
 */
export const jobStateSchema = z.enum(['waiting', 'active', 'completed', 'failed', 'expired']);
export type JobState = z.infer<typeof jobStateSchema>;

/** `GET /jobs/:jobId`: poll every 2 s until `completed` or `failed` (FE-5.3). */
export const jobStatusSchema = z.object({
  jobId: z.uuid(),
  state: jobStateSchema,
  /** Report cards: students rendered of `total`, updated every 10. Full export: files of 7. */
  progress: z.object({ done: z.number().int(), total: z.number().int() }),
  /** Set when `state` is `completed`. */
  downloadUrl: z.string().nullable(),
});
export type JobStatus = z.infer<typeof jobStatusSchema>;
