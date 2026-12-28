import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import readPrivateLinks from './private-links.sql';

const NIL = '00000000-0000-0000-0000-000000000000';
export type StatementReader = { account: string; moderator: (client: CommandTransaction) => Promise<boolean> };
const PUBLIC_READER = Symbol('public statement reader');
type ReaderScope = StatementReader & { refreshAuthorization?: () => Promise<void> };
const readers = new AsyncLocalStorage<ReaderScope | typeof PUBLIC_READER>();

/** A newly entered reader evaluates its own proof on the first source snapshot.
 * An inherited managed reader may already have evaluated a different snapshot. */
export function withSubjectStatementReader<T>(
  readAs: (<V>(read: () => Promise<V>) => Promise<V>) | undefined,
  read: (needsAudienceRefresh: boolean) => Promise<T>,
): Promise<T> {
  const previous = readers.getStore();
  const run = () =>
    read(
      !!previous && previous !== PUBLIC_READER && !!previous.refreshAuthorization && readers.getStore() === previous,
    );
  return readAs ? readAs(run) : run();
}

/** Prepare audience evidence outside the source checkout after every freshness wait. */
export async function refreshStatementReaderAuthorization(): Promise<void> {
  const reader = readers.getStore();
  if (reader && reader !== PUBLIC_READER) await reader.refreshAuthorization?.();
}
/** Restrict disclosure throughout nested hydration without changing caller authority. */
export function withPublicStatementReader<T>(fn: () => T): T {
  return readers.run(PUBLIC_READER, fn);
}
export function inPublicStatementScope(): boolean {
  return readers.getStore() === PUBLIC_READER;
}
/** Request-scoped audience; relays, exports and background work always use the public view. */
export function withStatementReader<T>(reader: StatementReader, read: () => T): T {
  if (readers.getStore() === PUBLIC_READER) return read();
  return readers.run(reader, read);
}
export async function readStatementAs<T>(
  pool: Pool,
  access: Access,
  actor: Actor,
  deadline: number,
  read: (refreshAuthorization: () => Promise<void>) => Promise<T>,
): Promise<T> {
  if (readers.getStore() === PUBLIC_READER || actor.kind !== 'account') return read(async () => {});
  const prepareCheck = () =>
    accessCheck(access, actor, 'moderation:hide', { route: 0, id: GLOBAL_CONTEXT }, { pool, deadline });
  let check = await prepareCheck();
  let permission: Promise<boolean> | undefined;
  const refreshAuthorization = async () => {
    check = await prepareCheck();
    permission = undefined;
  };
  const reader: ReaderScope = {
    account: actor.accountId,
    moderator: (client) => (permission ??= check(client as PoolClient)),
    refreshAuthorization,
  };
  return withStatementReader(reader, () => read(refreshAuthorization));
}
export async function statementAudience(client: CommandTransaction) {
  const reader = readers.getStore();
  if (!reader || reader === PUBLIC_READER) return { viewer_account: NIL, viewer_moderator: false };
  return { viewer_account: reader.account, viewer_moderator: await reader.moderator(client) };
}

type PrivateLink = {
  subject_id: string;
  candidate_id: string;
  target_id: string;
  property: string;
  order_key: string;
} & (
  | { suppressed: false; slot_id: string; source_type: string; target_type: string }
  | { suppressed: true; slot_id: null; source_type: null; target_type: null }
);
export function readsPrivateStatements(): boolean {
  const reader = readers.getStore();
  return reader !== undefined && reader !== PUBLIC_READER;
}

export async function privateLinks(
  client: PoolClient,
  input: {
    subject: string;
    inbound?: boolean;
    property?: string | null;
    crossProperty?: boolean;
    descending?: boolean;
    after?: readonly unknown[] | undefined;
    limit: number;
  },
): Promise<{ entries: PrivateLink[] }> {
  const reader = readers.getStore();
  if (!reader || reader === PUBLIC_READER) return { entries: [] };
  const row = await readPrivateLinks.run(client, {
    subject_id: input.subject,
    inbound: input.inbound ?? false,
    property: input.property ?? '',
    cross_property: input.crossProperty ?? false,
    descending: input.descending ?? false,
    account_id: reader.account,
    moderator: await reader.moderator(client),
    after_order: String(input.after?.[0] ?? ''),
    after_subject: String(input.after?.[1] ?? NIL),
    after_statement: String(input.after?.[2] ?? NIL),
    page_limit: input.limit,
  });
  return { entries: (row?.entries ?? []) as PrivateLink[] };
}
