import { isDeepStrictEqual } from 'node:util';
import { systemClock } from '../clock.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { admitGroup, readAccountDiscoverySummaries, readPublicViews } from './access-port.ts';
import type { LibraryPresentationDependencies } from './adapters/presentation.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { withHostedReadingOwnerHome } from './hosted-reading.ts';
import change from './reading-match-change.sql';
import choice from './reading-match-choice.sql';
import mine from './reading-match-mine.sql';
import start from './reading-match-start.sql';
import candidates from './reading-match-window.sql';

type Context = LibraryPresentationDependencies & { actor: AccountActor; deadline: number };
type Edit = { subjectId: string; seeking: boolean; expectedRevision: string };
const first = '00000000-0000-0000-0000-000000000000';
const listing = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const size = 20;
const book = 'schema:Book';

async function requireBook(context: Context, subjectId: string) {
  if (routeOf(subjectId) === null) throw new ProblemError('invalid_request');
  if (!context.actor.scopes.includes('collection:read')) throw new ProblemError('forbidden');
  await admitGroup({
    ...context,
    access: () => context.access,
    clock: context.clock ?? systemClock,
    group: 'collections',
    clientAction: 'collection:read',
  });
  // A private catalogue grant must never turn an interest in a concealed work into a public association.
  const visible = await readSubjectSummaryObservation(context, [subjectId]);
  const shared = await readSubjectSummaryObservation({ ...context, actor: { kind: 'anonymous' } }, [subjectId]);
  for (const observation of [visible, shared]) {
    const summary = observation.summaries.get(subjectId);
    if (summary?.id !== subjectId || summary.type !== book) throw new ProblemError('not_found');
  }
  return async () => {
    if (!(await visible.current()) || !(await shared.current())) throw new ProblemError('stale_cursor');
  };
}

function windowFor(context: Context, cursor?: string, subjectId?: string, revision?: string) {
  const { actor, tokens } = context;
  if (!actor.scopes.includes('library_entry:list')) throw new ProblemError('forbidden');
  const binding = {
    operation: subjectId ? 'reading_match.list' : 'reading_match.mine',
    parameters: {
      subjectId: subjectId ?? null,
      revision: revision ?? null,
      viewer: actor.accountId,
      authnEpoch: actor.authnEpoch,
      client: actor.clientId,
      principal: actor.requestedBy,
    },
  };
  const page = cursor === undefined ? undefined : decodeCursor(tokens, binding, cursor);
  if (page && !page.ok) throw new ProblemError(page.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
  const after = page ? page.after[0] : first;
  if (
    typeof after !== 'string' ||
    (page && (page.after.length !== 1 || (subjectId ? !listing.test(after) : routeOf(after) === null)))
  )
    throw new ProblemError('invalid_cursor');
  return {
    after,
    next(epoch: number, last?: string) {
      if (page && page.epoch !== epoch) throw new ProblemError('stale_cursor');
      return last ? encodeCursor(tokens, binding, { epoch, after: [last] }) : null;
    },
  };
}

async function profiles(context: Context, ids: string[]) {
  const accounts = await readAccountDiscoverySummaries(context, ids);
  return new Map(
    ids.flatMap((accountId) => {
      const account = accounts.get(accountId);
      return account?.handle && account.accountKind === 'actor' && !account.automated
        ? [[accountId, { accountId, handle: account.handle, displayName: account.displayName }] as const]
        : [];
    }),
  );
}

export async function readReadingMatches(context: Context, subjectId: string, cursor?: string) {
  const { actor, deadline } = context;
  const viewer = actor.accountId;
  const checkBook = await requireBook(context, subjectId);
  const read = async () => {
    const { epoch, revision, seeking } = await withHostedReadingOwnerHome(
      context,
      actor,
      deadline,
      async (client, home) => {
        const own = await nativeSourceQuery(client, choice, {
          route: home.route,
          account_id: viewer,
          subject_id: subjectId,
        });
        return { epoch: home.epoch, revision: own?.revision ?? '0', seeking: own?.seeking ?? false };
      },
    );
    // Do not hold the reader's account lock while examining other accounts.
    const page = windowFor(context, cursor, subjectId, revision);
    return withCollectionReadSnapshot(context.pool, deadline, async (client) => {
      const rows = seeking ? await candidates.run(client, { subject_id: subjectId, after: page.after, viewer }) : [];
      const ids = [viewer, ...rows.slice(0, size).map((row) => row.accountId)];
      const views = await readPublicViews(client, ids);
      return { epoch, revision, seeking, rows, ids: ids.filter((id) => views.get(id)?.collections) };
    });
  };
  const observed = await read();
  const { epoch, revision, seeking, rows, ids } = observed;
  const people = await profiles(context, ids.includes(viewer) ? ids : []);
  const eligible = people.has(viewer);
  const records = eligible ? [...people.values()].filter((person) => person.accountId !== viewer) : [];
  await checkBook();
  if (!isDeepStrictEqual(observed, await read())) throw new ProblemError('stale_cursor');
  // A cursor is signed but readable. A hidden profile at the page boundary must never expose an account ID.
  const last = eligible && rows.length > size ? rows[size - 1]!.listingId : undefined;
  const next = windowFor(context, cursor, subjectId, revision).next(epoch, last);
  return { subjectId, seeking, revision, eligible, records, next };
}

/** Always permit a private return to an existing choice, even after the title or profile disappears. */
export async function readReadingMatchChoices(context: Context, languages: readonly string[], cursor?: string) {
  const { actor, deadline } = context;
  const page = windowFor(context, cursor);
  const read = () =>
    withHostedReadingOwnerHome(context, actor, deadline, async (client, { route, epoch }) => ({
      epoch,
      rows: await nativeSourceQuery(client, mine, { route, account_id: actor.accountId, after: page.after }),
    }));
  const observed = await read();
  const { epoch, rows } = observed;
  const next = page.next(epoch, rows.length > size ? rows[size - 1]!.subjectId : undefined);
  const selected = rows.slice(0, size);
  if (!selected.length) return { choices: [], next };
  const visible = await readSubjectSummaryObservation(
    context,
    selected.map((row) => row.subjectId),
    { languages },
  );
  const choices = selected.map(({ subjectId, revision }) => {
    const subject = visible.summaries.get(subjectId);
    const title = subject?.id === subjectId && subject.type === book ? (subject.label?.value ?? null) : null;
    return { subjectId, revision, title };
  });
  if (!(await visible.current()) || !isDeepStrictEqual(observed, await read())) throw new ProblemError('stale_cursor');
  return { choices, next };
}

export async function putReadingMatch(context: Context, input: Edit, requestKey: string) {
  const { actor, deadline } = context;
  const { subjectId, seeking, expectedRevision } = input;
  if (routeOf(subjectId) === null || BigInt(expectedRevision) > 9223372036854775807n)
    throw new ProblemError('invalid_request');
  const keys = { route: routeOf(actor.accountId)!, account_id: actor.accountId, subject_id: subjectId };
  return createLibraryCommandRunner(context).ownAccountPrepared(
    actor,
    {
      action: 'library_entry:update',
      kind: 'reading_match.put',
      deadline,
      input,
      requestKey,
      async prepare() {
        if (!seeking) return;
        const checkBook = await requireBook(context, subjectId);
        if (!(await profiles(context, [actor.accountId])).has(actor.accountId)) throw new ProblemError('forbidden');
        await checkBook();
      },
    },
    async (tx) => {
      if (seeking && !(await readPublicViews(tx, [actor.accountId])).get(actor.accountId)?.collections)
        throw new ProblemError('forbidden');
      const saved =
        expectedRevision === '0' && seeking
          ? await nativeSourceQuery(tx, start, keys)
          : await nativeSourceQuery(tx, change, { ...keys, seeking, expected: expectedRevision });
      if (!saved) throw new ProblemError('conflict');
      return {
        value: { subjectId, seeking, revision: saved.revision },
        events: [{ type: 'com.rezics.library.reading-match.changed.v1', subject: actor.accountId, data: {} }],
      };
    },
  );
}
