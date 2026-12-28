import type { DocumentSnapshot } from '@rezics/document';
import { passageLabel } from '../../passage-label';
import { compareVisibleBlocks } from '../public-comparison';
import { referenceBlock, visitReferenceNodes } from '../reference-model';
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

// A page spans at most ten rows. Every citation still needs its own successful
// inspection. Share only the current read within this pass, including failures.
export function sourceReview(access: NoteAccess) {
  const heads = new Map<string, ReturnType<NoteAccess['inspect']>>();
  const latest = (note: RowReference) => {
    const key = JSON.stringify([note.notebookId, note.target.documentId]);
    const known = heads.get(key);
    if (known) return known;
    const read = access.inspect(liveNote(note));
    heads.set(key, read);
    return read;
  };
  return (row: Cited) => compareSource(row, access, latest);
}

function passage(body: DocumentSnapshot, id: string) {
  let text = '';
  let preceding = '';
  // A hidden or empty sibling breaks adjacency. Never jump back over it to
  // borrow a heading from a different passage or cross a container boundary.
  visitReferenceNodes(body.doc, ({ content }) => {
    if (!content) return;
    const index = content.findIndex((block) => block.attrs?.id === id);
    if (index < 0) return;
    text = inspectedPassage(body, content[index]!).trim();
    if (text && index) preceding = inspectedPassage(body, content[index - 1]!).trim();
  });
  return { text, preceding };
}

function passageOptions(body: DocumentSnapshot, id: string) {
  const passages = savedPassages(body, id);
  passages.items = passages.items.filter((item) => portableBlock(item.id));
  const choices = new Map(passages.items.map((item) => [item.id, item]));
  visitReferenceNodes(body.doc, ({ content }) => {
    content?.forEach((block, index) => {
      if (!index || typeof block.attrs?.id !== 'string') return;
      const item = choices.get(block.attrs.id);
      if (item) item.preceding = passageLabel(inspectedPassage(body, content[index - 1]!).trim());
    });
  });
  return passages;
}

// The private reader validates the address, digest and optional block. Never fall
// through from an unverified citation to a live address supplied by a file.
async function compareSource(row: Cited, access: NoteAccess, latest: NoteAccess['inspect']) {
  const { reference } = row;
  const old = await access.inspect(reference);
  if (old.state !== 'ready' || !access.current()) return failed(old.state);
  const { blockId } = reference.target;
  const cited = blockId ? passage(old.body, blockId) : undefined;
  const before = cited?.text ?? openingExcerpt(old.body);
  if (blockId && !before) return failed('unavailable');
  const head = await latest(reference);
  if (head.state !== 'ready' || !access.current()) return failed(head.state);
  const { documentId, revisionId, sha256 } = head;
  if (old.revisionId === revisionId) {
    if (old.sha256 !== sha256 || old.title !== head.title) return failed('unavailable');
    return { state: 'current' as const, title: head.title };
  }

  const current = blockId ? passage(head.body, blockId) : undefined;
  const after = current?.text ?? openingExcerpt(head.body);
  const contextChanged = !!after && cited?.preceding !== current?.preceding;
  const alternatives = blockId && (!after || contextChanged) ? passageOptions(head.body, blockId) : undefined;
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
    preceding: passageLabel(cited?.preceding ?? ''),
    latestPreceding: passageLabel(current?.preceding ?? ''),
    contextChanged,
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
