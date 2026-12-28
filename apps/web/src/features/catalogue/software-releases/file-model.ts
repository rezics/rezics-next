import { PAGE_GLOBAL_CONTEXT, pickText, type SelectedContext } from '@rezics/composition';
import { typeExtends } from '@rezics/definitions/contract';
import { catalogueFileSources } from '@rezics/distribution/catalogue-files';
import type { Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { isRecord, spoilerLevel, type Snak, type Subject } from '../../pages/shared';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import type { ConnectionVisit } from '../../pages/subject-connections-window';
import { publicPublicationStatements } from '../../pages/publication-statements';
import { subjectPageRealm, subjectPageTitle } from '../../pages/subject-page-summary';
import { subjectBody } from '../../pages/subject-read';
import { releaseUuid } from '../release-fidelity/model';
import { workOccurrences } from '../work-connection-model';
import {
  projectSoftwareFacts,
  listing,
  releaseLinks,
  releaseOfSoftware,
  softwareReleaseDate,
  softwareVersion,
  softwareReadingKind,
  type ReleaseDestination,
  type ReleaseLinks,
  type Definitions,
} from './model';

export type FileScope = {
  id: string;
  revision: Subject['revision'];
  release: string;
  context: SelectedContext;
  reader: Reader;
  requestedReader: string | null;
  board: string | undefined;
};
const media = 'schema:MediaObject';
export const fileStream = 'out:rezics:hasFile';
export type ReleaseBrowser = { scope: FileScope; definitions: Definitions };
export type ReleaseStream = { property: ReleaseLinks['property']; definitions: Definitions; locale: string };

/** Plain Global pages omit the selection. The actual Subject or relation read must still name Global. */
function fileContext(
  selected: SelectedContext | undefined,
  id: string | undefined,
  realm?: string,
): SelectedContext | undefined {
  if (selected === undefined) {
    if (realm === undefined && id === PAGE_GLOBAL_CONTEXT) return { id, population: { kind: 'global' } };
    return;
  }
  if (!id || selected.id !== id || (selected.population.kind === 'realm' && selected.population.id !== realm)) return;
  return selected;
}

export function releaseFileScope(
  page: SubjectPageData,
  read: ReturnType<typeof subjectBody>,
  reader: Reader,
  kind: 'application' | 'release' = 'release',
): FileScope | undefined {
  if (!read || page.account || read.account || page.subject !== read.subject.id) return;
  const { subject } = read;
  const definitions = subjectCatalogueTagDefinitions(subject, page.catalogue);
  if (!definitions || softwareReadingKind(definitions, subject.type) !== kind) return;
  const context = fileContext(page.context, subject.context, subjectPageRealm(page));
  if (!context) return;
  return {
    id: subject.id,
    revision: subject.revision,
    release: subject.release,
    context,
    reader,
    requestedReader: page.requestedReader ?? null,
    board: page.requestedBoard,
  };
}

function sameContext(expected: SelectedContext, actual: SelectedContext | undefined) {
  return (
    actual?.id === expected.id &&
    (expected.population.kind === 'global'
      ? actual.population.kind === 'global'
      : actual.population.kind === 'realm' && actual.population.id === expected.population.id)
  );
}

/** Keep release projections and the public statements that substantiate them under the same reader. */
export function releaseEvidence(
  page: SubjectPageData,
  body: NonNullable<ReturnType<typeof subjectBody>>,
  reader: Reader,
  locale: string,
) {
  const definitions = subjectCatalogueTagDefinitions(body.subject, page.catalogue);
  const facts = definitions && projectSoftwareFacts(body, definitions, locale, reader.spoilerLevel);
  if (facts?.kind !== 'release') return;
  const visible = (property: string) => publicPublicationStatements(body.subject, property, reader, locale);
  return { facts, visible };
}

// A membership in the application window is a candidate. Confirm its exact forward statement again.
export function pairedRelease(
  page: SubjectPageData,
  {
    application,
    realm,
    locale,
    choice,
  }: { application: FileScope; realm?: string | undefined; locale: string; choice: { id: string; membership: string } },
) {
  const body = subjectBody(page);
  if (!body || page.subject !== choice.id || body.subject.id !== choice.id || subjectPageRealm(page) !== realm) return;
  const scope = releaseFileScope(page, body, application.reader);
  if (
    !scope ||
    scope.release !== application.release ||
    scope.board !== application.board ||
    scope.requestedReader !== application.requestedReader ||
    !sameContext(application.context, scope.context)
  )
    return;
  const evidence = releaseEvidence(page, body, scope.reader, locale);
  if (!evidence) return;
  const { facts, visible } = evidence;
  if (facts.application?.id !== application.id || facts.application.membership !== choice.membership) return;
  const disclosed = (property: string, id?: string) =>
    id ? visible(property).find((row) => row.id === id) : undefined;
  if (!disclosed(releaseOfSoftware, choice.membership)) return;
  const versionSource = disclosed(softwareVersion, facts.version?.id);
  const version = versionSource?.value;
  return {
    scope,
    title: subjectPageTitle(page, locale),
    version: version?.type === 'value' && typeof version.content === 'string' ? version.content : undefined,
    versionSource,
    date: disclosed(softwareReleaseDate, facts.date?.id) ? facts.date : undefined,
    files: facts.links.some((link) => link.property === 'rezics:hasFile'),
  };
}

/** Keep listings, descriptions and citations on the authorized occurrence, including distinct market slots. */
export function fileWindow(
  scope: FileScope,
  visit: Extract<ConnectionVisit, { ok: true }>,
  realm?: string,
  stream?: ReleaseStream,
) {
  const property = stream?.property ?? 'rezics:hasFile';
  const field = stream?.definitions.properties[property];
  const expected = releaseLinks.find(([id]) => id === property)?.[1];
  if (
    !expected ||
    (stream &&
      (!field?.relation ||
        field.datatype !== 'wikibase-item' ||
        !field.targets?.includes(expected) ||
        !stream.definitions.types[expected]))
  )
    return;
  const current = visit.sections.relations;
  if (
    visit.id !== scope.id ||
    visit.release !== scope.release ||
    current?.stream.key !== 'out:' + property ||
    current.stream.property !== property ||
    current.stream.direction !== 'out' ||
    !current.section.ok ||
    current.section.read.kind !== 'relations' ||
    current.section.read.id !== scope.id ||
    !sameContext(scope.context, fileContext(visit.context, current.section.read.context, realm)) ||
    current.section.read.property !== property
  )
    return;
  const rows = workOccurrences(scope.id, current);
  const raw = current.section.body.relations;
  if (!rows || !Array.isArray(raw)) return;
  const targets: ReleaseDestination[] = [];
  const summaries = new Map(raw.map((item) => [item.statement, item.summary]));
  let partial = rows.length !== raw.length;
  const slot = field?.relation?.slotKey;
  const grouped = Map.groupBy(rows, ({ id, statement }) =>
    slot ? JSON.stringify([id, statement.qualifiers.find((part) => part.property.id === slot)?.value]) : id,
  );
  for (const group of grouped.values()) {
    const preferred = group.some((row) => row.statement.rank === 'preferred');
    const visible = group.filter(({ statement, id, title }) => {
      if (preferred && statement.rank !== 'preferred') return false;
      const summary = summaries.get(statement);
      if (
        spoilerLevel(statement) > scope.reader.spoilerLevel ||
        !('rezics' in statement) ||
        !isRecord(statement.rezics) ||
        statement.rezics.release !== scope.release ||
        !releaseUuid.test(id) ||
        !title.trim() ||
        summary?.id !== id ||
        summary.redirect ||
        typeof summary.type !== 'string' ||
        !(stream ? typeExtends(stream.definitions, summary.type, expected) : summary.type === media)
      ) {
        partial = true;
        return false;
      }
      return true;
    });
    const first = visible[0];
    if (!first) continue;
    const id = first.id;
    if (stream && property === 'rezics:distributedOn') {
      for (const row of visible) {
        targets.push({
          id,
          label: row.title,
          ...(row.language ? { lang: row.language } : {}),
          evidence: [{ id: row.statement.id, references: row.statement.references }],
          listing: listing(row.statement, stream.definitions, row.related, stream.locale),
        });
      }
      continue;
    }
    const description = summaries.get(first.statement)?.description;
    targets.push({
      id,
      label: first.title,
      ...(first.language ? { lang: first.language } : {}),
      evidence: visible.map(({ statement: { id, references } }) => ({ id, references })),
      ...(typeof description?.value === 'string' &&
      description.value.trim() &&
      typeof description.language === 'string' &&
      description.language
        ? { description: { text: description.value, lang: description.language } }
        : {}),
    });
  }
  return { targets, partial, next: typeof current.section.body.next === 'string' && !!current.section.body.next };
}

const format = 'schema:encodingFormat';
const bytes = 'wdt:P3575';
const checksum = 'wdt:P4092';
const url = 'schema:contentUrl';
function exactBytes(value: unknown) {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 2 ||
    value.unit !== 'http://www.wikidata.org/entity/Q8799' ||
    typeof value.amount !== 'string' ||
    !/^\+[1-9][0-9]*(?:\.0+)?$/.test(value.amount)
  )
    return;
  const count = Number(value.amount);
  if (Number.isSafeInteger(count)) return count;
}

const content = (part: Snak) => (part.value.type === 'value' ? part.value.content : undefined);

/** A file can have its own measurements without a location. Keep URL-only facts on their URL statement. */
export function technicalFacts(scope: FileScope, id: string, page: SubjectPageData, locale: string, realm?: string) {
  if (
    page.subject !== id ||
    page.account ||
    subjectPageRealm(page) !== realm ||
    (page.requestedReader ?? null) !== scope.requestedReader ||
    page.requestedBoard !== scope.board
  )
    return;
  const read = subjectBody(page);
  if (
    !read ||
    read.account ||
    read.subject.type !== media ||
    !sameContext(scope.context, fileContext(page.context, read.subject.context, realm)) ||
    read.subject.release !== scope.release ||
    (read.summary && (read.summary.id !== id || read.summary.type !== media))
  )
    return;
  const { subject } = read;
  const definitions = subjectCatalogueTagDefinitions(subject, page.catalogue);
  const type = definitions?.types[media];
  if (!definitions || !type) return;
  const rows = [format, bytes, checksum, url].flatMap((property) => {
    const field = definitions.properties[property];
    if (!field || !type.properties.includes(property)) return [];
    const admitted = new Set(publicPublicationStatements(subject, property, scope.reader, locale));
    return (subject.statements[property] ?? []).filter(
      (row) =>
        admitted.has(row) &&
        row.rezics?.release === scope.release &&
        row.property.id === property &&
        row.property.data_type === field.datatype &&
        row.qualifiers.every(
          (part) =>
            field.qualifiers.includes(part.property.id) &&
            definitions.properties[part.property.id]?.datatype === part.property.data_type,
        ),
    );
  });
  const locations = catalogueFileSources(media, rows);
  const byteCount = new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte', unitDisplay: 'long' });
  const sizes = new Set<number>();
  const hashes = new Set<string>();
  let ambiguous = locations.some((item) => item.status === 'ambiguous');
  const facts = rows.flatMap((row) => {
    const property = row.property.id;
    const raw = content(row);
    const values: string[] = [];
    const measure = (size: number) => {
      sizes.add(size);
      values.push(byteCount.format(size));
    };
    const digest = (hash: string) => {
      hashes.add(hash.toLowerCase());
      values.push('SHA-256 ' + hash);
    };
    if (property === format && typeof raw === 'string' && raw.trim()) values.push(raw);
    if (property === bytes) {
      const size = exactBytes(raw);
      if (size) measure(size);
      else ambiguous = true;
    }
    if (property === checksum) {
      const algorithms = row.qualifiers.filter((q) => q.property.id === 'rezics:hashAlgorithm').map(content);
      if (algorithms.some((code) => typeof code === 'string' && /^sha-?256$/i.test(code))) {
        if (algorithms.length === 1 && typeof raw === 'string' && /^[0-9a-f]{64}$/i.test(raw)) digest(raw);
        else ambiguous = true;
      } else return [];
    }
    if (property === url) {
      const [location] = catalogueFileSources(media, [row]);
      if (!location || !row.qualifiers.some((part) => [bytes, format, 'schema:sha256'].includes(part.property.id)))
        return [];
      values.push(location.url, ...(location.formats ?? []));
      if (location.size) measure(location.size);
      if (location.sha256) digest(location.sha256);
    }
    return [
      {
        id: row.id,
        references: row.references,
        label: pickText(definitions.properties[property]!.labels, locale),
        values,
      },
    ];
  });
  return {
    revision: subject.revision,
    facts,
    hasSize: sizes.size > 0,
    hasDigest: hashes.size > 0,
    ambiguous: ambiguous || sizes.size > 1 || hashes.size > 1,
  };
}
