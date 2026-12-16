import { Role } from '@asafa/shared';
import { type FileStorage } from '../../infra/file-storage/file-storage.service';
import { type JobQueue } from '../../infra/queue/job-queue.service';
import { PDF_JOBS } from '../report-cards/bulk-report-cards';
import { JobsService } from './jobs.service';

const auth = { userId: 'admin-1', role: Role.ADMIN } as never;

/** A BullMQ job as read at one moment: its progress is the figure stored when it was read. */
const snapshot = (done: number) => ({
  id: 'job-1',
  name: PDF_JOBS.BULK_REPORT_CARDS,
  data: { requestedById: 'admin-1', total: 20 },
  progress: { done, total: 20 },
  getState: jest.fn().mockResolvedValue('completed'),
});

describe('JobsService.status', () => {
  it('a job that finishes between reading it and its state shows its final progress', async () => {
    // First read: still at 10 of 20; by the time the state is read, the job has completed.
    const getJob = jest
      .fn()
      .mockResolvedValueOnce(snapshot(10))
      .mockResolvedValueOnce(snapshot(20));
    const queue = { queue: () => ({ getJob }) } as unknown as JobQueue;
    const storage = { exists: jest.fn().mockResolvedValue(true) } as unknown as FileStorage;
    const service = new JobsService(never(), queue, storage, never(), never());

    const status = await service.status(auth, 'job-1');

    expect(status).toMatchObject({ state: 'completed', progress: { done: 20, total: 20 } });
  });
});

function never<T>(): T {
  return {} as T;
}
