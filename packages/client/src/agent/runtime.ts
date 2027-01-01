import { personalAgentActions } from '@rezics/auth-contract';
import { decodeJwt } from 'jose';
import { Type as t, type Static, type TSchema } from 'typebox';
import { Value } from 'typebox/value';
import { createKernelClient, type KernelClient } from '../index.ts';
import { decodeKernelFailure, parseRetryAfterDeadline, type KernelFailure, type KernelProblem } from '../problem.ts';
import {
  agentAuthority,
  isAgentProposal,
  type AgentAccess as Access,
  type AgentActivity,
  type AgentHost,
  type PersonalAgentSession,
} from './host-approval.ts';

export const closed = { additionalProperties: false };
export const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
export const language = t.String({ pattern: '^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
export const command = (key: string) => ({ headers: { 'idempotency-key': JSON.stringify(key) } });

export class AgentError extends Error {
  declare readonly cause?: KernelFailure;

  constructor(
    message: string,
    private readonly recovery: {
      code: string;
      next: string;
      status?: number;
      effect_status?: KernelProblem['effect_status'];
      retryable?: boolean;
      request_id?: string;
      retryAfterSeconds?: number;
    } = { code: 'operation_failed', next: 'review_request' },
    options?: { cause: KernelFailure },
  ) {
    super(message, options);
  }

  /** The trusted SDK retains cause. Never serialize the native body or its extensions to a tool client. */
  toJSON() {
    return { ...this.recovery, message: this.message };
  }
}

/** Check a host's account binding locally. Kernel still verifies and authorizes the JWT. */
export function manualAgentToken(accountId: string | undefined, token: string): string {
  manualAgentTokenExpiry(accountId, token);
  return token;
}

export function manualAgentTokenExpiry(accountId: string | undefined, token: string): number {
  try {
    const { sub, exp } = decodeJwt(token);
    if (
      accountId &&
      Value.Check(id, accountId) &&
      sub === accountId &&
      typeof exp === 'number' &&
      Number.isSafeInteger(exp) &&
      exp > Date.now() / 1000
    )
      return exp * 1000;
  } catch {
    // Never expose token contents or decoder diagnostics.
  }
  throw new AgentError('Choose the account and its matching access token.', {
    code: 'account_mismatch',
    next: 'check_access',
  });
}

const uncertain = 'Retry an uncertain write only with its original key and payload.';

function advice(problem: KernelProblem) {
  if (problem.effect_status === 'applied')
    return { next: 'read_state', message: 'The command was applied. Read the current state without resubmitting.' };
  if (problem.effect_status === 'unknown') return { next: 'reconcile', message: uncertain };
  if (problem.code === 'platform_closed')
    return { next: 'stop', message: 'This operation is not open on this platform.' };
  if (problem.code === 'search_restart_required')
    return { next: 'restart_selection', message: 'Restart the same query from the first page.' };
  if (problem.code === 'stale_cursor' || problem.code === 'invalid_cursor')
    return { next: 'restart_selection', message: 'Request the first page or recover the initial cursor from status.' };
  if (problem.retryable) return { next: 'retry_same_request', message: 'Retry with the same input and key.' };
  switch (problem.status) {
    case 401:
    case 403:
      return { next: 'check_access', message: 'Check the host grant and account permissions.' };
    case 404:
      return { next: 'check_target', message: 'Check the selected identity, visibility and revision.' };
    case 409:
    case 412:
    case 422:
      return { next: 'review_state', message: 'Read the current state and review the original request.' };
    default:
      return { next: 'review_request', message: 'Review the request before trying again.' };
  }
}

export function agentFailure(failure: KernelFailure) {
  const status = failure.status === null ? '' : ' (HTTP ' + failure.status + ')';
  const now = Date.now();
  const deadline = parseRetryAfterDeadline(failure.retryAfter, now);
  const seconds = deadline && deadline > now ? Math.ceil((deadline - now) / 1000) : 0;
  const wait = seconds ? ' Wait ' + seconds + ' seconds.' : '';
  const response = {
    ...(failure.status !== null && { status: failure.status }),
    ...(seconds && { retryAfterSeconds: seconds }),
  };
  if (failure.kind !== 'problem') {
    const reason = failure.kind === 'transport' ? 'No Kernel response' : 'Invalid Kernel response';
    return new AgentError(
      reason + status + '.' + wait + ' ' + uncertain,
      { ...response, code: failure.kind, next: 'reconcile' },
      { cause: failure },
    );
  }
  const p = failure.problem;
  const { next, message } = advice(p);
  const trace = /^[a-zA-Z0-9_-]{1,64}$/.test(p.request_id) ? ' request_id=' + p.request_id : '';
  const metadata = p.code + status + ' effect_status=' + p.effect_status + ' retryable=' + p.retryable + trace;
  // A refusal speaks only for this attempt. It cannot resolve a previous lost reply.
  const earlier =
    p.effect_status === 'not_applied' ? ' Keep the original key and payload for any earlier lost reply.' : '';
  return new AgentError(
    metadata + '.' + wait + ' ' + message + earlier,
    {
      ...response,
      code: p.code,
      next,
      effect_status: p.effect_status,
      retryable: p.retryable,
      ...(trace && { request_id: p.request_id }),
    },
    { cause: failure },
  );
}

export function result<T>(response: { status: number; data: T | null }): T {
  if (response.status >= 200 && response.status < 300 && response.data != null) return response.data;
  throw agentFailure(decodeKernelFailure(response));
}

export interface AgentOptions {
  origin?: string;
  accountId?: string;
  /** Access JWT for this account. A renewing provider must keep the same reader through delivery. */
  token?: string | (() => Promise<string>);
  /** A paired, request-signing transport is mutually exclusive with raw credentials. */
  personalSession?: PersonalAgentSession;
  /** Host approval and activity stay out of tool arguments. */
  host?: AgentHost;
  access?: 'read' | 'draft' | 'publish';
  allowDiscard?: boolean;
  fetch?: typeof fetch;
}

export interface AgentContext {
  readonly paired: boolean;
  kernel(): KernelClient;
  account(): string;
  origin(): string;
  allows(operationId: string): boolean;
  canUseAction(operationId: string, action: string): boolean;
  canAccess(level: Access): boolean;
  describe(name: string): AgentTool['spec'] & { access: Access; operations?: readonly string[] };
  toolsFor(operationId: string): readonly string[];
}

export function tool<T extends TSchema>(
  name: string,
  description: string,
  inputSchema: T,
  invoke: (input: Static<T>) => unknown,
  policy: Access | { access: Access; operations: readonly string[]; anyOf?: readonly string[] } = 'read',
  effect?: 'read' | 'replace',
) {
  const { access, operations } = typeof policy === 'string' ? { access: policy, operations: [] } : policy;
  const spec = {
    name,
    description,
    inputSchema,
    annotations: {
      readOnlyHint: effect === 'read' || access === 'local' || access === 'read' || access === 'private',
      ...(access === 'discard' || access === 'publish' || effect === 'replace' ? { destructiveHint: true } : {}),
      openWorldHint: access !== 'local',
    },
  };
  return {
    spec,
    access,
    operations,
    ...(typeof policy === 'object' && policy.anyOf && { anyOf: policy.anyOf }),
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
        throw new AgentError('Invalid arguments for ' + name + '. ' + hint + '.', {
          code: 'invalid_arguments',
          next: 'inspect_schema',
        });
      }
      return invoke(input as Static<T>);
    },
  };
}

export type AgentTool = ReturnType<typeof tool>;

/** Check a host-owned selection after the last asynchronous account and activity callbacks.
 * Keep this synchronous so no additional work can run between the check and disclosure. */
export class AgentDelivery<T> {
  constructor(readonly release: () => T) {}
}

/** Check a proposal against this host's advertised schemas before a person
 * reviews it. No tool or credential provider runs while preparing the review. */
export function reviewAgentProposal(proposal: unknown, tools: readonly AgentTool['spec'][]) {
  if (!isAgentProposal(proposal))
    throw new AgentError('Provide one to 256 rules with a tool and either read selectors or exact arguments.');
  return proposal.rules.map((rule) => {
    const spec = tools.find(({ name }) => name === rule.tool);
    if (!spec || ('read' in rule ? !spec.annotations.readOnlyHint : !Value.Check(spec.inputSchema, rule.exact)))
      throw new AgentError('Review the enabled tools and their input schemas. Every change needs exact arguments.');
    return {
      rule,
      description: spec.description,
      readOnly: spec.annotations.readOnlyHint,
      destructive: spec.annotations.destructiveHint === true,
    };
  });
}

function credential(accountId: string | undefined, token: AgentOptions['token']) {
  if (typeof token !== 'function') {
    const expiresAt = accountId && token !== undefined ? manualAgentTokenExpiry(accountId, token) : Infinity;
    return { token, expiresAt };
  }
  const renew = async () => {
    let value: string | undefined;
    try {
      value = await token();
    } catch {
      // Provider exceptions can contain credentials, including those thrown as AgentError.
    }
    if (typeof value !== 'string' || !value)
      throw new AgentError('Account authentication required.', {
        code: 'authentication_required',
        next: 'check_access',
      });
    return { value, expiresAt: accountId ? manualAgentTokenExpiry(accountId, value) : Infinity };
  };
  return { token: renew, expiresAt: Infinity };
}

/** One session, one trusted Kernel origin and one viewer. A tool can never supply transport options. */
function connect(
  address: string,
  options: AgentOptions,
  current: () => boolean,
  token: ReturnType<typeof credential>['token'],
) {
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
  const transport = options.personalSession?.fetch.bind(options.personalSession) ?? options.fetch ?? globalThis.fetch;
  return createKernelClient(url.origin, {
    ...(typeof token === 'string' && token ? { headers: { authorization: 'Bearer ' + token } } : {}),
    fetch: (async (input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      if (target.origin !== url.origin) throw new AgentError('Unexpected origin.');
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      // A bounded source can stop sibling lookups, including during host authentication.
      const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      caller?.throwIfAborted();
      let expiresAt = Infinity;
      if (typeof token === 'function') {
        const renewed = await token();
        caller?.throwIfAborted();
        expiresAt = renewed.expiresAt;
        headers.set('authorization', 'Bearer ' + renewed.value);
      }
      if (!current() || Date.now() >= expiresAt) throw noGrant();
      const timeout = AbortSignal.timeout(30000);
      const response = await transport(input, {
        ...init,
        headers,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
        signal: caller ? AbortSignal.any([caller, timeout]) : timeout,
      });
      if (Date.now() >= expiresAt) throw withheld();
      return response;
    }) as typeof fetch,
  });
}

function noGrant() {
  return new AgentError('This host has no current approval for that request. Review the selection and access.', {
    code: 'approval_required',
    next: 'check_access',
  });
}

function withheld() {
  return new AgentError('Access changed during the request. Reconcile any effect before trying another write.', {
    code: 'access_changed',
    next: 'reconcile',
  });
}

export function dispatcher(options: AgentOptions, build: (context: AgentContext) => AgentTool[]) {
  const { personalSession: paired, token, access = 'read', allowDiscard = false, host } = options;
  const accountId = options.accountId ?? paired?.accountId;
  const origin = options.origin ?? paired?.origin;
  if (
    paired &&
    (token !== undefined ||
      options.fetch !== undefined ||
      !paired.origin ||
      !paired.accountId ||
      origin !== paired.origin ||
      accountId !== paired.accountId ||
      !paired.sessionId ||
      !paired.clientId)
  )
    throw new AgentError('Use the paired client with its own account, origin and request signer.');
  if (accountId && !Value.Check(id, accountId)) throw new AgentError('Invalid account ID.');
  if (access !== 'read' && access !== 'draft' && access !== 'publish')
    throw new AgentError('Choose read, draft or publish access.');
  const { token: bearer, expiresAt } = credential(accountId, token);
  const grant = agentAuthority(origin, accountId, paired, host, expiresAt);
  if (!grant?.current()) throw noGrant();
  const authority = grant;
  const observe = host?.observe?.bind(host);
  const client = origin ? connect(origin, options, authority.current, bearer) : undefined;
  const verifyReader =
    accountId && typeof bearer === 'function'
      ? async () => {
          if (!authority.current()) throw noGrant();
          const renewed = await bearer();
          if (!authority.current() || Date.now() >= renewed.expiresAt) throw noGrant();
        }
      : undefined;
  const allowed = new Map<string, AgentTool>();
  const accepts = new Map<string, (input: unknown) => boolean>();
  const byOperation = new Map<string, string[]>();
  function lookup(name: string) {
    const entry = allowed.get(name);
    if (!entry || !authority.current() || !authority.canUse(entry))
      throw new AgentError('Unknown or disabled tool.', { code: 'tool_unavailable', next: 'list_tools' });
    return entry;
  }
  const context: AgentContext = {
    paired: !!paired,
    kernel() {
      if (!client) throw new AgentError('Configure the Kernel origin first.');
      return client;
    },
    account() {
      if (!accountId || (!token && !paired)) throw new AgentError('Connect the account in the host first.');
      return accountId;
    },
    origin() {
      if (!origin) throw new AgentError('Configure the Kernel origin first.');
      return new URL(origin).origin;
    },
    allows(operationId) {
      return !paired || paired.allows(operationId);
    },
    canUseAction(operationId, action) {
      return (
        !paired ||
        (paired.allows(operationId) && personalAgentActions(paired.scopes, operationId)?.includes(action) === true)
      );
    },
    canAccess(level) {
      return authority.current() && enabled(level);
    },
    describe(name) {
      const { spec, access, operations } = lookup(name);
      const visible = operations.filter(context.allows);
      return { ...spec, access, ...(visible.length && { operations: visible }) };
    },
    toolsFor(operationId) {
      return byOperation.get(operationId) ?? [];
    },
  };
  function enabled(level: Access) {
    if (level === 'local') return true;
    if (!client) return false;
    if (level === 'read') return true;
    if (!accountId || (!token && !paired)) return false;
    if (level === 'private') return true;
    if (level === 'discard') return allowDiscard === true && access !== 'read';
    return access === 'publish' || (access === 'draft' && level === 'draft');
  }
  for (const entry of build(context)) {
    if (!enabled(entry.access)) continue;
    const permitted = authority.restrict(entry);
    if (!permitted) continue;
    if (allowed.has(entry.spec.name)) throw new AgentError('Duplicate tool name.');
    allowed.set(entry.spec.name, entry);
    accepts.set(entry.spec.name, permitted);
    for (const operation of entry.operations) {
      if (paired && !paired.allows(operation)) continue;
      const names = byOperation.get(operation) ?? [];
      names.push(entry.spec.name);
      byOperation.set(operation, names);
    }
  }
  // A single-use pairing can be spent by the first request while this MCP host stays open.
  const entries = [...allowed.values()];
  const visible = () => (authority.current() ? entries.filter(authority.canUse) : []);
  return {
    get tools() {
      return visible().map((entry) => entry.spec);
    },
    get permissions() {
      return visible().map(({ spec, access }) => ({ name: spec.name, access }));
    },
    async call(name: string, input: unknown) {
      const entry = lookup(name);
      // A private operation can use local state without a request. Check both sides of that
      // operation without sampling a provider for discovery, guides or other local tools.
      const checkReader = entry.access === 'local' || entry.access === 'read' ? undefined : verifyReader;
      const callId = observe ? crypto.randomUUID() : '';
      const record = async (phase: AgentActivity['phase']) => {
        try {
          await observe?.({ time: Date.now(), callId, phase, tool: name, access: entry.access });
        } catch {
          // A missing start record can prevent dispatch. A later log failure cannot undo the command.
          if (phase === 'started')
            throw new AgentError('The host could not record this call. Check its activity log. Nothing was sent.', {
              code: 'activity_unavailable',
              next: 'check_host',
            });
        }
      };
      let started = false;
      let completed = false;
      try {
        // Preserve one input across host review and dispatch, even with an async consent dialog.
        const request = host || checkReader ? structuredClone(input) : input;
        if (!accepts.get(name)?.(request)) throw noGrant();
        const authorize = name === 'rezics_capabilities' || name === 'rezics_guide' ? undefined : authority.authorize;
        if ((authorize || checkReader) && !Value.Check(entry.spec.inputSchema, request))
          throw new AgentError('Check the arguments before review.', {
            code: 'invalid_arguments',
            next: 'inspect_schema',
          });
        if (checkReader && (authorize || observe)) await checkReader();
        if (authorize) {
          const accepted = await authorize({
            tool: name,
            access: entry.access,
            operations: entry.operations.filter(context.allows),
            input: structuredClone(request),
          });
          if (accepted !== true || !authority.current() || !authority.canUse(entry)) throw noGrant();
        }
        if (observe) {
          await record('started');
          if (!authority.current() || !authority.canUse(entry)) throw noGrant();
        }
        if (checkReader) await checkReader();
        started = true;
        const output = await entry.call(request);
        completed = true;
        if (checkReader) await checkReader();
        else if (!authority.current()) throw withheld();
        if (observe) {
          await record('returned');
          if (checkReader) await checkReader();
          else if (!authority.current()) throw withheld();
        }
        return output instanceof AgentDelivery ? output.release() : output;
      } catch (error) {
        const stale = completed || (started && !authority.current());
        if (observe) await record(!started ? 'denied' : stale ? 'withheld' : 'failed');
        if (stale) throw withheld();
        if (error instanceof AgentError) throw error;
        if (error instanceof SyntaxError) throw agentFailure(decodeKernelFailure(error));
        throw new AgentError(
          'Check the selected source, inputs, access and Kernel connection. Retry an uncertain mutation with its original key and payload.',
        );
      }
    },
  };
}
