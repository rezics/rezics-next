import { createHash } from 'node:crypto';

// Capture the full anonymous representation on the independently verified reference deployment.
const [origin, catalogue] = process.argv.slice(2);
if (!origin || !catalogue) throw new Error('Usage: bun public-detail-fixture.ts REFERENCE_ORIGIN PUBLIC_READ_FIXTURE');
const { subjects } = await Bun.file(catalogue).json();
if (!Array.isArray(subjects) || !subjects.length) throw new Error('The public catalogue is empty');
const digests = new Map<string, string>();
for (const { id, kind, text } of subjects) {
  if (typeof id !== 'string' || !id || !kind || !text || digests.has(id))
    throw new Error('Invalid or duplicate public catalogue entry');
  const response = await fetch(new URL(`/v1/subjects/${encodeURIComponent(id)}`, origin), {
    headers: { 'Accept-Language': 'zh-Hant,en' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200) throw new Error(`Reference Detail ${id} returned HTTP ${response.status}`);
  const bytes = await response.bytes();
  const detail = JSON.parse(new TextDecoder().decode(bytes));
  if (
    detail?.subject?.id !== id ||
    detail.subject.type !== kind ||
    !Object.values(detail.subject.labels ?? {}).includes(text) ||
    !Object.hasOwn(detail, 'summary') ||
    (detail.summary !== null && detail.summary?.id !== id) ||
    !detail.related ||
    typeof detail.related !== 'object' ||
    Array.isArray(detail.related)
  )
    throw new Error(`Reference Detail failed the public catalogue check for ${id}`);
  digests.set(id, createHash('sha256').update(bytes).digest('hex'));
}
console.log(JSON.stringify(Object.fromEntries(digests), null, 2));
