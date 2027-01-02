import {
  fillArtifactGap,
  resumeArtifact,
  type PublishedArtifact,
  type ArtifactSource,
  type ResumableArtifactFile,
} from '@rezics/distribution/artifacts';
import { constants } from 'node:fs';
import { lstat, open, type FileHandle } from 'node:fs/promises';
import { hashArtifactFile } from '../artifact.ts';
import { isMissing } from '../storage.ts';

export type TransferProgress = (phase: 'downloading' | 'verifying', bytes: number, sourceOrigin?: string) => void;

export async function partialInfo(path: string) {
  const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
    if (!isMissing(error)) throw error;
    return undefined;
  });
  if (info && (!info.isFile() || info.nlink !== 1n)) throw new Error('The game download is linked or unavailable.');
  return info;
}

type PartialInfo = Awaited<ReturnType<typeof partialInfo>>;
type RepairRanges = (handle: FileHandle, replace: (start: number, end: number) => Promise<boolean>) => Promise<boolean>;
type DownloadOptions = {
  signal?: AbortSignal;
  report?: TransferProgress;
  receiveBytes?: (bytes: number) => Promise<void>;
  written?: (bytes: number) => void;
  reuse?: (file: PartialGame) => Promise<void>;
  repair?: RepairRanges;
};

export async function fillGameGap(...args: Parameters<typeof fillArtifactGap>) {
  const result = await fillArtifactGap(...args);
  // The gap reader already tried every mirror. Keep later good ranges intact
  // across a network outage instead of handing a mismatch to the reset path.
  if (result === 'interrupted') throw new Error('Game download interrupted. Resume to retry the missing blocks.');
  return result === 'filled';
}

// A source can answer a range request with the entire file. Keep matching bytes on disk
// if that response breaks off before catching up with the retained prefix.
export class PartialGame implements ResumableArtifactFile {
  private compare?: Buffer;
  private origin?: string;
  private lastReport = -Infinity;
  private attemptedRepair = false;

  constructor(
    private readonly handle: FileHandle,
    private readonly path: string,
    private readonly artifact: PublishedArtifact,
    public bytes: number,
    private readonly fetcher: typeof fetch,
    private readonly options: DownloadOptions,
  ) {}

  private get signal() {
    return this.options.signal;
  }
  private get report() {
    return this.options.report;
  }

  async write(data: Uint8Array, position: number, source: ArtifactSource) {
    if (position > this.bytes || data.byteLength > this.artifact.size - position)
      throw new Error('Unexpected game download position.');
    await this.options.receiveBytes?.(data.byteLength);
    let offset = 0;
    while (offset < data.byteLength && position < this.bytes) {
      this.signal?.throwIfAborted();
      const buffer = (this.compare ??= Buffer.allocUnsafe(64 * 1024));
      const length = Math.min(this.bytes - position, data.byteLength - offset, buffer.length);
      const { bytesRead } = await this.handle.read(buffer, 0, length, position);
      if (!bytesRead) throw new Error('The saved game download changed.');
      if (!buffer.subarray(0, bytesRead).equals(data.subarray(offset, offset + bytesRead))) {
        await this.handle.truncate(position);
        this.bytes = position;
        break;
      }
      position += bytesRead;
      offset += bytesRead;
    }
    await this.append(data, offset, source);
  }

  async append(data: Uint8Array, offset = 0, source?: ArtifactSource) {
    if (data.byteLength - offset > this.artifact.size - this.bytes)
      throw new Error('The game download exceeds the reviewed size.');
    while (offset < data.byteLength) {
      this.signal?.throwIfAborted();
      const { bytesWritten } = await this.handle.write(data, offset, data.byteLength - offset, this.bytes);
      if (!bytesWritten) throw new Error('Unable to write the game download.');
      this.options.written?.(bytesWritten);
      offset += bytesWritten;
      this.bytes += bytesWritten;
    }
    const now = performance.now();
    if (this.report && (now - this.lastReport >= 125 || this.bytes === this.artifact.size)) {
      this.lastReport = now;
      this.origin = source && new URL(source.url).origin;
      this.report('downloading', this.bytes, this.origin);
    }
  }

  private async matches() {
    this.signal?.throwIfAborted();
    this.report?.('verifying', this.bytes, this.origin);
    await this.handle.sync();
    return (await hashArtifactFile(this.path, this.artifact.size, 'sha256', this.signal)) === this.artifact.sha256;
  }

  async verify() {
    if (await this.matches()) return true;
    if (this.attemptedRepair || !this.options.repair) return false;
    this.attemptedRepair = true;
    const replaced = await this.options.repair(this.handle, async (start, end) => {
      // Keep later good blocks on disk during a repair, even on pause or network loss.
      // The range has its own write cursor. It cannot truncate the parent download.
      const cursor = new PartialGame(this.handle, this.path, this.artifact, start, this.fetcher, this.options);
      return fillGameGap(
        this.artifact,
        { fetcher: this.fetcher, signal: this.signal },
        {
          get bytes() {
            return cursor.bytes;
          },
          write: async (data, position, source) => {
            if (position !== cursor.bytes || data.length > end - position) throw new Error('Unexpected repair range.');
            await cursor.write(data, position, source);
          },
          reset: async () => {
            cursor.bytes = start;
          },
        },
        end,
      );
    });
    return replaced && (await this.matches());
  }

  async reset() {
    await this.handle.truncate(0);
    this.bytes = 0;
    this.lastReport = -Infinity;
  }
}

export async function downloadGame(
  path: string,
  previous: PartialInfo,
  artifact: PublishedArtifact,
  fetcher: typeof fetch,
  options: DownloadOptions,
) {
  const { signal, report, reuse } = options;
  signal?.throwIfAborted();
  const flags = constants.O_RDWR | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await open(path, previous ? flags : flags | constants.O_CREAT | constants.O_EXCL, 0o600);
  try {
    const info = await handle.stat({ bigint: true });
    if (
      !info.isFile() ||
      info.nlink !== 1n ||
      (previous && (previous.dev !== info.dev || previous.ino !== info.ino || previous.size !== info.size))
    )
      throw new Error('The saved game download changed.');
    const file = new PartialGame(handle, path, artifact, Number(info.size), fetcher, options);
    report?.('downloading', file.bytes);
    if (file.bytes < artifact.size) await reuse?.(file);
    await resumeArtifact(artifact, { fetcher, signal }, file);
    signal?.throwIfAborted();
  } finally {
    await handle.close();
  }
}
