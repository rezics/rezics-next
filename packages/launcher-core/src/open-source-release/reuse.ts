import { fillArtifactGap } from '@rezics/distribution/artifacts';
import type { OpenSourceArtifact } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { blockBytes, gameBlocks, gameIndex } from './game-files.ts';
import { partialInfo, type PartialGame } from './partial.ts';

export const verifiedGameFile = 'verified-game';
export type GameSource = { home: string; artifact: OpenSourceArtifact };

async function verifiedBlock(handle: FileHandle, buffer: Buffer, offset: number, size: number, sha256: string) {
  let got = 0;
  while (got < size) {
    const { bytesRead } = await handle.read(buffer, got, size - got, offset + got);
    if (!bytesRead) return;
    got += bytesRead;
  }
  const bytes = buffer.subarray(0, size);
  if (createHash('sha256').update(bytes).digest('hex') === sha256) return bytes;
}

async function openSource(source: GameSource, db: DatabaseSync, signal?: AbortSignal) {
  const path = join(source.home, verifiedGameFile);
  const info = await partialInfo(path);
  if (!info?.size) return;
  // The temporary SQLite index spills to disk. Identical blocks share one source offset.
  db.exec('CREATE TABLE blocks (digest TEXT PRIMARY KEY, pos INTEGER NOT NULL) WITHOUT ROWID; BEGIN');
  const insert = db.prepare('INSERT OR IGNORE INTO blocks VALUES(?,?)');
  for await (const block of gameBlocks(join(source.home, gameIndex), source.artifact, signal))
    insert.run(block.sha256, block.offset);
  db.exec('COMMIT');
  return open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
}

// Copy only bytes whose digest matches the target manifest. Coalesce intervening misses into a single
// request. The whole-file reader handles an unavailable source, a final gap and the final identity check.
export async function reuseGameBlocks(
  file: PartialGame,
  index: string,
  artifact: OpenSourceArtifact,
  source: GameSource,
  fetcher: typeof fetch,
  onReuse: (bytes: number) => void,
  signal?: AbortSignal,
) {
  const db = new DatabaseSync('');
  let input: FileHandle | undefined;
  try {
    input = await openSource(source, db, signal).catch(() => {
      signal?.throwIfAborted();
      return undefined;
    });
    if (!input) return;
    const lookup = db.prepare('SELECT pos FROM blocks WHERE digest=?');
    const buffer = Buffer.allocUnsafe(blockBytes);
    for await (const { offset, size, sha256 } of gameBlocks(index, artifact, signal)) {
      signal?.throwIfAborted();
      if (offset + size <= file.bytes) continue;
      const row = lookup.get(sha256);
      if (!row) continue;
      const data = await verifiedBlock(input, buffer, Number(row.pos), size, sha256).catch(() => undefined);
      if (!data) continue;
      if (file.bytes < offset && !(await fillArtifactGap(artifact, { fetcher, signal }, file, offset))) return;
      const retained = file.bytes - offset;
      if (retained < 0 || retained > size) throw new Error('The game download position changed.');
      await file.append(data, retained);
      onReuse(data.length - retained);
    }
  } finally {
    db.close();
    await input?.close();
  }
}
