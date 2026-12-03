import { Controller, Get, Module, Post } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { Public, Roles } from './common/decorators/auth.decorators';
import { scanRoutes } from './common/testing/route-scan';

/**
 * Security rule: every route declares @Roles(...) or @Public(), on the handler or its controller.
 * The module is compiled but never initialised, so no database or Redis is needed.
 */
describe('route scan', () => {
  it('every route declares @Roles or @Public', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    const { routes, undeclared } = scanRoutes(moduleRef);

    expect(routes).toEqual(
      expect.arrayContaining(['GET /health', 'POST /auth/login', 'GET /audit-logs']),
    );
    expect(undeclared).toEqual([]);
    await moduleRef.close();
  });

  it('reports a route that declares neither', async () => {
    @Controller('probe')
    class ProbeController {
      @Public()
      @Get('open')
      open(): string {
        return 'ok';
      }

      @Roles('ADMIN')
      @Get('admin')
      admin(): string {
        return 'ok';
      }

      @Post('forgotten')
      forgotten(): string {
        return 'oops';
      }
    }

    @Module({ controllers: [ProbeController] })
    class ProbeModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule, DiscoveryModule],
    }).compile();
    expect(scanRoutes(moduleRef).undeclared).toEqual(['POST /probe/forgotten']);
    await moduleRef.close();
  });
});
