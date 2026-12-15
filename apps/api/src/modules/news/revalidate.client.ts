import { Injectable, Logger } from '@nestjs/common';
import { REVALIDATE_SECRET_HEADER, type RevalidateRequest } from '@asafa/shared';
import { EnvService } from '../../config/env.service';

const TIMEOUT_MS = 5_000;

/** Website pages that show a published post (FE-8.1). */
export function newsPaths(slug: string): string[] {
  return ['/', '/news', `/news/${slug}`, '/sitemap.xml'];
}

/**
 * Next.js on-demand revalidation (BE-8.1): after a news change is committed, tells the web app
 * which pages to rebuild. Best effort: a failure is logged and never fails the Admin's action,
 * because the pages also revalidate on their own timer.
 */
@Injectable()
export class RevalidateClient {
  private readonly logger = new Logger(RevalidateClient.name);

  constructor(private readonly env: EnvService) {}

  async revalidate(paths: string[]): Promise<boolean> {
    const body: RevalidateRequest = { paths: [...new Set(paths)] };
    try {
      const res = await fetch(new URL('/api/revalidate', this.env.get('WEB_INTERNAL_URL')), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [REVALIDATE_SECRET_HEADER]: this.env.get('REVALIDATE_SECRET'),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        this.logger.warn({ status: res.status, paths: body.paths }, 'Revalidation refused');
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn({ err, paths: body.paths }, 'Revalidation failed');
      return false;
    }
  }
}
