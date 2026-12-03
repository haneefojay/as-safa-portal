import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators';
import { type HealthReport, HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /**
   * 200 when the database and Redis respond (status `degraded` if only the worker is down);
   * 503 when the database or Redis is down.
   */
  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness with database, Redis and worker heartbeat checks' })
  async get(@Res({ passthrough: true }) res: Response): Promise<HealthReport> {
    const report = await this.health.report();
    res.setHeader('Cache-Control', 'no-store');
    if (report.status === 'down') res.status(503);
    return report;
  }
}
