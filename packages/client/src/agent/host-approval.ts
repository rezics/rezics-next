import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';

/** A paired client signs its own requests. No token, claim override or tool-selected origin.
 * Keep the origin, account, client, session and granted scope set fixed for one dispatcher.
 * Renewal may update expiresAt. After a single use, allows() can deny further calls while
 * isActive() still covers delivery of the authorized response. */
export interface PersonalAgentSession {
  readonly origin: string;
  readonly accountId: string;
  readonly clientId: string;
  readonly sessionId: string;
  readonly expiresAt: number;
  readonly scopes: readonly string[];
  readonly fetch: typeof fetch;
  isActive(): boolean;
  allows(operationId: string): boolean;
}

export type AgentAccess = 'local' | 'read' | 'private' | 'draft' | 'publish' | 'discard';
const closed = { additionalProperties: false } as const;
const tool = t.String({ pattern: '^[a-z][a-z0-9_]{0,127}$' });
const identity = t.String({ minLength: 1, maxLength: 256 });
const fields = t.Record(t.String(), t.Unknown());

/** An exact call includes the owner's revision, command key and full input. A read
 * selector pins named arguments (e.g. notebookId), leaving paging controls editable. */
const rules = t.Array(t.Union([t.Object({ tool, read: fields }, closed), t.Object({ tool, exact: fields }, closed)]), {
  minItems: 1,
  maxItems: 256,
});
const policySchema = t.Object(
  {
    origin: t.String({ minLength: 1, maxLength: 1024 }),
    accountId: identity,
    sessionId: t.Optional(identity),
    assignment: t.Optional(t.Object({ taskId: identity, assistantId: identity }, closed)),
    expiresAt: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    rules,
  },
  closed,
);
export type AgentPolicy = Static<typeof policySchema>;
export function isAgentProposal(value: unknown): value is Pick<AgentPolicy, 'rules'> {
  return Value.Check(t.Object({ rules }, closed), value);
}

export type AgentDecision = {
  tool: string;
  access: AgentAccess;
  input: unknown;
  operations: readonly string[];
};
export type AgentActivity = {
  callId: string;
  time: number;
  tool: string;
  access: AgentAccess;
  phase: 'denied' | 'started' | 'returned' | 'failed' | 'withheld';
};

/** Trusted callbacks belong to the host. Only authorize receives a private copy
 * of arguments. Activity deliberately excludes prompts, identifiers and results. */
export interface AgentHost {
  policy?: AgentPolicy;
  isCurrent?(): boolean;
  authorize?(decision: AgentDecision): boolean | Promise<boolean>;
  /** Dispatch waits for the start record. Report later logging failures to the owner separately. */
  observe?(event: AgentActivity): void;
}

type Entry = {
  access: AgentAccess;
  operations: readonly string[];
  anyOf?: readonly string[] | undefined;
  spec: { name: string; annotations: { readOnlyHint: boolean } };
};

function matches(read: Record<string, unknown>, input: unknown) {
  if (!input || typeof input !== 'object') return false;
  return Object.entries(read).every(
    ([key, value]) => Object.hasOwn(input, key) && Value.Equal((input as Record<string, unknown>)[key], value),
  );
}

export function agentAuthority(
  origin: string | undefined,
  accountId: string | undefined,
  paired: PersonalAgentSession | undefined,
  host: AgentHost | undefined,
  tokenExpiresAt: number,
) {
  const policy = structuredClone(host?.policy);
  const authorize = host?.authorize?.bind(host);
  const isCurrent = host?.isCurrent?.bind(host);
  const sessionId = paired?.sessionId;
  const clientId = paired?.clientId;
  const granted = [...(paired?.scopes ?? [])].sort();
  if (
    policy !== undefined &&
    (!Value.Check(policySchema, policy) ||
      !origin ||
      !accountId ||
      policy.origin !== origin ||
      policy.accountId !== accountId ||
      policy.sessionId !== sessionId)
  )
    return;

  // Never resume a previous dispatcher's private state after observing a different grant.
  let changed = false;
  const current = () => {
    try {
      const active =
        !changed &&
        (!paired || (Date.now() < paired.expiresAt && paired.isActive() === true)) &&
        (!policy || Date.now() < policy.expiresAt) &&
        (!isCurrent || isCurrent() === true) &&
        Date.now() < tokenExpiresAt;
      if (!active || !paired) return active;
      const scopes = paired.scopes;
      changed =
        paired.origin !== origin ||
        paired.accountId !== accountId ||
        paired.clientId !== clientId ||
        paired.sessionId !== sessionId ||
        !Array.isArray(scopes) ||
        scopes.length !== granted.length ||
        !Value.Equal([...scopes].sort(), granted);
      return !changed;
    } catch {
      return false;
    }
  };

  function canUse(entry: Entry) {
    if (!paired || entry.access === 'local') return true;
    if (!entry.spec.annotations.readOnlyHint && !authorize && !policy) return false;
    if (!entry.operations.length) return false;
    const allowed = (id: string) => paired.allows(id);
    if (entry.anyOf) return entry.anyOf.some(allowed);
    return entry.operations.every(allowed);
  }

  function restrict(entry: Entry) {
    if (!canUse(entry)) return;
    const name = entry.spec.name;
    if (!policy || name === 'rezics_capabilities' || name === 'rezics_guide') return () => true;
    const rules = policy.rules.filter(
      (rule) => rule.tool === name && ('exact' in rule || entry.spec.annotations.readOnlyHint),
    );
    if (!rules.length) return;
    return (input: unknown) =>
      rules.some((rule) => ('exact' in rule ? Value.Equal(rule.exact, input) : matches(rule.read, input)));
  }

  return { current, restrict, canUse, authorize };
}
