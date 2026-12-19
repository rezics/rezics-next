import { content } from './content';
import { readContent } from './attestation';
import type { Batch, Commit, Revision } from './protocol';
import type { Platform } from './ports';
import type { Replica } from './storage';
import type { Content, Entry, Moment, View } from './client';

export const context = (vault: string, batch: Batch, r: Pick<Revision, 'id' | 'item' | 'parents' | 'restoredFrom'>) =>
  JSON.stringify([
    'rezics-vault-item-v1',
    vault,
    batch.id,
    batch.created,
    r.item,
    r.id,
    r.parents,
    r.restoredFrom ?? null,
  ]);

export function ownBox(r: Revision, id: string) {
  const box = r.keys.find((k) => k.recipient === id)?.box;
  if (!box) throw Error('Missing the key for this version.');
  return box;
}

export function heads<T extends { id: string; parents: string[] }>(rows: T[]) {
  const replaced = new Set(rows.flatMap((r) => r.parents));
  return rows.filter((r) => !replaced.has(r.id));
}

export function at(view: View, moment: string) {
  const i = view.history.findIndex((h) => h.id === moment);
  if (i < 0) throw Error('This point in history is no longer available.');
  // Keep an unavailable marker in time views. An erased value is different from a
  // not-yet-created item when restoring the whole vault.
  return heads(view.history.slice(0, i + 1).flatMap((h) => h.entries));
}

export async function project(
  host: Platform,
  profile: string,
  replica: Replica,
  cache: WeakMap<Revision, Entry>,
  strict = false,
) {
  const { directory, commits, pending } = replica;
  let name = 'Shared vault';
  const history: Moment[] = [];
  const all: Entry[] = [];
  const byId = new Map<string, Entry>();
  const timeline: (Commit | Batch)[] = [...commits, ...pending];
  for (const batch of timeline) {
    const committed = 'seq' in batch ? batch : undefined;
    const entries: Entry[] = [];
    for (const r of batch.revisions) {
      // Keep parent edges after destruction so the previous password cannot become current.
      if (!r.ciphertext) {
        entries.push({
          id: r.id,
          item: r.item,
          parents: r.parents,
          deleted: true,
          value: { kind: 'note', title: 'Destroyed version' },
          destroyed: true,
          redacted: true,
        });
        continue;
      }
      let entry = cache.get(r);
      if (!entry) {
        try {
          const aad = context(directory.id, batch, r);
          const box = ownBox(r, profile);
          const author = committed?.actor ?? profile;
          const { value, deleted } = JSON.parse(
            await readContent(host, directory, author, r.item, aad, await host.open(aad, r.ciphertext, box)),
          );
          content(value);
          if (typeof deleted !== 'boolean') throw Error('Invalid deletion.');
          entry = { id: r.id, item: r.item, parents: r.parents, restoredFrom: r.restoredFrom, value, deleted };
        } catch (error) {
          if (strict) throw error;
          // An unreadable update must not displace a readable password or prevent the owner
          // from opening unrelated items. Keep it as a distinct, non-actionable conflict.
          entry = {
            id: r.id,
            item: r.item,
            parents: [],
            redacted: true,
            invalid: true,
            deleted: false,
            value: { kind: 'note', title: 'Unable to verify this revision' },
          };
        }
        if (!entry.invalid) cache.set(r, entry);
      }
      if (r.item === directory.id && !entry.invalid) {
        name = entry.value.title;
        continue;
      }
      if (entry.deleted) {
        const original = byId.get(entry.restoredFrom ?? entry.parents[0] ?? '');
        entry = original && !original.redacted ? { ...entry, value: original.value } : { ...entry, redacted: true };
      }
      byId.set(entry.id, entry);
      entries.push(entry);
    }
    all.push(...entries);
    history.push({
      id: batch.id,
      created: batch.created,
      seq: committed?.seq ?? null,
      actor: committed?.actor ?? profile,
      device: committed?.device ?? '',
      recorded: committed?.recorded ?? batch.created,
      entries,
    });
  }
  return { directory, name, history, heads: heads(all).filter((e) => !e.destroyed) };
}

export function safeContent(value: Content, prior: Entry[]): Content {
  content(value);
  if (!value.title.trim()) throw Error('Enter a title.');
  const spent = new Set(value.spent ?? []);
  for (const entry of prior) for (const code of entry.value.spent ?? []) spent.add(code);
  // Prior spent strings must never leak into a newly shared version after code rotation.
  const current = new Set(value.secret?.split(/\r?\n/).map((c) => c.trim()));
  return spent.size ? { ...value, spent: [...spent].filter((code) => current.has(code)) } : value;
}
