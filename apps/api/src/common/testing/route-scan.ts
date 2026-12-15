import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { type TestingModule } from '@nestjs/testing';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../decorators/auth.decorators';

export interface RouteScan {
  routes: string[];
  /** Routes marked @Public (BE-9.4: the access matrix covers every other route). */
  publicRoutes: string[];
  undeclared: string[];
}

/**
 * Lists every route of a compiled module and those with neither @Roles nor @Public.
 * Used by app.routes.spec.ts (security rule, ADR-0007/0017). The module needs DiscoveryModule.
 */
export function scanRoutes(moduleRef: TestingModule): RouteScan {
  const discovery = moduleRef.get(DiscoveryService);
  const scanner = moduleRef.get(MetadataScanner);
  const reflector = moduleRef.get(Reflector);
  const routes: string[] = [];
  const publicRoutes: string[] = [];
  const undeclared: string[] = [];

  for (const wrapper of discovery.getControllers()) {
    const instance = wrapper.instance as object | undefined;
    const metatype = wrapper.metatype;
    if (!instance || !metatype) continue;
    const prototype = Object.getPrototypeOf(instance) as object;
    for (const methodName of scanner.getAllMethodNames(prototype)) {
      const handler = (prototype as Record<string, unknown>)[methodName] as () => unknown;
      const path = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
      if (path === undefined) continue;
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as number];
      const controllerPath = Reflect.getMetadata(PATH_METADATA, metatype) as string;
      const route = `${method} /${controllerPath}/${path}`.replace(/\/+/g, '/').replace(/\/$/, '');
      routes.push(route);

      const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
      const roles = reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, metatype]);
      if (isPublic) publicRoutes.push(route);
      else if (!(roles && roles.length > 0)) undeclared.push(route);
    }
  }
  return { routes, publicRoutes, undeclared };
}
