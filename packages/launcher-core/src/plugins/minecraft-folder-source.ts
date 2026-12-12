import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, type BigIntStats } from 'node:fs';
import { lstat, mkdir, open, opendir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { pathOverlaps } from '../instances.ts';
import { isPortableSaveName } from '../saved-worlds.ts';
import { isMissing, storagePath } from '../storage.ts';

const unsafe = 'Choose a local instance without links, reparse points, special files or mounted folders.';
export const staleFolder = 'The instance folder changed. Close Minecraft and review the folder again.';
const fileFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
const entryLimit = 20_000;
const totalLimit = 8 * 1024 ** 3;

// lstat exposes junctions and symbolic links but omits some Windows reparse tags.
// Ask the system for attributes only. Paths are data on stdin, never command text.
function windowsAttributes(signal: AbortSignal) {
  const system = process.env.SystemRoot;
  if (!system || !isAbsolute(system)) throw new Error(unsafe);
  const script = [
    "$ErrorActionPreference = 'Stop'",
    'while ($null -ne ($line = [Console]::ReadLine())) {',
    '$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))',
    '[Console]::WriteLine([int]([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint))',
    '}',
  ].join('\n');
  const child = spawn(
    join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { cwd: system, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
  );
  const lines = createInterface({ input: child.stdout });
  const replies = lines[Symbol.asyncIterator]();
  const close = () => {
    lines.close();
    child.stdin.destroy();
    child.kill();
    signal.removeEventListener('abort', close);
  };
  child.on('error', () => lines.close());
  child.stdin.on('error', () => lines.close());
  signal.addEventListener('abort', close, { once: true });
  return {
    async check(path: string) {
      const timeout = setTimeout(close, 10_000);
      try {
        child.stdin.write(Buffer.from(path).toString('base64') + '\n');
        const result = await replies.next();
        signal.throwIfAborted();
        if (result.done)
          throw new Error('Could not verify Windows file attributes. Choose a local, accessible folder.');
        if (result.value !== '0') throw new Error(unsafe);
      } finally {
        clearTimeout(timeout);
      }
    },
    close,
  };
}

function unchanged(left: BigIntStats, right: BigIntStats) {
  return (
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.size === right.size &&
    left.mtimeNs === right.mtimeNs &&
    left.ctimeNs === right.ctimeNs
  );
}

function checkName(name: string) {
  if (!isPortableSaveName(name) || /[\u202a-\u202e\u2066-\u2069\ufffd]/u.test(name)) {
    throw new Error('This instance contains an unsafe or non-portable file name.');
  }
}

export class MinecraftFolderSource {
  private entries = 0;
  private bytes = 0;
  private device?: bigint;
  private readonly buffer = Buffer.alloc(256 * 1024);
  private readonly seen = new Map<string, BigIntStats>();

  constructor(
    private readonly signal: AbortSignal,
    private readonly attributes?: ReturnType<typeof windowsAttributes>,
  ) {}

  async inspect(path: string, ancestor = false) {
    this.signal.throwIfAborted();
    const info = await lstat(path, { bigint: true }).catch((error: unknown) => {
      if (!isMissing(error)) throw error;
    });
    if (!info) return;
    if (
      (!info.isDirectory() && !(info.isFile() && info.nlink === 1n)) ||
      (this.device !== undefined && info.dev !== this.device)
    ) {
      throw new Error(unsafe);
    }
    await this.attributes?.check(path);
    if (!ancestor) {
      if (relative(path, await realpath(path))) throw new Error(unsafe);
      this.device ??= info.dev;
      this.seen.set(path, info);
    }
    return info;
  }

  async verify() {
    for (const [path, expected] of this.seen) {
      this.signal.throwIfAborted();
      const current = await lstat(path, { bigint: true });
      if (!unchanged(expected, current)) throw new Error(staleFolder);
    }
  }

  async names(path: string) {
    const names: string[] = [];
    const folded = new Set<string>();
    for await (const entry of await opendir(path)) {
      this.signal.throwIfAborted();
      if (++this.entries > entryLimit) throw new Error('This folder exceeds the 20,000 entry limit.');
      checkName(entry.name);
      const key = entry.name.normalize('NFC').toUpperCase();
      if (folded.has(key)) throw new Error('Two instance paths have conflicting names.');
      folded.add(key);
      names.push(entry.name);
    }
    return names.sort();
  }

  async read(path: string, info: BigIntStats, limit: number, collect: boolean, target?: string) {
    const size = Number(info.size);
    if (!info.isFile() || size > limit || (this.bytes += size) > totalLimit) {
      throw new Error('A file is unsupported or exceeds the import limits. Choose a smaller instance (up to 8 GiB).');
    }
    const input = await open(path, fileFlags);
    try {
      const opened = await input.stat({ bigint: true });
      if (!opened.isFile() || !unchanged(info, opened) || opened.nlink !== 1n) throw new Error(staleFolder);
      const hash = createHash('sha256');
      const data = collect ? Buffer.alloc(size) : undefined;
      if (target) await mkdir(dirname(target), { recursive: true });
      const output = target ? await open(target, 'wx', 0o600) : undefined;
      try {
        let offset = 0;
        while (offset < size) {
          this.signal.throwIfAborted();
          const { bytesRead } = await input.read(this.buffer, 0, Math.min(this.buffer.length, size - offset), offset);
          if (!bytesRead) throw new Error(staleFolder);
          const chunk = this.buffer.subarray(0, bytesRead);
          hash.update(chunk);
          if (data) chunk.copy(data, offset);
          if (output) {
            let written = 0;
            while (written < bytesRead) {
              const { bytesWritten } = await output.write(chunk, written, bytesRead - written, offset + written);
              if (!bytesWritten) throw new Error('Could not write the staged instance.');
              written += bytesWritten;
            }
          }
          offset += bytesRead;
        }
        if (!unchanged(info, await input.stat({ bigint: true }))) throw new Error(staleFolder);
        return { bytes: size, sha256: hash.digest('hex'), data };
      } finally {
        await output?.close();
      }
    } finally {
      await input.close();
    }
  }
}

export async function withMinecraftFolder<T>(
  source: string,
  data: string,
  signal: AbortSignal,
  work: (reader: MinecraftFolderSource, root: string) => Promise<T>,
) {
  signal.throwIfAborted();
  if (!isAbsolute(source) || (process.platform === 'win32' && !/^[a-z]:\\/iu.test(source))) throw new Error(unsafe);
  const path = resolve(source);
  const root = parse(path).root;
  if (root === path || pathOverlaps(path, data) || pathOverlaps(path, await storagePath(data))) {
    throw new Error('Choose an instance separate from the Launcher data folder.');
  }
  const attributes = process.platform === 'win32' ? windowsAttributes(signal) : undefined;
  try {
    const reader = new MinecraftFolderSource(signal, attributes);
    let current = root;
    for (const part of path.slice(root.length).split(sep)) {
      checkName(part);
      current = join(current, part);
      if (!(await reader.inspect(current, current !== path))?.isDirectory()) throw new Error(unsafe);
    }
    return await work(reader, path);
  } finally {
    attributes?.close();
  }
}
