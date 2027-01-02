import { routeOf } from '../route/route.ts';
import { readSelectedCardFields } from './selected-card-fields.ts';
import type { Statement } from './item.ts';
import { readSubjectSummaries, type SubjectSummary } from './summaries.ts';
import { withReadTransaction } from './read.ts';
import { waitForSubjectBatchLinks } from './link-freshness.ts';
import type { WorkReleaseCardsInput } from './copy-work-reader-port.ts';
import {
  workReleaseCardLimit,
  workReleaseCardProperties,
  workReleaseCardResponseBytes,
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

type CardSource = {
  id: string;
  type: string;
  summary: SubjectSummary;
  membership: Statement;
  related: Record<string, SubjectSummary>;
};

function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

/** Read only the finite selected facts used by public release comparison cards for the supplied page. */
export async function readNativeWorkReleaseCards(input: WorkReleaseCardsInput): Promise<WorkReleaseCards> {
  if (!input.caughtUp || input.links.length > workReleaseCardLimit) return { state: 'unavailable' };
  const memberships: CardSource[] = [];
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

    const { selected, projected, overflow } = await withReadTransaction(
      input.pool,
      (client) =>
        readSelectedCardFields(client, input, requested, new Map(memberships.map(({ id, type }) => [id, type]))),
      input.deadline,
    );

    if (overflow) return { state: 'unavailable' };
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
      const selectedFields = selected.get(id)!;
      const projectedFields = projected.get(id)!;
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
