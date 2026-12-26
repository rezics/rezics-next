import { localCodeKey, separateCode } from './local-otp';
import { identifier } from './content';
import { grantMessage } from './protocol';
import { ownerOf, readContent, signContent } from './attestation';
import type { Edit, Entry, View } from './client';
import type { Platform } from './ports';
import type { Attachment, Batch, Directory, Grant, Member } from './protocol';
import { log, type Reader, type Replica, type Rows } from './storage';
import type { Timeline } from './projection';
import { writeAttachment } from './objects';
import { at, context, ownBox, safeContent, type PreviewView } from './history';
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

type Write = Edit & { restoredFrom?: string };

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
) {
  const batch: Batch = { id: crypto.randomUUID(), created: new Date().toISOString(), revisions: [] };

  const current = byItem(view?.heads ?? []);
  for (const edit of edits) {
    const { item, parents, restoredFrom } = edit;
    if (!identifier(item) || new Set(parents).size !== parents.length) throw Error('Invalid item reference.');
    if (!writable(d, profile, item)) throw Error('You have read-only access.');
    const prior = timeline ? await Promise.all(parents.map((p) => timeline.describe(p))) : [];
    if (
      !parents.every((id) => prior.some((e) => e?.id === id && e.item === item && !e.destroyed)) ||
      (!parents.length && current.has(item))
    )
      throw Error('Review the item again before saving.');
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
        timeline && 'revision' in file && !restoredFrom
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
    const content = await signContent(host, d, profile, item, aad, JSON.stringify({ value, deleted }));
    const sealed = await host.seal(aad, content, recipients(d, item));
    batch.revisions.push({ ...revision, ...sealed });
  }
  if (!batch.revisions.length) throw Error('Select at least one change.');
  return batch;
}

export function restorable(view: View, profile: string, item: string, target?: Entry[], current?: Entry[]) {
  if (target?.some((e) => e.destroyed || e.invalid || e.redacted) || current?.some((e) => e.invalid)) return false;
  // Only a reader with complete history can distinguish a later creation from hidden history.
  return (
    !!target?.length ||
    view.directory.owner === profile ||
    view.directory.members.some((m) => m.id === profile && m.history && (m.item === null || m.item === item))
  );
}

export function restorePlan(view: PreviewView, profile: string, moment: string, expected: string[], items?: string[]) {
  return planRestore(view, profile, at(view, moment), expected, items);
}
export function planRestore(view: View, profile: string, past: Entry[], expected: string[], items?: string[]) {
  const seen = new Set(expected);
  if (seen.size !== view.heads.length || view.heads.some((e) => !seen.has(e.id)))
    throw Error('The preview changed. Check the differences again.');

  const plan: Write[] = [];
  const present = byItem(view.heads),
    historical = byItem(past);
  for (const item of new Set(items ?? [...past, ...view.heads].map((e) => e.item))) {
    const current = present.get(item) ?? [],
      target = historical.get(item) ?? [];
    if (!restorable(view, profile, item, target, current)) continue;
    const parents = current.map((e) => e.id);
    if (target.length === current.length && target.every((t) => parents.includes(t.id))) continue;
    if (!target.length) {
      if (current.some((e) => !e.deleted)) plan.push({ item, parents, value: current[0]!.value, deleted: true });
    } else for (const e of target) plan.push({ item, parents, restoredFrom: e.id, value: e.value, deleted: e.deleted });
  }
  return plan;
}

export async function makeGrant(host: Platform, r: Replica, member: Member, timeline: Timeline): Promise<Grant> {
  const { head, epoch, owner, id } = r.directory;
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
