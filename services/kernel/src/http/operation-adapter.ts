import {
  createOperationCatalogue,
  type OperationCatalogue,
  type OperationDescriptor,
  type OperationMethod,
} from '@rezics/operations';
import type { TSchema } from 'typebox';
import { kernelWriteRateFor } from './write-rate-routes.ts';
import type { MountedRoute } from './request.ts';

type SchemaBinding<Schema> = Readonly<{ reference: string; schema: Schema }>;

export type OperationSchemaBindings = Readonly<{
  params?: SchemaBinding<TSchema>;
  query?: SchemaBinding<TSchema>;
  headers?: SchemaBinding<TSchema>;
  body?: SchemaBinding<TSchema>;
  response: SchemaBinding<Readonly<Record<number, TSchema>>>;
}>;

function operationDetail(descriptor: OperationDescriptor) {
  const security = descriptor.security.map(({ scheme }) => (scheme === 'anonymous' ? {} : { bearerAuth: [] }));
  return {
    operationId: descriptor.operationId,
    'x-action': descriptor.action,
    'x-exposure': descriptor.exposure,
    security,
    ...(descriptor.resourceTypes.length === 0 ? {} : { 'x-resource-types': descriptor.resourceTypes }),
    ...(descriptor.replayAuthorization === undefined
      ? {}
      : { 'x-replay-authorization': descriptor.replayAuthorization }),
    ...(descriptor.authority === undefined
      ? {}
      : {
          'x-authority-anchor': descriptor.authority.anchor,
          'x-authority-resource-types': descriptor.authority.resourceTypes,
        }),
    ...(descriptor.rateLimit && { 'x-rate-limit': descriptor.rateLimit }),
    ...(descriptor.readOnly && { 'x-read-only': true }),
    ...(descriptor.privateResponse && { 'x-private-response': true }),
    ...(descriptor.bodyMode && { 'x-body-mode': descriptor.bodyMode }),
    ...(descriptor.requiresMount && { 'x-requires-mount': descriptor.requiresMount }),
    ...(descriptor.requiredActions && { 'x-required-actions': descriptor.requiredActions }),
    ...(descriptor.requiredExposures && { 'x-required-exposures': descriptor.requiredExposures }),
  };
}

function requireSchemaReference(
  descriptor: OperationDescriptor,
  slot: 'params' | 'query' | 'headers' | 'body' | 'response',
  expected: string | undefined,
  actual: string | undefined,
): void {
  if (expected !== actual)
    throw new Error(
      descriptor.operationId +
        ': ' +
        slot +
        ' contract binding must be ' +
        (expected ?? '<omitted>') +
        ', received ' +
        (actual ?? '<omitted>'),
    );
}

/** Binds framework schemas to pure references and projects all mounted metadata from one descriptor. */
export function bindOperation<const Schemas extends OperationSchemaBindings, Options>(
  catalogue: OperationCatalogue,
  operationId: string,
  expectedMethod: OperationMethod,
  schemas: Schemas,
  bindOptions: (schemas: Schemas, detail: ReturnType<typeof operationDetail>) => Options,
) {
  const descriptor = catalogue.get(operationId);
  if (!descriptor) throw new Error(operationId + ': operation descriptor is not registered');
  if (descriptor.method !== expectedMethod)
    throw new Error(
      descriptor.operationId +
        ': route builder expected ' +
        expectedMethod +
        ' but descriptor declares ' +
        descriptor.method,
    );

  for (const slot of ['params', 'query', 'headers', 'body'] as const)
    requireSchemaReference(descriptor, slot, descriptor.contracts[slot], schemas[slot]?.reference);
  requireSchemaReference(descriptor, 'response', descriptor.contracts.response, schemas.response.reference);

  const options = bindOptions(schemas, operationDetail(descriptor));
  return {
    method: descriptor.method,
    path: descriptor.path,
    options,
  };
}

/** The native mount owns each operation. The catalogue is a projection, never a second list of routes. */
export function mountedOperations(
  app: object,
  routes: readonly MountedRoute[],
  owners: OperationCatalogue,
): OperationCatalogue {
  const declarations: unknown[] = [];
  for (const route of routes) {
    const hooks = route.hooks as Record<string, unknown> | undefined;
    const detail = hooks?.detail as Record<string, unknown> | undefined;
    if (detail?.hide === true) continue;
    const id = detail?.operationId;
    if (!detail || typeof id !== 'string' || !Array.isArray(detail.security))
      throw new Error(`${route.method} ${route.path}: operationId and security are required`);
    const security = detail.security.map((requirement: unknown) => {
      if (!requirement || typeof requirement !== 'object' || Array.isArray(requirement))
        throw new Error(`${id}: invalid security alternative`);
      const schemes = Object.keys(requirement);
      if (schemes.length === 0) return { scheme: 'anonymous' };
      if (schemes.length !== 1 || schemes[0] !== 'bearerAuth') throw new Error(`${id}: unsupported security scheme`);
      return { scheme: 'bearerAuth' };
    });
    const owner = owners.get(id);
    const contracts = owner?.contracts ?? {
      response: id + '.response',
      ...Object.fromEntries(
        ['params', 'query', 'headers', 'body']
          .filter((slot) => hooks?.[slot] !== undefined)
          .map((slot) => [slot, id + '.' + slot]),
      ),
    };
    declarations.push({
      operationId: id,
      method: route.method.toUpperCase(),
      path: route.path,
      action: detail['x-action'],
      exposure: detail['x-exposure'],
      audience: security.some(({ scheme }) => scheme === 'anonymous') ? 'public' : 'account',
      security,
      contracts,
      resourceTypes: detail['x-resource-types'] ?? [],
      replayAuthorization: detail['x-replay-authorization'],
      ...(detail['x-authority-anchor'] !== undefined && {
        authority: { anchor: detail['x-authority-anchor'], resourceTypes: detail['x-authority-resource-types'] },
      }),
      rateLimit: kernelWriteRateFor(app, route) ?? detail['x-rate-limit'],
      readOnly: detail['x-read-only'],
      privateResponse: detail['x-private-response'] === false ? undefined : detail['x-private-response'],
      bodyMode: detail['x-body-mode'],
      requiresMount: detail['x-requires-mount'],
      requiredActions: detail['x-required-actions'],
      requiredExposures: detail['x-required-exposures'],
    });
  }
  return createOperationCatalogue(declarations);
}
