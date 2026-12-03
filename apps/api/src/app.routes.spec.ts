import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryModule, DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { IS_PUBLIC_KEY, ROLES_KEY } from './common/decorators/auth.decorators';

/**
 * Security rule: every route declares @Roles(...) or @Public(), on the handler or its controller.
 * The module is compiled but never initialised, so no database or Redis is needed.
 */
describe('route scan', () => {
  it('every route declares @Roles or @Public', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, DiscoveryModule],
    }).compile();
    const discovery = moduleRef.get(DiscoveryService);
    const scanner = moduleRef.get(MetadataScanner);
    const reflector = moduleRef.get(Reflector);

    const routes: string[] = [];
    const undeclared: string[] = [];

    for (const wrapper of discovery.getControllers()) {
      const { instance, metatype } = wrapper;
      if (!instance || !metatype) continue;
      const prototype = Object.getPrototypeOf(instance) as object;
      for (const methodName of scanner.getAllMethodNames(prototype)) {
        const handler = (prototype as Record<string, unknown>)[methodName] as () => unknown;
        const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
        if (path === undefined) continue;
        const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
        const controllerPath = Reflect.getMetadata(PATH_METADATA, metatype) as string;
        const route = `${method} /${controllerPath}/${path}`
          .replace(/\/+/g, '/')
          .replace(/\/$/, '');
        routes.push(route);

        const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
        const roles = reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, metatype]);
        if (!isPublic && !(roles && roles.length > 0)) undeclared.push(route);
      }
    }

    expect(routes).toContain('GET /health');
    expect(undeclared).toEqual([]);
    await moduleRef.close();
  });
});
