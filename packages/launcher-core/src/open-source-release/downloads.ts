import type {
  PackageInstallSpace,
  OpenSourceDownload,
  OpenSourceReleaseReview,
  PackageInstallControl,
  Page,
} from '@rezics/launcher-contract';
import { createHash, randomUUID } from 'node:crypto';
import { nativeBuildIdentity } from '@rezics/launcher-contract';
import { mkdir, opendir, rename, statfs, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as v from 'valibot';
import { openSourceArtifactIdentitySchema, releaseRef } from '../catalog.ts';
import { instanceFolder } from '../instance-files.ts';
import { reportPackageInstall, volumeDirectory } from '../installed.ts';
import { fileInfo, reclaimLocalTree } from '../storage.ts';
import { downloadGame, partialInfo, type TransferProgress } from './partial.ts';
import { localArchive, reuseGameBlocks, reuseWholeFile, verifiedGameFile, type GameSource } from './reuse.ts';
import { gameIndex } from './game-files.ts';

export { verifiedGameFile };
const pageSize = 25;
const digest = /^[a-f0-9]{64}$/u;
const descriptor = v.strictObject({
  ...releaseRef.entries,
  version: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  title: v.pipe(v.string(), v.minLength(1), v.maxLength(160)),
  artifact: openSourceArtifactIdentitySchema,
  repairInstanceId: v.exactOptional(v.pipe(v.string(), v.regex(/^game-[a-zA-Z0-9_-]{1,115}$/u))),
});
type Descriptor = v.InferOutput<typeof descriptor>;
type PartialInfo = NonNullable<Awaited<ReturnType<typeof partialInfo>>>;
type Offer = Pick<OpenSourceReleaseReview, 'package' | 'release' | 'artifact'>;

function describe({ release, artifact, package: pkg }: Offer, repairInstanceId?: string): Descriptor {
  return v.parse(descriptor, {
    packageId: release.packageId,
    releaseId: release.id,
    title: pkg.title,
    version: release.version,
    artifact: nativeBuildIdentity(artifact),
    ...(repairInstanceId && { repairInstanceId }),
  });
}

function keyFor({ packageId, releaseId, version, artifact, repairInstanceId }: Omit<Descriptor, 'title'>) {
  return createHash('sha256')
    .update(JSON.stringify([packageId, releaseId, version, nativeBuildIdentity(artifact), repairInstanceId ?? null]))
    .digest('hex');
}

function revision(key: string, generation: string, ...files: (PartialInfo | undefined)[]) {
  return createHash('sha256')
    .update(
      [
        key,
        generation,
        ...files.map((info) => (info ? [info.dev, info.ino, info.size, info.ctimeNs, info.mtimeNs].join(':') : '-')),
      ].join(':'),
    )
    .digest('hex');
}

async function spaceFor(
  path: string,
  target: string,
  artifact: Descriptor['artifact'],
  retained: number,
): Promise<PackageInstallSpace> {
  try {
    const [volume, installation] = await Promise.all([volumeDirectory(path), volumeDirectory(target)]);
    if (volume.device !== installation.device) return { status: 'different-volume' };
    const { bsize, bavail } = await statfs(volume.path, { bigint: true });
    if (bsize <= 0n) return { status: 'unavailable' };
    // The verified recovery file and an independent playable copy coexist, even without reflinks.
    const blocks = (BigInt(artifact.size) + bsize - 1n) / bsize;
    const index = (BigInt(artifact.payload?.size ?? 0) + bsize - 1n) / bsize;
    const required = ((blocks + index) * 2n - BigInt(Math.min(retained, artifact.size)) / bsize) * bsize;
    const available = bavail > 0n ? bavail * bsize : 0n;
    return {
      status: available < required ? 'insufficient' : 'ready',
      requiredBytes: String(required),
      availableBytes: String(available),
    };
  } catch {
    return { status: 'unavailable' };
  }
}

// The host owns one profile exclusively. Within it a transfer and a discard must never
// queue behind each other. The file length survives a crash without per-chunk database writes.
export class GameDownloads {
  private readonly active = new Set<string>();
  private readonly directory: string;
  private readonly stages: string;
  private readonly index: string;
  private startup?: Promise<void>;

  constructor(private readonly root: string) {
    this.directory = join(this.root, '.game-downloads');
    this.stages = join(this.root, '.open-source-staging');
    this.index = join(this.directory, 'index.sqlite');
  }

  recover() {
    return (this.startup ??= this.recoverStages().catch((error: unknown) => {
      this.startup = undefined;
      throw error;
    }));
  }

  private async recoverStages() {
    if (!(await instanceFolder(this.root)) || !(await fileInfo(this.stages))?.isDirectory()) return;
    const directory = await opendir(this.stages);
    for await (const entry of directory) {
      // An unavailable stage must not keep other installed games off the offline shelf.
      if (entry.isDirectory() && digest.test(entry.name))
        await this.releaseStage(join(this.stages, entry.name)).catch(() => {});
    }
  }

  async createStage(install: Omit<Descriptor, 'title'>) {
    await this.recover();
    await instanceFolder(this.stages, true);
    const path = join(this.stages, keyFor(install));
    await mkdir(path);
    return path;
  }

  async releaseStage(path: string) {
    if (!(await instanceFolder(path))) return;
    // A crash between moving the verified file here and publishing the directory
    // must leave the complete download available for another review.
    const verified = join(path, verifiedGameFile);
    if (await partialInfo(verified)) {
      const partial = this.file(basename(path));
      await instanceFolder(this.directory, true);
      if (!(await fileInfo(partial))) await rename(verified, partial);
    }
    await reclaimLocalTree(path);
  }

  private async folder(create = false) {
    await this.recover();
    return (await instanceFolder(this.root, create)) && (await instanceFolder(this.directory, create));
  }

  private file(key: string) {
    if (!digest.test(key)) throw new Error('Invalid game download key.');
    return join(this.directory, key + '.part');
  }

  private async query<T>(create: boolean, run: (db: DatabaseSync) => T) {
    const exists = await partialInfo(this.index);
    if (!exists && !create) return;
    const db = new DatabaseSync(this.index);
    try {
      db.exec(
        'CREATE TABLE IF NOT EXISTS downloads (key TEXT PRIMARY KEY, generation TEXT NOT NULL, descriptor TEXT NOT NULL) STRICT',
      );
      db.exec(
        'CREATE TABLE IF NOT EXISTS sources (package TEXT NOT NULL, target TEXT NOT NULL, instance TEXT NOT NULL, PRIMARY KEY(package,target)) STRICT',
      );
      return run(db);
    } finally {
      db.close();
    }
  }

  async previous(review: Offer) {
    if (!review.artifact.payload || !(await this.folder())) return;
    const row = await this.query(false, (db) =>
      db
        .prepare('SELECT instance FROM sources WHERE package=? AND target=?')
        .get(review.release.packageId, review.artifact.platform + '/' + review.artifact.arch),
    );
    if (typeof row?.instance === 'string' && /^game-[a-f0-9-]{36}$/u.test(row.instance)) return row.instance;
  }

  async remember(review: Offer, instance: string) {
    if (!review.artifact.payload) return;
    await this.query(false, (db) =>
      db
        .prepare('INSERT OR REPLACE INTO sources(package,target,instance) VALUES(?,?,?)')
        .run(review.release.packageId, review.artifact.platform + '/' + review.artifact.arch, instance),
    );
  }

  async preview(review: Offer) {
    const key = keyFor(describe(review));
    const info = (await this.folder()) ? await partialInfo(this.file(key)) : undefined;
    const retained = Number(info?.size ?? 0n);
    return {
      ...(retained > 0 && { retainedBytes: retained }),
      space: await spaceFor(this.directory, this.stages, review.artifact, retained),
    };
  }

  async list(cursor?: string): Promise<Page<OpenSourceDownload>> {
    if (cursor !== undefined && !digest.test(cursor)) throw new Error('Invalid game download cursor.');
    const items: OpenSourceDownload[] = [];
    if (!(await this.folder())) return { items, nextCursor: null };
    const rows =
      (await this.query(false, (db) =>
        db
          .prepare('SELECT key, generation, descriptor FROM downloads WHERE key > ? ORDER BY key LIMIT ?')
          .all(cursor ?? '', pageSize + 1),
      )) ?? [];
    for (const row of rows.slice(0, pageSize)) {
      const key = String(row.key);
      if (this.active.has(key)) continue;
      const info = await partialInfo(this.file(key));
      const manifest = await partialInfo(this.file(key) + '.index');
      if (this.active.has(key)) continue;
      if (!info?.size && !manifest?.size) {
        // An exit after publication can leave just the index row. Never erase a later attempt.
        if (!(await fileInfo(join(this.stages, key, verifiedGameFile))))
          await this.query(false, (db) =>
            db.prepare('DELETE FROM downloads WHERE key = ? AND generation = ?').run(key, String(row.generation)),
          );
        continue;
      }
      const entry = v.parse(descriptor, JSON.parse(String(row.descriptor)));
      if (key !== keyFor(entry)) throw new Error('The saved game download changed.');
      items.push({
        ...entry,
        key,
        revision: revision(key, String(row.generation), info, manifest),
        bytes: Number(info?.size ?? 0n),
        ...(manifest?.size && entry.artifact.payload ? { indexBytes: Number(manifest.size) } : {}),
      });
    }
    return { items, nextCursor: rows.length > pageSize ? String(rows[pageSize - 1]!.key) : null };
  }

  private async exclusive<T>(key: string, work: (path: string) => Promise<T>) {
    const path = this.file(key);
    if (this.active.has(key)) throw new Error('This game download is in use.');
    this.active.add(key);
    try {
      return await work(path);
    } finally {
      this.active.delete(key);
    }
  }

  private async forget(key: string) {
    await this.query(false, (db) => db.prepare('DELETE FROM downloads WHERE key = ?').run(key));
  }

  async discard(key: string, expected: string) {
    await this.exclusive(key, async (path) => {
      const row =
        (await this.folder()) &&
        (await this.query(false, (db) => db.prepare('SELECT generation FROM downloads WHERE key = ?').get(key)));
      const info = row && (await partialInfo(path));
      const manifest = row && (await partialInfo(path + '.index'));
      if (
        !row ||
        (!info && !manifest) ||
        revision(key, String(row.generation), info || undefined, manifest || undefined) !== expected
      )
        throw new Error('The saved game download changed. Review it again before discarding.');
      if (info) await unlink(path);
      if (manifest) await unlink(path + '.index');
      await this.forget(key);
    });
  }

  async transfer<T>(
    review: Offer,
    fetcher: typeof fetch,
    stage: (path: string) => Promise<T>,
    control?: PackageInstallControl,
    repairInstanceId?: string,
    source?: GameSource,
  ) {
    const entry = describe(review, repairInstanceId);
    const key = keyFor(entry);
    const signal = control?.signal;
    const { payload } = review.artifact;
    let readingIndex = !!payload;
    let reusedBytes = 0;
    const onReuse = (bytes: number) => {
      reusedBytes += bytes;
    };
    const report: TransferProgress = (phase, bytes, sourceOrigin) =>
      reportPackageInstall(control, {
        phase,
        title: entry.title + ' · ' + entry.version + ' · ' + entry.packageId + ' / ' + entry.releaseId,
        position: readingIndex || !payload ? 1 : 2,
        total: payload ? 2 : 1,
        bytes,
        totalBytes: readingIndex && payload ? payload.size : entry.artifact.size,
        ...(reusedBytes > 0 && { reusedBytes }),
        ...(sourceOrigin && { sourceOrigin }),
      });
    return this.exclusive(key, async (path) => {
      await this.folder(true);
      const info = await partialInfo(path);
      const target = repairInstanceId ? join(this.root, repairInstanceId) : this.stages;
      const space = await spaceFor(this.directory, target, entry.artifact, Number(info?.size ?? 0n));
      if (space.status === 'different-volume') throw new Error('The game and its download must be on the same volume.');
      if (space.status === 'insufficient')
        throw new Error('Free more space for the game and its recovery copy, then resume the download.');
      signal?.throwIfAborted();
      await this.query(true, (db) =>
        db
          .prepare('INSERT OR REPLACE INTO downloads (key, generation, descriptor) VALUES (?, ?, ?)')
          .run(key, randomUUID(), JSON.stringify(entry)),
      );
      try {
        const index = path + '.index';
        if (payload) {
          await downloadGame(
            index,
            await partialInfo(index),
            payload,
            fetcher,
            signal,
            report,
            control?.receiveBytes,
            source?.transfer
              ? (file) => reuseWholeFile(file, join(source.home, gameIndex), payload, onReuse, signal)
              : undefined,
          );
          readingIndex = false;
          reusedBytes = 0;
        }
        await downloadGame(
          path,
          info,
          review.artifact,
          fetcher,
          signal,
          report,
          control?.receiveBytes,
          payload && source
            ? (file) =>
                reuseGameBlocks(file, index, review.artifact, localArchive(source, index), fetcher, onReuse, signal)
            : source?.transfer
              ? (file) => reuseWholeFile(file, join(source.home, verifiedGameFile), review.artifact, onReuse, signal)
              : undefined,
        );
        const result = await stage(path);
        if (payload) await unlink(index).catch(() => {});
        return result;
      } finally {
        // A successful move consumes the partial. Retain any other nonempty file for a fresh review.
        await this.cleanEmpty(key, path).catch(() => {});
      }
    });
  }

  private async cleanEmpty(key: string, path: string) {
    const info = await partialInfo(path);
    if (info?.size || (!info && (await fileInfo(join(this.stages, key, verifiedGameFile))))) return;
    if (info) await unlink(path);
    const index = await partialInfo(path + '.index');
    if (index?.size) return;
    if (index) await unlink(path + '.index');
    await this.forget(key);
  }
}
