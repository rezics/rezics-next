import type { Release } from '@rezics/definitions';
import { partitionReadClients } from '../database/read-snapshot.ts';
import type { CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { currentRelationFacts, currentRelationKey, type CurrentRelationCandidate } from './current-relations.ts';
import { readSubjectSummaries, type SubjectSummary } from './summaries.ts';
import { effectiveGlobalSlotFactsBatch, effectiveSlotFacts } from './slots.ts';
import { pendingRelationRanges } from './relation-receiver-coverage.ts';
import readReleaseRelations from './work-release-card-relations.sql';
import listOutboundLinks from './list-outbound-links-by-property.sql';
import { linkScanLimit } from './link-window.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { factDataTypes, isRelationProperty, resolveItem, type FactRow, type Statement } from './item.ts';
import { withReadTransaction } from './read.ts';
import { applyWorkReleaseCardFieldFences } from './work-release-card-field-fences.ts';
import { waitForSubjectBatchLinks } from './link-freshness.ts';
import type { WorkReleaseCardsInput } from './copy-work-reader-port.ts';
import {
  workReleaseCardFieldLimit,
  workReleaseCardLimit,
  workReleaseCardProperties,
  workReleaseCardQualifierLimit,
  workReleaseCardReferenceLimit,
  workReleaseCardReferencePartLimit,
  workReleaseCardResponseBytes,
  workReleaseCardStatementBytes,
} from './copy-work-reader-port.ts';

export {
  workReleaseCardFieldLimit,
  workReleaseCardLimit,
  workReleaseCardProperties,
  workReleaseCardQualifierLimit,
  workReleaseCardReferenceLimit,
  workReleaseCardReferencePartLimit,
  workReleaseCardResponseBytes,
  workReleaseCardStatementBytes,
} from './copy-work-reader-port.ts';

export type WorkReleaseCardField =
  | { state: 'unsupported' | 'withheld' | 'missing' | 'unavailable' }
  | { state: 'available'; statements: Statement[]; related: Record<string, SubjectSummary> };

export type WorkReleaseCard = {
  subject: string;
  type: string;
  summary: SubjectSummary;
  membership: Statement;
  related: Record<string, SubjectSummary>;
  fields: Record<(typeof workReleaseCardProperties)[number], WorkReleaseCardField>;
};

export type WorkReleaseCards = { state: 'unavailable' } | { state: 'available'; cards: WorkReleaseCard[] };

type SelectedField = { facts: FactRow[]; withheld: boolean; unavailable?: boolean };
type CardSource = {
  id: string;
  type: string;
  summary: SubjectSummary;
  membership: Statement;
  related: Record<string, SubjectSummary>;
};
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

async function readGlobalCardRelations(client: CommandTransaction, slots: readonly CardSlot[]) {
  const fields = slots.map(() => [] as Locator[]);
  if (!slots.length) return fields;
  const rows = (await readReleaseRelations.run(client, {
    routes: slots.map(({ subject }) => routeOf(subject)!),
    subjects: slots.map(({ subject }) => subject),
    properties: slots.map(({ property }) => property),
    page_limit: workReleaseCardFieldLimit + 1,
  })) as (Locator & { ordinal: number })[];
  for (const row of rows) fields[row.ordinal - 1]!.push(row);
  return fields;
}

async function readLocalCardRelation(client: CommandTransaction, context: string, slot: CardSlot) {
  const rawLimit = linkScanLimit(workReleaseCardFieldLimit);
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

function statementsWithinBudget(statements: readonly Statement[]): boolean {
  return (
    statements.length <= workReleaseCardFieldLimit &&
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

export type WorkReleaseCardFactProjection = { statements: Statement[]; unavailable: boolean };

/** Project one selected native batch through the canonical item resolver without filling missing row evidence. */
export function projectWorkReleaseCardFacts(
  subject: string,
  type: string,
  release: Release,
  context: string,
  fields: ReadonlyMap<string, readonly FactRow[] | null>,
): Map<string, WorkReleaseCardFactProjection> {
  const projected = new Map<string, WorkReleaseCardFactProjection>();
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
      unavailable: !statementsWithinBudget(statements),
    });
  }
  return projected;
}

function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

/** Read only the finite selected facts used by public release comparison cards for the supplied page. */
export async function readNativeWorkReleaseCards(input: WorkReleaseCardsInput): Promise<WorkReleaseCards> {
  const context = input.context ?? GLOBAL_CONTEXT;
  const defaults = input.defaults ?? {};
  if (!input.caughtUp || input.links.length > workReleaseCardLimit) return { state: 'unavailable' };
  const memberships: CardSource[] = [];
  const selected = new Map<string, Map<string, SelectedField>>();
  const routeById = new Map<string, number>();
  for (const link of input.links.slice(0, workReleaseCardLimit)) {
    const assertion = link.assertion;
    const summary = link.summary;
    if (
      link.property !== 'schema:exampleOfWork' ||
      !assertion ||
      !summary ||
      assertion.id !== link.statement ||
      assertion.property.id !== 'schema:exampleOfWork' ||
      assertion.value.type !== 'value' ||
      assertion.value.content !== input.subject
    )
      continue;
    const route = routeOf(link.subject);
    if (route === null) continue;
    routeById.set(link.subject, partitionOf(route));
    memberships.push({
      id: link.subject,
      type: summary.type,
      summary,
      membership: assertion,
      related: link.related ?? {},
    });
  }
  if (!memberships.length) return { state: 'available', cards: [] };

  try {
    const ids = [...new Set(memberships.map(({ id }) => id))];
    if (!(await waitForSubjectBatchLinks(input.pool, input.seen, ids, input.deadline))) return { state: 'unavailable' };
    const requested = new Map<string, string[]>();
    for (const { id, type } of memberships) {
      const admitted = input.release.types[type]?.properties ?? [];
      requested.set(
        id,
        workReleaseCardProperties.filter(
          (property) => admitted.includes(property) && input.release.properties[property],
        ),
      );
    }

    const slots = ids.flatMap((subject) => (requested.get(subject) ?? []).map((property) => ({ subject, property })));
    const scalarSlots = slots.filter(({ property }) => !isRelationProperty(input.release, property));
    const relationSlots = slots.filter(({ property }) => isRelationProperty(input.release, property));
    for (const id of ids) selected.set(id, new Map());
    const global = context === GLOBAL_CONTEXT;
    const typeById = new Map(memberships.map(({ id, type }) => [id, type]));
    const relationCandidates: RelationKey[] = [];
    const relationFacts = new Map<string, FactRow>();
    await withReadTransaction(
      input.pool,
      async (client) => {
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
        const scalars = global ? await effectiveGlobalSlotFactsBatch(client, scalarSlots) : undefined;
        for (const [index, { subject, property }] of scalarSlots.entries()) {
          const view = scalars
            ? scalars[index]!
            : await effectiveSlotFacts(local(subject), subject, property, context, defaults);
          const field = {
            facts: view.facts.filter((fact) => fact.kind === 'statement'),
            withheld: 'resolution' in view && !!view.resolution,
          };
          selected.get(subject)!.set(property, field);
          scalarFields.push({ subject, property, field });
        }
        await applyWorkReleaseCardFieldFences(client, input.routeKey, clientsByHome, scalarFields);

        const relations = global ? await readGlobalCardRelations(client, relationSlots) : undefined;
        for (const [index, slot] of relationSlots.entries()) {
          const { subject: id, property } = slot;
          const fields = selected.get(id)!;
          if (pending.has(`${id}\0${property}`)) {
            fields.set(property, { facts: [], withheld: false, unavailable: true });
            continue;
          }
          const rows = relations ? relations[index]! : await readLocalCardRelation(local(id), context, slot);
          if (
            !rows ||
            rows.length > workReleaseCardFieldLimit ||
            !rows.every((row): row is Locator & { value: NonNullable<Locator['value']> } => row.value != null)
          ) {
            fields.set(property, { facts: [], withheld: false, unavailable: true });
            continue;
          }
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
      },
      input.deadline,
    );

    for (const { id, property, candidate } of relationCandidates) {
      const field = selected.get(id)!.get(property)!;
      const current = relationFacts.get(currentRelationKey(candidate));
      if (current) field.facts.push(current);
      else field.withheld = true;
    }

    const projected = new Map<string, Map<string, WorkReleaseCardFactProjection>>();
    for (const [id, fields] of selected) {
      const batch = new Map<string, readonly FactRow[] | null>();
      for (const [property, field] of fields) batch.set(property, field.unavailable ? null : field.facts);
      projected.set(id, projectWorkReleaseCardFacts(id, typeById.get(id)!, input.release, context, batch));
    }

    const targetIds = new Set<string>();
    for (const [id, fields] of projected) {
      const selectedFields = selected.get(id);
      for (const [property, field] of fields) {
        if (field.unavailable || selectedFields?.get(property)?.withheld || selectedFields?.get(property)?.unavailable)
          continue;
        for (const statement of field.statements) {
          if (
            statement.property.data_type === 'wikibase-item' &&
            statement.value.type === 'value' &&
            typeof statement.value.content === 'string' &&
            routeOf(statement.value.content) !== null
          )
            targetIds.add(statement.value.content);
        }
      }
    }

    const summaries = new Map<string, SubjectSummary | null>();
    const targets = [...targetIds];
    for (let offset = 0; offset < targets.length; offset += 256) {
      const batch = targets.slice(offset, offset + 256);
      const response = await readSubjectSummaries(
        {
          client: input.pool,
          pool: input.pool,
          routeKey: input.routeKey,
          deadline: input.deadline,
          release: input.release,
          authorize: input.authorizeSummary ?? (async () => false),
        },
        batch,
        { languages: input.languages },
      );
      for (const [id, summary] of response) summaries.set(id, summary);
    }

    const cards: WorkReleaseCard[] = memberships.map(({ id, type, summary, membership, related }) => {
      const fields = {} as Record<(typeof workReleaseCardProperties)[number], WorkReleaseCardField>;
      const selectedFields = selected.get(id) ?? new Map<string, SelectedField>();
      const projectedFields = projected.get(id) ?? new Map<string, WorkReleaseCardFactProjection>();
      const cardRelated: Record<string, SubjectSummary> = { ...related };
      for (const property of workReleaseCardProperties) {
        if (!(requested.get(id) ?? []).includes(property)) {
          fields[property] = { state: 'unsupported' };
          continue;
        }
        const field = selectedFields.get(property);
        if (!field || (!field.facts.length && field.withheld)) {
          fields[property] = { state: 'withheld' };
          continue;
        }
        if (field.unavailable) {
          fields[property] = { state: 'unavailable' };
          continue;
        }
        const projection = projectedFields.get(property);
        if (!projection || projection.unavailable) {
          fields[property] = { state: 'unavailable' };
          continue;
        }
        if (!projection.statements.length) {
          fields[property] = { state: 'missing' };
          continue;
        }
        if (field.withheld) {
          fields[property] = { state: 'withheld' };
          continue;
        }
        const statements: Statement[] = [];
        const fieldRelated: Record<string, SubjectSummary> = {};
        let withheld = false;
        for (const statement of projection.statements) {
          if (statement.property.data_type === 'wikibase-item' && statement.value.type === 'value') {
            if (typeof statement.value.content !== 'string' || routeOf(statement.value.content) === null) {
              withheld = true;
              break;
            }
            const relatedSummary = summaries.get(statement.value.content);
            if (!relatedSummary) {
              withheld = true;
              break;
            }
            fieldRelated[statement.value.content] = relatedSummary;
          }
          statements.push(statement);
        }
        // Do not reveal a visible prefix of a withheld relationship through
        // the card's shared summaries. Other disclosed fields keep their own.
        if (!withheld) Object.assign(cardRelated, fieldRelated);
        fields[property] = withheld
          ? { state: 'withheld' }
          : statements.length
            ? { state: 'available', statements, related: fieldRelated }
            : { state: 'missing' };
      }
      return { subject: id, type, summary, membership, related: cardRelated, fields };
    });
    const result: WorkReleaseCards = { state: 'available', cards };
    return jsonBytes(result) <= workReleaseCardResponseBytes ? result : { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}

export { readWorkReleaseCards } from './copy-work-application.ts';
