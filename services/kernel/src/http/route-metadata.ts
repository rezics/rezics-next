import {
  assertRateLimit,
  defineRateLimit,
  type OperationCatalogue,
  type OperationDescriptor,
  type OperationMethod,
  type OperationRateLimit,
} from '@rezics/operations';
import type { TSchema } from 'typebox';

export type RateLimitFamily = OperationRateLimit['family'];
export type RateLimitDeclaration = OperationRateLimit;
export { defineRateLimit };

/** A bounded preview reserves one inspection, keeping the final command's capacity available. */
export function previewRead() {
  return {
    'x-read-only': true,
    'x-rate-limit': defineRateLimit({ family: 'preview', units: 1 }),
  } as const;
}

export { customMethod, customMethodPath } from './custom-method.ts';
export { RATE_LIMIT_FAMILIES } from '@rezics/operations';
export type { createApp } from './app.ts';

/** The mounted method and explicit operation semantics determine the default. Access scopes do not. */
export function isReadOnlyOperation(method: string, detail?: Record<string, unknown>): boolean {
  return ['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) || detail?.['x-read-only'] === true;
}

/**
 * Resolves cost after native body validation, before any spend or command effects.
 * The result is the full request cost: charge a bulk once, without adding an ordinary write unit.
 * The declaration comes exclusively from registered route hooks, never request JSON or headers.
 * This helper neither charges a budget nor proves that a request was charged.
 */
export function rateLimitUnits(declaration: RateLimitDeclaration, validatedBody: unknown): number {
  assertRateLimit(declaration);
  const { units } = declaration;
  if (units === 1) return 1;
  if (typeof validatedBody !== 'object' || validatedBody === null || Array.isArray(validatedBody))
    throw new TypeError('Commands rate limit requires a validated command body');
  const commands = (validatedBody as { commands?: unknown }).commands;
  if (!Array.isArray(commands)) throw new TypeError('Commands rate limit requires an array');
  const count = commands.length;
  if (!Number.isInteger(count) || count < 1 || count > 100)
    throw new RangeError('Commands rate limit requires 1 to 100 commands');
  return count;
}

type SchemaBinding<Schema> = Readonly<{ reference: string; schema: Schema }>;

type OperationSchemaBindings = Readonly<{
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
