import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  matchesBookJourneyPage,
  validateBookJourneyCases,
  validateBookJourneyFixture,
} from './book-journey.js';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Capture presentation bytes from a reference whose ranked originals were established independently. */
export async function captureBookJourneyFixture(origin, expected, request = fetch) {
  const cases = validateBookJourneyCases(expected);
  const reference = new URL(origin);
  if (!['http:', 'https:'].includes(reference.protocol) || reference.username || reference.password)
    throw new Error('Reference must be an anonymous HTTP origin');
  const read = async (path, options) => {
    const response = await request(new URL(path, reference), {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      ...options,
    });
    if (response.status !== 200) throw new Error(`Reference ${path} returned HTTP ${response.status}`);
    return response;
  };
  const frozen = [];
  for (const [ordinal, { tag, minimumWordCount, text, first, second, detailEnglishTitle }] of cases.entries()) {
    const query = { tag, minimumWordCount };
    const page = async (ids, cursor) => {
      const response = await read('/v1/subjects:search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookJourneySearchBody(query, text, first.length, cursor)),
      });
      const body = await response.json();
      if (!matchesBookJourneyPage(body, ids, cursor !== undefined))
        throw new Error(
          `Reference Book case ${ordinal + 1} differs from its expected ${cursor ? 'second' : 'first'} page`,
        );
      return body;
    };
    const firstPage = await page(first);
    const secondPage = await page(second, firstPage.next);
    const detailId = second[0];
    const detail = await read(`/v1/subjects/${detailId}`, {
      headers: { 'Accept-Language': 'zh-Hant,en' },
    });
    const bytes = Buffer.from(await detail.arrayBuffer());
    const body = JSON.parse(bytes.toString('utf8'));
    if (
      body?.subject?.id !== detailId ||
      body.subject.type !== 'schema:Book' ||
      !Object.values(body.subject.labels ?? {}).some((label) => typeof label === 'string' && label.trim()) ||
      (detailEnglishTitle !== undefined && body.subject.labels?.en !== detailEnglishTitle) ||
      !Object.hasOwn(body, 'summary') ||
      (body.summary !== null && body.summary?.id !== detailId) ||
      !body.related ||
      typeof body.related !== 'object' ||
      Array.isArray(body.related)
    )
      throw new Error(`Reference Book Detail failed the readable representation check for ${detailId}`);
    const evidenceSha256 = Object.fromEntries(
      [...firstPage.hits, ...secondPage.hits].map((hit) => [hit.key.id, sha256(bookJourneyEvidenceText(hit))]),
    );
    frozen.push({ ...query, text, first, second, detailSha256: sha256(bytes), evidenceSha256 });
  }
  return validateBookJourneyFixture({ cases: frozen });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [origin, input, ...extra] = process.argv.slice(2);
  if (!origin || !input || extra.length)
    throw new Error('Usage: book-journey-fixture.mjs REFERENCE_ORIGIN EXPECTED_CASES.json');
  const expected = JSON.parse(readFileSync(input, 'utf8'));
  const fixture = await captureBookJourneyFixture(origin, expected);
  process.stdout.write(JSON.stringify(fixture, null, 2) + '\n');
}
