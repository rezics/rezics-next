import {
  normalizeDocument,
  schemaForProfile,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { hostedImportLimits } from './hosted-import-archive';
import type { ManuscriptInput } from './manuscript-contract';

export type Side = 'local' | 'latest';
type Passage = DocumentNode | string;
export type ChapterChange = {
  index: number;
  number: number;
  base: Passage;
  local: Passage;
  latest: Passage;
  keep: Side | null;
};

const fits = (body: DocumentSnapshot) =>
  new TextEncoder().encode(serializeDocument(body)).length <= hostedImportLimits.documentBytes;

// The review renders each changed paragraph on its own. Keep dependent structures intact.
function readable(node: DocumentNode) {
  return (
    node.type === 'paragraph' &&
    JSON.stringify(node).length <= 8192 &&
    (node.content ?? []).every((child) => child.type === 'text' || child.type === 'hardBreak')
  );
}

/** Replay whole, independently edited blocks on the latest save. Never match by words or title. */
export function chapterEdits(base: ManuscriptInput, local: ManuscriptInput, latest: ManuscriptInput) {
  if (
    [local, latest].some(
      (draft) => draft.licence !== base.licence || JSON.stringify(draft.subjectIds) !== JSON.stringify(base.subjectIds),
    )
  )
    return null;
  const plan = draftTextEdits(base, local, latest);
  if (!plan) return null;
  return {
    changes: plan.changes,
    combine(choices: ReadonlyMap<number, Side>): ManuscriptInput | null {
      const next = plan.combine(choices);
      return next ? { ...next, licence: latest.licence, subjectIds: latest.subjectIds } : null;
    },
  };
}
type DraftText = Pick<ManuscriptInput, 'title' | 'body'>;
export function draftTextEdits(base: DraftText, local: DraftText, latest: DraftText) {
  try {
    const original = normalizeDocument(base.body);
    const mine = normalizeDocument(local.body);
    const saved = normalizeDocument(latest.body);
    const blocks = original.doc.content!;
    if (
      blocks.length > 2000 ||
      !base.title ||
      !local.title.trim() ||
      [original, mine, saved].some(
        (body) =>
          body.profile !== 'blocks' ||
          body.doc.attrs?.lang !== original.doc.attrs?.lang ||
          body.doc.content!.length !== blocks.length ||
          !fits(body),
      )
    )
      return null;

    const changes: ChapterChange[] = [];
    if (local.title !== latest.title) {
      changes.push({
        index: -1,
        number: 0,
        base: base.title,
        local: local.title,
        latest: latest.title,
        keep: local.title === base.title ? 'latest' : latest.title === base.title ? 'local' : null,
      });
    }
    const schema = schemaForProfile('blocks');
    let number = 0;
    for (const [index, before] of blocks.entries()) {
      const left = mine.doc.content![index]!;
      const right = saved.doc.content![index]!;
      const id = before.attrs?.id;
      if (
        typeof id !== 'string' ||
        !id ||
        id !== left.attrs?.id ||
        id !== right.attrs?.id ||
        before.type !== left.type ||
        before.type !== right.type
      )
        return null;
      if (before.type === 'paragraph') number++;
      const here = schema.nodeFromJSON(left);
      const there = schema.nodeFromJSON(right);
      if (here.eq(there)) continue;
      if (changes.length >= 20 || ![before, left, right].every(readable)) return null;
      const start = schema.nodeFromJSON(before);
      changes.push({
        index,
        number,
        base: before,
        local: left,
        latest: right,
        keep: here.eq(start) ? 'latest' : there.eq(start) ? 'local' : null,
      });
    }
    if (!changes.length) return null;
    return {
      changes,
      combine(choices: ReadonlyMap<number, Side>): DraftText | null {
        const content = [...saved.doc.content!];
        let title = latest.title;
        for (const change of changes) {
          const side = change.keep ?? choices.get(change.index);
          if (side !== 'latest' && side !== 'local') return null;
          const value = change[side];
          if (typeof value === 'string') title = value;
          else content[change.index] = value;
        }
        try {
          const body = normalizeDocument({ ...saved, doc: { ...saved.doc, content } });
          return fits(body) ? { title, body } : null;
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}
