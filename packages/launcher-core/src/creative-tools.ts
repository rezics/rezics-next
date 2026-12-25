import type { CreativeTool, ToolOutcome, ToolReview } from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, open } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import * as v from 'valibot';
import {
  boundaryFor,
  fingerprint,
  libraryExecutableKey,
  localDesktopBinary,
  regularFile,
  validLibraryName,
} from './library-import-scan.ts';
import { Locks, readJson, writeJson } from './storage.ts';

const uuid = v.pipe(v.string(), v.uuid());
const record = v.strictObject({
  id: uuid,
  revision: uuid,
  name: v.pipe(v.string(), v.check(validLibraryName)),
  path: v.string(),
  stamp: v.string(),
  last: v.exactOptional(
    v.strictObject({
      at: v.string(),
      outcome: v.picklist(['opened', 'closed', 'failed', 'missing', 'changed', 'unavailable']),
      code: v.exactOptional(v.number()),
    }),
  ),
});
type Saved = v.InferOutput<typeof record>;
type Problem = 'missing' | 'changed' | 'unavailable';
class ToolProblem extends Error {
  readonly reason: Problem;
  constructor(reason: Problem, message: string) {
    super(message);
    this.reason = reason;
  }
}
const unavailable =
  'Choose a local desktop executable outside Launcher storage. Shortcuts, links, scripts and installers are unsupported.';

async function inspect(file: string, profile: string) {
  if (file !== resolve(file) || !localDesktopBinary(basename(file))) throw new ToolProblem('unavailable', unavailable);
  try {
    const boundary = await boundaryFor(dirname(file), profile);
    const stats = await regularFile(boundary, file);
    await access(file, constants.X_OK);
    const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const stamp = fingerprint(stats);
      const bytes = Buffer.alloc(64);
      const { bytesRead } = await handle.read(bytes, 0, 64, 0);
      if (
        bytesRead !== 64 ||
        fingerprint(await handle.stat({ bigint: true })) !== stamp ||
        !(process.platform === 'win32'
          ? bytes.readUInt16BE() === 0x4d5a
          : process.platform === 'linux' &&
            bytes.readUInt32BE() === 0x7f454c46 &&
            (bytes[4] === 1 || bytes[4] === 2) &&
            bytes[5] === 1 &&
            bytes[6] === 1 &&
            [2, 3].includes(bytes.readUInt16LE(16)))
      )
        throw new ToolProblem('unavailable', unavailable);
      return stamp;
    } finally {
      await handle.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR')
      throw new ToolProblem(
        'missing',
        'The application moved or its drive is disconnected. Choose its current executable.',
      );
    throw new ToolProblem('unavailable', unavailable);
  }
}

// A desktop application needs the user's display and standard platform directories.
// Never forward Launcher tokens, debugging options or script injection settings.
function desktopEnvironment() {
  const allowed =
    /^(PATH|HOME|USER|LOGNAME|LANG|LANGUAGE|LC_[A-Z_]+|DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS|XDG_(RUNTIME_DIR|CONFIG_HOME|CACHE_HOME|DATA_HOME|DATA_DIRS|CURRENT_DESKTOP|SESSION_TYPE)|TEMP|TMP|TMPDIR|SystemRoot|windir|SystemDrive|ProgramFiles(\(x86\))?|ProgramData|CommonProgramFiles(\(x86\))?|USERPROFILE|USERNAME|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|PATHEXT)$/i;
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.test(name)));
}

export class CreativeTools {
  private readonly locks = new Locks();
  private readonly running = new Set<string>();
  private readonly file: string;
  private choice?: ToolReview & { stamp: string };
  private generation = 0;
  private readonly profile: string;
  constructor(profile: string) {
    this.profile = profile;
    this.file = join(profile, 'creative-tools.json');
  }

  private async read(): Promise<Saved[]> {
    try {
      const data = await readJson<unknown>(this.file);
      return data === undefined ? [] : v.parse(v.array(record), data);
    } catch {
      throw new Error('Cannot read the local tool list. Check Launcher storage before trying again.');
    }
  }
  private view({ stamp: _, ...entry }: Saved): CreativeTool {
    return { ...entry, running: this.running.has(entry.id) };
  }
  async list() {
    return (await this.read()).map((item) => this.view(item));
  }
  clear() {
    this.generation++;
    delete this.choice;
  }
  async review(path: string): Promise<ToolReview> {
    this.clear();
    const generation = this.generation;
    const stamp = await inspect(path, this.profile);
    if (this.generation !== generation) throw new Error('Choose the application again.');
    const name = basename(path, extname(path)).trim().slice(0, 120);
    const review = { ticket: randomUUID(), path, name };
    this.choice = { ...review, stamp };
    return review;
  }
  private current(items: Saved[], revision: string) {
    const found = items.find((item) => item.revision === revision);
    if (!found) throw new Error('This shortcut changed. Refresh Tools and try again.');
    if (this.running.has(found.id)) throw new Error('Close the running application first.');
    return found;
  }
  save(ticket: string, name: string, replace?: string) {
    return this.locks.run('registry', async () => {
      const choice = this.choice;
      if (!choice || choice.ticket !== ticket) throw new Error('Choose the application again before saving.');
      const items = await this.read();
      const prior = replace === undefined ? undefined : this.current(items, replace);
      if (!validLibraryName(name)) throw new Error('Enter a tool name up to 120 characters.');
      if (items.some((item) => item !== prior && libraryExecutableKey(item.path) === libraryExecutableKey(choice.path)))
        throw new Error('This application is already in Tools.');
      if ((await inspect(choice.path, this.profile)) !== choice.stamp || this.choice !== choice)
        throw new Error('The selection changed. Choose the application again.');
      const entry: Saved = {
        id: prior?.id ?? randomUUID(),
        revision: randomUUID(),
        name: name.trim(),
        path: choice.path,
        stamp: choice.stamp,
      };
      await writeJson(this.file, [entry, ...items.filter((item) => item !== prior)]);
      if (this.choice === choice) this.clear();
      return this.view(entry);
    });
  }
  forget(revision: string) {
    return this.locks.run('registry', async () => {
      const items = await this.read();
      const target = this.current(items, revision);
      await writeJson(
        this.file,
        items.filter((item) => item !== target),
      );
    });
  }
  start(revision: string) {
    return this.locks.run('registry', async () => {
      const items = await this.read();
      const item = this.current(items, revision);
      const at = new Date().toISOString();
      const remember = async (outcome: ToolOutcome) => {
        item.last = { outcome, at };
        await writeJson(this.file, [item, ...items.filter((other) => other !== item)]);
        return this.view(item);
      };
      try {
        if ((await inspect(item.path, this.profile)) !== item.stamp) return remember('changed');
      } catch (error) {
        return remember(error instanceof ToolProblem ? error.reason : 'unavailable');
      }
      try {
        const child = spawn(item.path, [], {
          cwd: dirname(item.path),
          env: desktopEnvironment(),
          shell: false,
          detached: true,
          stdio: 'ignore',
        });
        await new Promise<void>((resolve, reject) => {
          child.once('spawn', resolve);
          child.once('error', reject);
        });
        this.running.add(item.id);
        child.once('exit', (code) => {
          void this.locks
            .run('registry', async () => {
              this.running.delete(item.id);
              const latest = await this.read();
              const active = latest.find((entry) => entry.revision === revision);
              if (!active) return;
              active.last = { at, outcome: code === 0 ? 'closed' : 'failed', ...(code !== null && { code }) };
              await writeJson(this.file, latest);
            })
            .catch(() => {
              this.running.delete(item.id);
            });
        });
        child.unref();
      } catch {
        return remember('failed');
      }
      return remember('opened').catch(() => {
        throw new Error('The application started but the receipt could not be saved. Check Launcher storage.');
      });
    });
  }
}
