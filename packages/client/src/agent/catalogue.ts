import { desktopPaths, entryPaths } from '@rezics/operations/entries';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { Type as t } from 'typebox';
import { AgentError, closed, result, tool, type AgentContext } from './runtime.ts';

type Row = Record<string, unknown>;
const object = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);
const methods = ['get', 'post', 'put', 'patch', 'delete'];
type Operation = { operationId: string; method: string; path: string; definition: Row };

// The mounted catalogue is viewer-specific and no-store. Never fall back to the full repository contract.
async function current(context: AgentContext, operationId?: string) {
  const document: unknown = result(
    await context.kernel()['openapi.json'].get({ query: operationId ? { operationId } : { view: 'index' } }),
  );
  if (!object(document) || !object(document.paths) || Object.keys(document.paths).length > 4096)
    throw new AgentError('Invalid Kernel operation catalogue.');
  const operations: Operation[] = [];
  const ids = new Set<string>();
  for (const [path, item] of Object.entries(document.paths)) {
    if (!path.startsWith('/v1/') || path.length > 1024 || !object(item)) continue;
    for (const method of methods) {
      const definition = item[method];
      if (!object(definition)) continue;
      const operationId = definition.operationId;
      if (typeof operationId !== 'string' || !operationId || operationId.length > 256) continue;
      if (!context.allows(operationId)) continue;
      if (ids.has(operationId) || ids.size >= 4096)
        throw new AgentError('Ambiguous or oversized Kernel operation catalogue.');
      ids.add(operationId);
      operations.push({ operationId, method: method.toUpperCase(), path, definition });
    }
  }
  const schemas = object(document.components) && object(document.components.schemas) ? document.components.schemas : {};
  return { operations, schemas };
}

function summary(context: AgentContext, { operationId, method, path, definition }: Operation) {
  // A workflow may use only part of the operation. The current host owns the named tools.
  const tools = context.toolsFor(operationId);
  return {
    operationId,
    method,
    path,
    ...(tools.length && { tools: [...tools] }),
    action: definition['x-action'],
    exposure: definition['x-exposure'],
    ...(definition['x-required-actions'] && { requiredActions: definition['x-required-actions'] }),
    ...(definition['x-required-exposures'] && { requiredExposures: definition['x-required-exposures'] }),
  };
}

// Traverse only a selected operation and local schema references reachable from that operation.
function sectionAt(definition: Row, schemas: Row, section: string[]) {
  let node: unknown = definition;
  for (const key of section) {
    if (key === '@schema' && object(node) && typeof node.$ref === 'string') {
      const name = /^#\/components\/schemas\/([a-zA-Z0-9_.-]+)$/.exec(node.$ref)?.[1];
      if (!name || !Object.hasOwn(schemas, name)) throw new AgentError('Unresolved local schema.');
      node = schemas[name];
    } else if (object(node) && Object.hasOwn(node, key)) {
      node = node[key];
    } else if (Array.isArray(node) && /^(0|[1-9]\d*)$/.test(key) && Number(key) < node.length) {
      node = node[Number(key)];
    } else throw new AgentError('Unknown section. Inspect the parent section for available keys.');
  }
  return node;
}

function compact(node: unknown, keyOffset: number) {
  if (JSON.stringify(node).length <= 12000) return { value: node };
  if (!object(node) && !Array.isArray(node))
    throw new AgentError('Value too large. Consult the installed contract directly.');
  if (Array.isArray(node))
    return { truncated: true, length: node.length, hint: 'Append an array index to section and inspect again.' };
  const keys = Object.keys(node);
  const page = keys.slice(keyOffset, keyOffset + 64);
  if (page.some((key) => key.length > 256))
    throw new AgentError('Key too large. Consult the installed contract directly.');
  return {
    truncated: true,
    keys: page,
    keyCount: keys.length,
    nextKeyOffset: keyOffset + page.length < keys.length ? keyOffset + page.length : null,
    hint: 'Append a key to section, or pass nextKeyOffset as keyOffset for more keys.',
  };
}

export function catalogueTools(context: AgentContext) {
  return [
    tool(
      'rezics_destinations',
      'List Web paths and Desktop launch arguments for this client version. Use the configured site or installed executable. This opens nothing and grants no access.',
      t.Object({}, closed),
      () => ({
        web: { ...entryPaths, blog: entryPaths.pages + '/new?blog=1' },
        desktop: Object.entries(desktopPaths).map(([key, path]) => ({ key, path, args: ['--', 'workspace=' + key] })),
      }),
      'local',
    ),
    tool(
      'rezics_operations',
      'Find installed Kernel operations visible to this viewer by words in the path or operation ID. Requirements include all unconditional scopes and gates. Linked tools are enabled workflows. Discovery never runs an operation.',
      t.Object(
        {
          query: t.Optional(t.String({ maxLength: 160 })),
          linked: t.Optional(
            t.Boolean({
              description:
                'Filter by whether an enabled tool declares a link. A missing link alone does not establish a missing capability.',
            }),
          ),
          method: t.Optional(
            t.Union([t.Literal('GET'), t.Literal('POST'), t.Literal('PUT'), t.Literal('PATCH'), t.Literal('DELETE')]),
          ),
          offset: t.Optional(t.Integer({ minimum: 0, maximum: 4096 })),
          limit: t.Optional(t.Integer({ minimum: 1, maximum: 30 })),
        },
        closed,
      ),
      async ({ query, method, linked, offset = 0, limit = 12 }) => {
        const { operations } = await current(context);
        const terms = query?.trim().toLowerCase().split(/\s+/) ?? [];
        const matches = operations
          .filter((op) => {
            if (method && op.method !== method) return false;
            if (linked !== undefined && linked !== context.toolsFor(op.operationId).length > 0) return false;
            const text = (op.operationId + ' ' + op.path).toLowerCase();
            return terms.every((term) => text.includes(term));
          })
          .sort((a, b) => a.operationId.localeCompare(b.operationId, 'en'));
        return {
          items: matches.slice(offset, offset + limit).map((op) => summary(context, op)),
          nextOffset: offset + limit < matches.length ? offset + limit : null,
        };
      },
      { access: 'read', operations: ['openapi.read'] },
    ),
    tool(
      'rezics_operation',
      'Inspect one visible operation by operationId. Omit section for a summary or supply a path such as ["requestBody","content","application/json","schema"]. Use @schema at a local reference.',
      t.Object(
        {
          operationId: t.String({ minLength: 1, maxLength: 256 }),
          section: t.Optional(t.Array(t.String({ minLength: 1, maxLength: 256 }), { maxItems: 40 })),
          keyOffset: t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
        },
        closed,
      ),
      async ({ operationId, section, keyOffset = 0 }) => {
        const { operations, schemas } = await current(context, operationId);
        const selected = operations.find((op) => op.operationId === operationId);
        if (!selected) throw new AgentError('Operation unavailable to this viewer. Refresh rezics_operations.');
        const { definition } = selected;
        if (section)
          return {
            ...summary(context, selected),
            section,
            ...compact(sectionAt(definition, schemas, section), keyOffset),
          };
        const body =
          object(definition.requestBody) && object(definition.requestBody.content)
            ? definition.requestBody.content
            : {};
        return {
          ...summary(context, selected),
          sections: Object.keys(definition),
          parameterCount: Array.isArray(definition.parameters) ? definition.parameters.length : 0,
          authentication: definition.security,
          parameters: Array.isArray(definition.parameters)
            ? definition.parameters
                .filter(object)
                .slice(0, 64)
                .map(({ name, in: location, required, description, example }) => ({
                  name,
                  location,
                  required,
                  ...(location === 'header' &&
                    name === IDEMPOTENCY_HEADER && {
                      ...(typeof description === 'string' && description.length <= 512 && { description }),
                      ...(typeof example === 'string' && example.length <= 512 && { example }),
                    }),
                }))
            : [],
          mediaTypes: Object.keys(body),
          responses: object(definition.responses) ? Object.keys(definition.responses) : [],
        };
      },
      { access: 'read', operations: ['openapi.read'] },
    ),
  ];
}
