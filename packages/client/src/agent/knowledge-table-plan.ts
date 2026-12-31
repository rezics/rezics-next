import {
  emptyTable,
  keys,
  lengths,
  maxOptions,
  portableBlock,
  readTable,
  stages,
  validTableName,
  type ResearchTable,
  type RowReference,
  type Study,
} from '@rezics/definitions/research-table';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { knowledgeReviewHead, sameKnowledgeSave } from '../knowledge-review.ts';
import { localId, selectedBlock, sha256 } from './knowledge-document.ts';
import { changed, invalid, readDraft } from './knowledge-read.ts';
import { batchSize, name, recordId, remaining } from './knowledge-table-read.ts';
import { closed, id, type AgentContext } from './runtime.ts';

const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
const field = { key: t.Enum(keys), name: text(lengths.name) };
const property = t.Union([
  t.Object({ ...field, type: t.Literal('text') }, closed),
  t.Object({ ...field, type: t.Literal('count') }, closed),
  t.Object(
    {
      ...field,
      type: t.Literal('choice'),
      options: t.Array(text(lengths.option), { minItems: 2, maxItems: maxOptions }),
    },
    closed,
  ),
]);
const answer = t.Optional(t.Union([text(lengths.answer), t.Integer({ minimum: 0, maximum: 999999999 })]));
const evidence = {
  note: knowledgeReviewHead,
  earlier: t.Optional(t.Object({ revisionId: id, sha256 }, closed)),
  blockId: t.Optional(localId),
  source: t.Optional(text(lengths.source)),
  year: t.Optional(t.Integer({ minimum: 1, maximum: 9999 })),
  answers: t.Optional(t.Object({ p1: answer, p2: answer, p3: answer, p4: answer }, { ...closed, minProperties: 1 })),
};
const add = t.Object(
  {
    ...evidence,
    title: text(lengths.title),
    finding: text(lengths.finding),
    status: t.Optional(t.Enum(stages)),
  },
  closed,
);
const fill = t.Object({ ...evidence, recordId, finding: t.Optional(text(lengths.finding)) }, closed);
const batch = { minItems: 1, maxItems: batchSize };

export const createTable = t.Object(
  {
    name,
    properties: t.Optional(t.Array(property, { minItems: 1, maxItems: keys.length })),
    records: t.Array(add, batch),
  },
  closed,
);
export const reviseTable = t.Object(
  {
    tableId: id,
    expectedVersionId: id,
    records: t.Array(t.Union([add, fill]), batch),
  },
  closed,
);

export type KnowledgeTableCreation = Static<typeof createTable>;
export type KnowledgeTableRevision = Static<typeof reviseTable>;
type Entry = KnowledgeTableRevision['records'][number];

function citation({ note, earlier, blockId }: Entry): RowReference {
  if (blockId && !portableBlock(blockId)) invalid('Choose a passage with a portable Research table block ID.');
  if (earlier?.revisionId === note.revisionId) invalid('Use earlier only for a different saved revision.');
  const { revisionId, sha256 } = earlier ?? note;
  return {
    notebookId: note.notebookId,
    target: { kind: 'revision', documentId: note.documentId, revisionId, sha256, ...(blockId && { blockId }) },
  };
}

function fillBlanks(row: Study, edit: Static<typeof fill>, reference: RowReference) {
  if (row.reference && !Value.Equal(row.reference, reference))
    invalid('Keep the original reference. Add a distinct record for a different source or passage.');
  const next = { ...row, reference };
  const fields: string[] = row.reference ? [] : ['reference'];
  for (const field of ['source', 'finding'] as const) {
    const value = edit[field];
    if (value === undefined) continue;
    if (row[field].trim()) invalid('Fill only blank fields. Leave existing text untouched.');
    next[field] = value;
    fields.push(field);
  }
  if (edit.year !== undefined) {
    if (row.year !== null) invalid('This record already has a year.');
    next.year = edit.year;
    fields.push('year');
  }
  if (edit.answers) {
    for (const key of keys) {
      if (edit.answers[key] === undefined) continue;
      if (row.answers?.[key] !== undefined) invalid('This record already has an answer for that property.');
      next.answers = { ...next.answers, [key]: edit.answers[key] };
      fields.push(key);
    }
  }
  if (!fields.length) invalid('Select a missing field or a new record.');
  return { row: next, fields };
}

type Effect =
  | { kind: 'add'; recordId: number; title: string }
  | { kind: 'fill'; recordId: number; title: string; fields: string[]; existingFinding?: string };
function plan(table: ResearchTable, records: Entry[]) {
  const rows = new Map(table.rows.map((row) => [row.id, row]));
  const added: Study[] = [];
  const edited = new Set<number>();
  const effects: Effect[] = [];
  let nextId = table.nextId;
  const room = remaining(table);
  for (const edit of records) {
    const reference = citation(edit);
    if ('recordId' in edit) {
      const original = rows.get(edit.recordId);
      if (!original || edited.has(edit.recordId)) invalid('Select each existing record by its exact number once.');
      const { row, fields } = fillBlanks(original, edit, reference);
      edited.add(original.id);
      rows.set(row.id, row);
      effects.push({
        kind: 'fill',
        recordId: row.id,
        title: row.title,
        fields,
        ...(!original.reference && original.finding && { existingFinding: original.finding }),
      });
    } else {
      if (added.length >= room) invalid('Not enough records or numbers remain. Choose a new table.');
      const row: Study = {
        id: nextId++,
        title: edit.title,
        source: edit.source ?? '',
        finding: edit.finding,
        year: edit.year ?? null,
        status: edit.status ?? 'queue',
        ...(edit.answers && { answers: edit.answers }),
        reference,
      };
      added.push(row);
      effects.push({ kind: 'add', recordId: row.id, title: row.title });
    }
  }

  // Saved notes in Web prepend additions in pick order. Preserve every existing number and saved view.
  let candidate: ResearchTable;
  try {
    candidate = readTable(
      new TextEncoder().encode(JSON.stringify({ ...table, nextId, rows: [...added, ...rows.values()] })),
    );
  } catch {
    invalid('Check the native research table limits, property definitions, options and field values.');
  }

  // A saved filter can hide a second citation. Report overlap without disclosing the hidden finding.
  const uses = new Map<string, number[]>();
  for (const row of candidate.rows) {
    if (!row.reference) continue;
    const address = row.reference.notebookId + row.reference.target.documentId;
    const ids = uses.get(address) ?? [];
    ids.push(row.id);
    uses.set(address, ids);
  }
  const repeated = effects.flatMap((effect, i) => {
    if (effect.kind === 'fill' && !effect.fields.includes('reference')) return [];
    const { recordId } = effect;
    const { note } = records[i]!;
    const ids = uses.get(note.notebookId + note.documentId)!;
    return ids.length > 1
      ? [{ recordId, otherUses: ids.length - 1, firstOtherId: ids[0] === recordId ? ids[1]! : ids[0]! }]
      : [];
  });
  return { candidate, effects, repeated };
}

export function planCreation(input: KnowledgeTableCreation) {
  if (!validTableName(input.name)) invalid('Choose a nonblank, trimmed private table name on one line.');
  return plan({ ...emptyTable, ...(input.properties && { properties: input.properties }) }, input.records);
}

export function planRevision(table: ResearchTable, input: KnowledgeTableRevision) {
  return plan(table, input.records);
}

type Draft = Awaited<ReturnType<typeof readDraft>>;
function excerpt(draft: Draft, blockId?: string) {
  const { body } = draft;
  const block = blockId ? selectedBlock(body, blockId) : null;
  if (block && !['paragraph', 'heading', 'codeBlock'].includes(block.type))
    invalid('Select a paragraph, heading or code passage.');
  const runs = documentTextOutsideSpoilers(block ? { ...body, doc: { type: 'doc', content: [block] } } : body);
  const opening = runs.find((run) => run.trim());
  if (!opening) invalid('Choose a saved source with visible text for this finding.');
  const text = (block ? runs.join(' … ') : opening).trim();
  return text.length > 280 ? text.slice(0, 279).replace(/[\uD800-\uDBFF]$/, '') + '…' : text;
}

// Inspect only explicit private picks. Existing table locators are inert, even when they look usable.
export async function verifyEvidence(context: AgentContext, records: Entry[]) {
  const proofs: { title: string; excerpt: string; scope: 'passage' | 'opening' }[] = [];
  const groups = new Map<string, number[]>();
  for (const [index, { note }] of records.entries()) {
    const key = note.notebookId + note.documentId;
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  }
  for (const indexes of groups.values()) {
    const { notebookId, documentId } = records[indexes[0]!]!.note;
    const current = await readDraft(context, notebookId, documentId);
    for (const index of indexes) {
      const { note, earlier, blockId } = records[index]!;
      if (!sameKnowledgeSave(note, current)) changed('A picked note changed. Select the current saved version again.');
      const draft = earlier ? await readDraft(context, notebookId, documentId, earlier.revisionId) : current;
      if (earlier && draft.sha256 !== earlier.sha256) changed('The selected earlier save has a different digest.');
      proofs[index] = { title: draft.title, excerpt: excerpt(draft, blockId), scope: blockId ? 'passage' : 'opening' };
    }
  }
  return proofs;
}
