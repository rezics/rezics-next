import type { PoolClient } from 'pg';
import { singleParentSlot } from '@rezics/definitions/contract';
import type { Release } from '@rezics/definitions';
import { partitionReadClients } from '../database/read-snapshot.ts';
import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { currentRelationFacts, currentRelationKey, type CurrentRelationCandidate } from './current-relations.ts';
import { effectiveGlobalSlotFactsBatch, effectiveContextSlotFactsBatch } from './slots.ts';
import { pendingRelationRanges } from './relation-receiver-coverage.ts';
import readReleaseRelations from './work-release-card-relations.sql';
import listOutboundLinks from './list-outbound-links-by-property.sql';
import { linkScanLimit } from './link-window.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { factDataTypes, isRelationProperty, resolveItem, type FactRow, type Statement } from './item.ts';
import { applyWorkReleaseCardFieldFences } from './work-release-card-field-fences.ts';
import {
  workReleaseCardFieldLimit,
  workReleaseCardQualifierLimit,
  workReleaseCardReferenceLimit,
  workReleaseCardReferencePartLimit,
  workReleaseCardStatementBytes,
} from './copy-work-reader-port.ts';

type SelectedField = { facts: FactRow[]; withheld: boolean; unavailable?: boolean };
type RelationKey = { id: string; property: string; candidate: CurrentRelationCandidate };
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

type CardSlot = { subject: string; property: string };
type Locator = {
  statement: string;
  slot: string;
  target: string | null;
  external: string | null;
  value: CurrentRelationCandidate['value'];
};

async function readGlobalCardRelations(client: CommandTransaction, slots: readonly CardSlot[], limit: number) {
  const fields = slots.map(() => [] as Locator[]);
  if (!slots.length) return fields;
  // Bound each SQL page even when an Event Context contributes several extra predicates.
  const width = Math.floor(8192 / limit);
  for (let begin = 0; begin < slots.length; begin += width) {
    const page = slots.slice(begin, begin + width);
    const rows = (await readReleaseRelations.run(client, {
      routes: page.map(({ subject }) => routeOf(subject)!),
      subjects: page.map(({ subject }) => subject),
      properties: page.map(({ property }) => property),
      page_limit: limit + 1,
    })) as (Locator & { ordinal: number })[];
    for (const row of rows) fields[begin + row.ordinal - 1]!.push(row);
  }
  return fields;
}

async function readLocalCardRelation(client: CommandTransaction, context: string, slot: CardSlot, limit: number) {
  const rawLimit = linkScanLimit(limit);
  const raw = (await listOutboundLinks.run(client, {
    context_id: context,
    route: routeOf(slot.subject)!,
    subject_id: slot.subject,
    property: slot.property,
    filter_value: NIL_UUID,
    after_order: '',
    after_target: NIL_UUID,
    after_statement: NIL_UUID,
    page_limit: rawLimit + 1,
  })) as (Locator & { suppressed: boolean })[];
  // Even an empty prefix cannot establish missing or withheld on a partial scan.
  return raw.length > rawLimit ? undefined : raw.filter((row) => !row.suppressed);
}

function statementBytes(statement: Statement): number {
  return new TextEncoder().encode(JSON.stringify(statement)).byteLength;
}

function statementsWithinBudget(statements: readonly Statement[], limit: number): boolean {
  return (
    statements.length <= limit &&
    statements.every((statement) => {
      return (
        statement.qualifiers.length <= workReleaseCardQualifierLimit &&
        statement.references.length <= workReleaseCardReferenceLimit &&
        statement.references.every((reference) => reference.parts.length <= workReleaseCardReferencePartLimit) &&
        statementBytes(statement) <= workReleaseCardStatementBytes
      );
    })
  );
}

export type SelectedCardFactProjection = { statements: Statement[]; unavailable: boolean };

/** Project one selected native batch through the canonical item resolver without filling missing row evidence. */
export function projectSelectedCardFacts(
  subject: string,
  type: string,
  release: Release,
  context: string,
  fields: ReadonlyMap<string, readonly FactRow[] | null>,
  limit: number = workReleaseCardFieldLimit,
): Map<string, SelectedCardFactProjection> {
  const projected = new Map<string, SelectedCardFactProjection>();
  const projectable = new Map<string, readonly FactRow[]>();
  const rows: FactRow[] = [];
  for (const [property, facts] of fields) {
    if (
      facts === null ||
      facts.some(
        (fact) =>
          fact.kind !== 'statement' ||
          fact.property !== property ||
          !fact.statement_id ||
          fact.fact_revision === null ||
          fact.fact_revision === undefined ||
          typeof fact.fact_release !== 'string' ||
          fact.fact_release.length === 0,
      )
    ) {
      projected.set(property, { statements: [], unavailable: true });
      continue;
    }
    projectable.set(property, facts);
    rows.push(...facts);
    projected.set(property, { statements: [], unavailable: false });
  }
  if (!rows.length) return projected;

  // Every row in this batch has its own stored evidence. The first row supplies only the
  // resolver's required subject-level fallback, which is unused for these complete rows.
  const evidence = rows[0]!;
  const item = resolveItem(subject, rows, type, factDataTypes(release, rows), {
    revision: evidence.fact_revision!,
    release: evidence.fact_release!,
    context,
  });
  for (const property of projectable.keys()) {
    const statements = item.statements[property] ?? [];
    projected.set(property, {
      statements,
      unavailable: !statementsWithinBudget(statements, limit),
    });
  }
  return projected;
}

/** Resolve the selected native fields on one holder snapshot. Each caller owns its disclosure budget. */
export async function readSelectedCardFields(
  client: PoolClient,
  input: {
    release: Release;
    routeKey: Uint8Array;
    context?: string;
    defaults?: Readonly<Record<string, 'inherit' | 'suppress'>>;
  },
  requested: ReadonlyMap<string, readonly string[]>,
  typeById: ReadonlyMap<string, string>,
  { limit = workReleaseCardFieldLimit, relationBudget = 8192 }: { limit?: 32 | 128; relationBudget?: number } = {},
) {
  const context = input.context ?? GLOBAL_CONTEXT;
  const defaults = input.defaults ?? {};
  const selected = new Map<string, Map<string, SelectedField>>();
  const projected = new Map<string, Map<string, SelectedCardFactProjection>>();
  const ids = [...requested.keys()];
  const routeById = new Map(ids.map((id) => [id, partitionOf(routeOf(id)!)] as const));
  const slots = ids.flatMap((subject) => requested.get(subject)!.map((property) => ({ subject, property })));
  // A single-parent relation uses the property's scalar address. Read its full selection even if the
  // outgoing graph concealed a target, so a suppressed disclosure condition cannot look absent.
  const scalar = ({ property, subject }: CardSlot) =>
    singleParentSlot(property, typeById.get(subject)) || !isRelationProperty(input.release, property);
  const scalarSlots = slots.filter(scalar);
  const relationSlots = slots.filter((slot) => !scalar(slot));
  for (const id of ids) selected.set(id, new Map());
  const global = context === GLOBAL_CONTEXT;
  const relationCandidates: RelationKey[] = [];
  const relationFacts = new Map<string, FactRow>();
  // All logical homes must be present and bound on this same snapshot.
  const clientsByHome = await partitionReadClients(client, [...new Set(routeById.values())]);
  const local = (id: string) => clientsByHome.get(routeById.get(id)!)!;
  const pending = new Set(
    (global
      ? []
      : await pendingRelationRanges(
          client,
          relationSlots.map(({ subject, property }) => ({
            route: routeOf(subject)!,
            subject,
            inbound: false,
            property,
          })),
        )
    ).map(({ subject, property }) => `${subject}\0${property}`),
  );
  const scalarFields: { subject: string; property: string; field: SelectedField }[] = [];
  const scalars = global ? await effectiveGlobalSlotFactsBatch(client, scalarSlots) : [];
  if (!global) {
    for (const [subject, group] of Map.groupBy(scalarSlots, ({ subject }) => subject)) {
      scalars.push(...(await effectiveContextSlotFactsBatch(local(subject), subject, group, context, defaults)));
    }
  }
  for (const [index, { subject, property }] of scalarSlots.entries()) {
    const view = scalars[index]!;
    const guarded = singleParentSlot(property, typeById.get(subject));
    const facts = view.facts.filter((fact) => fact.kind === 'statement');
    const field = {
      facts,
      // A default can suppress a slot that never held anything. Conversely, an actual
      // parent that no longer has a visible selection cannot safely become absent.
      withheld: guarded
        ? !!view.omitted || (!!view.occupied && !facts.some((fact) => (fact.body as Statement).rank !== 'deprecated'))
        : !!view.resolution || !!view.omitted,
    };
    selected.get(subject)!.set(property, field);
    scalarFields.push({ subject, property, field });
  }
  await applyWorkReleaseCardFieldFences(client, input.routeKey, clientsByHome, scalarFields);

  const relations = global ? await readGlobalCardRelations(client, relationSlots, limit) : undefined;
  for (const [index, slot] of relationSlots.entries()) {
    const { subject: id, property } = slot;
    const fields = selected.get(id)!;
    if (pending.has(`${id}\0${property}`)) {
      fields.set(property, { facts: [], withheld: false, unavailable: true });
      continue;
    }
    const rows = relations ? relations[index]! : await readLocalCardRelation(local(id), context, slot, limit);
    if (
      !rows ||
      rows.length > limit ||
      !rows.every((row): row is Locator & { value: NonNullable<Locator['value']> } => row.value != null)
    ) {
      fields.set(property, { facts: [], withheld: false, unavailable: true });
      continue;
    }
    if (relationCandidates.length + rows.length > relationBudget) return { selected, projected, overflow: true };
    fields.set(property, { facts: [], withheld: false });
    const relationFilter = input.release.properties[property]?.relation?.filter;
    for (const row of rows) {
      relationCandidates.push({
        id,
        property,
        candidate: {
          subject: id,
          property,
          candidate: row.statement,
          target: row.target,
          external: row.external,
          value: row.value,
          context,
          defaults,
          slot: row.slot,
          ...(relationFilter === undefined
            ? {}
            : { filterProperties: Array.isArray(relationFilter) ? relationFilter : [relationFilter] }),
          requireRelation: true,
        },
      });
    }
  }
  for (let offset = 0; offset < relationCandidates.length; offset += 500) {
    const batch = relationCandidates.slice(offset, offset + 500);
    const current = await currentRelationFacts(
      client,
      input.routeKey,
      batch.map(({ candidate }) => candidate),
    );
    for (const [key, fact] of current) relationFacts.set(key, fact);
  }

  for (const { id, property, candidate } of relationCandidates) {
    const field = selected.get(id)!.get(property)!;
    const current = relationFacts.get(currentRelationKey(candidate));
    if (current) field.facts.push(current);
    else field.withheld = true;
  }

  for (const [id, fields] of selected) {
    const batch = new Map<string, readonly FactRow[] | null>();
    for (const [property, field] of fields) batch.set(property, field.unavailable ? null : field.facts);
    projected.set(id, projectSelectedCardFacts(id, typeById.get(id)!, input.release, context, batch, limit));
  }
  return { selected, projected, overflow: false };
}
