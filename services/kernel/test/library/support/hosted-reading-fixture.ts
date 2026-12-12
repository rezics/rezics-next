import { expect } from 'bun:test';
import { withQueryAccounting } from '../../../src/database/pool.ts';
import readChain from '../../../src/content/read-chain.sql';
import readRevisionBatch from '../../../src/content/read-revision-batch.sql';
import { anchorRoute, routeOf } from '../../../src/route/route.ts';
import { hostedChaptersFixture } from '../../content/support/hosted-chapters-fixture.ts';
import type { PublicationPost } from '../../content/support/post-publication-fixture.ts';
import { nativeOperator } from '../../content/support/native-system.ts';

export async function hostedReadingFixture() {
  const f = await hostedChaptersFixture();
  try {
    const { system } = f.native;
    const response = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(response.status, await response.text()).toBe(200);
  } catch (error) {
    await f.close();
    throw error;
  }

  async function subjectOnRoute(route: number): Promise<string> {
    let key = crypto.randomUUID();
    while (
      anchorRoute(f.native.system.routeKey, `${f.native.author.actor.accountId}\nsubject.create\n${key}`) !== route
    )
      key = crypto.randomUUID();
    const created = await f.native.call(
      'POST',
      '/v1/subjects',
      { type: 'skos:ConceptScheme', labels: { en: `Hosted reading ${crypto.randomUUID()}` } },
      { key },
    );
    expect(created.status, JSON.stringify(created.value)).toBe(201);
    const subjectId = created.value.subject.id as string;
    expect(routeOf(subjectId)).toBe(route);
    return subjectId;
  }

  async function publishOpening(draft: PublicationPost, subjectIds: string[]): Promise<PublicationPost> {
    const bound = await f.native.revise(draft, { subjectIds, visibility: 'draft' });
    expect(bound.status, JSON.stringify(bound.value)).toBe(200);
    const published = await f.native.revise(bound.value.post, { visibility: 'published' });
    expect(published.status, JSON.stringify(published.value)).toBe(200);
    expect(published.value.post).toMatchObject({ id: draft.id, visibility: 'published', subjectIds });
    return published.value.post;
  }

  async function invalidateReader(authnEpoch: number) {
    const { accountId } = f.native.system.actors.other.actor;
    const changed = await f.native.pool.query(
      `UPDATE access.account SET minimum_authn_epoch=$3::bigint + 1
       WHERE route=$1 AND account_id=$2 AND minimum_authn_epoch <= $3::bigint`,
      [routeOf(accountId), accountId, authnEpoch],
    );
    expect(changed.rowCount).toBe(1);
  }

  return { ...f, subjectOnRoute, publishOpening, invalidateReader };
}

export type ChapterBodyReads = {
  count(): number;
  reset(): void;
};

/** Observe real parameterized reads without wrapping the shared pg checkout or callback paths. */
export function withChapterBodyReads(run: (reads: ChapterBodyReads) => Promise<void>) {
  let reads = 0;
  return withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, values, dispatch) {
        for (const statement of [readChain, readRevisionBatch]) {
          if (sql === statement.sql && values[statement.params.indexOf('include_body')] === true) reads++;
        }
        return dispatch();
      },
    },
    () =>
      run({
        count: () => reads,
        reset() {
          reads = 0;
        },
      }),
  );
}
