import { isDeepStrictEqual } from 'node:util';
import type { CommunityDriver, Fixture, Subject } from '../../../../../specs/community-driver.ts';

type ExpectedCase = {
  text: string;
  tag: string;
  minimumWordCount: number;
  first: string[];
  second: string[];
  detailEnglishTitle?: string;
};
type ExpectedBooks = { cases: ExpectedCase[] };
type CapturedBooks = { cases: (ExpectedCase & { detailSha256: string; evidenceSha256: Record<string, string> })[] };

/** Fix the expected order before making any Search request. Tied scoring fields use ID order on one shard. */
export async function seedProductBooks(driver: CommunityDriver, { subjectOwner }: Fixture): Promise<ExpectedBooks> {
  async function create(type: string, en: string, statements?: object) {
    const response = await driver.request({
      method: 'POST',
      path: '/v1/subjects',
      key: JSON.stringify(crypto.randomUUID()),
      actor: subjectOwner,
      body: { type, labels: { en }, statements },
    });
    if (response.status !== 201) throw new Error('Product catalogue creation returned HTTP ' + response.status);
    const { subject } = (await response.json()) as { subject: Subject };
    if (!subject.id || subject.type !== type || subject.labels.en !== en || subject.revision !== 1)
      throw new Error('Product catalogue creation returned a different subject');
    return subject.id;
  }

  const text = 'Tidewatch';
  const tag = await create('skos:Concept', 'Maritime journals');
  const other = await create('skos:Concept', 'Mountain journals');
  const minimumWordCount = 100_000;
  const fact = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
  const book = (title: string, concept: string, words?: number) =>
    create('schema:Book', title, {
      'schema:keywords': [fact('schema:keywords', concept)],
      ...(words !== undefined && {
        'schema:wordCount': [fact('schema:wordCount', { amount: '+' + words, unit: '1' })],
      }),
    });

  // Check the tag, count and title independently, including an absent count.
  await book(text, other, minimumWordCount);
  await book(text, tag, minimumWordCount - 1);
  await book(text, tag);
  await book('Inland trails', tag, minimumWordCount);
  const ids = [await book(text, tag, minimumWordCount), await book(text, tag, minimumWordCount + 1)].sort();
  return { cases: [{ text, tag, minimumWordCount, first: [ids[0]!], second: [ids[1]!], detailEnglishTitle: text }] };
}

/** Reuse the public reference capture in setup only. A restored arm must reproduce both original digests. */
export async function captureProductBooks(origin: string, expected: ExpectedBooks): Promise<CapturedBooks> {
  const { captureBookJourneyFixture } = (await import(
    new URL('../../../../../scripts/performance/book-journey-fixture.mjs', import.meta.url).href
  )) as {
    captureBookJourneyFixture(
      origin: string,
      expected: ExpectedBooks,
      read: (url: URL, options: RequestInit) => Promise<Response>,
    ): Promise<CapturedBooks>;
  };

  // Publication may still be building the first generation. Retry whole reference visits with new cursors.
  const deadline = AbortSignal.timeout(120_000);
  let failure = 'not started';
  while (!deadline.aborted) {
    let step = 0;
    let status = 0;
    let captured: CapturedBooks;
    try {
      captured = await captureBookJourneyFixture(origin, expected, async (url, options) => {
        step++;
        status = 0;
        const signal = options.signal ? AbortSignal.any([deadline, options.signal]) : deadline;
        const response = await fetch(url, { ...options, signal });
        status = response.status;
        if (status !== 200) await response.body?.cancel();
        return response;
      });
    } catch {
      // Keep response bytes, opaque cursors and fixture identities out of test output.
      failure = 'request ' + step + (status ? ' HTTP ' + status : ' unavailable');
      if (!step || ![0, 200, 409, 503].includes(status)) throw new Error('Book reference failed at ' + failure);
      if (!deadline.aborted) await Bun.sleep(500);
      continue;
    }
    for (const [index, row] of expected.cases.entries()) {
      if ('detailSha256' in row && !isDeepStrictEqual(row, captured.cases[index]))
        throw new Error('Restored Book reference differs from the original capture');
    }
    return captured;
  }
  throw new Error('Book publication did not reproduce the reference within 120 seconds at ' + failure);
}

export async function productBooks(driver: CommunityDriver, fixture: Fixture, origin: string) {
  return captureProductBooks(origin, await seedProductBooks(driver, fixture));
}
