import { identifier } from './content';
import { grantMessage } from './protocol';
import { ownerOf, readContent, signContent } from './attestation';
import type { Edit, Entry, View } from './client';
import type { Platform } from './ports';
import type { Batch, Directory, Grant, Member } from './protocol';
import type { Replica } from './storage';
import { at, context, heads, ownBox, safeContent } from './history';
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
export async function encryptEdits(host: Platform, profile: string, d: Directory, edits: Write[], view?: View) {
  const batch: Batch = { id: crypto.randomUUID(), created: new Date().toISOString(), revisions: [] };
  const history = byItem(view?.history.flatMap((m) => m.entries) ?? []);
  const current = byItem(view?.heads ?? []);
  for (const edit of edits) {
    const { item, parents, restoredFrom } = edit;
    if (!identifier(item) || new Set(parents).size !== parents.length) throw Error('Invalid item reference.');
    if (!writable(d, profile, item)) throw Error('You have read-only access.');
    const prior = history.get(item) ?? [];
    if (
      !parents.every((id) => prior.some((e) => e.id === id && !e.destroyed)) ||
      (!parents.length && current.has(item))
    )
      throw Error('Review the item again before saving.');
    const revision = { id: crypto.randomUUID(), item, parents, restoredFrom };
    const deleted = edit.deleted ?? false;
    // A new member with no history must not receive an old password in a trash marker.
    const value = deleted ? { kind: 'note', title: 'Deleted item' } : safeContent(edit.value, prior);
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

export function restorePlan(view: View, profile: string, moment: string, expected: string[], items?: string[]) {
  const seen = new Set(expected);
  if (seen.size !== view.heads.length || view.heads.some((e) => !seen.has(e.id)))
    throw Error('The preview changed. Check the differences again.');
  const past = at(view, moment);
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

export async function makeGrant(host: Platform, r: Replica, member: Member): Promise<Grant> {
  const { head, epoch, owner, id } = r.directory;
  const all = r.commits.flatMap((c) => c.revisions.map((revision) => ({ batch: c, ...revision })));
  const boxes = [];
  for (const revision of member.history ? all : heads(all)) {
    if (!revision.ciphertext || (member.item && member.item !== revision.item)) continue;
    const box = await host.rebox(context(id, revision.batch, revision), ownBox(revision, owner), member);
    boxes.push({ revision: revision.id, box });
  }
  const proof = await host.attest(grantMessage(id, ownerOf(r.directory), member));
  return { member: { ...member, proof }, head, epoch, boxes };
}

// Unpublished batches become an ordinary upload queue on first connection. Remove erased
// records from the queue and splice their parents so a later edit stays connected.
export async function purgeLocal(host: Platform, r: Replica, kind: 'item' | 'revision', target: string) {
  if (kind === 'revision' && heads(r.pending.flatMap((b) => b.revisions)).some((v) => v.id === target))
    throw Error('To erase a current version, destroy its item.');
  const lost = new Map<string, string[]>();
  const survivors: Batch[] = [];
  for (const b of r.pending) {
    const batch: Batch = { ...b, revisions: [] };
    for (const rev of b.revisions) {
      const parents = [...new Set(rev.parents.flatMap((id) => lost.get(id) ?? [id]))];
      if ((kind === 'item' ? rev.item : rev.id) === target) {
        lost.set(rev.id, parents);
        continue;
      }
      const restoredFrom = rev.restoredFrom && lost.has(rev.restoredFrom) ? undefined : rev.restoredFrom;
      if (restoredFrom === rev.restoredFrom && rev.parents.every((id) => !lost.has(id))) {
        batch.revisions.push(rev);
      } else {
        const plain = await host.open(context(r.directory.id, b, rev), rev.ciphertext, ownBox(rev, r.directory.owner));
        const next = { ...rev, parents, restoredFrom };
        const payload = await readContent(
          host,
          r.directory,
          r.directory.owner,
          rev.item,
          context(r.directory.id, b, rev),
          plain,
        );
        const aad = context(r.directory.id, b, next);
        const signed = await signContent(host, r.directory, r.directory.owner, rev.item, aad, payload);
        batch.revisions.push({ ...next, ...(await host.seal(aad, signed, recipients(r.directory, rev.item))) });
      }
    }
    if (batch.revisions.length) survivors.push(batch);
  }
  if (!lost.size) throw Error('The version is unavailable.');
  r.pending = survivors;
}
