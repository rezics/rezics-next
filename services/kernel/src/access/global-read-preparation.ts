import type { AuthoritativeTime } from '../command/command.ts';
import type { Access, AccessCheck, AccessClient, AccessContext, Actor, Resource } from '../request/access.ts';
import { ACCESS_EVIDENCE_TTL_MS, accessEvidenceDeadline } from './evidence-deadline.ts';
import type { ResourceEligibility } from './eligibility.ts';

type Inputs = {
  deadline: number;
  context?: { kind: string } | null;
  clock?: { at: string; databaseAt: string | undefined; observedAt: number };
};
type Page = {
  actor: Actor;
  pool: AccessContext['pool'];
  deadline: number;
  owner?: Access;
  inputs?: Inputs;
  fixed?: true;
};
const pages = new WeakMap<ResourceEligibility, Page>();
const preparations = new WeakMap<AccessContext['pool'], Inputs>();

type BookGlobalVerdict = Readonly<{ active: boolean; live: boolean }>;
type BookGlobalObservation = Readonly<{ active: boolean; atMs: number }>;
type BookGlobalRead = Readonly<{
  check(client: AccessClient, deadline: string): Promise<BookGlobalVerdict>;
  observe(client: AccessClient): Promise<BookGlobalObservation>;
}>;
const bookGlobalReads = new WeakMap<ResourceEligibility, BookGlobalRead>();
type BookPeerRead = {
  client: AccessClient;
  time: AuthoritativeTime | undefined;
  active: boolean;
  observation?: { reader: BookGlobalRead; result: Promise<BookGlobalObservation> };
};
const bookPeerReads = new WeakMap<AccessClient, BookPeerRead>();
const bookGlobalAuthorizers = new WeakSet<Access['authorize']>();
const bookGlobalChecks = new WeakSet<AccessCheck>();

/** Only the installed native authorizer can share a Book Global observation. */
export function installBookGlobalAuthorizer(authorize: Access['authorize']): void {
  bookGlobalAuthorizers.add(authorize);
}

export function inheritBookGlobalAuthorizer(source: Access['authorize'], bound: Access['authorize']): void {
  if (bookGlobalAuthorizers.has(source)) bookGlobalAuthorizers.add(bound);
}

export function retainBookGlobalCheck(
  access: Access,
  actor: Actor,
  action: string,
  resource: Resource,
  check: AccessCheck,
): void {
  if (
    actor.kind === 'anonymous' &&
    action === 'subject:read' &&
    bookGlobalAuthorizers.has(access.authorize) &&
    bookGlobalRead(resource.eligibility)
  )
    bookGlobalChecks.add(check);
}

export function canShareBookGlobalRead(check: AccessCheck): boolean {
  return bookGlobalChecks.has(check);
}

/** The Semantic owner supplies only its current Global Context and the evaluator's native deadline. */
export function installBookGlobalRead(eligibility: ResourceEligibility, read: BookGlobalRead): void {
  bookGlobalReads.set(eligibility, read);
}

export function bookGlobalRead(eligibility: ResourceEligibility | undefined): BookGlobalRead | undefined {
  return eligibility && bookGlobalReads.get(eligibility);
}

/** Lend the sealed peer checks one current observation on their owned client. */
export async function withBookGlobalPeerRead<T>(
  client: AccessClient,
  time: AuthoritativeTime | undefined,
  check: () => Promise<T>,
): Promise<T> {
  if (bookPeerReads.get(client)?.active) throw new TypeError('Book Global peer read already owns this client');
  const cut = { client, time, active: true };
  bookPeerReads.set(client, cut);
  try {
    return await check();
  } finally {
    cut.active = false;
    bookPeerReads.delete(client);
  }
}

/** Access's deadline facade still executes on the exact originating client. */
export function bindBookGlobalPeerRead(client: AccessClient, bounded: AccessClient): void {
  const cut = bookPeerReads.get(client);
  if (cut?.active) bookPeerReads.set(bounded, cut);
}

export async function checkBookGlobalRead(
  reader: BookGlobalRead,
  client: AccessClient,
  deadline: string,
  time: AuthoritativeTime | undefined,
): Promise<BookGlobalVerdict> {
  const cut = bookPeerReads.get(client);
  if (!cut?.active || cut.time !== time || (cut.observation && cut.observation.reader !== reader))
    return reader.check(client, deadline);
  cut.observation ??= { reader, result: reader.observe(cut.client) };
  const { active, atMs } = await cut.observation.result;
  // Access creates database deadlines as integer epoch milliseconds. Flooring
  // the native sample preserves the strict timestamp comparison at that precision.
  return { active: cut.active && active, live: atMs < Date.parse(deadline) };
}

/** These two distinct capabilities may share only their preparatory native inputs. */
export function pairGlobalReadPreparation(
  actor: Actor,
  { pool, deadline }: AccessContext,
  presentation: ResourceEligibility,
  subjects: ResourceEligibility,
) {
  if (actor.kind !== 'anonymous') return;
  const page = { actor, pool, deadline };
  pages.set(presentation, page);
  pages.set(subjects, page);
}

/** Retain native preparatory inputs for the exact anonymous Global capability. */
export function retainGlobalReadPreparation(
  actor: Actor,
  { pool, deadline }: AccessContext,
  eligibility: ResourceEligibility,
  context: NonNullable<Inputs['context']> | null,
  clock: NonNullable<Inputs['clock']>,
  openingDeadline?: number,
) {
  if (actor.kind !== 'anonymous') return;
  const expires = Math.min(deadline, clock.observedAt + ACCESS_EVIDENCE_TTL_MS, openingDeadline ?? Infinity);
  pages.set(eligibility, {
    actor,
    pool,
    deadline,
    inputs: { context, clock, deadline: expires },
    ...(openingDeadline !== undefined && { fixed: true as const }),
  });
}

export function bindGlobalReadPreparation(
  owner: Access,
  actor: Actor,
  resource: Resource,
  original: AccessContext,
  bounded: AccessContext,
) {
  const page = resource.eligibility && pages.get(resource.eligibility);
  if (
    !page ||
    actor !== page.actor ||
    original.pool !== page.pool ||
    original.deadline !== page.deadline ||
    bounded.deadline !== page.deadline ||
    (page.owner && page.owner !== owner)
  )
    return;
  page.owner = owner;
  // A delayed Collection phase must fail on its original deadline. Reading
  // fresh Context inputs here could not renew the accompanying gate observation.
  if (!page.inputs || (!page.fixed && Date.now() >= page.inputs.deadline))
    page.inputs = { deadline: accessEvidenceDeadline(page.deadline) };
  // The factory creates a new bounded pool facade for each preparation.
  preparations.set(bounded.pool, page.inputs);
}

export function globalReadPreparation(pool: AccessContext['pool']) {
  return preparations.get(pool);
}
