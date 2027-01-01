import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { Release } from '@rezics/definitions/contract';
import { EVENT_LIMITS, eventTypeIds } from '@rezics/filter';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { accessCheck, type Access, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { publicContextEligibility, readPageContext, type ContextRecord } from './context.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { activeExtension, effectiveRelease, propertyContext } from './definition-release-read.ts';
import { isRelationProperty, type Snak, type Statement } from './item.ts';
import { waitForSubjectBatchLinks } from './link-freshness.ts';
import { withReadTransaction, withRequestDeadline } from './read.ts';
import { readSelectedCardFields } from './selected-card-fields.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import { readSelectedSubjectTerms } from './subject-reading-application.ts';
import { readSubjectSummaryObservation, type SubjectSummary } from './summaries.ts';

type Labels = Record<string, string>;
type PropertyLabels = Record<string, Labels>;
export type SelectedEvent = {
  id: string;
  type: string;
  revision: number;
  labels: Labels;
  descriptions: Labels;
  aliases?: Record<string, string[]>;
  statements: Record<string, Statement[]>;
  related: Record<string, { type: string; labels: Labels }>;
  propertyLabels: PropertyLabels;
};
export type SelectedEventInput = Readonly<{
  pool: Pool;
  routeKey: Uint8Array;
  actor: Actor;
  access: Access;
  deadline: number;
  ids: readonly string[];
  context?: string;
  /** Additional properties must be declared by the selected Context on Event. */
  properties?: readonly string[];
  languages?: readonly string[];
  seen?: readonly SessionComponent[];
}>;
export type SelectedEventRead =
  | { state: 'invalid' | 'unavailable' }
  | {
      state: 'available';
      digest: string;
      events: ReadonlyMap<string, SelectedEvent | null>;
      propertyLabels: PropertyLabels;
    };

const story = 'rezics:storyWork';
const civil = ['wdt:P585', 'schema:startDate', 'schema:endDate'];
const evidence = ['schema:url', 'rezics:furtherReadingUrl', 'wdt:P973', 'schema:name', 'schema:alternateName'];
const maxHolders = 16;
const maxTargets = 512;
const budget = { limit: 128, relationBudget: 1_024 } as const;
const maxBytes = 2 * 1024 * 1024;

function eventFields(release: Release, type: string, additional: readonly string[]) {
  const definition = release.types[type];
  if (!definition) return;
  const relations = definition.facets.filter(
    (key) => !propertyContext(key) && !!release.properties[key]?.relation && !release.properties[key]?.disclosure,
  );
  return [...new Set([...civil, story, ...relations, ...evidence, ...additional])].filter((key) =>
    definition.properties.includes(key),
  );
}

async function authority(input: SelectedEventInput) {
  const { pool, access, actor, deadline, properties = [] } = input;
  const context = input.context ?? GLOBAL_SUBJECT_CONTEXT;
  let defaults: ContextRecord['defaults'] = {};
  if (context !== GLOBAL_SUBJECT_CONTEXT) {
    const route = routeOf(context);
    if (route === null) return;
    const target = { route, id: context };
    const check = await accessCheck(
      access,
      actor,
      'context:read',
      {
        ...target,
        eligibility: publicContextEligibility(target),
      },
      { pool, deadline },
    );
    const visible = await readPageContext(pool, context, check);
    if (!visible) return;
    defaults = visible.context.defaults;
  }
  const layer = await effectiveRelease(pool, context, false, deadline);
  if (!layer?.release.types['schema:Event']?.properties.includes(story)) return;
  const { release } = layer;
  const extension = properties.length
    ? await withReadTransaction(pool, (client) => activeExtension(client, context), deadline)
    : null;
  for (const property of properties) {
    const term = extension?.extension.terms[property];
    if (
      context === GLOBAL_SUBJECT_CONTEXT ||
      propertyContext(property) !== context ||
      !term ||
      term.deprecated ||
      !term.domain.includes('schema:Event') ||
      !release.types['schema:Event']!.properties.includes(property) ||
      !isRelationProperty(release, property)
    )
      return;
  }
  // The result must be stable across disjoint candidate batches, including an empty opening.
  const digest = createHash('sha256')
    .update(JSON.stringify([context, layer.digest, layer.head, extension?.digest, extension?.head, defaults]))
    .digest('hex');
  const propertyLabels: PropertyLabels = {};
  const fields = new Map<string, string[]>();
  for (const type of eventTypeIds(release)) {
    const keys = eventFields(release, type, properties);
    if (!keys) continue;
    if (!keys.includes(story) || keys.length > 24 + EVENT_LIMITS.relations) return;
    fields.set(type, keys);
    for (const key of keys) propertyLabels[key] = release.properties[key]!.labels;
  }
  return { context, defaults, digest, release, fields, propertyLabels };
}

function itemTargets(statement: Statement) {
  const targets: string[] = [];
  const collect = (snak: Snak) => {
    if (
      snak.property.data_type === 'wikibase-item' &&
      snak.value.type === 'value' &&
      typeof snak.value.content === 'string' &&
      routeOf(snak.value.content) !== null
    )
      targets.push(snak.value.content);
  };
  collect(statement);
  statement.qualifiers.forEach(collect);
  for (const reference of statement.references) reference.parts.forEach(collect);
  return targets;
}

/** A hidden work or a conflicting choice must not turn a gated story into an undated public event. */
function disclosedEvent(
  event: SelectedEvent,
  related: ReadonlyMap<string, SubjectSummary | null>,
): SelectedEvent | null {
  const statements: SelectedEvent['statements'] = {};
  const visible = (part: Snak) =>
    part.property.data_type !== 'wikibase-item' ||
    part.value.type !== 'value' ||
    (typeof part.value.content === 'string' && !!related.get(part.value.content)?.label?.value);
  for (const [property, rows] of Object.entries(event.statements)) {
    for (const row of rows) {
      // A URL can name a concealed citation target. A missing role can change an assertion's meaning.
      if (!visible(row) || !row.qualifiers.every(visible)) {
        if (property === story) return null;
        continue;
      }
      const statement = { ...row, references: row.references.filter((reference) => reference.parts.every(visible)) };
      (statements[property] ??= []).push(statement);
      for (const id of itemTargets(statement)) {
        const summary = related.get(id);
        if (!summary?.label) continue;
        event.related[id] = {
          type: summary.type,
          labels: { [summary.label.language]: summary.label.value },
        };
      }
    }
  }
  const works = statements[story];
  if (
    works &&
    (works.length !== 1 ||
      civil.some((key) => statements[key]?.length) ||
      works[0]!.value.type !== 'value' ||
      typeof works[0]!.value.content !== 'string' ||
      !event.related[works[0]!.value.content] ||
      works[0]!.qualifiers.filter(({ property, value }) => property.id === 'rezics:revealAt' && value.type === 'value')
        .length !== 1)
  )
    return null;
  return { ...event, statements };
}

async function readBatch(input: SelectedEventInput): Promise<SelectedEventRead> {
  const { pool, routeKey, deadline, ids, languages = [], properties = [] } = input;
  if (
    ids.length > maxHolders ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => routeOf(id) === null) ||
    properties.length > EVENT_LIMITS.relations
  )
    return { state: 'invalid' };
  const opening = await authority(input);
  if (!opening) return { state: 'invalid' };
  const { digest, propertyLabels } = opening;
  const events = new Map<string, SelectedEvent | null>(ids.map((id) => [id, null]));
  const result = { state: 'available' as const, digest, propertyLabels, events };
  if (!ids.length) return result;

  const holders = await readSubjectSummaryObservation(input, ids, { languages });
  const requested = new Map<string, readonly string[]>();
  const types = new Map<string, string>();
  for (const [id, holder] of holders.summaries) {
    if (!holder || holder.id !== id) continue;
    const fields = opening.fields.get(holder.type);
    if (!fields) continue;
    requested.set(id, fields);
    types.set(id, holder.type);
  }
  if (!requested.size) return result;
  if (
    !(await waitForSubjectBatchLinks(
      pool,
      [...(input.seen ?? []), ...holders.components],
      [...requested.keys()],
      deadline,
    ))
  )
    return { state: 'unavailable' };

  // Split only on aggregate limits. A single overfull property never becomes a partial answer.
  const groups = [[...requested.keys()]];
  const targets = new Set<string>();
  const selected: SelectedEvent[] = [];
  let bytes = 0;
  let attempts = 0;
  while (groups.length) {
    if (++attempts > 9) return { state: 'unavailable' };
    const keys = groups.shift()!;
    const chunk = await withReadTransaction(
      pool,
      async (client) => {
        const subset = new Map(keys.map((id) => [id, requested.get(id)!]));
        const batch = await readSelectedCardFields(client, { ...opening, routeKey }, subset, types, budget);
        if (batch.overflow) return 'overflow' as const;
        const pending: SelectedEvent[] = [];
        const references = new Set<string>();
        let size = 0;
        for (const [id, fields] of batch.projected) {
          const terms = await readSelectedSubjectTerms(client, routeKey, id);
          if (!terms || terms.type !== types.get(id)) return;
          const selection = batch.selected.get(id)!;
          const statements: Record<string, Statement[]> = {};
          if (selection.get(story)?.withheld) continue;
          for (const [property, field] of fields) {
            if (field.unavailable) return;
            if (selection.get(property)?.withheld && !isRelationProperty(opening.release, property)) continue;
            const values = field.statements.filter((statement) => statement.rank !== 'deprecated');
            if (!values.length) continue;
            statements[property] = values;
            for (const row of values) for (const target of itemTargets(row)) references.add(target);
            if (references.size > maxTargets) return 'overflow' as const;
          }
          const item: SelectedEvent = { id, ...terms, statements, propertyLabels, related: {} };
          size += Buffer.byteLength(JSON.stringify(item));
          if (size > maxBytes) return 'overflow' as const;
          pending.push(item);
        }
        return { pending, references, size };
      },
      deadline,
    );
    if (!chunk) return { state: 'unavailable' };
    if (chunk === 'overflow') {
      if (keys.length === 1) return { state: 'unavailable' };
      const middle = Math.ceil(keys.length / 2);
      groups.push(keys.slice(0, middle), keys.slice(middle));
      continue;
    }
    selected.push(...chunk.pending);
    for (const id of chunk.references) targets.add(id);
    bytes += chunk.size;
    if (targets.size > maxTargets * 4 || bytes > maxBytes * 4) return { state: 'unavailable' };
  }

  const related = new Map<string, SubjectSummary | null>();
  const references = [...targets];
  const observations = [holders];
  for (let offset = 0; offset < references.length; offset += 256) {
    const observation = await readSubjectSummaryObservation(input, references.slice(offset, offset + 256), {
      languages,
    });
    observations.push(observation);
    for (const [id, summary] of observation.summaries) related.set(id, summary);
  }
  for (const item of selected) events.set(item.id, disclosedEvent(item, related));
  if (Buffer.byteLength(JSON.stringify([...events.values()])) > maxBytes * 4) return { state: 'unavailable' };
  for (const observation of observations) if (!(await observation.current())) return { state: 'unavailable' };
  if ((await authority(input))?.digest !== digest) return { state: 'unavailable' };
  requireAccessDeadline(deadline);
  return result;
}

/** No partial field, speculative relation, or private statement is a Search match. */
export async function readSelectedEvents(input: SelectedEventInput): Promise<SelectedEventRead> {
  return withRequestDeadline(input.deadline, () => withPublicStatementReader(() => readBatch(input)));
}
