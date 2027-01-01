import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { Locale } from '../paraglide/runtime.js';
import { hostedId, hostedOutlineWindowPage } from '../studio/hosted-contract';
import { createHostedBookNative } from '../studio/hosted-native';
import type { StudioFailure } from '../studio/contract';
import { inPeriod, periods, type Filing, type Publication } from './activity';
import type { Result, Scope } from './contract';
import { realmId } from './realm-id';

const unavailable = { kind: 'unavailable' } as const;
const denied = { kind: 'denied' } as const;
const failure = (error: StudioFailure) =>
  error.kind === 'denied' ? denied : error.kind === 'stale' ? { kind: 'stale' as const } : unavailable;
const refused = (status: number) => [401, 403, 404].includes(status);

const timestamp = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.check((at) => Number.isFinite(Date.parse(at))),
);
const reports = v.object({
  reports: v.pipe(
    v.array(
      v.object({
        id: hostedId,
        target: v.object({ kind: v.picklist(['board', 'thread', 'post']) }),
        createdAt: timestamp,
        outcome: v.nullable(v.picklist(['actioned', 'dismissed', 'withdrawn'])),
        resolvedAt: v.nullable(timestamp),
      }),
    ),
    v.maxLength(20),
  ),
  next: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

/** A report page may contain reporter IDs and evidence. Neither leaves this projection. */
function projectReports(data: unknown, order: 'newest' | 'oldest') {
  const parsed = v.safeParse(reports, data);
  if (!parsed.success) return null;
  const rows: Filing[] = [];
  const seen = new Set<string>();
  let last = order === 'newest' ? Infinity : -Infinity;
  for (const { id, target, createdAt, outcome, resolvedAt } of parsed.output.reports) {
    const at = Date.parse(createdAt);
    if (
      seen.has(id) ||
      (order === 'newest' ? at > last : at < last || outcome !== null) ||
      (outcome === null) !== (resolvedAt === null) ||
      (resolvedAt !== null && Date.parse(resolvedAt) < at)
    )
      return null;
    last = at;
    seen.add(id);
    rows.push({ id, target: target.kind, createdAt, outcome, resolvedAt });
  }
  return { rows, more: parsed.output.next !== null };
}

async function readRealm(client: KernelClient, id: string, signal: AbortSignal, observedAt: string): Promise<Result> {
  if (!v.is(realmId, id)) return denied;
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  const identity = await client.realms({ realmId: id }).get({ fetch });
  signal.throwIfAborted();
  if (refused(identity.status)) return denied;
  const realm = identity.data?.realm;
  if (
    identity.status !== 200 ||
    identity.error ||
    realm?.realmId !== id ||
    realm.state !== 'active' ||
    typeof realm.title !== 'string' ||
    !realm.title.trim() ||
    realm.title.length > 4096
  )
    return unavailable;

  // The same discussion place and native target checks apply to both independent observations.
  const api = client['publication-places']({ placeId: id }).reports;
  const query = { kind: 'discussion', targetKind: 'all', limit: 20 } as const;
  const [latest, pending] = await Promise.all([
    api.get({ query: { ...query, status: 'all', order: 'newest' }, fetch }),
    api.get({ query: { ...query, status: 'pending', order: 'oldest' }, fetch }),
  ]);
  signal.throwIfAborted();
  if (refused(latest.status) || refused(pending.status)) return denied;
  if (latest.status !== 200 || latest.error || pending.status !== 200 || pending.error) return unavailable;
  const newest = projectReports(latest.data, 'newest');
  const open = projectReports(pending.data, 'oldest');
  if (!newest || !open) return unavailable;
  const first = open.rows[0];
  const { previous, current } = periods(observedAt, '28');
  const span = { from: previous.from, until: current.until };
  return {
    kind: 'realm',
    id,
    title: realm.title,
    observedAt,
    filings: newest.rows.filter(
      (row) => inPeriod(row.createdAt, span) || (row.resolvedAt && inPeriod(row.resolvedAt, span)),
    ),
    more: newest.more,
    pending: {
      count: open.rows.length,
      more: open.more,
      oldest: first ? { id: first.id, createdAt: first.createdAt } : null,
    },
  };
}

async function readAuthor(
  client: KernelClient,
  scope: Exclude<Scope, { kind: 'realm' }>,
  subject: string,
  locale: Locale,
  signal: AbortSignal,
  observedAt: string,
): Promise<Result> {
  const native = createHostedBookNative(client, locale);
  if (scope.kind === 'inventory') {
    if (scope.page && scope.page.expected.viewer.accountId !== subject) return denied;
    const page = await native.listOwn(subject, scope.page?.cursor ?? null, signal, scope.page?.expected);
    if (!page.ok) return failure(page.error);
    const { items, viewer, scope: coverage, nextCursor } = page.value;
    if (nextCursor && nextCursor === scope.page?.cursor) return unavailable;
    return {
      kind: 'inventory',
      books: items.map(({ catalogueId, title, createdAt }) => ({ id: catalogueId, title: title ?? null, createdAt })),
      binding: { viewer, scope: coverage },
      next: nextCursor,
    };
  }

  const { id } = scope;
  const owner = await native.readOwn(subject, id, signal);
  signal.throwIfAborted();
  if (!owner.ok) return owner.error.kind === 'stale' ? unavailable : failure(owner.error);
  const { title = null, createdAt } = owner.value.item;
  if (scope.kind === 'version') {
    const revision = await native.readMetadata(
      { catalogueId: id, kind: 'publication', revisionId: scope.revisionId },
      signal,
    );
    signal.throwIfAborted();
    if (!revision.ok) return revision.error.kind === 'stale' ? unavailable : failure(revision.error);
    const outline = await native.readOutlineWindow({ revision: revision.value, cursor: scope.cursor }, signal);
    if (!outline.ok) return failure(outline.error);
    const { items, nextCursor } = outline.value;
    if (nextCursor && nextCursor === scope.cursor) return unavailable;
    return {
      kind: 'version',
      id,
      title,
      createdAt,
      revisionId: scope.revisionId,
      withdrawn: scope.cursor === null && !items.length && nextCursor === null,
      items: items.map((row) => ({ kind: row.kind, title: row.availability === 'available' ? row.title : null })),
      next: nextCursor,
    };
  }

  const history = await native.listHistory(id, null, signal);
  signal.throwIfAborted();
  if (!history.ok) return failure(history.error);
  const { current, previous } = periods(observedAt, '28');
  const span = { from: previous.from, until: current.until };
  const changes: Publication[] = [];
  for (const entry of history.value.items) {
    if (entry.kind !== 'publication' || !inPeriod(entry.createdAt, span)) continue;
    let change: Publication['change'] = 'unclassified';
    // Publication metadata alone includes withdrawals. Probe only the newest four, one slot each.
    if (changes.length < 4) {
      const probe = await client.hostedCatalogues({ id }).outline.get({
        query: { kind: 'publication', revisionId: entry.revisionId, limit: '1' },
        fetch: { cache: 'no-store', redirect: 'manual', signal },
      });
      signal.throwIfAborted();
      if (refused(probe.status)) return denied;
      if (probe.status !== 200 || probe.error) return unavailable;
      const page = v.safeParse(hostedOutlineWindowPage, probe.data);
      if (
        !page.success ||
        page.output.catalogueId !== id ||
        page.output.kind !== 'publication' ||
        page.output.revisionId !== entry.revisionId ||
        page.output.sourceRevisionId !== entry.sourceRevisionId ||
        page.output.items.length > 1
      )
        return unavailable;
      if (page.output.items.length) change = 'release';
      else if (page.output.nextCursor === null) change = 'withdrawal';
    }
    changes.push({ id: entry.revisionId, createdAt: entry.createdAt, change });
  }
  return { kind: 'book', id, title, createdAt, observedAt, changes, more: history.value.nextCursor !== null };
}

/** The caller supplies a single authenticated client and its session's subject. */
export async function readInsights(
  client: KernelClient,
  scope: Scope,
  subject: string,
  locale: Locale,
  signal: AbortSignal,
  now = new Date(),
): Promise<Result> {
  signal.throwIfAborted();
  const observedAt = now.toISOString();
  try {
    const page =
      scope.kind === 'realm'
        ? await readRealm(client, scope.id, signal, observedAt)
        : await readAuthor(client, scope, subject, locale, signal, observedAt);
    signal.throwIfAborted();
    return page;
  } catch {
    signal.throwIfAborted();
    return unavailable;
  }
}
