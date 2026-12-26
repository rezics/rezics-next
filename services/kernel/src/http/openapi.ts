import { toOpenAPISchema } from '@elysia/openapi';
import { unwrapSchema } from '@elysia/openapi/openapi';
import type { AnyElysia } from 'elysia/base';
import { customMethodPath } from './custom-method.ts';
import { createHash } from 'node:crypto';
import { kernelWriteRateFor } from './write-rate-routes.ts';
import { problemSchema, PROBLEMS, type ProblemCode } from './problem.ts';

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
type OpenApiDocument = {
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

function codeValues(
  value: unknown,
  schemas: Record<string, unknown>,
  seen: Set<unknown> = new Set(),
): string[] | undefined {
  if (!isRecord(value) || seen.has(value)) return undefined;
  seen.add(value);

  if (typeof value.$ref === 'string') {
    const referenced = schemaReference(value, schemas);
    return referenced === undefined ? undefined : codeValues(referenced, schemas, seen);
  }
  if (typeof value.const === 'string') return [value.const];
  if (Array.isArray(value.enum)) {
    return value.enum.length > 0 && value.enum.every((code) => typeof code === 'string')
      ? (value.enum as string[])
      : undefined;
  }

  const variants = Array.isArray(value.anyOf) ? value.anyOf : Array.isArray(value.oneOf) ? value.oneOf : undefined;
  if (!variants?.length) return undefined;
  const values = variants.map((variant) => codeValues(variant, schemas, new Set(seen)));
  return values.every((codes): codes is string[] => codes !== undefined) ? values.flat() : undefined;
}

function problemCodes(
  value: unknown,
  schemas: Record<string, unknown>,
  seen: Set<unknown> = new Set(),
): string[] | undefined {
  if (!isRecord(value) || seen.has(value)) return undefined;
  seen.add(value);

  if (typeof value.$ref === 'string') {
    const referenced = schemaReference(value, schemas);
    return referenced === undefined ? undefined : problemCodes(referenced, schemas, seen);
  }

  const variants = Array.isArray(value.anyOf) ? value.anyOf : Array.isArray(value.oneOf) ? value.oneOf : undefined;
  if (variants) {
    if (variants.length === 0) return undefined;
    const codes = variants.map((variant) => problemCodes(variant, schemas, new Set(seen)));
    return codes.every((items): items is string[] => items !== undefined) ? codes.flat() : undefined;
  }

  const properties = value.properties;
  if (!isRecord(properties) || !PROBLEM_MEMBERS.every((name) => Object.hasOwn(properties, name))) return undefined;
  return codeValues(properties.code, schemas);
}

/** Checks that a schema has the fixed Problem members and only catalogued codes. */
export function isProblemSchema(value: unknown, schemas: Record<string, unknown> = {}): boolean {
  const codes = problemCodes(value, schemas);
  return codes !== undefined && codes.length > 0 && codes.every((code) => Object.hasOwn(PROBLEMS, code));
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

// Admission runs outside the handler. Compose these problems with all owner-specific variants and headers.
function publishRateResponses(operation: Operation) {
  const responses = (operation.responses ??= {});
  for (const code of ['rate_limited', 'rate_limit_unavailable'] as const) {
    const status = PROBLEMS[code].status;
    const response = (responses[status] ??= { description: `Response for status ${status}` });
    const content = (response.content ??= {});
    const media = content['application/json'] ?? content['application/problem+json'] ?? {};
    const schema = unwrapSchema(problemSchema(code));
    const combined = media.schema ? { anyOf: [media.schema, schema] } : schema;
    response.content = { 'application/problem+json': { ...media, schema: combined } };
    const headers = isRecord(response.headers) ? response.headers : {};
    if (!Object.keys(headers).some((key) => key.toLowerCase() === 'retry-after'))
      response.headers = {
        ...headers,
        'Retry-After': {
          description: 'Seconds until the next attempt when the request budget is exhausted or unavailable.',
          schema: { type: 'integer', minimum: 1 },
        },
      };
  }
}

function validateErrorResponses(operation: Operation, method: string, path: string, schemas: Record<string, unknown>) {
  for (const [status, response] of Object.entries(operation.responses ?? {})) {
    const statusCode = Number(status);
    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode >= 600) continue;

    const content = response.content;
    const media = content?.['application/json'] ?? content?.['application/problem+json'];
    if (!media || !isProblemSchema(media.schema, schemas))
      throw new Error(`${method.toUpperCase()} ${path} ${status}: error responses are problem documents`);

    const codes = problemCodes(media.schema, schemas) as string[];
    response.content = { 'application/problem+json': media };
    if (response.description === `Response for status ${status}`)
      response.description = codes.map((code) => titleForCode(code as ProblemCode)).join('; ');
  }
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
      .map((key) => [key, canonical(value[key])]),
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
    schemas: canonical(referencedSchemas(document.paths, document.components.schemas)),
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
      restoreJsonRequestBody(operation, route);
      if (route.hooks?.detail?.['x-body-mode'] !== 'raw') validateRequestBody(operation, method, route.path);
      const rate = kernelWriteRateFor(app, route) ?? route.hooks?.detail?.['x-rate-limit'];
      if (rate) {
        operation['x-rate-limit'] = rate;
        publishRateResponses(operation);
      }
      validateErrorResponses(operation, method, route.path, schemas);
    }
  }

  document.paths = Object.fromEntries(
    Object.entries(document.paths).map(([path, operations]) => [customMethodPath(path), operations]),
  );
  return canonical(document) as OpenApiDocument;
}
