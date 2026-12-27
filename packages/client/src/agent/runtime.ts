import { Type as t, type Static, type TSchema } from 'typebox';
import { Value } from 'typebox/value';
import { createKernelClient, type KernelClient } from '../index.ts';
import { decodeKernelFailure, parseRetryAfterDeadline, type KernelFailure, type KernelProblem } from '../problem.ts';

export const closed = { additionalProperties: false };
export const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
export const language = t.String({ pattern: '^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
export const command = (key: string) => ({ headers: { 'idempotency-key': JSON.stringify(key) } });

export class AgentError extends Error {
  declare readonly cause?: KernelFailure;
}

const uncertain = 'Retry an uncertain write only with its original key and payload.';

function advice(problem: KernelProblem): string {
  if (problem.effect_status === 'applied')
    return 'The command was applied. Read the current state without resubmitting.';
  if (problem.effect_status === 'unknown') return uncertain;
  if (problem.code === 'platform_closed') return 'This operation is not open on this platform.';
  if (problem.code === 'stale_cursor' || problem.code === 'invalid_cursor')
    return 'Restart the same selection without a cursor.';
  if (problem.retryable) return 'Retry with the same input and key.';
  switch (problem.status) {
    case 401:
    case 403:
      return 'Check the host grant and account permissions.';
    case 404:
      return 'Check the selected identity, visibility and revision.';
    case 409:
    case 412:
    case 422:
      return 'Read the current state and review the original request.';
    default:
      return 'Review the request before trying again.';
  }
}

/** CLI and MCP expose only the message. Keep native details and extensions out of it. */
function agentFailure(failure: KernelFailure) {
  const status = failure.status === null ? '' : ' (HTTP ' + failure.status + ')';
  const now = Date.now();
  const deadline = parseRetryAfterDeadline(failure.retryAfter, now);
  const wait = deadline && deadline > now ? ' Wait ' + Math.ceil((deadline - now) / 1000) + ' seconds.' : '';
  if (failure.kind !== 'problem') {
    const reason = failure.kind === 'transport' ? 'No Kernel response' : 'Invalid Kernel response';
    return new AgentError(reason + status + '.' + wait + ' ' + uncertain, { cause: failure });
  }
  const p = failure.problem;
  const trace = /^[a-zA-Z0-9_-]{1,64}$/.test(p.request_id) ? ' request_id=' + p.request_id : '';
  const metadata = p.code + status + ' effect_status=' + p.effect_status + ' retryable=' + p.retryable + trace;
  // A refusal speaks only for this attempt. It cannot resolve a previous lost reply.
  const earlier =
    p.effect_status === 'not_applied' ? ' Keep the original key and payload for any earlier lost reply.' : '';
  return new AgentError(metadata + '.' + wait + ' ' + advice(p) + earlier, { cause: failure });
}

export function result<T>(response: { status: number; data: T | null }): T {
  if (response.status >= 200 && response.status < 300 && response.data != null) return response.data;
  throw agentFailure(decodeKernelFailure(response));
}

type Access = 'local' | 'read' | 'private' | 'draft' | 'publish' | 'discard';
export interface AgentOptions {
  origin?: string;
  accountId?: string;
  token?: string | (() => Promise<string>);
  access?: 'read' | 'draft' | 'publish';
  allowDiscard?: boolean;
  fetch?: typeof fetch;
}

export interface AgentContext {
  kernel(): KernelClient;
  account(): string;
}

export function tool<T extends TSchema>(
  name: string,
  description: string,
  inputSchema: T,
  invoke: (input: Static<T>) => unknown,
  access: Access = 'read',
) {
  const spec = {
    name,
    description,
    inputSchema,
    annotations: {
      readOnlyHint: access === 'local' || access === 'read' || access === 'private',
      ...(access === 'discard' ||
      access === 'publish' ||
      name === 'conversation_update' ||
      name === 'knowledge_revise' ||
      name === 'knowledge_memo_revise' ||
      name === 'opening_apply' ||
      name === 'feed_configuration_save'
        ? { destructiveHint: true }
        : {}),
      openWorldHint: access !== 'local',
    },
  };
  return {
    spec,
    access,
    async call(input: unknown) {
      if (!Value.Check(inputSchema, input)) {
        // Point to the contract, never reflect a supplied value, property name or source text.
        const first = Value.Errors(inputSchema, input)[0];
        const hint =
          first?.keyword === 'required'
            ? 'Missing ' + first.params.requiredProperties.slice(0, 8).join(', ')
            : first
              ? first.keyword + ' at ' + first.schemaPath.slice(0, 180)
              : 'Check inputSchema';
        throw new AgentError('Invalid arguments for ' + name + '. ' + hint + '.');
      }
      return invoke(input as Static<T>);
    },
  };
}

export type AgentTool = ReturnType<typeof tool>;

/** One session, one trusted Kernel origin and one viewer. A tool can never supply transport options. */
function connect(address: string, options: AgentOptions) {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new AgentError('Invalid Kernel origin.');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))
  )
    throw new AgentError('Expected an HTTPS Kernel origin or a loopback development origin.');
  const transport = options.fetch ?? globalThis.fetch;
  const token = options.token;
  return createKernelClient(url.origin, {
    ...(typeof token === 'string' && token ? { headers: { authorization: 'Bearer ' + token } } : {}),
    fetch: (async (input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      if (target.origin !== url.origin) throw new AgentError('Unexpected origin.');
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      if (typeof token === 'function') {
        const value = await token();
        if (!value) throw new AgentError('Account authentication required.');
        headers.set('authorization', 'Bearer ' + value);
      }
      return transport(input, {
        ...init,
        headers,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.timeout(30000),
      });
    }) as typeof fetch,
  });
}

export function dispatcher(options: AgentOptions, build: (context: AgentContext) => AgentTool[]) {
  const { origin, accountId, token, access = 'read', allowDiscard = false } = options;
  if (accountId && !Value.Check(id, accountId)) throw new AgentError('Invalid account ID.');
  if (access !== 'read' && access !== 'draft' && access !== 'publish')
    throw new AgentError('Choose read, draft or publish access.');
  const client = origin ? connect(origin, options) : undefined;
  const context: AgentContext = {
    kernel() {
      if (!client) throw new AgentError('Configure the Kernel origin first.');
      return client;
    },
    account() {
      if (!accountId || !token) throw new AgentError('Configure the account and token in the host first.');
      return accountId;
    },
  };
  function enabled(level: Access) {
    if (level === 'local') return true;
    if (!client) return false;
    if (level === 'read') return true;
    if (!accountId || !token) return false;
    if (level === 'private') return true;
    if (level === 'discard') return allowDiscard === true && access !== 'read';
    return access === 'publish' || (access === 'draft' && level === 'draft');
  }
  const allowed = new Map<string, AgentTool>();
  for (const entry of build(context)) {
    if (!enabled(entry.access)) continue;
    if (allowed.has(entry.spec.name)) throw new AgentError('Duplicate tool name.');
    allowed.set(entry.spec.name, entry);
  }
  return {
    tools: [...allowed.values()].map((entry) => entry.spec),
    permissions: [...allowed.values()].map(({ spec, access }) => ({ name: spec.name, access })),
    async call(name: string, input: unknown) {
      const entry = allowed.get(name);
      if (!entry) throw new AgentError('Unknown or disabled tool.');
      try {
        return await entry.call(input);
      } catch (error) {
        if (error instanceof AgentError) throw error;
        if (error instanceof SyntaxError) throw agentFailure(decodeKernelFailure(error));
        throw new AgentError(
          'Check the selected source, inputs, access and Kernel connection. Retry an uncertain mutation with its original key and payload.',
        );
      }
    },
  };
}
