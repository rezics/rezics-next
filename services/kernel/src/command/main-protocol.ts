import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { partitionOf, routeOf, PARTITIONS } from '../route/route.ts';
import type { AccountActor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { PlatformClosedError } from '../access/contract/errors.ts';

export type MainIdentity = Readonly<{
  accountId: string;
  clientId: string;
  requestedBy: string | null;
  authnEpoch: number;
  floor: string;
  expiresAt: number;
}>;

export type MainTicket = Readonly<{ partition: number; attemptId: string; binding: string; installation: string }>;
export type MainVote = 'allow' | 'deny' | 'closed';
export type MainDecision = 'commit' | 'deny' | 'closed' | 'cancel';
export type MainProposal = Readonly<{
  ticket: MainTicket;
  identity: MainIdentity;
  operation: string;
  effects: string;
}>;

export type MainAuthority = Readonly<{
  current(
    identity: MainIdentity,
    progress: boolean,
    deadline: number,
  ): Promise<{ vote: MainVote; installation: string }>;
  decide(proposal: MainProposal, deadline: number): Promise<MainDecision>;
  resolve(ticket: MainTicket, deadline: number): Promise<MainDecision>;
  delivered(ticket: MainTicket, deadline: number): Promise<void>;
}>;

const actions = new Map<string, string>([
  ['progress_session.start', 'progress_session:create'],
  ['library.hosted_reading.save', 'progress_session:update'],
  ['library.hosted_reading.clear', 'progress_session:update'],
  ...['record', 'complete', 'abandon', 'reopen', 'retire', 'journal'].map(
    (operation) => ['progress_session.' + operation, 'progress_session:update'] as const,
  ),
]);

export function mainAction(operation: string) {
  return actions.get(operation);
}

// Matched against the mounted route, never a caller-supplied operation ID.
const progressRoutes = new Set([
  'progress_session.create',
  'progress_session.record',
  'progress_session.complete',
  'progress_session.abandon',
  'progress_session.reopen',
  'progress_session.retire',
  'progress_session.read',
  'progress_session.list',
  'progress_session.discovery',
  'progress_session.units',
  'progress_session.changes',
  'progress_session_journal.read',
  'progress_session_journal.update',
  'hosted_reading.list',
  'hosted_reading.get',
  'hosted_reading.metadata',
  'hosted_reading.save',
  'hosted_reading.clear',
]);

export function assertMainRoute(pool: Pool, path: string | undefined, detail: Record<string, unknown> | undefined) {
  if (!mainAuthority(pool) || path === '/health') return;
  if (
    detail?.['x-exposure'] !== 'gate:reading_progress' ||
    typeof detail.operationId !== 'string' ||
    !progressRoutes.has(detail.operationId)
  )
    throw new PlatformClosedError();
}

const token = /^[a-zA-Z0-9_-]{43}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function fields(value: unknown, names: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((name) => Object.hasOwn(value, name))
  );
}

export function isMainIdentity(value: unknown): value is MainIdentity {
  return (
    fields(value, ['accountId', 'clientId', 'requestedBy', 'authnEpoch', 'floor', 'expiresAt']) &&
    typeof value.accountId === 'string' &&
    routeOf(value.accountId) !== null &&
    typeof value.clientId === 'string' &&
    value.clientId.length > 0 &&
    value.clientId.length <= 255 &&
    (value.requestedBy === null || (typeof value.requestedBy === 'string' && value.requestedBy.length <= 128)) &&
    typeof value.authnEpoch === 'number' &&
    Number.isSafeInteger(value.authnEpoch) &&
    value.authnEpoch > 0 &&
    typeof value.expiresAt === 'number' &&
    Number.isSafeInteger(value.expiresAt) &&
    value.expiresAt > 0 &&
    typeof value.floor === 'string' &&
    /^[1-9][0-9]{0,18}$/.test(value.floor)
  );
}

export function isMainInstallation(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

export function isMainTicket(value: unknown): value is MainTicket {
  return (
    fields(value, ['partition', 'attemptId', 'binding', 'installation']) &&
    isMainInstallation(value.installation) &&
    typeof value.partition === 'number' &&
    Number.isInteger(value.partition) &&
    value.partition >= 0 &&
    value.partition < PARTITIONS &&
    typeof value.attemptId === 'string' &&
    uuid.test(value.attemptId) &&
    typeof value.binding === 'string' &&
    token.test(value.binding)
  );
}

export function mainTicket(
  attemptId: string,
  identity: MainIdentity,
  operation: string,
  effects: string,
  installation: string,
): MainTicket {
  const { accountId, clientId, requestedBy, authnEpoch, floor, expiresAt } = identity;
  const partition = partitionOf(routeOf(accountId)!);
  const binding = createHash('sha256')
    .update(
      JSON.stringify([
        'main-authority:2',
        installation,
        partition,
        attemptId,
        accountId,
        clientId,
        requestedBy,
        authnEpoch,
        floor,
        expiresAt,
        operation,
        effects,
      ]),
    )
    .digest('base64url');
  return { partition, attemptId, binding, installation };
}

export function isMainProposal(value: unknown): value is MainProposal {
  if (!fields(value, ['ticket', 'identity', 'operation', 'effects'])) return false;
  const { ticket, identity, operation, effects } = value;
  if (
    !isMainTicket(ticket) ||
    !isMainIdentity(identity) ||
    identity.requestedBy !== null ||
    typeof operation !== 'string' ||
    !mainAction(operation) ||
    typeof effects !== 'string' ||
    !token.test(effects)
  )
    return false;
  const expected = mainTicket(ticket.attemptId, identity, operation, effects, ticket.installation);
  return ticket.partition === expected.partition && ticket.binding === expected.binding;
}

export function requireMainVote(vote: MainVote) {
  if (vote === 'closed') throw new PlatformClosedError();
  if (vote !== 'allow') throw new AuthenticationError(401, 'Bearer error="invalid_token"');
}

// Installation follows the original command pool through Access deadline wrappers.
export type MainConnection = MainAuthority & { readonly recoveryBinding: string };
const authorities = new WeakMap<Pool, MainConnection>();
const identities = new WeakMap<
  AccountActor,
  Readonly<{ authority: MainAuthority; identity: MainIdentity; installation: string }>
>();

export function bindMainAuthority(pool: Pool, authority: MainConnection) {
  if (authorities.has(pool)) throw new Error('Main authority already installed');
  authorities.set(pool, authority);
}

export function mainAuthority(pool: Pool): MainConnection | undefined {
  for (let current: Pool | null = pool; current; current = Object.getPrototypeOf(current)) {
    const authority = authorities.get(current);
    if (authority) return authority;
  }
}

export function mainIdentity(authority: MainAuthority, actor: AccountActor) {
  const verified = identities.get(actor);
  if (verified?.authority !== authority) throw new AuthenticationError(401, 'Bearer error="invalid_token"');
  return verified;
}

export async function verifyMainActor(
  authority: MainAuthority,
  actor: AccountActor,
  floor: bigint,
  expiresAt: number,
  deadline: number,
) {
  const { accountId, clientId, requestedBy, authnEpoch } = actor;
  const identity = Object.freeze({ accountId, clientId, requestedBy, authnEpoch, floor: String(floor), expiresAt });
  const { vote, installation } = await authority.current(identity, false, deadline);
  requireMainVote(vote);
  identities.set(actor, Object.freeze({ authority, identity, installation }));
}
