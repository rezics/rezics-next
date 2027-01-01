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
  title: v.pipe(
    v.string(),
    v.maxLength(512),
    v.check((s) => s.isWellFormed() && !s.includes('\0')),
  ),
  body: v.string(),
});

function parse(raw: string) {
  if (raw.length > limit || encoder.encode(raw).byteLength > limit) return;
  try {
    const data = v.parse(entry, JSON.parse(raw));
    const age = Date.now() - data.created;
    if (age >= 0 && age < lifetime) return data;
  } catch {
    // No part of an invalid entry can supply a read address, permission or displayed writing.
  }
}

export type TabText = { writing: Prose; created: number; uncertain: boolean; same: boolean };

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
  let slot: string | undefined;
  let previous: string | null = null;
  let copy: TabText | undefined;
  for (const key of chapterSlots) {
    const raw = storage.getItem(key);
    const item = raw && parse(raw);
    if (!item || item.permission !== permission || item.owner !== owner) {
      if (raw !== null) storage.removeItem(key);
      slot ??= key;
    } else if (item.target === target) {
      try {
        const body = tabProse(item.body);
        if (body) {
          slot = key;
          previous = raw;
          copy = {
            writing: { title: item.title, body },
            created: item.created,
            uncertain: item.uncertain,
            same: item.base === base,
          };
          break;
        }
      } catch {
        // A changed codec can reject a previously supported snapshot. Never mix it with a newer edit.
      }
      storage.removeItem(key);
      slot ??= key;
    }
  }
  const owns = () => {
    try {
      return slot !== undefined && chapterPermission() === permission && storage.getItem(slot) === previous;
    } catch {
      return false;
    }
  };
  function clear() {
    if (!slot || previous === null || !owns()) return;
    storage.removeItem(slot);
    previous = null;
  }
  function keep(working: Prose, uncertain: boolean) {
    if (!slot || !owns()) return false;
    const body = serializeDocument(working.body);
    const item = { ...scope, title: working.title, body, uncertain, created: Date.now() };
    const raw = JSON.stringify(item);
    if (raw.length > limit || encoder.encode(raw).byteLength > limit || !v.is(entry, item) || !tabProse(body))
      return false;
    storage.setItem(slot, raw);
    previous = raw;
    return true;
  }
  return { copy, owns, keep, clear };
}
