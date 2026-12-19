import { mutationMessage } from './protocol';
import { verifyDirectory } from './attestation';
import type { Batch, Directory, Page, Revision, Device, Profile } from './protocol';
import type { Transfer } from './client';
import type { Checkpoints, Disk, Replica } from './storage';
import type { Platform } from './ports';
import { context, ownBox } from './history';

export class Refused extends Error {
  constructor(readonly status: number) {
    super(
      (
        {
          400: 'The server rejected this change.',
          401: 'Sign in again to sync.',
          403: 'Access denied. Check device access.',
          404: 'No matching record.',
          409: 'The vault changed. Sync and try again.',
          410: 'This record was destroyed or the request expired.',
          413: 'This batch exceeds the server upload size.',
          423: 'This device was revoked. Approve a new pairing to reconnect.',
        } as Record<number, string>
      )[status] ?? 'The sync server is unavailable.',
    );
  }
}
export function endpoint(value: string) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    )
  )
    throw Error('Enter an HTTPS server origin.');
  return url.origin;
}
// Older mobile webviews support AbortController before AbortSignal.any. Link each attempt
// to the device session until the response body is consumed, including long-running streams.
function timedRequest(session: AbortSignal, ms: number) {
  const attempt = new AbortController();
  const cancel = () => attempt.abort();
  let timer: ReturnType<typeof setTimeout>;
  function renew() {
    clearTimeout(timer);
    timer = setTimeout(cancel, ms);
  }
  if (session.aborted) cancel();
  else {
    session.addEventListener('abort', cancel, { once: true });
    renew();
  }
  return {
    signal: attempt.signal,
    renew,
    dispose() {
      clearTimeout(timer);
      session.removeEventListener('abort', cancel);
    },
  };
}

export class Remote {
  readonly controller = new AbortController();
  constructor(
    readonly server: string,
    readonly device: string,
    readonly token?: string,
    readonly signer?: Platform,
  ) {}
  headers() {
    const result = new Headers({ 'X-Vault-Device': this.device });
    if (this.token) result.set('Authorization', 'Bearer ' + this.token);
    return result;
  }
  async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const headers = this.headers();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (this.signer && method !== 'GET' && !path.startsWith('/login/')) {
      const message = await mutationMessage(this.device, method, '/v1' + path, body);
      headers.set('X-Vault-Proof', await this.signer.attest(message));
    }
    const attempt = timedRequest(this.controller.signal, 30000);
    try {
      const res = await fetch(this.server + '/v1' + path, {
        method,
        headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: attempt.signal,
      });
      if (!res.ok) throw new Refused(res.status);
      if (res.body && path.includes('/changes?')) {
        // A mobile download can take much longer than one timeout. Measure silence
        // between bytes and keep the session cancellation attached through the last chunk.
        attempt.renew();
        const body = res.body.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, controller) {
              if (chunk.byteLength) attempt.renew();
              controller.enqueue(chunk);
            },
          }),
        );
        return await new Response(body).json();
      }
      return await res.json();
    } finally {
      attempt.dispose();
    }
  }
  async listen(changed: () => void) {
    const signal = this.controller.signal;
    let delay = 1000;
    while (!signal.aborted) {
      // Ten-second heartbeats let us recover even when a network change never closes the socket.
      const stream = timedRequest(signal, 25000);
      try {
        const res = await fetch(this.server + '/v1/events', {
          headers: this.headers(),
          signal: stream.signal,
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        });
        if (res.status === 401 || res.status === 403 || res.status === 423) {
          changed();
          return;
        }
        if (!res.ok || !res.body) throw new Refused(res.status);
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = '';
        while (!signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          stream.renew();
          buffer += value;
          const lines = buffer.split('\n');
          buffer = lines.pop()!;
          if (lines.some((line) => line.startsWith('data:'))) changed();
          if (buffer.length > 4096) {
            await reader.cancel();
            break;
          }
          delay = 1000;
        }
      } catch {
        /* Polling remains active on servers without a streaming connection. */
      } finally {
        stream.dispose();
      }
      if (!signal.aborted) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(finish, delay + Math.random() * 500);
          function finish() {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
          }
          signal.addEventListener('abort', finish, { once: true });
        });
      }
      delay = Math.min(60000, delay * 2);
    }
  }
}
export const path = (id: string) => '/vaults/' + encodeURIComponent(id);
export function recipients(d: Directory, item: string) {
  return Array.from(
    new Map(
      d.members
        .filter((m) => m.item === null || m.item === item)
        .map((m) => [m.id, { id: m.id, publicKey: m.publicKey }]),
    ).values(),
  );
}
export const writable = (d: Directory, profile: string, item: string) =>
  d.members.some((m) => m.id === profile && m.write && (m.item === null || m.item === item));

async function prepare(host: Platform, profile: Profile, d: Directory, b: Batch): Promise<Batch> {
  const revisions: Revision[] = [];
  for (const r of b.revisions) {
    if (!writable(d, profile.id, r.item)) throw new Refused(403);
    const keys = [];
    for (const member of recipients(d, r.item)) {
      const prior = r.keys.find((k) => k.recipient === member.id);
      const box = prior?.box ?? (await host.rebox(context(d.id, b, r), ownBox(r, profile.id), member));
      keys.push({ recipient: member.id, box });
    }
    revisions.push({ ...r, keys });
  }
  return { ...b, revisions };
}

type Progress = (transfer: Transfer) => void;
async function pull(api: Remote, replica: Replica, goal: number, progress: Progress, checkpoints?: Checkpoints) {
  const start = replica.cursor;
  const part = checkpoints?.resume(replica.directory.id);
  if (part && part.directory.epoch === replica.directory.epoch) {
    if (part.base !== start || part.cursor > goal)
      throw Error('Server history changed during download. Local copy retained.');
    const accepted = new Set<string>();
    for (const commit of part.commits) {
      replica.commits.push(commit);
      accepted.add(commit.id);
    }
    replica.pending = replica.pending.filter((b) => !accepted.has(b.id));
    replica.cursor = part.cursor;
  }
  const { directory: d } = replica;
  while (replica.cursor < goal) {
    progress({ phase: 'download', completed: replica.cursor - start, total: goal - start });
    let page: Page;
    try {
      page = await api.request<Page>(path(d.id) + '/changes?after=' + replica.cursor + '&epoch=' + d.epoch);
    } catch (error) {
      // Between listing and reading a vault, its owner can revoke our grant or erase it.
      // Relist before discarding a replica or interrupting any other vault.
      if (error instanceof Refused && (error.status === 403 || error.status === 410)) throw new Refused(409);
      throw error;
    }
    if (page.epoch !== d.epoch) throw new Refused(409);
    if (
      !Number.isSafeInteger(page.next) ||
      !Number.isSafeInteger(page.head) ||
      page.next <= replica.cursor ||
      page.next > page.head ||
      page.head < goal
    )
      throw Error('Sync cursor moved backwards. Local history retained.');
    const after = replica.cursor;
    for (const c of page.commits) {
      if (!Number.isSafeInteger(c.seq) || c.seq <= replica.cursor || c.seq > page.next)
        throw Error('Invalid commit sequence.');
      replica.commits.push(c);
      replica.cursor = c.seq;
    }
    const accepted = new Set(page.commits.map((c) => c.id));
    replica.pending = replica.pending.filter((b) => !accepted.has(b.id));
    replica.cursor = page.next;
    // Keep the last page in the same transaction as promotion and queue acknowledgement.
    if (page.next < goal) await checkpoints?.append(d, after, page);
    // Do not allow owner decisions at a server head beyond the contents actually reviewed.
    d.head = page.next;
  }
}

// Network work runs on a detached snapshot. A competing local write wins the CAS and the next
// pull reconciles any accepted operation by id, including a lost HTTP acknowledgement.
export async function synchronize(
  host: Platform,
  api: Remote,
  source: Disk,
  unlocked: boolean,
  progress: Progress = () => {},
  checkpoints?: Checkpoints,
) {
  // Share immutable ciphertext across snapshots. Clone only arrays that the cursor can append to.
  const next: Disk = { ...source, profile: { ...source.profile! }, unsent: [...(source.unsent ?? [])] };
  const profile = next.profile!;
  const identity = await api.request<Profile>('/profile');
  if (
    identity.id !== profile.id ||
    identity.publicKey !== profile.publicKey ||
    identity.signingKey !== profile.signingKey
  )
    throw Error('This account belongs to another profile.');
  if (next.previousKey && unlocked) {
    await api.request('/profile/key', 'PUT', { previous: next.previousKey, wrappedKey: profile.wrappedKey });
    delete next.previousKey;
  } else if (!next.previousKey && profile.wrappedKey !== identity.wrappedKey) {
    profile.wrappedKey = identity.wrappedKey;
  }
  for (const r of next.replicas)
    if (!r.published && unlocked) {
      await api.request(path(r.directory.id), 'PUT', { destroyKey: r.directory.destroyKey });
    }
  const directories = await api.request<Directory[]>('/vaults');
  const replicas: Replica[] = [];
  const failures: Error[] = [];
  for (const d of directories) {
    const old = next.replicas.find((r) => r.directory.id === d.id);
    if (
      old &&
      (old.directory.destroyKey !== d.destroyKey ||
        old.directory.owner !== d.owner ||
        old.cursor > d.head ||
        old.directory.epoch > d.epoch)
    )
      throw Error('Server history changed unexpectedly. Local copy retained.');
    const part = checkpoints?.resume(d.id);
    if (
      part &&
      (part.directory.owner !== d.owner || part.directory.destroyKey !== d.destroyKey || part.directory.epoch > d.epoch)
    )
      throw Error('The vault identity changed during download.');
    await verifyDirectory(host, profile, d, old?.directory ?? part?.directory);
    const rescan = !old || old.directory.epoch !== d.epoch;
    const r: Replica = {
      directory: d,
      published: true,
      cursor: rescan ? 0 : old.cursor,
      commits: rescan ? [] : old.commits.slice(),
      pending: old?.pending.slice() ?? [],
    };
    await pull(api, r, d.head, progress, checkpoints);
    replicas.push(r);
    if (!unlocked) continue;
    let goal = r.cursor;
    const blocked = new Set<string>();
    const isolated: Batch[] = [];
    const retired = new Set<Batch>();
    function isolate(batch: Batch) {
      isolated.push(batch);
      retired.add(batch);
      for (const revision of batch.revisions) blocked.add(revision.id);
    }
    for (const [index, b] of r.pending.entries()) {
      progress({ phase: 'upload', completed: index, total: r.pending.length });
      // Preserve atomic restores and isolate only the transitive dependants of a refusal.
      if (
        b.revisions.some(
          (r) => r.parents.some((p) => blocked.has(p)) || (r.restoredFrom && blocked.has(r.restoredFrom)),
        )
      ) {
        isolate(b);
        continue;
      }
      try {
        const batch = await prepare(host, profile, d, b);
        const { seq } = await api.request<{ seq: number }>(path(d.id) + '/commits', 'POST', { epoch: d.epoch, batch });
        if (!Number.isSafeInteger(seq) || seq <= 0) throw Error('Invalid commit acknowledgement.');
        // A grant change can hide an already accepted commit after a lost acknowledgement.
        // Its idempotent receipt is then the only acknowledgement available to this writer.
        if (seq <= r.cursor) retired.add(b);
        goal = Math.max(goal, seq);
      } catch (e) {
        if (e instanceof Refused && [403, 410, 413].includes(e.status)) {
          isolate(b);
          continue;
        }
        if (e instanceof Refused && e.status === 400) {
          failures.push(e);
          break;
        }
        throw e;
      }
    }
    if (isolated.length) (next.unsent ??= []).push({ directory: d, batches: isolated });
    if (retired.size) r.pending = r.pending.filter((b) => !retired.has(b));
    await pull(api, r, goal, progress);
  }
  // Do not discard isolated edits when access is withdrawn. Keep the author's sealed work in
  // the encrypted backup, outside the shared views, and never resubmit under different authority.
  for (const r of next.replicas)
    if (!directories.some((d) => d.id === r.directory.id)) {
      if (!r.published && !unlocked) {
        replicas.push(r);
        continue;
      }
      if (!r.published) throw Error('Could not confirm vault creation. Local history retained.');
      if (r.pending.length) (next.unsent ??= []).push({ directory: r.directory, batches: r.pending });
      if (r.directory.owner === profile.id && r.published) {
        // Distinguish a verified destruction from a server with an incomplete backup.
        try {
          await api.request(path(r.directory.id) + '/changes?after=0&epoch=' + r.directory.epoch);
          throw new Refused(409);
        } catch (e) {
          if (!(e instanceof Refused && e.status === 410))
            throw Error('An owned vault is missing. Local copy retained.');
        }
      }
    }
  next.replicas = replicas;
  const devices = await api.request<Device[]>('/devices');
  if (!failures.length) next.lastSync = new Date().toISOString();
  const dirty =
    source.previousKey !== next.previousKey ||
    source.profile?.wrappedKey !== profile.wrappedKey ||
    next.replicas.length !== source.replicas.length ||
    next.replicas.some((r) => {
      const old = source.replicas.find((x) => x.directory.id === r.directory.id);
      return (
        !old?.published ||
        r.cursor !== old.cursor ||
        r.directory.epoch !== old.directory.epoch ||
        r.pending.length !== old.pending.length
      );
    });
  return { next, devices, dirty, error: failures[0] };
}
