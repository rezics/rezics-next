import {
  PERSONAL_AGENT_CLIENT_ID,
  PERSONAL_AGENT_SCOPES,
  isDeviceName,
  isPersonalAgentScopeSet,
  personalAgentAllows,
  type PersonalAgentLifetime,
} from '@rezics/auth-contract';
import { calculateJwkThumbprint, decodeJwt } from 'jose';
import { createPersonalAgentClient, deviceAccess, validPersonalAgentGrant, type DeviceGrant } from './device.ts';

export { PERSONAL_AGENT_CLIENT_ID, PERSONAL_AGENT_SCOPES, personalAgentAllows };
export {
  personalAgentActions,
  personalAgentPageCommandAllowed,
  personalAgentPageQueryAllowed,
  type PersonalAgentScope,
} from '@rezics/auth-contract';

/** A dedicated private record with durable compare-and-swap, owned by the trusted host. */
export type PersonalSessionStore = {
  load(): { version: number; value: unknown };
  save(version: number, value: unknown): boolean;
};

type Client = ReturnType<typeof createPersonalAgentClient>;
type Issued = Awaited<ReturnType<Client['approveDevice']>>;
type PersonalGrant = DeviceGrant & { lifetime: PersonalAgentLifetime; approvedUntil: number };
type Connection = {
  state: 'active' | 'rotating' | 'disconnecting' | 'spent';
  sessionId: string;
  name: string;
  issuer: string;
  origin: string;
  grant: PersonalGrant;
};
export class PersonalSessionError extends Error {}
const changed = () => new PersonalSessionError('Connection changed. Check status in the owner terminal.');
const unavailable = () => new PersonalSessionError('Check the private connection file and its owner-only directory.');
const reconnect = () =>
  new PersonalSessionError(
    'Connection unavailable or renewal interrupted. Disconnect or revoke it in Account Security before connecting again.',
  );

function read(store: Pick<PersonalSessionStore, 'load'>) {
  try {
    return store.load();
  } catch {
    throw unavailable();
  }
}

function save(store: PersonalSessionStore, version: number, value: Connection | null) {
  try {
    if (store.save(version, value)) return;
  } catch {
    throw unavailable();
  }
  throw changed();
}

function current(store: Pick<PersonalSessionStore, 'load'>, expectedAccount?: string) {
  const { version, value } = read(store);
  if (value === null) throw new PersonalSessionError('No connection saved. Run connect in the owner terminal.');
  const record = value as Partial<Connection>;
  if (
    !record ||
    !isDeviceName(record.name) ||
    !validPersonalAgentGrant(record.grant) ||
    typeof record.issuer !== 'string' ||
    typeof record.origin !== 'string' ||
    typeof record.sessionId !== 'string' ||
    !/^[A-Za-z0-9_-]{1,1024}$/.test(record.sessionId) ||
    !['active', 'rotating', 'disconnecting', 'spent'].includes(record.state ?? '')
  )
    throw unavailable();
  if (expectedAccount !== undefined && record.grant.accountId !== expectedAccount)
    throw new PersonalSessionError('This connection belongs to a different account.');
  return { version, record: record as Connection };
}

// Decode only a fresh reply from the pinned issuer, never a JWT from the local file.
// Kernel independently verifies the signature, request proof and live session on use.
async function identify(client: Client, issued: Issued, expectedAccount?: string): Promise<Connection['sessionId']> {
  const { grant, token } = issued;
  const claims = decodeJwt(token);
  if (
    !validPersonalAgentGrant(grant) ||
    claims.client_id !== PERSONAL_AGENT_CLIENT_ID ||
    claims.iss !== client.origin ||
    claims.aud !== client.resource ||
    claims.sub !== grant.accountId ||
    claims.grant_id !== grant.grantId ||
    claims.scope !== grant.scopes.join(' ') ||
    typeof claims.sid !== 'string' ||
    !/^[A-Za-z0-9_-]{1,1024}$/.test(claims.sid) ||
    Object.hasOwn(claims, 'requested_by') ||
    (claims.cnf as { jkt?: unknown } | undefined)?.jkt !== (await calculateJwkThumbprint(grant.key))
  )
    throw reconnect();
  if (expectedAccount !== undefined && claims.sub !== expectedAccount)
    throw new PersonalSessionError(
      'A different account approved the connection. Review that session in Account Security.',
    );
  return claims.sid;
}

function status(record: Connection) {
  const { grant } = record;
  return {
    clientId: PERSONAL_AGENT_CLIENT_ID,
    origin: record.origin,
    name: record.name,
    sessionId: record.sessionId,
    accountId: grant.accountId,
    scopes: Object.freeze([...grant.scopes]),
    lifetime: grant.lifetime,
    approvedUntil: grant.approvedUntil,
    expiresAt: grant.refreshUntil,
  };
}

/** Initiation and the short code belong in the owner's terminal, never an agent tool. */
export async function connectPersonalAgent(
  store: PersonalSessionStore,
  input: {
    name: string;
    scopes: readonly string[];
    showCode(code: string, uri: string): void;
    signal: AbortSignal;
    accountId?: string;
    issuer?: string;
    origin?: string;
    fetch?: typeof fetch;
    timing?: Parameters<typeof createPersonalAgentClient>[3];
  },
) {
  if (!isDeviceName(input.name) || !isPersonalAgentScopeSet(input.scopes))
    throw new PersonalSessionError('Choose a printable host name and at least one distinct supported permission.');
  if (input.scopes.includes('agent_feeds:write') && !input.scopes.includes('agent_feeds:read'))
    throw new PersonalSessionError('Changing the sidebar also needs permission to read your current preferences.');
  if (
    (input.scopes.includes('agent_blog:publish') || input.scopes.includes('agent_blog:manage')) &&
    !input.scopes.includes('agent_blog:draft')
  )
    throw new PersonalSessionError('Publishing or managing a Blog also requires agent_blog:draft.');
  const { version, value } = read(store);
  if (value !== null) throw new PersonalSessionError('Disconnect the saved host first or choose another session file.');
  const client = createPersonalAgentClient(input.issuer, input.origin, input.fetch, input.timing);
  const issued = await client
    .approveDevice(input.name, input.scopes, input.showCode, input.signal)
    .catch((error: unknown) => {
      if (input.signal.aborted)
        throw new PersonalSessionError('Connection cancelled. Check Account Security if you already approved.');
      if (error instanceof Error) {
        if (error.message === 'REZICS device authorization was denied.')
          throw new PersonalSessionError('Connection declined. No host was saved.');
        if (error.message.startsWith('The REZICS device code expired.'))
          throw new PersonalSessionError('The code expired. Run connect again for a new code.');
        if (error.message.startsWith('REZICS is limiting'))
          throw new PersonalSessionError('Too many requests. Wait before connecting again.');
      }
      throw new PersonalSessionError('Connection incomplete. Review Account Security before trying again.');
    });
  try {
    const sessionId = await identify(client, issued, input.accountId);
    if (input.signal.aborted)
      throw new PersonalSessionError('Connection cancelled. Check Account Security if you already approved.');
    if (!validPersonalAgentGrant(issued.grant)) throw reconnect();
    const record: Connection = {
      state: 'active',
      sessionId,
      name: input.name,
      issuer: client.origin,
      origin: client.catalog,
      grant: issued.grant,
    };
    save(store, version, record);
    return status(record);
  } catch (error) {
    // Do not leave an untracked grant if approval races another connection or the account differs.
    await client.revoke(issued.grant).catch(() => {
      throw reconnect();
    });
    throw error instanceof PersonalSessionError ? error : reconnect();
  }
}

function boundTo(record: Connection, prior: Connection) {
  return (
    record.sessionId === prior.sessionId &&
    record.grant.grantId === prior.grant.grantId &&
    record.grant.accountId === prior.grant.accountId &&
    record.origin === prior.origin &&
    record.issuer === prior.issuer &&
    record.grant.lifetime === prior.grant.lifetime &&
    record.grant.approvedUntil === prior.grant.approvedUntil
  );
}

async function rotate(store: PersonalSessionStore, client: Client, prior: Connection) {
  const { record, version } = current(store, prior.grant.accountId);
  if (!boundTo(record, prior)) throw changed();
  if (record.state === 'spent')
    throw new PersonalSessionError('The single request was sent. Disconnect before connecting again.');
  if (record.state !== 'active' || record.grant.refreshUntil <= Date.now()) throw reconnect();
  // Mark before sending. After a crash the previous credential is usable only for
  // revocation, never a second renewal that could invalidate a racing winner.
  save(store, version, { ...record, state: 'rotating' });
  try {
    const issued = await client.renewDevice(record.grant);
    if (
      (await identify(client, issued, record.grant.accountId)) !== record.sessionId ||
      !validPersonalAgentGrant(issued.grant)
    )
      throw reconnect();
    const updated = { ...record, grant: issued.grant };
    save(store, version + 1, updated);
    return { record: updated, token: issued.token, renewAt: issued.expiresAt - 5_000 };
  } catch {
    throw reconnect();
  }
}

/**
 * Observe one local pairing from a separate owner terminal. The requesting host
 * alone rotates credentials. Only that host and Kernel can establish online access.
 */
export function observePersonalAgent(store: Pick<PersonalSessionStore, 'load'>, expectedAccount?: string) {
  const { record } = current(store, expectedAccount);
  const initial = status(record);
  if (record.state !== 'active' || initial.expiresAt <= Date.now()) throw reconnect();
  try {
    const client = createPersonalAgentClient(record.issuer, record.origin);
    if (client.origin !== record.issuer || client.catalog !== record.origin) throw unavailable();
  } catch {
    throw unavailable();
  }
  function expiry() {
    try {
      const { record: saved } = current(store, initial.accountId);
      if (
        saved.state === 'active' &&
        boundTo(saved, record) &&
        saved.name === initial.name &&
        saved.grant.scopes.join(' ') === initial.scopes.join(' ') &&
        saved.grant.key.x === record.grant.key.x &&
        saved.grant.key.y === record.grant.key.y
      )
        return saved.grant.refreshUntil;
    } catch {
      // A replaced or unreadable record cannot approve a pending call.
    }
    return 0;
  }
  return Object.freeze({
    ...initial,
    get expiresAt() {
      return expiry();
    },
    isActive: () => expiry() > Date.now(),
    allows: (operationId: string) => personalAgentAllows(initial.scopes, operationId),
  });
}

/** Opening always asks Auth for the current account and narrowed grant. No access token is persisted. */
export async function resumePersonalAgent(store: PersonalSessionStore, expectedAccount?: string, fetcher = fetch) {
  const { record } = current(store, expectedAccount);
  const client = createPersonalAgentClient(record.issuer, record.origin, fetcher);
  let live = await rotate(store, client, record);
  const initial = status(live.record);
  let pending: Promise<void> | undefined;
  let invalid = false;
  let spent = false;
  function isActive() {
    if (invalid || Date.now() >= live.record.grant.refreshUntil) return false;
    try {
      const { record: saved } = current(store, initial.accountId);
      return (
        boundTo(saved, live.record) &&
        (saved.state === 'active' || (pending && saved.state === 'rotating') || (spent && saved.state === 'spent')) &&
        saved.grant.scopes.join(' ') === initial.scopes.join(' ')
      );
    } catch {
      return false;
    }
  }
  async function renew() {
    try {
      live = await rotate(store, client, live.record);
      if (live.record.grant.scopes.join(' ') !== initial.scopes.join(' ')) throw changed();
    } catch (error) {
      invalid = true;
      throw error;
    }
  }
  const signedFetch = (async (input, init) => {
    const source = input instanceof Request ? input : undefined;
    const url = new URL(source?.url ?? String(input));
    const signal = init?.signal ?? source?.signal;
    signal?.throwIfAborted();
    if (url.origin !== client.catalog || url.username || url.password || !url.pathname.startsWith('/v1/'))
      throw changed();
    if (spent || !isActive()) throw changed();
    if (Date.now() >= live.renewAt) {
      pending ??= renew().finally(() => {
        pending = undefined;
      });
      await pending;
      signal?.throwIfAborted();
      if (spent || !isActive()) throw changed();
    }
    const catalogue =
      (init?.method ?? source?.method ?? 'GET').toUpperCase() === 'GET' && url.pathname === '/v1/openapi.json';
    if (initial.lifetime === 'once' && !catalogue) {
      const snapshot = current(store, initial.accountId);
      if (snapshot.record.state !== 'active' || !boundTo(snapshot.record, live.record)) throw changed();
      save(store, snapshot.version, { ...snapshot.record, state: 'spent' });
      spent = true;
    }
    const response = await deviceAccess(client.catalog, live.token, live.record.grant.key).signedFetch(fetcher)(
      input,
      init,
    );
    if (response.status === 401) invalid = true;
    return response;
  }) as typeof fetch;
  return {
    ...initial,
    get expiresAt() {
      return live.record.grant.refreshUntil;
    },
    fetch: signedFetch,
    isActive,
    allows: (operationId: string) => !spent && !invalid && personalAgentAllows(initial.scopes, operationId),
  };
}

/** Keep revocation material until Auth acknowledges the request, including after a lost renewal. */
export async function disconnectPersonalAgent(store: PersonalSessionStore, expectedAccount?: string, fetcher = fetch) {
  const { record, version } = current(store, expectedAccount);
  const client = createPersonalAgentClient(record.issuer, record.origin, fetcher);
  save(store, version, { ...record, state: 'disconnecting' });
  await client.revoke(record.grant).catch(() => {
    throw new PersonalSessionError(
      'Revocation unconfirmed. Retry disconnect or revoke this session in Account Security.',
    );
  });
  save(store, version + 1, null);
  return { disconnected: true, sessionId: record.sessionId, accountId: record.grant.accountId };
}
