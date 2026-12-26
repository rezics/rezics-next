import { proveSession } from './session-key';
import { audience, mutationMessage, pushLimit } from './protocol';
import { verifyDirectory } from './attestation';
import { syncPassword } from './password';
import type { Batch, Commit, Directory, Page, Receipt, SyncOverview, Profile } from './protocol';
import type { PairingAccount, Transfer } from './client';
import { log, root, type Reader, type Disk, type Replica } from './storage';
import { downloadObjects, uploadObjects } from './objects';
import type { Platform } from './ports';
import { ownBox } from './history';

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
          412: 'The reviewed versions changed. Recover the private draft to review it again.',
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

export class AccountChanged extends Error {
  constructor() {
    super('Sync paused. Sign in with the paired REZICS Account or disconnect this device. Your local data stays here.');
  }
}

export async function checkAccount(account: PairingAccount, signal: AbortSignal) {
  if (!account.subject || (await account.current(signal)) !== account.subject) throw new AccountChanged();
  signal.throwIfAborted();
}

export class Remote {
  readonly controller = new AbortController();
  constructor(
    readonly server: string,
    readonly device: string,
    readonly token?: string,
    readonly signer?: Platform,
    readonly account?: PairingAccount,
  ) {}
  async headers(method: string, path: string, body?: unknown) {
    const result = new Headers({ 'X-Vault-Device': this.device });
    if (this.token) result.set('Authorization', 'Bearer ' + this.token);
    await proveSession(result, this.server, this.device, this.token, method, '/v1' + path, body);
    return result;
  }
  async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    if (this.account) await checkAccount(this.account, this.controller.signal);
    const headers = await this.headers(method, path, body);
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
      if (res.body && method === 'GET' && (path.includes('/changes?') || path.includes('/objects/'))) {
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
    const { account } = this;
    const signal = this.controller.signal;
    let delay = 1000;
    while (!signal.aborted) {
      // The server sends an immediate hint. Give later attempts more time on a slow
      // connection and allow two missed ten-second heartbeats once data starts flowing.
      const wait = Math.min(delay * 5, 25000);
      const stream = timedRequest(signal, account ? 30000 : wait);
      try {
        if (account) {
          await checkAccount(account, stream.signal);
          stream.renew(wait);
        }
        const res = await fetch(this.server + '/v1/events', {
          headers: await this.headers('GET', '/events'),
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
      } catch (error) {
        if (error instanceof AccountChanged) changed();
        // Polling remains active on servers without a streaming connection.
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

// Offline approval covers the recipients already sealed into this revision.
// Revocation can narrow delivery. An added reader needs a new human decision,
// even for a registration or password saved before the access change arrived.
function prepare(d: Directory, batch: Batch): Batch | undefined {
  const revisions = [];
  for (const row of batch.revisions) {
    const approved = new Map(row.keys.map((key) => [key.recipient, key]));
    const keys = [];
    for (const member of recipients(d, row.item)) {
      const key = approved.get(member.id);
      if (!key) return;
      keys.push(key);
    }
    revisions.push({ ...row, keys });
  }
  return { ...batch, revisions };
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
async function pull(api: Remote, replica: Replica, goal: number, progress: Progress, reader: Reader) {
  const start = replica.cursor;
  const part = reader.store.resume(replica.directory.id);
  if (part && part.directory.epoch === replica.directory.epoch) {
    if (part.cursor > goal || (part.base !== start && part.cursor !== start))
      throw Error('Server history changed during download. Local copy retained.');
    replica.commits = part.commits;
    replica.cursor = part.cursor;
  }
  const { directory: d } = replica;
  while (replica.cursor < goal) {
    progress({ phase: 'download', completed: replica.cursor - start, total: goal - start });
    let page: Page;
    try {
      page = await api.request<Page>(path(d.id) + '/changes?after=' + replica.cursor + '&epoch=' + d.epoch);
      if (page.epoch !== d.epoch) throw new Refused(409);
      await downloadObjects(reader.objects, api, d.id, page.commits, progress);
    } catch (error) {
      // Between listing and reading a vault, its owner can revoke our grant or erase it.
      // Relist before discarding a replica or interrupting any other vault.
      if (error instanceof Refused && (error.status === 403 || error.status === 410)) throw new Refused(409);
      throw error;
    }
    if (
      !Number.isSafeInteger(page.next) ||
      !Number.isSafeInteger(page.head) ||
      page.next <= replica.cursor ||
      page.next > page.head ||
      page.head < goal
    )
      throw Error('Sync cursor moved backwards. Local history retained.');
    let last = replica.cursor;
    for (const c of page.commits) {
      if (!Number.isSafeInteger(c.seq) || c.seq <= last || c.seq > page.next) throw Error('Invalid commit sequence.');
      last = c.seq;
    }
    await reader.store.checkpoint(reader.disk, replica, page);
    // Do not allow owner decisions at a server head beyond the contents actually reviewed.
    d.head = page.next;
  }
}

// Keep large files and atomic restores intact. Estimate the encoded payload without
// serializing a potentially large attachment a second time just to choose a group.
function estimatedBytes(batch: Batch) {
  let bytes = 128;
  for (const row of batch.revisions)
    bytes +=
      256 + row.ciphertext.length + 40 * row.parents.length + 256 * row.keys.length + 48 * (row.chunks?.length ?? 0);
  return bytes;
}

function confirm(cursor: number, sent: Batch, receipt: Receipt, actor: string, device: string) {
  if (!receipt || receipt.id !== sent.id || !Number.isSafeInteger(receipt.seq) || receipt.seq <= 0)
    throw Error('Invalid commit acknowledgement.');
  const { seq, recorded } = receipt;
  // A retry may have a different device or a narrower grant. Only a changes
  // page can tell us what information is still visible for the original write.
  if (recorded === null) return;
  if (
    seq <= cursor ||
    typeof recorded !== 'string' ||
    !Number.isFinite(Date.parse(recorded)) ||
    new Date(recorded).toISOString() !== recorded
  )
    throw Error('Invalid commit acknowledgement.');
  // Another device won the race. Pull from the last contiguous receipt.
  if (seq !== cursor + 1) return;
  const revisions = sent.revisions.map((row) => ({
    ...row,
    keys: [{ recipient: actor, box: ownBox(row, actor) }],
  }));
  return { ...sent, revisions, seq, recorded, actor, device };
}

// Read the immutable source queue in order. Only a bounded upload window lives in memory.
// A refusal and all dependent edits go to a private, encrypted recovery log.
async function upload(
  api: Remote,
  profile: Profile,
  r: Replica,
  progress: Progress,
  reader: Reader,
  unlocked: boolean,
) {
  const { directory: d, pending } = r;
  const isolated = log(),
    retained = log();
  const blocked = root(isolated) + 'blocked/';
  let failure: Refused | undefined;
  let group: Batch[] = [],
    bytes = 0,
    completed = 0;
  async function isolate(batch: Batch) {
    await reader.append(isolated, [batch]);
    await reader.store.stage(
      reader.disk,
      isolated,
      batch.revisions.map((v) => [blocked + v.id, '1']),
    );
  }
  async function eligible(batch: Batch) {
    if (!batch.revisions.every((v) => writable(d, profile.id, v.item)) || !prepare(d, batch)) return false;
    if (
      batch.review &&
      (batch.review.epoch !== d.epoch ||
        batch.review.audience !==
          (await audience(
            d,
            batch.revisions.map((v) => v.item),
          )))
    )
      return false;
    if (!isolated.length) return true;
    const dependencies = batch.revisions.flatMap((v) => [...v.parents, ...(v.restoredFrom ? [v.restoredFrom] : [])]);
    return !(await reader.rows(dependencies.map((id) => blocked + id))).size;
  }
  async function publish(batches: Batch[]): Promise<void> {
    if (failure) return reader.append(retained, batches);
    const prepared: Batch[] = [];
    for (const b of batches) {
      const approved = prepare(d, b);
      if (!approved) throw Error('Review the current readers before uploading.');
      prepared.push(approved);
    }
    let receipts: Receipt[];
    try {
      await uploadObjects(reader.objects, api, d.id, prepared, progress);
      receipts = await send(api, d, prepared);
    } catch (error) {
      if (!(error instanceof Refused) || ![400, 403, 410, 412, 413].includes(error.status)) throw error;
      if (batches.length > 1) {
        for (const b of batches) {
          if (failure || (await eligible(b))) await publish([b]);
          else await isolate(b);
        }
      } else if (error.status === 400) {
        failure = error;
        await reader.append(retained, batches);
      } else await isolate(batches[0]!);
      return;
    }
    if (!Array.isArray(receipts) || receipts.length !== prepared.length)
      throw Error('Incomplete commit acknowledgement.');
    let cursor = r.cursor,
      goal = cursor;
    const commits: Commit[] = [];
    for (let i = 0; i < prepared.length; i++) {
      const receipt = receipts[i]!;
      const commit = confirm(cursor, prepared[i]!, receipt, profile.id, api.device);
      if (commit) {
        commits.push(commit);
        cursor = commit.seq;
      }
      goal = Math.max(goal, receipt.seq);
    }
    if (commits.length) {
      await reader.store.checkpoint(reader.disk, r, { epoch: d.epoch, commits, next: cursor, head: goal });
      d.head = cursor;
    }
    if (goal > cursor) await pull(api, r, goal, progress, reader);
  }
  async function flush() {
    if (!group.length) return;
    progress({ phase: 'upload', completed: completed - group.length, total: pending.length });
    await publish(group);
    group = [];
    bytes = 0;
  }
  for await (const b of reader.batches(pending)) {
    if (await reader.contains(r.commits, b.id)) {
      completed++;
      continue;
    }
    const size = estimatedBytes(b);
    if (group.length >= pushLimit || bytes + size > 256 * 1024 || !(await eligible(b))) await flush();
    completed++;
    if (!unlocked || failure) await reader.append(retained, [b]);
    else if (!(await eligible(b))) await isolate(b);
    else {
      group.push(b);
      bytes += size;
    }
  }
  await flush();
  r.pending = retained;
  return { isolated, failure };
}

// Network work runs on a detached snapshot. A competing local write wins the CAS and the next
// pull reconciles any accepted operation by id, including a lost HTTP acknowledgement.
export async function synchronize(
  host: Platform,
  api: Remote,
  source: Disk,
  unlocked: boolean,
  reader: Reader,
  progress: Progress = () => {},
  onEmergency?: (rows: SyncOverview['emergency']) => Promise<Reader>,
) {
  // Publish only complete replicas. Ciphertext stays in the store throughout the exchange.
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
  if (noticesChanged && onEmergency) reader = await onEmergency(emergency);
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
      ((old.directory.destroyKey !== d.destroyKey && (old.published || d.id !== profile.id)) ||
        old.directory.owner !== d.owner ||
        old.cursor > d.head ||
        old.directory.epoch > d.epoch)
    )
      throw Error('Server history changed unexpectedly. Local copy retained.');
    if (d.id === profile.id && next.organizationKey && d.destroyKey !== next.organizationKey)
      delete next.organizationKey;
    const part = reader.store.resume(d.id);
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
      commits: rescan ? log() : old.commits,
      pending: old?.pending ?? log(),
    };
    await pull(api, r, d.head, progress, reader);
    replicas.push(r);
    if (!r.pending.length || (!unlocked && !rescan && r.cursor === old?.cursor)) continue;
    const { isolated, failure } = await upload(api, profile, r, progress, reader, unlocked);
    if (failure) failures.push(failure);
    if (isolated.length) (next.unsent ??= []).push({ directory: d, batches: isolated });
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
    source.profile?.protectionId !== profile.protectionId ||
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
