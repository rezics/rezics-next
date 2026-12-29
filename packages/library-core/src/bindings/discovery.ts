import type { BindingCandidate, BindingPage, LibraryRef } from '@rezics/library-contract';
import { opendirSync, type Dir } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { candidate, Context } from './context.ts';
import { Handles } from './handles.ts';
import { directoryVersion, inspect, localPath, safeSegment, Unusable, type FileLocation } from './locations.ts';
import { pageSize, type Destination } from './store.ts';

type Frame = { path: string; version: string; directory: Dir };
const depthPerPage = 16;
const entries = 48;

function nameKey(name: string) {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '');
}

class Scan {
  private readonly stack: Frame[] = [];
  private incomplete = false;
  private initial = true;

  constructor(
    readonly key: string,
    private readonly root: string,
  ) {
    this.open(root);
  }

  private open(path: string) {
    const version = directoryVersion(path, path === this.root ? undefined : this.root);
    const directory = opendirSync(path, { bufferSize: 1 });
    this.stack.push({ path, version, directory });
  }

  private pop() {
    try {
      this.stack.pop()!.directory.closeSync();
    } catch {
      this.incomplete = true;
    }
  }

  close() {
    while (this.stack.length) this.pop();
  }

  private current(frame: Frame) {
    if (directoryVersion(frame.path, frame.path === this.root ? undefined : dirname(frame.path)) !== frame.version) {
      throw new Unusable('changed');
    }
  }

  // Keep open directory positions instead of reading a wide directory or restarting at its prefix.
  step(context: Context, destination: Destination) {
    for (const frame of this.stack) this.current(frame);
    const items: BindingCandidate[] = [];
    const { resource, target } = destination;
    const kind = target.kind === 'file' ? 'file' : 'folder';
    const names = [resource.name, target.name, basename(target.relativePath ?? '')].map(nameKey).filter(Boolean);
    const consider = (location: FileLocation) => {
      const observed = inspect(location, this.root);
      const recognized = context.store.recognized(destination, observed.identity);
      const name = nameKey(basename(location.path));
      const match = names.some((part) => name === part || (part.length >= 3 && name.includes(part)));
      if (
        recognized ||
        match ||
        location.path === this.root ||
        (target.kind === 'repository' && (observed.source === 'git' || observed.source === 'worktree'))
      ) {
        items.push(candidate(location, observed, recognized));
      }
    };
    if (this.initial) {
      this.initial = false;
      if (kind === 'folder') consider({ kind, path: this.root });
    }
    const depthLimit = this.stack.length + depthPerPage;
    for (
      let examined = 0;
      examined < entries && items.length < pageSize && this.stack.length < depthLimit && this.stack.length;
      examined++
    ) {
      const frame = this.stack.at(-1)!;
      let entry;
      try {
        entry = frame.directory.readSync();
      } catch {
        this.incomplete = true;
        this.pop();
        continue;
      }
      if (!entry) {
        this.current(frame);
        this.pop();
        continue;
      }
      if (entry.name.startsWith('.') || !safeSegment(entry.name) || entry.isSymbolicLink()) continue;
      try {
        const path = localPath(join(frame.path, entry.name), context.options.dataDir);
        if (entry.isDirectory()) {
          this.open(path);
          if (kind === 'folder') consider({ kind, path });
        } else if (kind === 'file' && entry.isFile()) {
          consider({ kind, path });
        }
      } catch {
        this.incomplete = true;
      }
    }
    for (const frame of this.stack) this.current(frame);
    return { items, more: this.stack.length > 0, incomplete: this.incomplete };
  }
}

export class Discovery {
  private readonly scans = new Handles<Scan>(4, (scan) => scan.close());

  constructor(private readonly context: Context) {}

  close() {
    this.scans.clear();
  }

  async discover(ref: LibraryRef, input: string, cursor?: string): Promise<BindingPage<BindingCandidate>> {
    const destination = await this.context.read(ref);
    if (!['file', 'folder', 'repository'].includes(destination.target.kind)) throw new Unusable('incompatible');
    const root = localPath(input, this.context.options.dataDir);
    const version = this.context.store.version(destination.owner);
    const key = JSON.stringify([destination.owner, destination.ref, version, root]);
    const scan = cursor === undefined ? new Scan(key, root) : this.scans.take(cursor);
    try {
      if (scan.key !== key) throw new Unusable('changed');
      const { items, more, incomplete } = scan.step(this.context, destination);
      this.context.check(destination.owner, version);
      return { items, next: more ? this.scans.put(scan).id : null, ...(incomplete && { incomplete: true }) };
    } catch (error) {
      scan.close();
      throw error;
    }
  }
}
