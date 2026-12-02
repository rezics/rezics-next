import {
  projectVndbWorkTagSnapshot,
  VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES,
  type VndbWorkTagSnapshot,
} from '@rezics/definitions/vndb-work-tag-snapshot';

/** Operator-supplied public aggregate JSON. No remote acquisition or user records enter this reader. */
export async function readVndbWorkTagSnapshot(file: Blob, expectedWorkId: string): Promise<VndbWorkTagSnapshot> {
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > VNDB_WORK_TAG_SNAPSHOT_MAX_BYTES)
    throw new RangeError('VNDB tag snapshot exceeds byte limit');
  const body = new Uint8Array(file.size);
  const reader = file.stream().getReader();
  let consumed = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > body.byteLength - consumed) throw new RangeError('VNDB tag snapshot exceeds byte limit');
      body.set(value, consumed);
      consumed += value.byteLength;
    }
    if (consumed !== body.byteLength) throw new TypeError('VNDB tag snapshot bytes changed during intake');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    throw new TypeError('Invalid VNDB tag snapshot JSON');
  }
  return projectVndbWorkTagSnapshot(input, expectedWorkId);
}

if (import.meta.main) {
  const [workId, path, ...extra] = Bun.argv.slice(2);
  if (!workId || !path || extra.length) {
    throw new TypeError('Usage: bun services/importer/src/providers/vndb/vndb-work-tag-snapshot.ts v17 <capture.json>');
  }
  process.stdout.write(JSON.stringify(await readVndbWorkTagSnapshot(Bun.file(path), workId)) + '\n');
}
