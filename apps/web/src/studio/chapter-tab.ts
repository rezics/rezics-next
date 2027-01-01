import { serializeDocument } from '@rezics/document';
import * as v from 'valibot';
import { portableWritingLimits } from '../threads/portable-writing';
import { chapterCoordinates, tabProse } from './chapter-checkpoint';
import { chapterPermission, chapterSlots } from '../editor/browser-writing-preference';
import type { HostedOwnerViewer } from './hosted-contract';
import type { ManuscriptInput, ManuscriptView } from './manuscript-contract';
import type { ManuscriptSelection } from './manuscript-editor-visit';

type Chapter = Extract<ManuscriptSelection, { kind: 'chapter' }>;
type Prose = Pick<ManuscriptInput, 'title' | 'body'>;
const lifetime = 8 * 60 * 60 * 1000;
const limit = portableWritingLimits.fileBytes;
const encoder = new TextEncoder();
const entry = v.strictObject({
  permission: v.string(),
  owner: v.string(),
  target: v.string(),
  base: v.string(),
  created: v.number(),
  uncertain: v.boolean(),
  incomplete: v.boolean(),
  title: v.pipe(
    v.string(),
    v.maxLength(512),
    v.check((s) => s.isWellFormed() && !s.includes('\0')),
  ),
  body: v.string(),
});

function decode(raw: string) {
  if (raw.length > limit || encoder.encode(raw).byteLength > limit) return;
  try {
    return v.parse(entry, JSON.parse(raw));
  } catch {
    // No part of an invalid entry can supply a read address, permission or displayed writing.
  }
}

function parse(raw: string) {
  const data = decode(raw);
  if (!data) return;
  const age = Date.now() - data.created;
  if (age >= 0 && age < lifetime) return data;
}

export type TabText = { writing: Prose; created: number; uncertain: boolean; same: boolean };

type Slot = { readonly raw: string; readonly target: string } | null;

type Claim = { readonly index: 0 | 1; readonly raw: string };

// Expiry makes a detached copy replaceable. A live editor can still hold the exact bytes.
const mounted = new WeakMap<Storage, Set<() => Claim | null>>();

// Before the first checkpoint, space can become available at either slot.
// An existing writer must still own its exact bytes at their original slot.
function chooseSlot(
  slots: readonly [first: Slot, second: Slot],
  target: string,
  claim: Claim | null,
): 0 | 1 | undefined {
  if (claim !== null) {
    const { index, raw } = claim;
    const current = slots[index];
    const other = slots[index === 0 ? 1 : 0];
    if (current === null || current.raw !== raw || current.target !== target) return undefined;
    return other?.target === target ? undefined : index;
  }

  const [first, second] = slots;
  if (first?.target === target || second?.target === target) return undefined;
  if (first === null) return 0;
  if (second === null) return 1;
  return undefined;
}

/** Only the admitted editor supplies the destination. Keep no account grants, links to media or command operands. */
export function chapterTab(
  viewer: HostedOwnerViewer,
  selection: Chapter,
  saved: ManuscriptView | null,
  permission: string,
  storage: Storage,
) {
  const owner = JSON.stringify([viewer.accountId, viewer.authnEpoch]);
  const target = JSON.stringify(chapterCoordinates(viewer.accountId, selection, saved));
  const placement = selection.placement;
  const base = JSON.stringify([saved?.revisionId, saved?.sha256, placement?.revisionId, placement?.target.revisionId]);
  const scope = { permission, owner, target, base };
  let claim: Claim | null = null;
  let lost = chapterPermission() !== permission;
  let copy: TabText | undefined;
  const reservation = () => (lost ? null : claim);
  function held(index: 0 | 1, raw: string) {
    for (const writer of mounted.get(storage) ?? []) {
      if (writer === reservation) continue;
      const active = writer();
      if (active?.index === index && active.raw === raw) return true;
    }
    return false;
  }
  function mount() {
    const writers = mounted.get(storage) ?? new Set<() => Claim | null>();
    if (claim && held(claim.index, claim.raw)) lost = true;
    writers.add(reservation);
    mounted.set(storage, writers);
    return () => {
      writers.delete(reservation);
    };
  }
  for (const index of [0, 1] as const) {
    if (lost) break;
    const key = chapterSlots[index];
    const raw = storage.getItem(key);
    if (raw === null) continue;
    const item = parse(raw);
    if (!item && held(index, raw)) continue;
    if (!item || item.permission !== permission || item.owner !== owner) {
      storage.removeItem(key);
    } else if (item.target === target) {
      try {
        const body = tabProse(item.body);
        if (body) {
          if (claim) {
            // Two copies for the same destination cannot choose a winner.
            lost = true;
            copy = undefined;
            break;
          }
          claim = { index, raw };
          copy = {
            writing: { title: item.title, body },
            created: item.created,
            uncertain: item.uncertain,
            same: !item.incomplete && item.base === base,
          };
          continue;
        }
      } catch {
        // A changed codec can reject a previously supported snapshot. Never mix it with a newer edit.
      }
      storage.removeItem(key);
    }
  }

  function read(index: 0 | 1): Slot {
    const raw = storage.getItem(chapterSlots[index]);
    if (raw === null) return null;
    if (claim?.index === index && claim.raw === raw) return { raw, target };
    // A long-lived editor can outlast the other copy. Replace it only on a successful write.
    const item = decode(raw);
    if (
      item?.owner === owner &&
      item.permission === permission &&
      Date.now() - item.created >= lifetime &&
      !held(index, raw)
    )
      return null;
    return { raw, target: item?.target ?? '' };
  }
  function locate() {
    if (lost) return;
    if (chapterPermission() !== permission || (claim && held(claim.index, claim.raw))) {
      lost = true;
      return;
    }
    const index = chooseSlot([read(0), read(1)], target, claim);
    if (index === undefined && claim) lost = true;
    return index;
  }
  function owns() {
    try {
      return !!claim && locate() === claim.index;
    } catch {
      return false;
    }
  }
  function clear() {
    if (!claim || !owns()) return;
    storage.removeItem(chapterSlots[claim.index]);
    claim = null;
  }
  function markIncomplete() {
    if (!claim || !owns()) return;
    const prior = parse(claim.raw);
    if (!prior || prior.incomplete) return;
    // Keep the last lossless text for comparison only, with its original expiry.
    const raw = JSON.stringify({ ...prior, incomplete: true });
    const { index } = claim;
    storage.setItem(chapterSlots[index], raw);
    claim = { index, raw };
  }
  function keep(working: Prose, uncertain: boolean) {
    const body = serializeDocument(working.body);
    const item = { ...scope, title: working.title, body, uncertain, incomplete: false, created: Date.now() };
    const raw = JSON.stringify(item);
    if (raw.length > limit || encoder.encode(raw).byteLength > limit || !v.is(entry, item) || !tabProse(body))
      return false;
    const index = locate();
    if (index === undefined) return false;
    storage.setItem(chapterSlots[index], raw);
    claim = { index, raw };
    return true;
  }
  return { copy, owns, keep, markIncomplete, clear, mount };
}
