import { localCodeKey, separateCode } from './local-otp';
import { identifier } from './content';
import { credentialVersion } from './credentials';
import { grantMessage } from './protocol';
import { verifyPeer, ownerOf, readContent, signContent } from './attestation';
import type { Edit, Entry, View } from './client';
import type { Platform } from './ports';
import type { Attachment, Batch, Directory, Grant, Member, Review } from './protocol';
import { log, type Reader, type Replica, type Rows } from './storage';
import type { Timeline } from './projection';
import { writeAttachment } from './objects';
import { context, ownBox, safeContent } from './history';
import { recipients, writable } from './sync';

function byItem(entries: Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.item);
    if (rows) rows.push(entry);
    else groups.set(entry.item, [entry]);
  }
  return groups;
}

export type Write = Edit & Pick<Entry, 'restoredFrom' | 'restoredFields'>;

// Never let a caller attach an arbitrary historic key by naming a public
// checksum. The parent, its signed descriptor and its matching scope must agree.
async function retainedFile(timeline: Timeline, file: Attachment, item: string, parents: string[], id: string) {
  if (file.vault !== timeline.directory.id || file.item !== item || !parents.includes(file.revision)) return;
  const parent = await timeline.entry(file.revision);
  const saved = parent?.value.file;
  if (
    parent?.deleted ||
    !saved ||
    saved.revision !== file.revision ||
    saved.id !== file.id ||
    saved.version !== file.version ||
    saved.key !== file.key ||
    saved.size !== file.size
  )
    throw Error('Review the current attachment before saving.');
  const row = await timeline.revision(file.revision);
  if (!row?.revision.chunks || row.revision.fileVersion !== file.version)
    throw Error('The attachment manifest is unavailable.');
  return { file: { ...file, revision: id }, chunks: row.revision.chunks };
}

export async function encryptEdits(
  host: Platform,
  profile: string,
  d: Directory,
  edits: Write[],
  view?: View,
  timeline?: Timeline,
  localCodes?: Rows,
  reader?: Reader,
  check = () => timeline?.check(),
  review?: Review,
) {
  const batch: Batch = { id: crypto.randomUUID(), created: new Date().toISOString(), revisions: [], review };

  const current = byItem(view?.heads ?? []);
  for (const edit of edits) {
    const { item, parents, restoredFrom, restoredFields } = edit;
    if ((restoredFrom || restoredFields) && !review) throw Error('Review a restore before saving.');
    if (!identifier(item) || new Set(parents).size !== parents.length) throw Error('Invalid item reference.');
    if (!writable(d, profile, item)) throw Error('You have read-only access.');
    const prior = timeline ? await Promise.all(parents.map((p) => timeline.describe(p))) : [];
    if (
      !parents.every((id) => prior.some((e) => e?.id === id && e.item === item && !e.destroyed)) ||
      (!parents.length && current.has(item))
    )
      throw Error('Review the item again before saving.');
    if (
      !edit.deleted &&
      ((edit.value.kind === 'passkey' && (parents.length || restoredFrom)) ||
        prior.some((e) => e?.value.kind === 'passkey'))
    )
      throw Error('Register a new passkey on the website.');
    const revision: Omit<import('./protocol').Revision, 'ciphertext' | 'keys'> = {
      id: crypto.randomUUID(),
      item,
      parents,
      restoredFrom,
    };
    const deleted = edit.deleted ?? false;
    // A new member with no history must not receive an old password in a trash marker.
    let value: Edit['value'] = deleted ? { kind: 'note', title: 'Deleted item' } : { ...edit.value };
    const file = edit.attachment ?? value.file;
    if (!deleted && file) {
      const source = reader ?? timeline?.reader;
      if (!source) throw Error('Attachment storage unavailable.');
      const retained =
        timeline && 'revision' in file && (!restoredFrom || (restoredFields && !restoredFields.includes('file')))
          ? await retainedFile(timeline, file, item, parents, revision.id)
          : undefined;
      const result = retained ?? (await writeAttachment(source.objects, d.id, revision, file, check, value.file?.id));
      value.file = result.file;
      revision.fileVersion = result.file.version;
      revision.chunks = result.chunks;
    }
    value = await separateCode(host, profile, d.id, revision, value, localCodes);
    value = timeline ? await timeline.withSpent(value, item) : safeContent(value, []);
    const aad = context(d.id, batch, revision);
    const previous =
      !deleted &&
      (!restoredFrom || (restoredFields && !restoredFields.includes('secret'))) &&
      parents.length === 1 &&
      (value.secret || value.otpSecret || value.localOtp)
        ? await timeline?.entry(parents[0]!)
        : undefined;
    const version = credentialVersion(revision.id, value, previous);
    const content = await signContent(
      host,
      d,
      profile,
      item,
      aad,
      JSON.stringify({ value, deleted, credentialVersion: version, restoredFields }),
    );
    const sealed = await host.seal(aad, content, recipients(d, item));
    batch.revisions.push({ ...revision, ...sealed });
  }
  if (!batch.revisions.length) throw Error('Select at least one change.');
  return batch;
}

export async function makeGrant(host: Platform, member: Member, timeline: Timeline): Promise<Grant> {
  const r = timeline.replica;
  const { head, epoch, owner, id } = r.directory;
  // The chooser shows local heads. Reboxing the last accepted head while a
  // password change is pending would silently share the previous password.
  if (r.pending.length) {
    const pending = timeline.cache.get(r.pending.key);
    if (
      !member.item ||
      pending?.checkpoint.length !== r.pending.length ||
      Array.from(pending.heads.values()).some((e) => e.item === member.item)
    )
      throw Error('Sync the selected changes before sharing.');
  }
  if (await timeline.invalid(member.item ?? undefined)) throw Error('Cannot share unverified revisions.');
  await verifyPeer(owner, member);
  timeline.check();
  const boxes = [];
  // The service accepts one atomic grant. Only the envelopes, never the complete
  // history, have to coexist in the request.
  async function* revisions() {
    if (member.history) {
      for await (const batch of timeline.reader.batches(r.commits)) {
        for (const revision of batch.revisions) yield { batch, revision };
      }
      return;
    }
    const projection = timeline.cache.get(r.commits.key);
    if (projection?.checkpoint.length !== r.commits.length) throw Error('Review the latest version before sharing.');
    for (const head of projection.heads.values()) {
      if (head.destroyed || (member.item && member.item !== head.item)) continue;
      const row = await timeline.revision(head.id);
      if (!row) throw Error('A shared version is unavailable.');
      yield row;
    }
  }
  for await (const { batch, revision } of revisions()) {
    timeline.check();
    if (!revision.ciphertext || (member.item && member.item !== revision.item)) continue;
    const box = await host.rebox(context(id, batch, revision), ownBox(revision, owner), member);
    boxes.push({ revision: revision.id, box });
  }
  timeline.check();
  const proof = await host.attest(grantMessage(id, ownerOf(r.directory), member));
  timeline.check();
  return { member: { ...member, proof }, head, epoch, boxes };
}

// Unpublished batches become an ordinary upload queue on first connection. Remove erased
// records from the queue and splice their parents so a later edit stays connected.
export async function purgeLocal(
  host: Platform,
  r: Replica,
  kind: 'item' | 'revision',
  target: string,
  timeline: Timeline,
) {
  if (kind === 'revision' && (await timeline.isHead(target)))
    throw Error('To erase a current version, destroy its item.');
  const lost = new Map<string, string[]>();
  const replaced = new Map<string, Awaited<ReturnType<typeof writeAttachment>>>();
  const removedCodes = [];
  const survivors = log();
  for await (const b of timeline.reader.batches(r.pending)) {
    const batch: Batch = { ...b, revisions: [] };
    for (const rev of b.revisions) {
      const parents = [...new Set(rev.parents.flatMap((id) => lost.get(id) ?? [id]))];
      if ((kind === 'item' ? rev.item : rev.id) === target) {
        lost.set(rev.id, parents);
        removedCodes.push(localCodeKey(r.directory.id, rev.item, rev.id));
        continue;
      }
      const restoredFrom = rev.restoredFrom && lost.has(rev.restoredFrom) ? undefined : rev.restoredFrom;
      const reanchor = rev.fileVersion && lost.has(rev.fileVersion);
      if (!reanchor && restoredFrom === rev.restoredFrom && rev.parents.every((id) => !lost.has(id))) {
        batch.revisions.push(rev);
      } else {
        const plain = await host.open(context(r.directory.id, b, rev), rev.ciphertext, ownBox(rev, r.directory.owner));
        const next = { ...rev, parents, restoredFrom };
        let payload = await readContent(
          host,
          r.directory,
          r.directory.owner,
          rev.item,
          context(r.directory.id, b, rev),
          plain,
        );
        if (rev.restoredFrom && !restoredFrom) {
          // A retained copy no longer has a source after a local purge.
          const data = JSON.parse(payload);
          delete data.restoredFields;
          payload = JSON.stringify(data);
        }
        // A never-published origin can be erased before its first upload.
        // Start a new immutable file version on each surviving branch.
        if (reanchor) {
          const data = JSON.parse(payload);
          const file: Attachment = data.value.file;
          const replacement =
            parents.map((p) => replaced.get(p)).find(Boolean) ??
            (await writeAttachment(timeline.reader.objects, r.directory.id, rev, file, () => timeline.check()));
          replaced.set(rev.id, replacement);
          data.value.file = { ...file, revision: rev.id, version: replacement.file.version, key: replacement.file.key };
          next.fileVersion = replacement.file.version;
          next.chunks = replacement.chunks;
          payload = JSON.stringify(data);
        }
        const aad = context(r.directory.id, b, next);
        const signed = await signContent(host, r.directory, r.directory.owner, rev.item, aad, payload);
        batch.revisions.push({ ...next, ...(await host.seal(aad, signed, recipients(r.directory, rev.item))) });
      }
    }
    if (batch.revisions.length) await timeline.reader.append(survivors, [batch]);
  }
  if (!lost.size) throw Error('The version is unavailable.');
  r.pending = survivors;
  return removedCodes;
}
