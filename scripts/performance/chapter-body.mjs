// Run with Bun. This isolates document processing after disclosure, excluding SQL and transport.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fromPlainText, parseDocument, recentCanonicalDocument, serializeDocument } from '@rezics/document';
import {
  readCanonicalBody,
  verifiedPostBytes,
  MAX_DOCUMENT_BYTES,
} from '../../services/kernel/src/content/document.ts';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function fixture(blocks, ordinal) {
  const payload = Array.from({ length: blocks }, (_, i) => `第${i}段 / Listen to this passage. 🎶 ${ordinal}`).join(
    '\n',
  );
  const bytes = Buffer.from(serializeDocument(fromPlainText(payload)));
  return { bytes, digest: hash(bytes), expected: bytes.toString('base64') };
}

function priorPost({ bytes, digest }) {
  const encoded = Buffer.from(serializeDocument(JSON.parse(bytes.toString('utf8'))));
  if (encoded.length > MAX_DOCUMENT_BYTES || hash(encoded) !== digest) throw new Error('Invalid Post');
  return encoded.toString('base64');
}
function sharedPost({ bytes, digest }) {
  const text = bytes.toString('utf8');
  const body = recentCanonicalDocument(text) ?? JSON.parse(text);
  return verifiedPostBytes(body, digest)?.toString('base64');
}
function priorManuscript({ bytes, digest }) {
  if (bytes.length > MAX_DOCUMENT_BYTES || hash(bytes) !== digest) throw new Error('Invalid manuscript');
  const body = parseDocument(JSON.parse(bytes.toString('utf8')));
  if (!bytes.equals(Buffer.from(serializeDocument(body)))) throw new Error('Invalid serialization');
  return bytes.toString('base64');
}
function sharedManuscript({ bytes, digest }) {
  return readCanonicalBody(bytes, digest) ? bytes.toString('base64') : undefined;
}

function measure(read, records, count) {
  for (const row of records) assert.equal(read(row), row.expected);
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    const row = records[i % records.length];
    assert.equal(read(row), row.expected);
  }
  return (performance.now() - start) / count;
}
const { bytes, digest } = fixture(2, 0);
for (const read of [sharedPost, sharedManuscript])
  assert.equal(read({ bytes, digest: hash(Buffer.from('different revision')) }), undefined);
assert.ok(readCanonicalBody(bytes, digest));
for (const input of [Buffer.concat([bytes, Buffer.from(' ')]), Buffer.from([255]), Buffer.from('{}')])
  assert.equal(readCanonicalBody(input, hash(input)), null);

for (const [name, prior, shared] of [
  ['Post', priorPost, sharedPost],
  ['Manuscript', priorManuscript, sharedManuscript],
]) {
  for (const blocks of [1, 100]) {
    for (const entries of [1, 12]) {
      const records = Array.from({ length: entries }, (_, ordinal) => fixture(blocks, ordinal));
      const count = blocks === 1 ? 1200 : 120;
      // Warm each sequence in order. Twelve distinct documents exceed the eight-entry window.
      const means = [prior, shared, shared, prior, shared, prior, prior, shared].map((read) =>
        measure(read, records, count),
      );
      const pair = (indices) => indices.map((i) => Number(means[i].toFixed(5)));
      console.log(
        JSON.stringify({
          name,
          blocks,
          entries,
          count,
          bytes: records[0].bytes.length,
          priorMs: pair([0, 3, 5, 6]),
          sharedMs: pair([1, 2, 4, 7]),
        }),
      );
    }
  }
}
