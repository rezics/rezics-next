import { compareVisibleBlocks } from '../public-comparison';
import { referenceBlock } from '../reference-model';
import { savedPassages } from '../reference-passages';
import { inspectedPassage } from '../reference-paste';
import type { NoteAccess } from './note-access';
import { openingExcerpt } from './note-excerpt';
import { liveNote } from './note-review';
import { lengths, portableBlock, type RowReference, type Study } from './records';

export type Cited = Study & { reference: RowReference & { target: { kind: 'revision' } } };

export function isCited(row: Study): row is Cited {
  return row.reference?.target.kind === 'revision';
}

function failed(state: string) {
  return { state: state === 'denied' ? ('denied' as const) : ('unavailable' as const) };
}

// The private reader validates the address, digest and optional block. Never fall
// through from an unverified citation to a live address supplied by a file.
export async function compareSource(row: Cited, access: NoteAccess) {
  const { reference } = row;
  const old = await access.inspect(reference);
  if (old.state !== 'ready' || !access.current()) return failed(old.state);
  const { blockId } = reference.target;
  const before = blockId
    ? inspectedPassage(old.body, referenceBlock(old.body, blockId)).trim()
    : openingExcerpt(old.body);
  if (blockId && !before) return failed('unavailable');
  const head = await access.inspect(liveNote(reference));
  if (head.state !== 'ready' || !access.current()) return failed(head.state);
  const { documentId, revisionId, sha256 } = head;
  if (old.revisionId === revisionId) {
    if (old.sha256 !== sha256 || old.title !== head.title) return failed('unavailable');
    return { state: 'current' as const, title: head.title };
  }

  const after = blockId
    ? inspectedPassage(head.body, referenceBlock(head.body, blockId)).trim()
    : openingExcerpt(head.body);
  const alternatives = blockId && !after ? savedPassages(head.body, blockId, true) : undefined;
  if (alternatives) alternatives.items = alternatives.items.filter((item) => portableBlock(item.id));
  const differences = blockId ? [] : compareVisibleBlocks(old.body, head.body).filter((pair) => pair.difference);
  return {
    state: 'changed' as const,
    previousTitle: old.title,
    title: head.title,
    target: { kind: 'revision' as const, documentId, revisionId, sha256 },
    differences,
    before,
    after,
    alternatives,
    // Plain text carries no provenance. Equality permits an offer, never a write.
    matching: !!before && row.finding === before && after !== before,
  };
}

export type Comparison = Awaited<ReturnType<typeof compareSource>>;
export type Changed = Extract<Comparison, { state: 'changed' }>;
export type Replacement = { reference: RowReference; finding?: string };

export function canCopy(text: string) {
  return text.length > 0 && text.length <= lengths.finding && !text.includes('\r');
}

export async function verifySource(row: Cited, choice: Replacement, reviewed: Changed, access: NoteAccess) {
  const prior = await access.inspect(row.reference);
  if (prior.state !== 'ready' || !access.current()) return failed(prior.state);
  if (prior.title !== reviewed.previousTitle) return { state: 'stale' as const };
  const latest = await access.inspect(liveNote(row.reference));
  if (latest.state !== 'ready' || !access.current()) return failed(latest.state);
  const { target } = choice.reference;
  if (
    target.kind !== 'revision' ||
    latest.title !== reviewed.title ||
    latest.revisionId !== target.revisionId ||
    latest.sha256 !== target.sha256
  )
    return { state: 'stale' as const };
  if (target.blockId && !inspectedPassage(latest.body, referenceBlock(latest.body, target.blockId)).trim())
    return failed('unavailable');
  return null;
}
