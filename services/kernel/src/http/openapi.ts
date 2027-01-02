import { toOpenAPISchema } from '@elysia/openapi';
import { unwrapSchema } from '@elysia/openapi/openapi';
import type { AnyElysia } from 'elysia/base';
import { IDEMPOTENCY_HEADER } from './headers.ts';
import { idempotencyParameter } from './idempotency-key.ts';
import { customMethodPath } from './custom-method.ts';
import { createHash } from 'node:crypto';
import { isReadOnlyOperation } from './route-metadata.ts';
import { kernelWriteRateFor } from './write-rate-routes.ts';
import { PROBLEMS, PROBLEM_TYPE_BASE, problemEffects, type ProblemCode } from '@rezics/operations/problem';
import { problemSchema } from './problem-schema.ts';

const SECURITY_SCHEMES = {
  bearerAuth: { type: 'http', scheme: 'bearer' },
} as const;

const PROBLEM_MEMBERS = ['type', 'title', 'status', 'code', 'retryable', 'effect_status', 'request_id'] as const;
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'] as const;

type RecordValue = Record<string, unknown>;
type MediaType = RecordValue & { schema?: unknown };
type Response = RecordValue & {
  description?: string;
  content?: Record<string, MediaType>;
};
type Operation = RecordValue & {
  requestBody?: RecordValue & { content?: Record<string, MediaType> };
  responses?: Record<string, Response>;
  security?: Record<string, unknown>[];
};
export type OpenApiDocument = {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, unknown>;
    responses?: Record<string, Response>;
    securitySchemes: typeof SECURITY_SCHEMES;
  };
};
type Route = {
  method: string;
  path: string;
  hooks?: {
    body?: unknown;
    response?: unknown;
    detail?: RouteDetail;
  };
};
type RouteDetail = Record<string, unknown> & { responses?: unknown };
type GeneratedDocument = {
  paths?: Record<string, Record<string, Operation>>;
  components?: { schemas?: Record<string, unknown> };
};

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function schemaReference(value: RecordValue, schemas: Record<string, unknown>): unknown {
  if (typeof value.$ref !== 'string' || !value.$ref.startsWith('#/components/schemas/')) return undefined;
  const name = value.$ref.slice('#/components/schemas/'.length).replaceAll('~1', '/').replaceAll('~0', '~');
  return schemas[name];
}

export interface ProblemVariant {
  schema: RecordValue;
  code: ProblemCode;
  properties: RecordValue;
  required: readonly string[];
}

/** Resolve the same closed variants for publication and for Eden's per-method error types. */
export function problemVariants(
  value: unknown,
  schemas: Record<string, unknown> = {},
  seen: Set<unknown> = new Set(),
): ProblemVariant[] | undefined {
  if (!isRecord(value) || seen.has(value)) return undefined;
  seen.add(value);
  if (typeof value.$ref === 'string') return problemVariants(schemaReference(value, schemas), schemas, seen);
  const alternatives = Array.isArray(value.anyOf) ? value.anyOf : Array.isArray(value.oneOf) ? value.oneOf : undefined;
  if (alternatives) {
    if (!alternatives.length) return undefined;
    const variants = alternatives.map((child) => problemVariants(child, schemas, new Set(seen)));
    return variants.every((v): v is ProblemVariant[] => v !== undefined) ? variants.flat() : undefined;
  }
  const { properties, required } = value;
  if (
    value.type !== 'object' ||
    value.additionalProperties !== false ||
    !isRecord(properties) ||
    !Array.isArray(required) ||
    !PROBLEM_MEMBERS.every((name) => required.includes(name) && isRecord(properties[name]))
  )
    return undefined;

  // Substituting a union of independent codes, titles and effects would allow
  // impossible combinations and give Eden a stronger guarantee than the wire.
  const literal = (name: string) => {
    const field = properties[name];
    return isRecord(field) ? field.const : undefined;
  };
  const key = literal('code');
  if (typeof key !== 'string' || !Object.hasOwn(PROBLEMS, key)) return undefined;
  const code = key as ProblemCode;
  const definition = PROBLEMS[code];
  const effects = problemEffects(code);
  const effect = properties.effect_status;
  const choices = isRecord(effect) && Array.isArray(effect.enum) ? effect.enum : [];
  const id = properties.request_id;
  if (
    literal('type') !== PROBLEM_TYPE_BASE + code ||
    literal('title') !== definition.title ||
    literal('status') !== definition.status ||
    literal('retryable') !== definition.retryable ||
    !isRecord(id) ||
    id.type !== 'string' ||
    !isRecord(effect) ||
    (effects.length === 1
      ? effect.const !== effects[0]
      : choices.length !== effects.length || !effects.every((entry) => choices.includes(entry)))
  )
    return undefined;
  return [{ schema: value, code, properties, required }];
}

export function isProblemSchema(value: unknown, schemas: Record<string, unknown> = {}): boolean {
  return problemVariants(value, schemas) !== undefined;
}

function titleForCode(code: ProblemCode): string {
  const words = code.replaceAll('_', ' ');
  return words[0]!.toUpperCase() + words.slice(1);
}

function normalizedPath(path: string): string {
  return path.replace(/:([^/?]+)\??/g, '{$1}');
}

function operationsFor(paths: OpenApiDocument['paths'], route: Route): [string, Operation][] {
  const operations = paths[normalizedPath(route.path)];
  if (!operations) return [];
  const method = route.method.toLowerCase();
  if (method === 'all' || method === '*')
    return Object.entries(operations).filter(([name]) => HTTP_METHODS.includes(name as (typeof HTTP_METHODS)[number]));
  const operation = operations[method];
  return operation ? [[method, operation]] : [];
}

function responsesFromHooks(route: Route): Record<string, Response> {
  const schema = route.hooks?.response;
  if (!isRecord(schema)) return {};
  const responses: Record<string, Response> = {};
  for (const [status, value] of Object.entries(schema)) {
    const openApiSchema = unwrapSchema(value as never);
    if (!openApiSchema) continue;
    responses[status] = {
      description: `Response for status ${status}`,
      content: { 'application/json': { schema: openApiSchema } },
    };
  }
  return responses;
}

/** Plugin conversion can drop a mounted route; keep every operationId on the public document. */
function ensureMountedOperation(document: OpenApiDocument, route: Route): void {
  const method = route.method.toLowerCase();
  if (method === 'all' || method === '*') return;
  const path = normalizedPath(route.path);
  if (document.paths[path]?.[method]) return;
  const detail = route.hooks?.detail;
  if (!isRecord(detail) || typeof detail.operationId !== 'string' || detail.hide === true) return;
  const { responses: _responses, hide: _hide, ...rest } = detail;
  document.paths[path] ??= {};
  document.paths[path][method] = { ...rest, responses: responsesFromHooks(route) };
}

function overlayAuthoredResponses(operation: Operation, detail: RouteDetail | undefined) {
  const authored = detail?.responses;
  if (!isRecord(authored)) return;

  const responses = (operation.responses ??= {});
  for (const [status, value] of Object.entries(authored)) {
    if (!isRecord(value)) continue;
    responses[status] = { ...responses[status], ...value };
  }
}

function validateSecurity(operation: Operation, method: string, path: string): void {
  if (!Array.isArray(operation.security)) return;
  for (const requirement of operation.security) {
    if (!isRecord(requirement)) continue;
    for (const scheme of Object.keys(requirement)) {
      if (!Object.hasOwn(SECURITY_SCHEMES, scheme))
        throw new Error(`${method.toUpperCase()} ${path}: unknown security scheme ${scheme}`);
    }
  }
}

/** Keep transport length bounds and append tighter decoded-key rules from the route schema. */
function publishIdempotencyKey(operation: Operation) {
  if (!Array.isArray(operation.parameters)) return;
  operation.parameters = operation.parameters.map((parameter: unknown) => {
    if (!isRecord(parameter) || parameter.in !== 'header' || parameter.name !== IDEMPOTENCY_HEADER) return parameter;
    const constraint = isRecord(parameter.schema) && parameter.schema.description;
    const description =
      typeof constraint === 'string'
        ? idempotencyParameter.description + ' ' + constraint
        : idempotencyParameter.description;
    return { ...parameter, description, example: idempotencyParameter.example };
  });
}

function validateRequestBody(operation: Operation, method: string, path: string): void {
  const requestBody = operation.requestBody;
  if (!requestBody) return;
  const content = requestBody.content;
  const json = content?.['application/json'];
  if (!json) throw new Error(`${method.toUpperCase()} ${path}: request bodies must include application/json`);
  requestBody.content = { 'application/json': json };
}

function restoreJsonRequestBody(operation: Operation, route: Route): void {
  // Command handlers can validate a closed body themselves while the transport accepts unknown input.
  // The framework's generated body must not erase their explicitly authored public request schema.
  const authored = route.hooks?.detail?.requestBody;
  if (isRecord(authored) && isRecord(authored.content)) {
    const content: Record<string, MediaType> = {};
    for (const [type, media] of Object.entries(authored.content)) {
      if (!isRecord(media)) continue;
      content[type] = media.schema ? { ...media, schema: unwrapSchema(media.schema as never) ?? media.schema } : media;
    }
    operation.requestBody = {
      ...operation.requestBody,
      ...authored,
      content,
    };
  }
  if (route.hooks?.detail?.['x-body-mode'] === 'raw' || operation.requestBody?.content?.['application/json']) return;
  const schema = route.hooks?.body;
  if (!schema) return;
  const openApiSchema = unwrapSchema(schema as never);
  if (!openApiSchema) return;
  const requestBody = (operation.requestBody ??= { required: true });
  requestBody.content = { ...(requestBody.content ?? {}), 'application/json': { schema: openApiSchema } };
}

// These failures occur before or outside the owner handler. Optional bearer routes
// also authenticate supplied credentials. The mounted write budget includes defaults.
function commonProblems(operation: Operation, method: string): ProblemCode[] {
  const codes: ProblemCode[] = [];
  const exposure = operation['x-exposure'];
  if (typeof exposure === 'string') {
    codes.push(
      'invalid_request',
      'authentication_required',
      'invalid_credentials',
      'internal_error',
      'overloaded',
      'deadline_exceeded',
    );
    if (exposure.startsWith('gate:')) codes.push('platform_closed');
    if (operation['x-authority-anchor'] === 'own-account') codes.push('forbidden');
    if (operation.requestBody || !['get', 'head', 'options'].includes(method)) codes.push('content_too_large');
  }
  if (operation['x-rate-limit']) codes.push('rate_limited', 'rate_limit_unavailable');
  return codes;
}

function publishProblemHeaders(response: Response, codes: readonly ProblemCode[]) {
  const headers = isRecord(response.headers) ? response.headers : {};
  const has = (name: string) => Object.keys(headers).some((key) => key.toLowerCase() === name);
  if (
    codes.some(
      (code) =>
        code === 'invalid_request' ||
        code === 'invalid_credentials' ||
        code === 'authentication_required' ||
        code === 'forbidden',
    ) &&
    !has('www-authenticate')
  )
    headers['WWW-Authenticate'] = {
      description: 'Authentication challenge when credentials are absent, invalid or insufficient.',
      schema: { type: 'string' },
    };
  if (
    codes.some((code) =>
      [
        'rate_limited',
        'rate_limit_unavailable',
        'board_slow_mode',
        'overloaded',
        'partition_unavailable',
        'transaction_retry_exhausted',
        'atomic_guard_unavailable',
        'semantic_not_ready',
        'dependency_unavailable',
        'presentation_not_ready',
        'index_not_ready',
      ].includes(code),
    ) &&
    !has('retry-after')
  ) {
    const seconds = { type: 'integer', minimum: 1 };
    const date = { type: 'string', description: 'HTTP-date' };
    headers['Retry-After'] = {
      description: 'Earliest retry when the server provides a delay.',
      schema: codes.includes('board_slow_mode') ? { anyOf: [seconds, date] } : seconds,
    };
  }
  if (Object.keys(headers).length) response.headers = headers;
}

// Route families can share refusal schemas. Reads have no command receipt or event
// batch, including a POST explicitly mounted as a read. Keep other 410/422 variants.
const commandProblems = new Set<ProblemCode>(['command_result_erased', 'idempotency_conflict', 'too_many_events']);

function publishErrorResponses(operation: Operation, method: string, path: string, schemas: Record<string, unknown>) {
  const readOnly = isReadOnlyOperation(method, operation);
  const responses = (operation.responses ??= {});
  const declared = new Set(Object.keys(responses));
  const common = new Map<number, ProblemCode[]>();
  for (const code of commonProblems(operation, method)) {
    const { status } = PROBLEMS[code];
    const codes = common.get(status) ?? [];
    codes.push(code);
    common.set(status, codes);
    responses[status] ??= { description: `Response for status ${status}` };
  }
  for (const [status, response] of Object.entries(responses)) {
    if (!/^[45]\d\d$/.test(status)) continue;
    const media = response.content?.['application/problem+json'] ?? response.content?.['application/json'];
    const authored = media ? problemVariants(media.schema, schemas) : [];
    const missing = common.get(Number(status)) ?? [];
    if (
      !authored ||
      (!media && declared.has(status)) ||
      authored.some(({ code }) => PROBLEMS[code].status !== Number(status))
    )
      throw new Error(
        `${method.toUpperCase()} ${path} ${status}: error responses are problem documents for that status`,
      );

    const applicable = readOnly ? authored.filter(({ code }) => !commandProblems.has(code)) : authored;
    const codes = new Set(applicable.map(({ code }) => code));
    const variants: unknown[] =
      media && applicable.length === authored.length ? [media.schema] : applicable.map(({ schema }) => schema);
    for (const code of missing) {
      if (codes.has(code)) continue;
      codes.add(code);
      variants.push(unwrapSchema(problemSchema(code)));
    }
    if (variants.length === 0) {
      delete responses[status];
      continue;
    }
    const schema = variants.length === 1 ? variants[0] : { anyOf: variants };
    response.content = { 'application/problem+json': { ...media, schema } };
    publishProblemHeaders(response, [...codes]);
    if (response.description === `Response for status ${status}`)
      response.description = [...codes].map(titleForCode).join('; ');
  }
}

// @elysia/openapi emits string enums for numeric literal unions. It also folds
// null into the type array without adding it to an enum or lifting a const.
function literalSchema(schema: RecordValue): RecordValue {
  const nullable = Array.isArray(schema.type) && schema.type.includes('null');
  if (Array.isArray(schema.enum)) {
    const values = nullable && !schema.enum.includes(null) ? [...schema.enum, null] : schema.enum;
    const members = values.filter((item) => item !== null);
    if (
      (schema.type === 'string' || (Array.isArray(schema.type) && schema.type.includes('string'))) &&
      members.length &&
      members.every((item) => typeof item === 'number')
    ) {
      const type = members.every(Number.isInteger) ? 'integer' : 'number';
      return { ...schema, type: nullable ? [type, 'null'] : type, enum: values };
    }
    if (values !== schema.enum) return { ...schema, enum: values };
  }
  if (nullable && Object.hasOwn(schema, 'const') && schema.const !== null) {
    const { const: value, ...rest } = schema;
    return { ...rest, enum: [value, null] };
  }
  return schema;
}

type Location = 'document' | 'schema' | 'schemas' | 'data';
function childLocation(location: Location, key: string): Location {
  if (location === 'data') return 'data';
  if (location === 'schemas') return 'schema';
  if (key === 'example' || key === 'examples' || key === 'default' || key === 'const' || key === 'enum') return 'data';
  if (location === 'document') return key === 'schema' || key === 'schemas' ? key : 'document';
  if (key === 'properties' || key === 'patternProperties' || key === '$defs' || key === 'dependentSchemas')
    return 'schemas';
  return 'schema';
}

function canonical(value: unknown, location: Location = 'document'): unknown {
  if (Array.isArray(value)) return value.map((child) => canonical(child, location));
  if (!isRecord(value)) return value;
  const record = location === 'schema' ? literalSchema(value) : value;
  return Object.fromEntries(
    Object.keys(record)
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
      .map((key) => [key, canonical(record[key], childLocation(location, key))]),
  );
}

// Project first. Never include an invisible operation's schemas or responses in a viewer's document.
function referencedSchemas(paths: OpenApiDocument['paths'], schemas: Record<string, unknown>) {
  const used: Record<string, unknown> = Object.create(null);
  function visit(value: unknown) {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isRecord(value)) return;
    if (typeof value.$ref === 'string' && value.$ref.startsWith('#/components/schemas/')) {
      const name = value.$ref.split('/')[3]!.replaceAll('~1', '/').replaceAll('~0', '~');
      if (!Object.hasOwn(schemas, name)) throw new Error(`Missing schema ${name}`);
      if (!Object.hasOwn(used, name)) {
        const schema = schemas[name];
        if (isRecord(schema) && schema.$id === value.$ref) {
          // Elysia stamps the local component pointer as a schema ID. Keep the document as the base URI.
          const { $id, ...component } = schema;
          used[name] = component;
        } else used[name] = schema;
        visit(used[name]);
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(paths);
  return used;
}

/** Input is canonical. Share only byte-identical error responses, including their headers and descriptions. */
export function formatDocument(document: OpenApiDocument): string {
  const paths: OpenApiDocument['paths'] = {};
  const repeated = new Map<string, { status: string; response: Response; uses: Record<string, Response>[] }>();
  for (const [path, operations] of Object.entries(document.paths)) {
    const published: Record<string, Operation> = {};
    paths[path] = published;
    for (const [method, operation] of Object.entries(operations)) {
      if (!operation.responses) {
        published[method] = operation;
        continue;
      }
      const responses = { ...operation.responses };
      published[method] = { ...operation, responses };
      for (const [status, response] of Object.entries(responses)) {
        if (!/^[45]\d\d$/.test(status)) continue;
        const key = status + JSON.stringify(response);
        const group = repeated.get(key);
        if (group) group.uses.push(responses);
        else repeated.set(key, { status, response, uses: [responses] });
      }
    }
  }
  const responses: Record<string, Response> = {};
  for (const [key, { status, response, uses }] of repeated) {
    if (uses.length < 2) continue;
    const name = `Problem${status}_${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
    if (Object.hasOwn(responses, name)) throw new Error(`Duplicate component name ${name}`);
    responses[name] = response;
    const reference = { $ref: '#/components/responses/' + name };
    for (const use of uses) use[status] = reference;
  }
  const components = {
    ...(Object.keys(responses).length ? { responses: canonical(responses) } : {}),
    schemas: canonical(referencedSchemas(document.paths, document.components.schemas), 'schemas'),
    securitySchemes: document.components.securitySchemes,
  };
  return `${JSON.stringify({ ...document, components, paths }, null, 2)}\n`;
}

export function openApiDocument(app: AnyElysia): OpenApiDocument {
  // GET /v1/openapi.json is an operation. The default static-file filter would drop it because the path ends in .json.
  const generated = toOpenAPISchema(app, { staticFile: false }) as unknown as GeneratedDocument;
  const schemas = generated.components?.schemas ?? {};
  const document: OpenApiDocument = {
    openapi: '3.1.2',
    info: { title: 'REZICS Kernel API', version: '0.1.0' },
    paths: generated.paths ?? {},
    components: { schemas, securitySchemes: SECURITY_SCHEMES },
  };

  for (const route of app.routes as unknown as Route[]) {
    ensureMountedOperation(document, route);
    for (const [method, operation] of operationsFor(document.paths, route)) {
      overlayAuthoredResponses(operation, route.hooks?.detail);
      validateSecurity(operation, method, route.path);
      publishIdempotencyKey(operation);
      restoreJsonRequestBody(operation, route);
      if (route.hooks?.detail?.['x-body-mode'] !== 'raw') validateRequestBody(operation, method, route.path);
      const rate = kernelWriteRateFor(app, route) ?? route.hooks?.detail?.['x-rate-limit'];
      if (rate) operation['x-rate-limit'] = rate;
      publishErrorResponses(operation, method, route.path, schemas);
    }
  }

  document.paths = Object.fromEntries(
    Object.entries(document.paths).map(([path, operations]) => [customMethodPath(path), operations]),
  );
  return canonical(document) as OpenApiDocument;
}
