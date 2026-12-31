import { createHash } from 'node:crypto';
import { DRIVE_PAGE_SIZE, type DriveRequest, type DriveResponse } from '@rezics/operations/drive';
import type { CommandTransaction } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { query, read, videoCoverage } from '../video/database.ts';
import { continuation, destination } from '../video/locator.ts';
import { invalid, route, stale, type VideoDependencies } from '../video/model.ts';
import { chargeHome } from './charges.ts';
import commit from './charge-commit.sql';
import lock from './charge-lock.sql';
import through from './charge-through.sql';
import window from './charge-window.sql';

type Review = DriveRequest['chargeReview'];
type Page = DriveResponse['chargeReview'];
type Item = Page['items'][number];
type Anchor = Pick<Review, 'mode' | 'batchId'>;
type Exact = Pick<DriveRequest['reprice'], 'resourceId' | 'accountId' | 'category'>;
type Boundary = { generation: string; after: string; through: string };
type Quote = Anchor & { basis: string };
type Row = {
  owner_id: string;
  resource_id: string;
  route: number;
  serial_id: string;
  epoch: string;
  pending: boolean;
  live: boolean;
  effective: string;
  revision: string;
  undo_batch: string | null;
  charged: string;
  distribution: string;
  archive: string;
  target: string;
  proposed_charged: string;
  proposed_distribution: string;
  proposed_archive: string;
};

function digest(parts: readonly unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function quoteScope({ accountId, resourceId, category }: Exact) {
  return 'drive/reprice/' + digest([category, accountId, resourceId]);
}

function home(target: Exact) {
  return route(chargeHome(target, target.accountId));
}

async function candidates(db: CommandTransaction, filter: Review, boundary?: Boundary) {
  const { accountId, resourceId, category } = filter;
  if (accountId) route(accountId);
  if (resourceId && !accountId) invalid();
  return (
    await query<Row>(db)(window, {
      category,
      account: accountId ?? null,
      resource: resourceId ?? null,
      route: resourceId && accountId ? home({ category, accountId, resourceId }) : null,
      undo: filter.mode === 'undo' ? filter.batchId : null,
      after: boundary?.after ?? '0',
      through: boundary?.through ?? '0',
    })
  ).rows;
}

function describe(
  r: Row,
  actor: AccountActor,
  generation: string,
  { category, batchId, mode }: Review,
): Omit<Item, 'quote'> {
  const target = { accountId: r.owner_id, resourceId: r.resource_id, category };
  if (home(target) !== r.route) throw new Error('Misdirected storage resource');
  // The same observation can be refreshed after a quote expires. A transfer out
  // and back, a deleted and recreated row, or a policy edit changes the basis.
  const basis = digest([actor.accountId, actor.requestedBy, actor.clientId, generation, category, batchId, mode, r]);
  const current = {
    revision: r.revision,
    chargedBytes: r.charged,
    distributionBytes: r.distribution,
    archiveBytes: r.archive,
  };
  const status = r.pending
    ? 'pending'
    : !r.live
      ? 'withdrawn'
      : mode === 'apply' && r.undo_batch === batchId
        ? 'already_applied'
        : r.target === r.revision
          ? 'unchanged'
          : 'change';
  const proposed =
    status === 'change'
      ? {
          revision: r.target,
          chargedBytes: r.proposed_charged,
          distributionBytes: r.proposed_distribution,
          archiveBytes: r.proposed_archive,
        }
      : current;
  return { ...target, basis, status, current, proposed };
}

export async function reviewCharges(
  deps: VideoDependencies,
  actor: AccountActor,
  input: Review,
  deadline: number,
): Promise<Page> {
  const { category, accountId, resourceId, mode, batchId } = input;
  const scope = 'drive/chargeReview/' + digest([category, accountId, resourceId, mode, batchId]);
  const saved = input.cursor ? destination<Boundary>(deps, actor, scope, input.cursor) : null;
  return read(deps.pool, deadline, async (db) => {
    const generation = await videoCoverage(db);
    if (saved && saved.generation !== generation) throw new ProblemError('stale_cursor');
    const boundary = saved ?? {
      generation,
      after: '0',
      through: resourceId ? '0' : (await query<{ through_id: string }>(db)(through, { category })).rows[0]!.through_id,
    };
    const rows = await candidates(db, input, boundary);
    const items = rows.slice(0, DRIVE_PAGE_SIZE).map((r) => {
      const item = describe(r, actor, generation, input);
      const quote =
        item.status === 'change'
          ? continuation(deps, actor, quoteScope(item), { mode, batchId, basis: item.basis })
          : null;
      return { ...item, quote };
    });
    const next =
      rows.length > DRIVE_PAGE_SIZE
        ? continuation(deps, actor, scope, { ...boundary, after: rows[DRIVE_PAGE_SIZE - 1]!.serial_id })
        : null;
    return { items, next };
  });
}

/** changeDrive has authorized the native command and locked both account fences.
 * Re-read using the very same quote operation after the rule and resource locks.
 * A prior idempotent success acknowledges that operation, never a current price. */
export async function repriceResource(
  db: CommandTransaction,
  deps: VideoDependencies,
  actor: AccountActor,
  input: DriveRequest['reprice'],
  generation: string,
): Promise<void> {
  let reviewed: Quote;
  try {
    reviewed = destination<Quote>(deps, actor, quoteScope(input), input.quote);
  } catch (error) {
    if (error instanceof ProblemError && error.code === 'invalid_cursor') stale();
    throw error;
  }
  if (input.basis !== reviewed.basis) stale();
  const { accountId, resourceId, category } = input;
  const key = { route: home(input), category, resource: resourceId };
  if (!(await query(db)(lock, { ...key, account: accountId })).rowCount) stale();
  const filter = { ...reviewed, category, accountId, resourceId };
  const row = (await candidates(db, filter))[0];
  if (!row) stale();
  const item = describe(row, actor, generation, filter);
  if (item.basis !== reviewed.basis || item.status !== 'change') stale();
  await query(db)(commit, {
    ...key,
    revision: item.proposed.revision,
    batch: reviewed.mode === 'apply' ? reviewed.batchId : null,
  });
}
