import {
  ASSET_VALUE_LIMIT,
  PLAIN_TEXT,
  type AssetEvidence,
  type AssetRef,
  type AssetVersionEvidence,
} from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { isDeepStrictEqual } from 'node:util';
import { jsonParameter } from '../database/json.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { routeOf } from '../route/route.ts';
import {
  currentRelationFacts,
  currentRelationKey,
  type CurrentRelationCandidate,
} from '../semantic/current-relations.ts';
import { activeRelease } from '../semantic/definitions.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { normalizeSourceStatement } from '../semantic/scope-leaf-selection.ts';
import { readSearchCanonicalGeneration } from '../semantic/search-source.ts';
import { withPublicStatementReader } from '../semantic/statement-disclosure.ts';
import {
  readSubjectSummaryObservation,
  type SummaryReaderDependencies,
  type SubjectSummary,
} from '../semantic/summaries.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import readWindow from './book-classification-window.sql';
import type { IndexedStatement } from './source.ts';

const rootProperties = ['rezics:assetKind', 'rezics:assetSubtype', 'schema:author'];
const versionProperties = [
  'rezics:versionOfAsset',
  'rezics:versionLabel',
  'schema:encodingFormat',
  'rezics:licenseName',
  'rezics:compatibleWith',
  'rezics:hasFile',
];
const fileProperties = ['schema:encodingFormat'];
const zero = '00000000-0000-0000-0000-000000000000';
const maxFields = 256;
const maxFacts = 256;
const maxPerField = 32;

// Reserve both the opening and closing projections before dispatch. Each selected key uses the
// same native bounds as book classification, including provenance and foreign source fences.
export const assetEvidenceBudget: WorkDimensions = {
  candidateKeys: 2 * maxFields * (maxPerField + 1),
  identityMetadataRows: 0,
  emptySeeks: 2 * maxFields,
  witnessKeys: 2 * maxFacts,
  nativeRows: 2 * (maxFields * (maxPerField + 2) + 256 * maxFacts + 8),
  nativePoints: 2 * (2 * maxFields + 64 * maxFacts + 8),
  statements: 2 * (64 + 48 * maxFacts),
  bytes: 2 * (maxFields * (maxPerField + 1) * 512 + maxFacts * 32768 + 65536),
};

type Reader = SummaryReaderDependencies & { releaseDigest: string; languages?: readonly string[] | undefined };
type Fields = Map<string, Map<string, IndexedStatement[]>>;
type Request = { subject: string; properties: readonly string[] };
type Raw = { subject: string; property: string; slot: string | null; candidate: string | null; ready: boolean };
const unavailable = (): never => {
  throw new SearchOperationError('semantic_not_ready');
};

export async function openAssetProjection(reader: Pick<Reader, 'pool' | 'deadline' | 'releaseDigest'>) {
  const active = await activeRelease(reader.pool, undefined, reader.deadline);
  if (!active || active.digest !== reader.releaseDigest) return unavailable();
  const generation = await withReadTransaction(reader.pool, readSearchCanonicalGeneration, reader.deadline);
  return { release: active.release, stamp: [active.head, active.digest, generation].join('/') };
}

/** The active selected index supplies locators, never public values. Reload every locator under the
 * public statement audience with current adoption, suppression, redirection and source fences. */
async function project(
  reader: Reader,
  release: Release,
  requested: Request[],
  remaining: { fields: number; facts: number },
) {
  const result: Fields = new Map();
  const requests = requested.flatMap(({ subject, properties }) =>
    properties.map((property) => ({
      route: routeOf(subject),
      subject_id: subject,
      property,
      after_slot: zero,
      after_candidate: zero,
    })),
  );
  if (!requests.length) return result;
  remaining.fields -= requests.length;
  if (remaining.fields < 0) return unavailable();
  return withPublicStatementReader(() =>
    withReadTransaction(
      reader.pool,
      async (client) => {
        const rows = (await readWindow.run(client, {
          requests: jsonParameter(requests),
          window_size: maxPerField + 1,
        })) as Raw[];
        const counts = new Map<string, number>();
        const keys: CurrentRelationCandidate[] = [];
        for (const { subject, property, slot, candidate, ready } of rows) {
          if (!ready) return unavailable();
          if (!slot || !candidate) continue;
          const key = subject + '/' + property;
          const count = (counts.get(key) ?? 0) + 1;
          if (count > maxPerField || --remaining.facts < 0) return unavailable();
          counts.set(key, count);
          keys.push({
            subject,
            property,
            slot,
            candidate,
            target: null,
            value: 'value',
            anyResolvedTarget: true,
            context: SEARCH_GLOBAL_CONTEXT.id,
            requireRelation: !!release.properties[property]?.relation,
          });
        }
        const facts = await currentRelationFacts(client, reader.routeKey, keys);
        for (const key of keys) {
          const fact = facts.get(currentRelationKey(key));
          if (!fact) continue;
          const statement = normalizeSourceStatement(key.property, fact.body, release.properties);
          if (!statement) continue;
          const fields = result.get(key.subject) ?? new Map<string, IndexedStatement[]>();
          const rows = fields.get(key.property) ?? [];
          rows.push(statement);
          fields.set(key.property, rows);
          result.set(key.subject, fields);
        }
        return result;
      },
      reader.deadline,
    ),
  );
}

const code = (value: string) =>
  !!value &&
  value.length <= ASSET_VALUE_LIMIT &&
  value.trim() === value &&
  PLAIN_TEXT.test(value) &&
  !/[\u0000-\u001F\u007F-\u009F]/u.test(value);
function fields(projection: Fields, subject: string, property: string) {
  return projection.get(subject)?.get(property) ?? [];
}
function values(projection: Fields, subject: string, property: string) {
  return [
    ...new Set(
      fields(projection, subject, property)
        .map((row) => row.value)
        .filter(code),
    ),
  ];
}
function reference(subject: SubjectSummary | undefined | null): AssetRef | undefined {
  if (!subject) return;
  return { id: subject.id, label: subject.label?.value || subject.id };
}

export async function readAssetEvidence(
  reader: Reader,
  roots: string[],
  versions: string[],
  opening: Awaited<ReturnType<typeof openAssetProjection>>,
) {
  const { release, stamp } = opening;
  const requests = [
    ...roots.map((subject) => ({ subject, properties: rootProperties })),
    ...versions.map((subject) => ({ subject, properties: versionProperties })),
  ];
  const remaining = { fields: maxFields, facts: maxFacts };
  const summaryOptions = { languages: reader.languages ?? [], displayFallback: true, exactSubjectCurrentness: true };
  const primary = await readSubjectSummaryObservation(reader, [...roots, ...versions], summaryOptions);
  for (const id of [...roots, ...versions]) {
    const summary = primary.summaries.get(id);
    if (
      !summary ||
      summary.id !== id ||
      summary.type !== (roots.includes(id) ? 'rezics:CreativeAsset' : 'rezics:AssetVersion')
    )
      return unavailable();
  }
  const records = await project(reader, release, requests, remaining);
  const targets = new Set<string>();
  for (const [id, fields] of records)
    for (const property of ['schema:author', 'rezics:hasFile', 'rezics:compatibleWith'])
      for (const field of fields.get(property) ?? [])
        if (field.facet?.kind === 'item' && routeOf(field.value) !== null && field.value !== id)
          targets.add(field.value);
  const related = await readSubjectSummaryObservation(reader, [...targets], summaryOptions);
  const target = (id: string) => {
    const summary = related.summaries.get(id);
    return summary?.id === id ? summary : undefined;
  };
  const files = [...targets]
    .filter((id) => target(id)?.type === 'schema:MediaObject')
    .map((subject) => ({ subject, properties: fileProperties }));
  const fileFields = await project(reader, release, files, remaining);
  const byRoot = new Map<string, AssetVersionEvidence[]>();
  for (const id of versions) {
    const parents = values(records, id, 'rezics:versionOfAsset');
    if (parents.length !== 1 || !roots.includes(parents[0]!)) return unavailable();
    const parent = parents[0]!;
    const versionLabel = values(records, id, 'rezics:versionLabel')[0];
    const formats: AssetVersionEvidence['formats'] = [];
    for (const fileId of values(records, id, 'rezics:hasFile')) {
      const file = reference(target(fileId));
      if (!file) continue;
      for (const format of values(fileFields, fileId, 'schema:encodingFormat')) formats.push({ format, file });
    }
    for (const format of values(records, id, 'schema:encodingFormat'))
      if (!formats.some((entry) => entry.format === format)) formats.push({ format });
    const compatibility = fields(records, id, 'rezics:compatibleWith').flatMap((row) => {
      const ref = reference(target(row.value));
      if (!ref) return [];
      const constraints =
        row.qualifiers?.filter((q) => q.property === 'rezics:versionConstraint' && code(q.value)) ?? [];
      return constraints.length ? constraints.map(({ value }) => ({ ...ref, versionConstraint: value })) : [ref];
    });
    const group = byRoot.get(parent) ?? [];
    group.push({
      version: { ...reference(primary.summaries.get(id))!, ...(versionLabel ? { versionLabel } : {}) },
      licenses: values(records, id, 'rezics:licenseName'),
      formats,
      targets: compatibility,
    });
    byRoot.set(parent, group);
  }
  const evidence = roots.map((id): AssetEvidence => {
    const summary = primary.summaries.get(id)!;
    const kind = values(records, id, 'rezics:assetKind')[0];
    return {
      id,
      title: summary.label?.value ?? '',
      ...(summary.description ? { description: summary.description.value } : {}),
      ...(kind ? { kind } : {}),
      subtypes: values(records, id, 'rezics:assetSubtype'),
      authors: values(records, id, 'schema:author').flatMap((author) => reference(target(author)) ?? []),
      versions: byRoot.get(id) ?? [],
    };
  });
  return {
    evidence,
    summaries: primary.summaries,
    components: [...primary.components, ...related.components],
    async confirm() {
      const close = { fields: maxFields, facts: maxFacts };
      if (
        !isDeepStrictEqual(records, await project(reader, release, requests, close)) ||
        !isDeepStrictEqual(fileFields, await project(reader, release, files, close)) ||
        !(await primary.current()) ||
        !(await related.current()) ||
        (await openAssetProjection(reader)).stamp !== stamp
      )
        return unavailable();
    },
  };
}
