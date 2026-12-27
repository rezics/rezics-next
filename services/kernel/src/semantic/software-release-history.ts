import type { Release } from '@rezics/definitions';
import type { PoolClient } from 'pg';
import { partitionReadClients } from '../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import type { SubjectSummary } from './contract/summaries.ts';
import type { FactRow, Statement } from './item.ts';
import { publicationDate } from './publication-date.ts';
import { effectiveGlobalSlotFactsBatch } from './slots.ts';
import { applyWorkReleaseCardFieldFences } from './work-release-card-field-fences.ts';
import { projectWorkReleaseCardFacts, type WorkReleaseCardFactProjection } from './work-release-cards.ts';

const type = 'rezics:SoftwareRelease';
const membership = 'rezics:releaseOfSoftware';
const versionProperty = 'schema:softwareVersion';
const dateProperty = 'schema:datePublished';

export type SoftwareReleaseInfo = { definitions: string; version?: string; date?: string };

function singleton(field: WorkReleaseCardFactProjection | undefined, datatype: string) {
  if (!field || field.unavailable) return;
  const rank = field.statements.some((row) => row.rank === 'preferred') ? 'preferred' : 'normal';
  const selected = field.statements.filter((row) => row.rank === rank);
  const row = selected[0];
  if (selected.length !== 1 || !row || row.qualifiers.length || row.property.data_type !== datatype) return;
  return row;
}

/** Read at most two Global scalar slots per disclosed, exact release on this inverse page. */
export async function readSoftwareReleaseHistory(
  client: PoolClient,
  summaries: ReadonlyMap<string, SubjectSummary | null>,
  input: {
    application: string;
    links: readonly { subject: string; property: string; statement: string }[];
    statements: ReadonlyMap<string, Statement>;
    routeKey: Uint8Array;
    release: Release;
    definitions: string;
  },
): Promise<Map<string, SoftwareReleaseInfo>> {
  const result = new Map<string, SoftwareReleaseInfo>();
  const { release, definitions } = input;
  const properties = [versionProperty, dateProperty].filter((property) => {
    const field = release.properties[property];
    return (
      release.types[type]?.properties.includes(property) &&
      field?.datatype === (property === versionProperty ? 'string' : 'time') &&
      !field.multivalued &&
      !field.disclosure &&
      !field.relation
    );
  });
  if (!properties.length) return result;
  const holders = new Map<string, string[]>();
  for (const { subject, property, statement } of input.links) {
    const summary = summaries.get(subject);
    const row = input.statements.get(`${subject}/${statement}`);
    if (
      summary?.id !== subject ||
      summary.type !== type ||
      property !== membership ||
      row?.id !== statement ||
      row.property.id !== membership ||
      row.property.data_type !== 'wikibase-item' ||
      row.rank === 'deprecated' ||
      row.value.type !== 'value' ||
      row.value.content !== input.application
    )
      continue;
    holders.set(subject, [...(holders.get(subject) ?? []), statement]);
  }
  if (!holders.size) return result;
  const ids = [...holders.keys()];
  const clients = await partitionReadClients(client, [...new Set(ids.map((id) => partitionOf(routeOf(id)!)))]);
  const slots = ids.flatMap((subject) => properties.map((property) => ({ subject, property })));
  const views = await effectiveGlobalSlotFactsBatch(client, slots);
  const fields = slots.map(({ subject, property }, index) => {
    const view = views[index]!;
    const field: { facts: FactRow[]; withheld: boolean; unavailable?: boolean } = {
      facts: view.facts,
      withheld: !!view.resolution,
    };
    return { subject, property, field };
  });
  await applyWorkReleaseCardFieldFences(client, input.routeKey, clients, fields);
  for (const [id, statements] of holders) {
    const selected = new Map<string, FactRow[] | null>();
    for (const { subject, property, field } of fields) {
      if (subject === id) selected.set(property, field.withheld || field.unavailable ? null : field.facts);
    }
    const facts = projectWorkReleaseCardFacts(id, type, release, GLOBAL_SUBJECT_CONTEXT, selected);
    const value = singleton(facts.get(versionProperty), 'string')?.value;
    const version =
      value?.type === 'value' &&
      typeof value.content === 'string' &&
      value.content.trim() === value.content &&
      !/[\u0000-\u001f\u007f-\u009f]/u.test(value.content)
        ? value.content
        : undefined;
    const published = singleton(facts.get(dateProperty), 'time');
    const date = published && publicationDate(published);
    if (version || date) {
      for (const statement of statements)
        result.set(`${id}/${statement}`, { definitions, ...(version ? { version } : {}), ...(date ? { date } : {}) });
    }
  }
  return result;
}
