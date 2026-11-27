import assert from 'node:assert/strict';
import { readConfig, startServer } from '../../services/kernel/src/server.ts';
import { searchProxy } from '../../services/kernel/test/search/support/outcome-supervisor.ts';

type Key = [owner: string, kind: string, route: number, id: string];
type Reference = {
  physicalTarget: string;
  text: string;
  languages: string[];
  limit: number;
  total: number;
  keys: Key[];
};

const file = process.argv[2];
if (!file || !process.env.OPENSEARCH_URL)
  throw new Error('Supply an ordered reference file and the native Kernel environment');
const reference: Reference = await Bun.file(file).json();
const { physicalTarget, text, languages, limit, total, keys } = reference;
assert(Number.isSafeInteger(limit) && limit > 0 && limit <= 100);
assert(Number.isSafeInteger(total) && total > limit && keys.length === Math.min(total, 2 * limit));
assert(typeof physicalTarget === 'string' && /^[a-z0-9_-]+discovery-g[1-9][0-9]*$/.test(physicalTarget));
assert(typeof text === 'string' && text.length > 0 && Array.isArray(languages));

const proxy = await searchProxy(process.env.OPENSEARCH_URL);
try {
  const config = readConfig({ ...process.env, OPENSEARCH_URL: proxy.url });
  const server = await startServer({ ...config, hostname: '127.0.0.1', port: 0 });
  try {
    async function page(offset: number, cursor?: string) {
      const response = await fetch(new URL('/v1/subjects:search', server.url), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept-language': languages.join(',') },
        body: JSON.stringify({ text, limit, languages, representation: 'discovery-v1', cursor }),
      });
      const body = await response.json();
      assert.equal(response.status, 200, `Page at offset ${offset} returned HTTP ${response.status} (${body.code})`);
      assert(Array.isArray(body.hits));
      const actual = body.hits.map(({ key }: { key: { owner: string; kind: string; route: number; id: string } }) => [
        key.owner,
        key.kind,
        key.route,
        key.id,
      ]);
      assert.deepEqual(actual, keys.slice(offset, offset + limit));
      if (offset + limit < total) {
        assert(typeof body.next === 'string' && body.next.length > 0);
        return body.next as string;
      }
      assert.equal(body.next, null);
      return null;
    }
    // Establish readiness and rank on the same ordinary endpoint before forcing overlap.
    await page(0);
    const gate = proxy.barrier({
      phase: 'request',
      method: 'POST',
      path: `/${physicalTarget}/_search/point_in_time?keep_alive=300000ms`,
    });
    const original = page(0);
    const overlap = async () => {
      try {
        await Promise.race([
          gate.reached,
          original.then(() => {
            throw new Error('The original page returned before the physical PIT opening');
          }),
        ]);
        return await page(0);
      } finally {
        gate.release();
      }
    };
    const [first, sibling] = await Promise.all([original, overlap()]);
    assert(first && sibling && first !== sibling, 'The two searches must own distinct continuations');
    await page(limit, first);
    await page(limit, sibling);
    console.log('Both overlapping first pages and their independent continuations matched the ordered reference.');
  } finally {
    await server.stop();
  }
} finally {
  await proxy.close();
}
