import { expect, test } from 'bun:test';
import { SESSION_HEADER } from '@rezics/operations/protocol';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { discoveryChanged } from '../../src/content/manuscript-discovery-events.ts';
import { createManuscriptDiscoveryEffect } from '../../src/content/manuscript-discovery-index.ts';
import { BATCH_ENVELOPES, readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { decodeSession } from '../../src/tokens/session.ts';
import { guest, manuscript, withManuscriptJourney, type ManuscriptJourney } from './support/manuscript-journey.ts';
import { nativeOperator } from './support/native-system.ts';

async function decision(f: ManuscriptJourney, catalogueId: string) {
  const pool = f.system.database.pool;
  const partition = partitionOf(routeOf(catalogueId)!);
  const { rows } = await pool.query<{ epoch: number; position: string }>(
    `SELECT epoch,position::text FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3
     ORDER BY epoch DESC, core.outbox.position DESC LIMIT 1`,
    [partition, discoveryChanged, catalogueId],
  );
  const { epoch, position } = rows[0]!;
  const batch = await readCommittedProjectionEnvelope(
    pool,
    { partition, epoch, position: BigInt(position) },
    BATCH_ENVELOPES,
  );
  const event = batch?.events.find((event) => event.type === discoveryChanged && event.subject === catalogueId);
  if (!event) throw new Error('Missing committed discovery decision');
  expect(event.data).toEqual({ catalogueId, decisionId: expect.any(String) });
  return event;
}

test('Only the chosen public opening is discoverable, including during projection lag and reordered retirement', async () => {
  await withManuscriptJourney(async (f) => {
    const title = 'Café at the crossing';
    const original = manuscript('Read the introduction.', title);
    const book = await f.createBook(original);
    const { catalogueId, privatePath } = book;
    const settings = privatePath + '/discovery';
    const lookup = (q: string) => '/v1/hostedCatalogues/openings?title=' + encodeURIComponent(q);
    const visible = async (q = title) => (await f.get(lookup(q), guest)).items;
    const project = createManuscriptDiscoveryEffect(f.system.database.pool);
    const owner = async () => {
      const { value, headers } = await f.request('GET', settings);
      expect(headers.get('cache-control')).toBe('private, no-store');
      return { data: value, ifMatch: headers.get('etag')! };
    };
    await f.get(settings, { status: 404 });
    const { revisionId } = await book.visibility(book.opening, 'published');
    const initial = await owner();
    expect(initial.data).toEqual({ catalogueId, revisionId, title, enabled: false, independent: true });
    expect(await visible()).toEqual([]);
    const change = (enabled: boolean, ifMatch: string, status = 200, key = crypto.randomUUID()) =>
      f.request('PUT', settings, { revisionId, enabled }, { ifMatch, status, key });
    await change(false, initial.ifMatch);
    await change(true, initial.ifMatch, 412);
    const reviewed = await owner();
    const retry = crypto.randomUUID();
    await change(true, reviewed.ifMatch, 200, retry);
    const first = await decision(f, catalogueId);
    const selected = await owner();
    await change(false, selected.ifMatch);
    const retired = await decision(f, catalogueId);
    await project.run(retired);
    await project.run(first);
    await change(true, reviewed.ifMatch, 200, retry);
    await change(true, reviewed.ifMatch, 412);
    expect(await visible()).toEqual([]);
    expect((await owner()).data.enabled).toBe(false);

    // The author can save an unrelated private rename and reference without affecting the consent.
    const { subject } = await f.post<{ subject: { id: string } }>(
      '/v1/subjects',
      { type: 'schema:Book', labels: { en: title } },
      { status: 201 },
    );
    const draft = manuscript('A different introduction.', 'Private rename', [subject.id]);
    const { value: pending } = await f.request<HostedDocumentTarget>('PUT', book.documentPath(catalogueId), draft, {
      ifMatch: JSON.stringify(revisionId),
    });
    const current = await owner();
    expect(current.data).toEqual(initial.data);
    await change(true, current.ifMatch);
    const active = await decision(f, catalogueId);
    await project.run(active);
    await project.run(active);
    const match = await f.request('GET', lookup('  Cafe\u0301 at the crossing '), undefined, guest);
    expect(match.value).toEqual({ items: [{ catalogueId, revisionId, title }], nextCursor: null });
    const session = decodeSession(f.system.tokenKeys, 'anonymous', match.headers.get(SESSION_HEADER)!);
    expect(session?.map((component) => component.partition)).toContain(partitionOf(routeOf(catalogueId)!));
    expect(await visible(draft.title)).toEqual([]);
    expect(await visible(title.toLowerCase())).toEqual([]);

    const { value: published } = await f.request<HostedDocumentTarget>(
      'PUT',
      privatePath + '/visibility',
      { visibility: 'published' },
      { ifMatch: JSON.stringify(pending.revisionId) },
    );
    expect(await visible()).toEqual([]);
    const linked = await owner();
    expect(linked.data).toMatchObject({ independent: false, enabled: false, title: draft.title });
    await f.request(
      'PUT',
      settings,
      { revisionId: published.revisionId, enabled: true },
      { ifMatch: linked.ifMatch, status: 412 },
    );
    await project.run(await decision(f, catalogueId));
    await project.run(active);
    const { decisionId } = active.data as { decisionId: string };
    const { rows } = await f.system.database.pool.query(
      'SELECT catalogue_id,title_key FROM content.manuscript_discovery_candidate WHERE route=$1 AND decision_id=$2',
      [routeOf(decisionId), decisionId],
    );
    expect(rows).toEqual([{ catalogue_id: null, title_key: null }]);
  });
}, 240_000);

test('Opted-in namesakes remain separate and a stale locator never opens a withdrawn, held or erased Book', async () => {
  await withManuscriptJourney(async (f) => {
    const title = 'Unmapped';
    const project = createManuscriptDiscoveryEffect(f.system.database.pool);
    async function listed(text: string) {
      const book = await f.createBook(manuscript(text, title));
      const opening = await book.visibility(book.opening, 'published');
      const settings = book.privatePath + '/discovery';
      const { headers } = await f.request('GET', settings);
      const choice = { revisionId: opening.revisionId, enabled: true };
      const ifMatch = headers.get('etag')!;
      await f.request('PUT', settings, choice, { ifMatch, as: f.system.actors.other, status: 404 });
      await f.request('PUT', settings, choice, { ifMatch });
      const event = await decision(f, book.catalogueId);
      await project.run(event);
      return { book, opening, event };
    }
    const a = await listed('East');
    const b = await listed('West');
    const c = await listed('South');
    const ids = async () =>
      (await f.get<{ items: { catalogueId: string }[] }>('/v1/hostedCatalogues/openings?title=Unmapped', guest)).items
        .map((item) => item.catalogueId)
        .sort();
    expect(await ids()).toEqual([a.book.catalogueId, b.book.catalogueId, c.book.catalogueId].sort());
    await a.book.visibility(a.opening, 'draft');
    await f.post(
      '/v1/manuscript-documents/' + b.book.catalogueId + ':takeDown',
      { reason: 'Confirmed violation of publication rules' },
      { as: nativeOperator(f.system) },
    );
    expect(await ids()).toEqual([c.book.catalogueId]);
    await f.post(
      c.book.documentPath(c.book.catalogueId) + ':trash',
      {},
      { ifMatch: JSON.stringify(c.opening.revisionId) },
    );
    expect(await ids()).toEqual([]);
    await project.run(await decision(f, c.book.catalogueId));
    await project.run(c.event);
    expect(await ids()).toEqual([]);
  });
}, 240_000);
