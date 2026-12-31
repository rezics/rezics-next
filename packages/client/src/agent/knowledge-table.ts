import { catalogueBytes, catalogueDigest } from '@rezics/definitions/catalogue';
import type { ResearchTable } from '@rezics/definitions/research-table';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { changed, invalid } from './knowledge-read.ts';
import {
  createTable,
  planCreation,
  planRevision,
  reviseTable,
  verifyEvidence,
  type KnowledgeTableCreation,
  type KnowledgeTableRevision,
} from './knowledge-table-plan.ts';
import {
  accountTables,
  batchSize,
  name,
  noStore,
  openTable,
  recordId,
  remaining,
  tableReadTools,
  type KnowledgeTableSelection,
} from './knowledge-table-read.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';
import { confirmed, requireReview, reviewHash, reviewSha256, unknownReceipt } from './subject-review.ts';

export type { KnowledgeTableCreation, KnowledgeTableRevision } from './knowledge-table-plan.ts';
export type { KnowledgeTableSelection, KnowledgeTableWindow } from './knowledge-table-read.ts';

const readNote = 'knowledge_document.private_read';
const read = 'knowledge_table.read';
const create = 'knowledge_table.create';
const revise = 'knowledge_table.revise';
const reviewSchema = t.Object(
  {
    name,
    tableSha256: reviewSha256,
    recordIds: t.Array(recordId, { minItems: 1, maxItems: batchSize, uniqueItems: true }),
    repeated: t.Array(t.Object({ recordId, otherUses: recordId, firstOtherId: recordId }, closed), {
      maxItems: batchSize,
    }),
    evidence: t.Array(
      t.Object(
        {
          title: t.String({ minLength: 1, maxLength: 512 }),
          excerpt: t.String({ minLength: 1, maxLength: 280 }),
          scope: t.Enum(['passage', 'opening']),
        },
        closed,
      ),
      { minItems: 1, maxItems: batchSize },
    ),
  },
  closed,
);
const confirmation = { ...confirmed, review: reviewSchema, reviewSha256, repeatConfirmed: t.Optional(t.Literal(true)) };
const approvedCreation = t.Object({ change: createTable, ...confirmation }, closed);
const approvedRevision = t.Object({ change: reviseTable, ...confirmation }, closed);
type Approval = Static<typeof approvedCreation> | Static<typeof approvedRevision>;
type Change = KnowledgeTableCreation | KnowledgeTableRevision;
type Plan = ReturnType<typeof planCreation>;

function digest(table: ResearchTable) {
  return catalogueDigest(catalogueBytes(table)).slice('sha256:'.length);
}

async function propose(context: AgentContext, change: Change) {
  if ('name' in change) return { name: change.name, plan: planCreation(change) };
  const { item, table } = await openTable(context, change.tableId);
  if (item.versionId !== change.expectedVersionId) changed('Select the current research table version before review.');
  return { name: item.name, plan: planRevision(table, change) };
}

function describe(name: string, { candidate, effects, repeated }: Plan) {
  return { name, tableSha256: digest(candidate), recordIds: effects.map((effect) => effect.recordId), repeated };
}

async function prepare(context: AgentContext, change: Change) {
  const { name, plan } = await propose(context, change);
  const evidence = await verifyEvidence(context, change.records);
  const details = { ...describe(name, plan), evidence };
  if (!Value.Check(reviewSchema, details)) changed('The selected evidence could not be verified.');
  const creating = 'name' in change;
  const operation = creating ? create : revise;
  const input = { change, key: crypto.randomUUID(), review: details };
  return {
    effects: plan.effects,
    properties: plan.candidate.properties ?? [],
    savedViewCount: plan.candidate.views?.length ?? 0,
    resultingCount: plan.candidate.rows.length,
    remaining: remaining(plan.candidate),
    action: {
      tool: creating ? ('knowledge_table_create' as const) : ('knowledge_table_revise' as const),
      input: { ...input, reviewSha256: reviewHash(context, operation, input) },
    },
  };
}

export type KnowledgeTableProposal = Awaited<ReturnType<typeof prepare>>;

async function checkedTable(context: AgentContext, change: Change, review: Static<typeof reviewSchema>) {
  const { evidence: _, ...expected } = review;
  let plan: Plan;
  if ('name' in change) {
    if (change.name !== review.name) changed('Check the reviewed name of the new research table.');
    plan = planCreation(change);
  } else {
    const { item, table } = await openTable(context, change.tableId);
    if (item.versionId !== change.expectedVersionId) {
      // Only the latest snapshot exists. A lost reply can leave exactly the proposed bytes there.
      // Replay with the original guard and key. A new command cannot pass that retired guard.
      if (item.name === review.name && digest(table) === review.tableSha256) return table;
      throw new AgentError('The table changed. Reconcile any lost reply before preparing a new selection.', {
        code: 'selection_changed',
        next: 'reconcile',
      });
    }
    if (item.name !== review.name) changed('The reviewed table name changed. Select it again.');
    plan = planRevision(table, change);
  }
  if (!Value.Equal(describe(review.name, plan), expected))
    changed('The proposed records changed. Reopen the research table before deciding.');
  return plan.candidate;
}

async function save(context: AgentContext, input: Approval) {
  const { key, change, review, reviewSha256 } = input;
  requireReview(context, 'name' in change ? create : revise, { change, key, review }, reviewSha256);
  if (review.repeated.length && !input.repeatConfirmed)
    invalid('Review repeated uses and set repeatConfirmed only after approval of the additional citation.');
  const table = await checkedTable(context, change, review);
  if (!Value.Equal(await verifyEvidence(context, change.records), review.evidence))
    changed('The selected source changed. Recheck the evidence before saving.');
  const tables = accountTables(context);
  const options = { ...command(key), fetch: noStore };
  const response =
    'name' in change
      ? await tables.post({ name: change.name, table }, options)
      : await tables({ tableId: change.tableId }).put({ expectedVersionId: change.expectedVersionId, table }, options);
  const { tableId, versionId } = result(response);
  if (
    response.status !== 200 ||
    !Value.Check(id, tableId) ||
    !Value.Check(id, versionId) ||
    ('tableId' in change && (tableId !== change.tableId || versionId === change.expectedVersionId))
  )
    unknownReceipt();

  // A replayed receipt can predate the current version. Reading back requires its own permission.
  const selection: KnowledgeTableSelection = {
    tableId,
    versionId,
    recordIds: review.recordIds,
    fields: ['title', 'status', 'finding', 'reference'],
  };
  return {
    receipt: { tableId, versionId },
    name: review.name,
    rowCount: table.rows.length,
    recordIds: review.recordIds,
    open: '/knowledge?view=table',
    tableSuffix: tableId.slice(-8),
    inspect: { tool: 'knowledge_table' as const, input: selection },
  };
}

export type KnowledgeTableReceipt = Awaited<ReturnType<typeof save>>;

export function knowledgeTableTools(context: AgentContext) {
  return [
    ...tableReadTools(context),
    tool(
      'knowledge_table_prepare_create',
      'Review one new private account research table with 1–10 findings. Supply a current owned note (notebookId, documentId, revisionId, sha256) per record. Optional earlier pins a different verified revision. Optional blockId selects its passage. Check excerpts and repeated sources. No save.',
      createTable,
      (change) => prepare(context, structuredClone(change)),
      { access: 'private', operations: [readNote] },
    ),
    tool(
      'knowledge_table_prepare_revision',
      'Review up to ten cited findings on one exact private table. Add with title and finding, or fill only blank slots by recordId. Include the current note identity, optional earlier save and blockId. Keep existing references and views. Review repeated uses even outside filters. No save.',
      reviseTable,
      (change) => prepare(context, structuredClone(change)),
      { access: 'private', operations: [read, readNote] },
    ),
    tool(
      'knowledge_table_create',
      'After permission for this private account table, send the exact prepared action.input plus permissionConfirmed and, for repeated sources, repeatConfirmed. Rechecks every picked note. Retry a lost reply only with the identical input and key. The receipt identifies the saved version only.',
      approvedCreation,
      (input) => save(context, structuredClone(input)),
      { access: 'draft', operations: [create, readNote] },
    ),
    tool(
      'knowledge_table_revise',
      'After permission, send the exact prepared action.input plus permissionConfirmed and, for repeated sources, repeatConfirmed. Rechecks the notes and saves a complete private revision preserving untouched data. Keep the reviewed version and key on retry. Reconcile any different head before another decision.',
      approvedRevision,
      (input) => save(context, structuredClone(input)),
      { access: 'draft', operations: [read, revise, readNote] },
      'replace',
    ),
  ];
}
