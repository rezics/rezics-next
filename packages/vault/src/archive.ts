import { sha256 } from '@noble/hashes/sha2.js';
import { fresh, incomplete, log, type Disk, type Log, type Reader, type Replica } from './storage';
import type { BackupCheck } from './client';
import type { Platform } from './ports';
import { verifyDirectory } from './attestation';
import { decrypt } from './history';
import { domainOf, checksum, type Batch, type Commit, type Directory, type Profile, type Revision } from './protocol';
import { chunkKey, readAttachment } from './objects';

const encode = new TextEncoder();
const first = '{"format":"rezics-vault-v3","records":[\n';
// Read only the file boundaries before asking for credentials. A matching
// envelope says nothing about integrity. The full reader still verifies every copy.
export async function backupIssue(file: Blob) {
  if (!file.size) return 'empty' as const;
  const header = await file.slice(0, first.length + 3).text();
  if (!header.startsWith(first)) return 'format' as const;
  const tail = await file.slice(-1024).text();
  if (!tail.includes('\n],"mac":') || !tail.endsWith('}\n')) return 'incomplete' as const;
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
export async function streamDigest(source: AsyncIterable<Uint8Array>) {
  const hash = sha256.create();
  for await (const bytes of source) hash.update(bytes);
  return base64(hash.digest());
}

// An archive is a stream. Emit each immutable version at its first visible
// reference, even when the original revision was erased or never shared.
function firstCopy(seen: Map<string, string>, vault: string, revision: Revision) {
  if (!revision.chunks) return false;
  if (!revision.fileVersion) throw incomplete();
  const key = vault + '/' + revision.fileVersion;
  const manifest = JSON.stringify([revision.item, revision.chunks]);
  const previous = seen.get(key);
  if (previous && previous !== manifest) throw incomplete();
  seen.set(key, manifest);
  return !previous;
}

async function* batches(reader: Reader, vault: string, kind: string, l: Log, seen: Map<string, string>) {
  for await (const batch of reader.batches(l)) {
    yield JSON.stringify([kind, batch]);
    for (const revision of batch.revisions) {
      if (!firstCopy(seen, vault, revision)) continue;
      for (const [i, digest] of revision.chunks!.entries()) {
        const data = await reader.get(chunkKey(vault, revision.fileVersion!, i));
        if (!data || (await checksum(data)) !== digest) throw incomplete();
        yield JSON.stringify(['chunk', data]);
      }
    }
  }
}
async function* records(reader: Reader) {
  const seen = new Map<string, string>();
  const { profile, replicas, unsent, passwordChange } = reader.disk;
  const managed = profile && domainOf(profile.id) === 'managed';
  if (managed && !reader.disk.archivePassword) throw Error('Set a backup password on this device first.');
  const portable = managed ? { ...profile, wrappedKey: reader.disk.archivePassword } : profile;
  yield JSON.stringify(['profile', { profile: portable, passwordChange }]);
  for (const { commits, pending, ...replica } of replicas) {
    yield JSON.stringify(['replica', replica]);
    yield* batches(reader, replica.directory.id, 'commit', commits, seen);
    yield* batches(reader, replica.directory.id, 'pending', pending, seen);
  }
  for (const group of unsent ?? []) {
    yield JSON.stringify(['unsent', group.directory]);
    yield* batches(reader, group.directory.id, 'isolated', group.batches, seen);
  }
}

// One JSON array, one record per line, with an authenticated byte-exact prefix.
// No device, session, enrollment, download prefix, device-only setup key or derived index leaves this installation.
export async function* backup(host: Platform, reader: Reader, check: () => void) {
  const hash = sha256.create();
  let previous = first;
  for await (const record of records(reader)) {
    check();
    const line = previous === first ? first : previous + ',\n';
    hash.update(encode.encode(line));
    yield line;
    previous = record;
  }
  hash.update(encode.encode(previous + '\n'));
  yield previous + '\n';
  check();
  const mac = await host.authenticateArchive(base64(hash.digest()));
  check();
  yield '],"mac":' + JSON.stringify(mac) + '}\n';
}

async function* lines(file: Blob) {
  const reader = file
    .stream()
    .pipeThrough(new TextDecoderStream('utf-8', { fatal: true }))
    .getReader();
  let prefix = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      let start = 0;
      for (let i = value.indexOf('\n'); i >= 0; i = value.indexOf('\n', start)) {
        yield prefix + value.slice(start, i + 1);
        prefix = '';
        start = i + 1;
      }
      prefix += value.slice(start);
    }
    if (prefix) throw incomplete();
  } finally {
    await reader.cancel();
  }
}

class ProfileMismatch extends Error {}

async function* archive(file: Blob, host: Platform, password?: string, recovery = false) {
  const hash = sha256.create();
  let lineNo = 0,
    ended = false,
    comma = true;
  for await (const line of lines(file)) {
    if (ended) throw incomplete();
    if (++lineNo === 1) {
      if (line !== first) throw Error('Choose a Vault encrypted backup.');
    } else if (!comma) {
      if (!line.startsWith('],"mac":')) throw incomplete();
      const mac = JSON.parse('{"records":[' + line).mac;
      if (typeof mac !== 'string') throw incomplete();
      await host.verifyArchive(base64(hash.digest()), mac);
      ended = true;
      continue;
    } else {
      comma = line.endsWith(',\n');
      const row = JSON.parse(line.slice(0, comma ? -2 : -1));
      if (!Array.isArray(row) || row.length !== 2) throw incomplete();
      if (lineNo === 2) {
        if (row[0] !== 'profile' || !row[1]?.profile) throw incomplete();
        const profile: Profile = row[1].profile;
        if (password !== undefined) await host.unlock(profile, password, recovery);
        if ((await host.signingKey()) !== profile.signingKey) throw new ProfileMismatch('Incorrect signing key.');
      }
      yield row as [string, unknown];
    }
    hash.update(encode.encode(line));
  }
  if (!ended) throw incomplete();
}

// Reuse the full authenticated stream with the already unlocked profile. Never unlock
// from the selected file, stage objects, or expose its metadata until verification ends.
export async function checkCopy(
  host: Platform,
  file: Blob,
  profileId: string,
  current: () => boolean,
): Promise<BackupCheck> {
  const result = { vaults: 0, passwordProtected: false, isolatedEdits: false };
  try {
    if (!current() || (await file.slice(0, first.length).text()) !== first) throw incomplete();
    for await (const [tag, data] of archive(file, host)) {
      if (!current()) throw Error();
      if (tag === 'profile') {
        const { profile } = data as { profile: Profile };
        if (profile.id !== profileId) throw new ProfileMismatch();
        result.passwordProtected = !!profile.wrappedKey;
      } else if (tag === 'replica' && (data as Replica).directory.id !== profileId) result.vaults++;
      else if (tag === 'isolated') result.isolatedEdits = true;
    }
    if (!current()) throw Error();
    return result;
  } catch (error) {
    if (!current()) throw Error('Check interrupted. Keep Vault unlocked and check again.');
    if (error instanceof ProfileMismatch)
      throw Error('This file does not match the open profile. Check the profile and choose its original backup.');
    throw Error(
      'Could not verify this file. Keep your other copies. Choose an unmodified Vault backup or export a new one.',
    );
  }
}

// Authenticate before staging anything, then strictly verify every revision and
// every attachment before the single manifest switch. A Blob is immutable.
export async function recoverCopy(
  host: Platform,
  reader: Reader,
  input: string | Blob,
  password: string,
  recovery: boolean,
): Promise<Disk> {
  const file = typeof input === 'string' ? new Blob([input]) : input;
  for await (const _ of archive(file, host, password, recovery)) {
    /* Verify the complete archive first. */
  }
  const result = fresh();
  const seen = new Map<string, string>();
  let current: Replica | undefined;
  let group: { directory: Directory; batches: Log } | undefined;
  const stream = archive(file, host);
  let queue: Batch[] = [],
    destination: Log | undefined;
  async function flush() {
    if (destination && queue.length) await reader.append(destination, queue);
    queue = [];
  }
  let last = 0;
  for await (const [tag, data] of stream) {
    if (tag === 'profile' && !result.profile) {
      const { profile, passwordChange } = data as { profile: Profile; passwordChange?: Disk['passwordChange'] };
      if (domainOf(profile.id) === 'managed') {
        if (profile.recovery !== null || profile.recoveryVerifier !== null || !profile.wrappedKey || passwordChange)
          throw incomplete();
        result.archivePassword = profile.wrappedKey;
        result.profile = { ...profile, wrappedKey: null };
      } else {
        result.profile = profile;
        result.passwordChange = passwordChange;
      }
      continue;
    }
    const profile = result.profile!;
    if (tag === 'replica') {
      const { directory, published, publishing, cursor } = data as Replica;
      await verifyDirectory(host, profile, directory);
      if (!Number.isSafeInteger(cursor) || cursor < 0 || result.replicas.some((r) => r.directory.id === directory.id))
        throw incomplete();
      current = { directory, published, publishing, cursor, commits: log(), pending: log() };
      result.replicas.push(current);
      last = 0;
      group = undefined;
      continue;
    }
    if (tag === 'unsent') {
      group = { directory: data as Directory, batches: log() };
      (result.unsent ??= []).push(group);
      current = undefined;
      continue;
    }
    const l =
      tag === 'commit'
        ? current?.commits
        : tag === 'pending'
          ? current?.pending
          : tag === 'isolated'
            ? group?.batches
            : undefined;
    const directory = current?.directory ?? group?.directory;
    if (!l || !directory) throw incomplete();
    if (l !== destination || queue.length >= 64) await flush();
    destination = l;
    const b = data as Batch | Commit;
    if ('seq' in b) {
      if (tag !== 'commit' || !Number.isSafeInteger(b.seq) || b.seq <= last || b.seq > current!.cursor)
        throw incomplete();
      last = b.seq;
    } else if (tag === 'commit') throw incomplete();
    for (const rev of b.revisions) {
      const e = await decrypt(host, profile.id, directory, b, rev, true);
      const copy = firstCopy(seen, directory.id, rev);
      for (const [i, digest] of (copy ? rev.chunks! : []).entries()) {
        const next = await stream.next();
        if (next.done || next.value[0] !== 'chunk') throw incomplete();
        const chunk = next.value[1];
        if (typeof chunk !== 'string' || (await checksum(chunk)) !== digest) throw incomplete();
        await reader.objects.put(chunkKey(directory.id, rev.fileVersion!, i), chunk);
      }
      if (e.value.file)
        for await (const _ of readAttachment(reader.objects, e.value.file)) {
          /* Authenticate each chunk. */
        }
    }
    queue.push(b);
  }
  await flush();
  return result;
}
