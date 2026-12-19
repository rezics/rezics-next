import { mutationMessage, pushLimit } from './protocol';
import { verifyDirectory } from './attestation';
import { syncPassword } from './password';
import type { Batch, Directory, Page, Receipt, Revision, SyncOverview, Profile } from './protocol';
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
  function renew(timeout = ms) {
    clearTimeout(timer);
    timer = setTimeout(cancel, timeout);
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
    const payload = JSON.stringify(body);
    // Fetch exposes no upload progress. Allow a 32 KiB/s uplink plus ten seconds
    // for the receipt. Base64 dominates large requests and is one byte per character.
    const seconds = 10 + Math.ceil((payload?.length ?? 0) / (32 * 1024));
    const attempt = timedRequest(this.controller.signal, Math.max(30, seconds) * 1000);
    try {
      const res = await fetch(this.server + '/v1' + path, {
        method,
        headers,
        body: payload,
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
      // The server sends an immediate hint. Give later attempts more time on a slow
      // connection and allow two missed ten-second heartbeats once data starts flowing.
      const stream = timedRequest(signal, Math.min(delay * 5, 25000));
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
          stream.renew(25000);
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
        // The ordinary API may be reachable even when the events connection has stalled.
        if (stream.signal.aborted && !signal.aborted) changed();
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
      [...d.members, ...(d.standby ?? [])]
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

async function send(api: Remote, d: Directory, batches: Batch[]) {
  const epoch = d.epoch;
  if (batches.length === 1) {
    const batch = batches[0]!;
    return [await api.request<Receipt>(path(d.id) + '/commits', 'POST', { epoch, batch })];
  }
  const { receipts } = await api.request<{ receipts: Receipt[] }>(path(d.id) + '/push', 'POST', {
    epoch,
    batches,
  });
  return receipts;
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

// Keep large files and atomic restores intact. Estimate the encoded payload without
// serializing a potentially large attachment a second time just to choose a group.
function estimatedBytes(batch: Batch) {
  let bytes = 128;
  for (const row of batch.revisions)
    bytes += 256 + row.ciphertext.length + 40 * row.parents.length + 256 * row.keys.length;
  return bytes;
}

function confirm(replica: Replica, sent: Batch, receipt: Receipt, actor: string, device: string) {
  if (!receipt || receipt.id !== sent.id || !Number.isSafeInteger(receipt.seq) || receipt.seq <= 0)
    throw Error('Invalid commit acknowledgement.');
  const { seq, recorded } = receipt;
  // A retry may have a different device or a narrower grant. Only a changes
  // page can tell us what information is still visible for the original write.
  if (recorded === null) return;
  if (
    seq <= replica.cursor ||
    typeof recorded !== 'string' ||
    !Number.isFinite(Date.parse(recorded)) ||
    new Date(recorded).toISOString() !== recorded
  )
    throw Error('Invalid commit acknowledgement.');
  // Another device won the race. Pull from the last contiguous receipt.
  if (seq !== replica.cursor + 1) return;
  const revisions = sent.revisions.map((row) => ({
    ...row,
    keys: [{ recipient: actor, box: ownBox(row, actor) }],
  }));
  replica.commits.push({ ...sent, revisions, seq, recorded, actor, device });
  replica.cursor = seq;
  replica.directory.head = seq;
}

async function upload(host: Platform, api: Remote, profile: Profile, r: Replica, progress: Progress) {
  const { directory: d, pending } = r;
  let goal = r.cursor;
  const blocked = new Set<string>();
  const isolated: Batch[] = [];
  const retired = new Set<Batch>();
  function isolate(batch: Batch) {
    isolated.push(batch);
    retired.add(batch);
    for (const revision of batch.revisions) blocked.add(revision.id);
  }
  const eligible = (batch: Batch) =>
    batch.revisions.every(
      (row) =>
        writable(d, profile.id, row.item) &&
        !row.parents.some((p) => blocked.has(p)) &&
        (!row.restoredFrom || !blocked.has(row.restoredFrom)),
    );
  let failure: Refused | undefined;
  let singlesThrough = 0;
  let index = 0;
  while (index < pending.length) {
    progress({ phase: 'upload', completed: index, total: pending.length });
    const group: Batch[] = [];
    let bytes = 0;
    const stop = Math.min(pending.length, index + (index < singlesThrough ? 1 : pushLimit));
    for (let i = index; i < stop; i++) {
      const batch = pending[i]!;
      if (!eligible(batch)) break;
      bytes += estimatedBytes(batch);
      if (group.length && bytes > 256 * 1024) break;
      group.push(await prepare(host, profile, d, batch));
    }
    if (!group.length) {
      isolate(pending[index++]!);
      continue;
    }
    try {
      const receipts = await send(api, d, group);
      if (!Array.isArray(receipts) || receipts.length !== group.length)
        throw Error('Incomplete commit acknowledgement.');
      for (let i = 0; i < group.length; i++) {
        const receipt = receipts[i]!;
        confirm(r, group[i]!, receipt, profile.id, api.device);
        // The detached queue is only committed once any gap up to goal has been read.
        retired.add(pending[index + i]!);
        goal = Math.max(goal, receipt.seq);
      }
      index += group.length;
    } catch (error) {
      if (!(error instanceof Refused) || ![400, 403, 410, 413].includes(error.status)) throw error;
      if (group.length > 1) {
        // The transaction rolled back. Retry only this window individually to identify
        // the refusal and keep its transitive dependants out of subsequent requests.
        singlesThrough = index + group.length;
      } else if (error.status === 400) {
        failure = error;
        break;
      } else {
        isolate(pending[index++]!);
      }
    }
  }
  if (retired.size) r.pending = pending.filter((b) => !retired.has(b));
  return { goal, isolated, failure };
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
  onEmergency?: (rows: SyncOverview['emergency']) => Promise<Checkpoints | undefined>,
) {
  // Share immutable ciphertext across snapshots. Clone only arrays that the cursor can append to.
  const next: Disk = { ...source, profile: { ...source.profile! }, unsent: [...(source.unsent ?? [])] };
  const profile = next.profile!;
  const {
    profile: identity,
    devices,
    directories: known,
    recovery,
    emergency,
  } = await api.request<SyncOverview>('/sync');
  await syncPassword(next, identity, api, unlocked);
  if (
    next.trust?.server === api.server &&
    !recovery.trusted.some((t) => t.device === next.device && t.id === next.trust!.id)
  )
    delete next.trust;
  next.emergency = emergency;
  const noticesChanged = JSON.stringify(source.emergency ?? []) !== JSON.stringify(emergency ?? []);
  // Surface requests even when a later vault download stalls or fails.
  if (noticesChanged && onEmergency) checkpoints = await onEmergency(emergency);
  const publish = unlocked ? next.replicas.filter((r) => !r.published) : [];
  for (const r of publish) {
    await api.request(path(r.directory.id), 'PUT', { destroyKey: r.directory.destroyKey });
  }
  const directories = publish.length ? await api.request<Directory[]>('/vaults') : known;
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
    const { goal, isolated, failure } = await upload(host, api, profile, r, progress);
    if (failure) failures.push(failure);
    if (isolated.length) (next.unsent ??= []).push({ directory: d, batches: isolated });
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
  if (!failures.length) next.lastSync = new Date().toISOString();
  const dirty =
    (noticesChanged && !onEmergency) ||
    source.trust !== next.trust ||
    source.passwordChange !== next.passwordChange ||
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
  return { next, devices, recovery, dirty, error: failures[0] };
}
