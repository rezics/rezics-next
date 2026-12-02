import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { OfflineBookOwner } from './offline-book-store';

type CookieBinding = Readonly<{ fingerprint: string | null; expiresAt: number | null }>;

export type ResolvedOfflineBookAuthority = CookieBinding &
  Readonly<{
    state: 'online' | 'offline';
    owner: Readonly<OfflineBookOwner>;
    generation: number;
  }>;

export type OfflineBookAuthorityObservation = ResolvedOfflineBookAuthority | Readonly<{ state: 'unavailable' }>;

type Options = {
  origin: string;
  bindingFile: string;
  readCookie: () => Promise<Readonly<{ value: string; expiresAt: number }> | null | undefined>;
  fetchViewer: (url: string, signal: AbortSignal) => Promise<Response>;
};

type Binding = {
  version: 1;
  origin: string;
  account: string;
  fingerprint: string | null;
};

const unavailable = Object.freeze({ state: 'unavailable' } as const);
const noCookie = Object.freeze({ fingerprint: null, expiresAt: null });
const maximumAuthorityBytes = 1_024;
const viewerReadTimeout = 5_000;
const cookieId = /^[A-Za-z0-9_-]{43}$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const disconnected =
  /^net::ERR_(?:INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|CONNECTION_REFUSED|CONNECTION_TIMED_OUT)$/u;

/** A native observation ties offline access to the exact issuing origin and current Website session. */
export class OfflineBookAuthority {
  private readonly origin: string;
  private readonly viewerUrl: string;
  private readonly bindingFile: string;
  private readonly readCookie: Options['readCookie'];
  private readonly fetchViewer: Options['fetchViewer'];
  private generation = 0;
  private current: ResolvedOfflineBookAuthority | undefined;
  private pending: Promise<OfflineBookAuthorityObservation> | undefined;
  private cookieLifetime = new AbortController();
  private bindingEnabled = true;

  constructor({ origin, bindingFile, readCookie, fetchViewer }: Options) {
    const site = new URL(origin);
    if (site.origin !== origin || (site.protocol !== 'https:' && site.protocol !== 'http:'))
      throw new TypeError('Expected an exact Website origin.');
    this.origin = origin;
    this.viewerUrl = origin + '/_desktop/book-download-viewer';
    this.bindingFile = bindingFile;
    this.readCookie = readCookie;
    this.fetchViewer = fetchViewer;
  }

  resolve(): Promise<OfflineBookAuthorityObservation> {
    if (this.pending) return this.pending;
    const pending: Promise<OfflineBookAuthorityObservation> = this.observe(
      this.generation,
      this.cookieLifetime.signal,
    ).finally(() => {
      if (this.pending === pending) this.pending = undefined;
    });
    this.pending = pending;
    return pending;
  }

  async stillCurrent(observation: OfflineBookAuthorityObservation): Promise<boolean> {
    if (observation.state === 'unavailable' || observation.generation !== this.generation) return false;
    const signal = this.readSignal(this.cookieLifetime.signal);
    const cookie = await this.readCookieBinding(signal);
    const current = this.current;
    return (
      current !== undefined &&
      !signal.aborted &&
      observation.generation === this.generation &&
      sameCookieBinding(observation, cookie) &&
      sameCookieBinding(observation, current) &&
      observation.owner.origin === current.owner.origin &&
      observation.owner.account === current.owner.account &&
      observation.state === current.state
    );
  }

  /** A/A cookie replacement events also retire work already waiting on the old observation. */
  invalidate(): void {
    const lifetime = this.cookieLifetime;
    this.generation++;
    this.current = undefined;
    this.pending = undefined;
    this.cookieLifetime = new AbortController();
    this.disarmBinding();
    lifetime.abort();
  }

  private async observe(generation: number, lifetime: AbortSignal): Promise<OfflineBookAuthorityObservation> {
    const signal = this.readSignal(lifetime);
    const cookie = await this.readCookieBinding(signal);
    if (generation !== this.generation) return unavailable;
    if (signal.aborted) return this.reject(generation);
    if (!cookie) return this.reject(generation, true);
    const { fingerprint } = cookie;

    let response: Response;
    try {
      response = await abortable(this.fetchViewer(this.viewerUrl, signal), signal);
    } catch (error) {
      const mayReadOffline = !signal.aborted && error instanceof Error && disconnected.test(error.message);
      if (!mayReadOffline || !(await this.sameCookie(generation, cookie, signal))) return this.reject(generation);
      const binding = this.bindingEnabled ? readBinding(this.bindingFile, this.origin) : undefined;
      return binding?.fingerprint === fingerprint
        ? this.publish('offline', binding.account, cookie)
        : this.reject(generation);
    }

    const account = await this.responseAccount(response, fingerprint, signal).catch(() => undefined);
    if (!(await this.sameCookie(generation, cookie, signal))) return this.reject(generation);
    if (account === undefined) return this.reject(generation, true);
    if (account === 'anonymous' && fingerprint !== null) {
      this.disarmBinding();
    } else {
      this.rememberBinding({ version: 1, origin: this.origin, account, fingerprint });
    }
    return this.publish('online', account, cookie);
  }

  private async responseAccount(
    response: Response,
    fingerprint: string | null,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    const cache = new Set(
      response.headers
        .get('cache-control')
        ?.toLowerCase()
        .split(',')
        .map((part) => part.trim()),
    );
    if (
      response.status !== 200 ||
      response.redirected ||
      (response.url && response.url !== this.viewerUrl) ||
      response.headers.get('x-rezics-book-download-viewer') !== '1' ||
      !cache.has('private') ||
      !cache.has('no-store') ||
      cache.has('public')
    ) {
      void response.body?.cancel().catch(() => {});
      return;
    }
    const viewer = await readViewer(response, signal);
    if (!record(viewer)) return;
    if (viewer.state === 'signed-out' && Object.keys(viewer).length === 1) return 'anonymous';
    if (
      fingerprint !== null &&
      viewer.state === 'signed-in' &&
      Object.keys(viewer).length === 2 &&
      typeof viewer.subject === 'string' &&
      viewer.subject.length > 0 &&
      viewer.subject.length <= 256 &&
      viewer.subject === viewer.subject.trim() &&
      !/[\u0000-\u001f\u007f]/u.test(viewer.subject)
    )
      return this.digest('account', viewer.subject);
  }

  private async sameCookie(generation: number, cookie: CookieBinding, signal: AbortSignal): Promise<boolean> {
    if (generation !== this.generation) return false;
    const latest = await this.readCookieBinding(signal);
    return !signal.aborted && generation === this.generation && sameCookieBinding(cookie, latest);
  }

  private readSignal(lifetime: AbortSignal): AbortSignal {
    return AbortSignal.any([lifetime, AbortSignal.timeout(viewerReadTimeout)]);
  }

  private async readCookieBinding(signal: AbortSignal): Promise<CookieBinding | undefined> {
    try {
      const cookie = await abortable(this.readCookie(), signal);
      if (cookie === null) return noCookie;
      if (cookie && cookieId.test(cookie.value) && Number.isFinite(cookie.expiresAt) && cookie.expiresAt > Date.now())
        return { fingerprint: this.digest('cookie', cookie.value), expiresAt: cookie.expiresAt };
    } catch {
      // A failed or ambiguous cookie read is not a signed-out observation.
    }
  }

  private digest(kind: 'cookie' | 'account', value: string): string {
    return createHash('sha256')
      .update(JSON.stringify([kind, this.origin, value]))
      .digest('hex');
  }

  private publish(
    state: ResolvedOfflineBookAuthority['state'],
    account: string,
    cookie: CookieBinding,
  ): OfflineBookAuthorityObservation {
    if (cookie.expiresAt !== null && cookie.expiresAt <= Date.now()) return this.reject(this.generation, true);
    const previous = this.current;
    if (
      previous &&
      (!sameCookieBinding(previous, cookie) || previous.owner.account !== account || previous.state !== state)
    )
      this.generation++;
    const observation = Object.freeze({
      state,
      owner: Object.freeze({ origin: this.origin, account }),
      generation: this.generation,
      ...cookie,
    });
    this.current = observation;
    return observation;
  }

  private reject(generation: number, disarm = false): OfflineBookAuthorityObservation {
    if (generation === this.generation) {
      if (disarm) this.disarmBinding();
      if (this.current) this.generation++;
      this.current = undefined;
    }
    return unavailable;
  }

  private disarmBinding(): void {
    this.bindingEnabled = false;
    try {
      rmSync(this.bindingFile, { force: true });
    } catch {
      // Keep this process closed when the private profile cannot be updated.
    }
  }

  private rememberBinding(binding: Binding): void {
    try {
      writeBinding(this.bindingFile, binding);
      this.bindingEnabled = true;
    } catch {
      this.disarmBinding();
    }
  }
}

async function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  let remove: (() => void) | undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    else {
      const stop = () => reject(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
      remove = () => signal.removeEventListener('abort', stop);
    }
  });
  try {
    return await Promise.race([work, stopped]);
  } finally {
    remove?.();
  }
}

async function readViewer(response: Response, signal: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const bytes = new Uint8Array(maximumAuthorityBytes);
  let length = 0;
  try {
    for (;;) {
      const chunk = await abortable(reader.read(), signal);
      if (chunk.done) break;
      if (length + chunk.value.length > bytes.length) return;
      bytes.set(chunk.value, length);
      length += chunk.value.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return;
  } finally {
    void reader.cancel().catch(() => {});
  }
}

function readBinding(path: string, origin: string): Binding | undefined {
  try {
    if (!lstatSync(path).isFile()) return;
    const file = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const info = fstatSync(file);
      if (!info.isFile() || (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) return;
      const bytes = Buffer.alloc(maximumAuthorityBytes + 1);
      let length = 0;
      while (length < bytes.length) {
        const count = readSync(file, bytes, length, bytes.length - length, null);
        if (count === 0) break;
        length += count;
      }
      if (length > maximumAuthorityBytes) return;
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
      if (!record(value) || Object.keys(value).length !== 4 || value.version !== 1 || value.origin !== origin) return;
      const { account, fingerprint } = value;
      if (account === 'anonymous' && fingerprint === null) return { version: 1, origin, account, fingerprint };
      if (
        typeof account === 'string' &&
        sha256.test(account) &&
        typeof fingerprint === 'string' &&
        sha256.test(fingerprint)
      )
        return { version: 1, origin, account, fingerprint };
    } finally {
      closeSync(file);
    }
  } catch {
    // Malformed or missing local bindings cannot admit an offline owner.
  }
}

function writeBinding(path: string, binding: Binding): void {
  const parent = dirname(path);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const temporary = join(parent, `.book-viewer-${randomUUID()}.tmp`);
  const file = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(file, JSON.stringify(binding), 'utf8');
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

function sameCookieBinding(expected: CookieBinding, actual: CookieBinding | undefined): boolean {
  return (
    actual !== undefined &&
    expected.fingerprint === actual.fingerprint &&
    expected.expiresAt === actual.expiresAt &&
    (actual.expiresAt === null || actual.expiresAt > Date.now())
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
