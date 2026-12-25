import { expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readSubjectIndexUuid, subjectGenerations, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { scopeOrderedNameKey } from '../../src/search/scope-ordered.ts';
import { createReleasedDiscoveryFixture, discoveryKey } from '../support/released-discovery.ts';

type Indexed = {
  _id: string;
  _source: { type: string; security_revision: number };
  sort: [number, string | null, string];
};
type NativePage = {
  timed_out: boolean;
  _shards: { failed: number };
  hits: { total: { value: number; relation: string }; hits: Indexed[] };
};

test('native HTTP merges published Movie and TV ranks, resumes its signed cut, and guards a withdrawn hit', async () => {
  const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
  const f = await createReleasedDiscoveryFixture({ version: 1, search: 'native' });
  try {
    await f.setup.openFeatures(['search', 'search_advanced', 'personal_library']);
    await f.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    const types = ['schema:Movie', 'schema:TVSeries'];
    const popular = await f.createSubject(types[0]!, 'Zulu');
    const tiedMovie = await f.createSubject(types[0]!, 'Echo');
    const tiedTv = await f.createSubject(types[1]!, 'Echo');
    const zero = await f.createSubject(types[1]!, 'Aardvark');
    const subjects = [popular, tiedMovie, tiedTv, zero];
    const expected = [popular.id, ...[tiedMovie.id, tiedTv.id].sort(), zero.id];
    const collectionIds: string[] = [];
    for (const [number, listed] of [
      [1, [popular, tiedMovie, tiedTv]],
      [2, [popular]],
    ] as const) {
      const collection = await f.request(
        'alice',
        'POST',
        '/v1/collections',
        { title: `Movie/TV rank ${number}`, visibility: 'public' },
        discoveryKey(),
      );
      expect(collection.status, JSON.stringify(collection.body)).toBe(201);
      const id = (collection.body.collection as { id: string }).id;
      collectionIds.push(id);
      for (const subject of listed) {
        const member = await f.request(
          'alice',
          'POST',
          `/v1/collections/${id}/members`,
          { target: { family: 'subject', id: subject.id } },
          discoveryKey(),
        );
        expect(member.status, JSON.stringify(member.body)).toBe(201);
      }
    }

    const prefix = f.search!.indexPrefix;
    const publicationDeadline = Date.now() + 600_000;
    let generation = (await subjectGenerations(engine, prefix)).active;
    while (generation === null) {
      if (Date.now() >= publicationDeadline) throw new Error('No native serving Subject generation was published');
      await Bun.sleep(500);
      generation = (await subjectGenerations(engine, prefix)).active;
    }
    const target = subjectIndexName(prefix, generation);
    const incarnation = await readSubjectIndexUuid(engine, prefix, generation);
    // Independently observe the ordinary engine population, including the zero-count row.
    const deadline = Date.now() + 75_000;
    let rows: Indexed[];
    for (;;) {
      const native = await engine.request<NativePage>('POST', `/${target}/_search`, {
        size: 8,
        track_total_hits: true,
        query: { terms: { type: types } },
        sort: [{ public_collection_count: { order: 'desc', missing: 0 } }, { name_sort: 'asc' }, { id: 'asc' }],
        _source: ['type', 'security_revision'],
      });
      expect(native.body.timed_out).toBe(false);
      expect(native.body._shards.failed).toBe(0);
      rows = native.body.hits.hits;
      if (
        native.body.hits.total.relation === 'eq' &&
        native.body.hits.total.value === 4 &&
        rows.map((row) => row._id).join() === expected.join() &&
        rows.map((row) => row.sort[0]).join() === '2,1,1,0'
      )
        break;
      if (Date.now() >= deadline)
        throw new Error(`Native collection projection did not converge: ${JSON.stringify(rows)}`);
      await Bun.sleep(200);
    }
    async function waitForOrder(ids: readonly string[]) {
      const end = Date.now() + 75_000;
      for (;;) {
        const stored = await f.inspect<{
          subject: string;
          subject_type: string;
          count_key: number;
          name_key: Buffer;
          security_revision: string;
        }>(
          `SELECT k.subject::text,k.subject_type,k.count_key,k.name_key,k.security_revision::text
           FROM search.type_collection_rank_build b JOIN search.type_collection_rank_publication p
             USING (partition_no,physical_target,incarnation) JOIN search.type_collection_rank_key k
             USING (partition_no,physical_target,incarnation,subject_type)
           WHERE (b.partition_no,b.physical_target,b.incarnation)=(0,$1,$2)
             AND b.phase='ready' AND p.ready AND p.subject_type=ANY($3)
           ORDER BY k.count_key,k.name_key,k.subject`,
          [target, incarnation, types],
        );
        if (stored.rows.map(({ subject }) => subject).join() === ids.join()) return stored.rows;
        if (Date.now() >= end) throw new Error('The native Collection rank publication did not converge');
        await Bun.sleep(200);
      }
    }
    expect(await waitForOrder(expected)).toEqual(
      rows.map((row) => ({
        subject: row._id,
        subject_type: row._source.type,
        count_key: -row.sort[0] || 0,
        name_key: scopeOrderedNameKey(row.sort[1]),
        security_revision: String(row._source.security_revision),
      })),
    );

    const query = (cursor?: string) =>
      f.request('anonymous', 'POST', '/v1/subjects:search', {
        filter: { type: { in: types } },
        sort: 'collections',
        limit: 2,
        ...(cursor && { cursor }),
      });
    const page = (response: Awaited<ReturnType<typeof query>>) => {
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const ids = (response.body.subjects as { id: string }[]).map((hit) => hit.id);
      return { ids, next: response.body.next as string | null };
    };
    const first = page(await query());
    expect(first.ids).toEqual(expected.slice(0, 2));
    expect(first.next).toBeString();
    expect(page(await query(first.next!))).toEqual({ ids: expected.slice(2), next: null });
    const moved = await f.request(
      'alice',
      'POST',
      `/v1/collections/${collectionIds[1]}/members`,
      { target: { family: 'subject', id: tiedMovie.id } },
      discoveryKey(),
    );
    expect(moved.status, JSON.stringify(moved.body)).toBe(201);
    const changedOrder = [tiedMovie.id, popular.id, tiedTv.id, zero.id];
    await waitForOrder(changedOrder);
    const stale = await query(first.next!);
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body.code).toBe('search_restart_required');
    const latest = page(await query());
    expect(latest.ids).toEqual(changedOrder.slice(0, 2));
    await f.search!.indexing('paused');
    const hidden = subjects.find((subject) => subject.id === changedOrder[2])!;
    const revisions = async () =>
      (
        await f.inspect(
          `SELECT subject_type,revision::text FROM search.type_collection_rank_publication
       WHERE (partition_no,physical_target,incarnation)=(0,$1,$2) AND subject_type=ANY($3) ORDER BY subject_type`,
          [target, incarnation, types],
        )
      ).rows;
    const before = await revisions();
    const withdrawal = await f.request(
      'editor',
      'POST',
      `/v1/subjects/${hidden.id}:hide`,
      { reason: 'Withdraw ranked Movie/TV hit before continuation' },
      discoveryKey(),
    );
    expect(withdrawal.status, JSON.stringify(withdrawal.body)).toBe(200);
    expect((await f.read(hidden)).status).toBe(404);
    expect(await revisions()).toEqual(before);
    const guarded = await query(latest.next!);
    expect([409, 503], JSON.stringify(guarded.body)).toContain(guarded.status);
    expect(['search_restart_required', 'index_not_ready', 'semantic_not_ready']).toContain(String(guarded.body.code));
    expect(guarded.body).not.toHaveProperty('subjects');
    expect(guarded.body).not.toHaveProperty('next');
  } finally {
    await f.close();
  }
}, 750_000);
