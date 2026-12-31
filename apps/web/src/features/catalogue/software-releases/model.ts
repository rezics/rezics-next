import type { KernelClient, SubjectLinksResponse, SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { typeExtends, type Release } from '@rezics/definitions/contract';
import { readCalendarDate, type CalendarDate } from '@rezics/filter';
import { languageName } from '../../../subject/language';
import { isRecord, spoilerLevel, type Stmt } from '../../pages/reading-values';
import { gameTypes } from '../contract/media-types';
import { encodedBytes } from '../release-fidelity/encoding';
import { selectedStatements } from '../release-fidelity/model';

export const softwareApplicationType = 'schema:SoftwareApplication';
export const softwareReleaseType = 'rezics:SoftwareRelease';
export const releaseOfSoftware = 'rezics:releaseOfSoftware';
export const currentSoftwareRelease = 'rezics:currentSoftwareRelease';
export const softwareVersion = 'schema:softwareVersion';
export const softwareLicense = 'rezics:softwareLicense';
export const softwareReleaseDate = 'schema:datePublished';
export const softwareHistoryLimit = 20;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const maxWindowBytes = 1024 * 1024;
const maxCursor = 4096;
export type Definitions = Pick<Release, 'types' | 'properties'>;
type Statement = SubjectRead['subject']['statements'][string][number];
type Subject = SubjectRead['subject'];
type ReadOptions = { headers?: Record<string, string>; signal?: AbortSignal };
type Text = ReturnType<typeof pickText>;

export type SoftwareDestination = { id: string; label: string; lang?: string };
export const releaseLinks = [
  ['rezics:releaseNotes', 'rezics:DocumentWork'],
  ['rezics:distributedOn', 'rezics:Platform'],
  ['rezics:hasFile', 'schema:MediaObject'],
] as const;
export type ReleaseDestination = SoftwareDestination & {
  evidence: Pick<Stmt, 'id' | 'references'>[];
  listing?: { label: Text; value: Text }[];
  description?: Text;
};
export type ReleaseLinks = {
  property: (typeof releaseLinks)[number][0];
  label: Text;
  targets: ReleaseDestination[];
  partial: boolean;
  /** A public preview cannot settle whether this property has further targets. */
  browse?: boolean;
};
type Source = { hash: string; url: string; revision?: string };
export type SoftwareFact = { id: string; value: Statement['value']; sources: Source[] };
export type SoftwareFacts = {
  kind: 'application' | 'release';
  labels: { license: Text; application: Text; current: Text; version: Text; date: Text; history: Text };
  licenses: SoftwareFact[];
  links: ReleaseLinks[];
  application?: SoftwareDestination & { membership: string };
  typeLabel: Text;
  version?: SoftwareFact;
  date?: SoftwareFact;
};
export type SoftwareCurrent =
  | { state: 'none' | 'withheld' | 'unavailable' }
  | {
      state: 'current';
      release: SoftwareDestination;
      designation: SoftwareFact;
      version?: SoftwareFact;
      date?: SoftwareFact;
    };
type HistoryDetails = { version?: string; date?: { dateTime: string; calendar: CalendarDate } };
export type SoftwareHistory =
  | { state: 'unsupported' | 'withheld' | 'unavailable' | 'preparing' | 'restart' }
  | {
      state: 'ready';
      rows: ({ statement: string; release: SoftwareDestination; description?: Text } & HistoryDetails)[];
      next: string | null;
      partial: boolean;
    };

export function softwareReadingKind(definitions: Definitions, type: string): SoftwareFacts['kind'] | undefined {
  if (type === softwareApplicationType) return 'application';
  if (type === softwareReleaseType) return 'release';
  const release = typeExtends(definitions, type, softwareReleaseType);
  if (!release && !typeExtends(definitions, type, softwareApplicationType)) return;
  // A broader software classification never grants application release history or file controls to games.
  if (gameTypes.some((base) => typeExtends(definitions, type, base))) return;
  return release ? 'release' : 'application';
}

function statements(definitions: Definitions, subject: Subject, property: string, datatype: string) {
  if (
    definitions.properties[property]?.datatype !== datatype ||
    !definitions.types[subject.type]?.properties.includes(property)
  )
    return [];
  return selectedStatements(subject.statements[property]).filter(
    (statement) => statement.property.id === property && statement.property.data_type === datatype,
  );
}

function singleton(definitions: Definitions, subject: Subject, property: string, datatype: string) {
  const selection = statements(definitions, subject, property, datatype);
  return selection.length === 1 ? selection[0] : undefined;
}

/** An unknown or conflicting selection supplies no destination. */
function selectedItem(definitions: Definitions, subject: Subject, property: string) {
  const statement = singleton(definitions, subject, property, 'wikibase-item');
  if (statement?.value.type !== 'value' || typeof statement.value.content !== 'string') return;
  if (!uuid.test(statement.value.content)) return;
  return { id: statement.value.content, statement };
}

function sourceUrl(content: unknown): string | undefined {
  if (typeof content !== 'string' || !/^https?:\/\//iu.test(content) || /[\u0000-\u0020\u007f-\u009f]/u.test(content))
    return;
  try {
    const url = new URL(content);
    if (!url.username && !url.password) return content;
  } catch {
    return;
  }
}

function fact(statement: Statement): SoftwareFact {
  return {
    id: statement.id,
    value: statement.value,
    sources: statement.references.flatMap(({ hash, parts }) => {
      const revision = parts.find(({ property }) => property.id === 'schema:version')?.value;
      const citedRevision = revision?.type === 'value' && typeof revision.content === 'string' ? revision.content : '';
      return parts.flatMap(({ property, value }) => {
        const url = property.id === 'schema:url' && value.type === 'value' ? sourceUrl(value.content) : undefined;
        return url ? [{ hash, url, ...(citedRevision ? { revision: citedRevision } : {}) }] : [];
      });
    }),
  };
}

export function listing(row: Stmt, definitions: Definitions, related: Record<string, unknown>, locale: string) {
  const admitted = definitions.properties['rezics:distributedOn']!.qualifiers;
  return ['rezics:market', 'schema:inLanguage', 'rezics:platformItemId'].flatMap((id) => {
    const field = definitions.properties[id];
    const parts = row.qualifiers.filter((part) => part.property.id === id);
    const part = parts[0];
    if (
      !admitted.includes(id) ||
      !field ||
      parts.length !== 1 ||
      !part ||
      field.datatype !== (id === 'rezics:market' ? 'wikibase-item' : 'string') ||
      part.property.data_type !== field.datatype ||
      part.value.type !== 'value'
    )
      return [];
    const raw = part.value.content;
    if (typeof raw !== 'string' || !raw.trim()) return [];
    const label = pickText(field.labels, locale);
    if (id === 'rezics:market') {
      const market = uuid.test(raw) ? related[raw] : undefined;
      if (
        !isRecord(market) ||
        market.redirect ||
        !isRecord(market.labels) ||
        Object.values(market.labels).some((name) => typeof name !== 'string')
      )
        return [];
      const type = market.type;
      if (typeof type !== 'string' || !field.targets?.some((base) => typeExtends(definitions, type, base))) return [];
      const value = pickText(market.labels as Record<string, string>, locale);
      return value.text ? [{ label, value }] : [];
    }
    const name = id === 'schema:inLanguage' ? languageName(raw, locale) : undefined;
    return [{ label, value: { text: name ?? raw, lang: name ? locale : null } }];
  });
}

function destination(id: string, text: Text): SoftwareDestination | undefined {
  return text.text.trim() ? { id, label: text.text, ...(text.lang ? { lang: text.lang } : {}) } : undefined;
}

/** Keep the native preview order. Rank applies within each target and qualified relation slot. */
function linkedSubjects(
  { subject, related }: Pick<SubjectRead, 'subject' | 'related'>,
  definitions: Definitions,
  locale: string,
  spoiler: number,
): ReleaseLinks[] {
  return releaseLinks.flatMap(([property, target]) => {
    const field = definitions.properties[property];
    if (
      !definitions.types[subject.type]?.properties.includes(property) ||
      field?.datatype !== 'wikibase-item' ||
      !field.relation ||
      !field.targets?.includes(target) ||
      !definitions.types[target]
    )
      return [];
    const key = field.relation.slotKey;
    const values = subject.statements[property] ?? [];
    const slots = Map.groupBy(values, (row) =>
      JSON.stringify([row.value, key && row.qualifiers.find((part) => part.property.id === key)?.value]),
    );
    const targets = new Map<string, ReleaseDestination>();
    const count = subject.relationCounts?.[property];
    const browse = count === undefined || count > values.length;
    let partial = false;
    for (const slot of slots.values()) {
      for (const row of selectedStatements(slot)) {
        if (row.property.id !== property || row.property.data_type !== field.datatype || spoilerLevel(row) > spoiler)
          continue;
        const id = row.value.type === 'value' ? row.value.content : undefined;
        const summary = typeof id === 'string' && uuid.test(id) ? related[id] : undefined;
        const link =
          typeof id === 'string' && summary?.type && !summary.redirect && typeExtends(definitions, summary.type, target)
            ? destination(id, pickText(summary.labels, locale))
            : undefined;
        if (!link || (property !== 'rezics:releaseNotes' && row.rezics?.release !== subject.release)) {
          partial = true;
          continue;
        }
        const store = property === 'rezics:distributedOn';
        const identity = store ? row.id : link.id;
        const existing = targets.get(identity);
        const evidence = { id: row.id, references: row.references };
        if (existing) existing.evidence.push(evidence);
        else
          targets.set(identity, {
            ...link,
            evidence: [evidence],
            ...(store ? { listing: listing(row, definitions, related, locale) } : {}),
          });
      }
    }
    return targets.size || partial || browse
      ? [{ property, label: pickText(field.labels, locale), targets: [...targets.values()], partial, browse }]
      : [];
  });
}

/** Candidate history, media rights and application licenses never fill missing release facts. */
export function projectSoftwareFacts(
  read: Pick<SubjectRead, 'subject' | 'related'> & { account?: SubjectRead['account'] },
  definitions: Definitions,
  locale: string,
  spoiler = 0,
): SoftwareFacts | undefined {
  const { subject, related } = read;
  const kind = softwareReadingKind(definitions, subject.type);
  if (!kind || read.account || !definitions.types[subject.type]) return;
  const label = (property: string) => pickText(definitions.properties[property]?.labels ?? {}, locale);
  const fields: SoftwareFacts = {
    kind,
    typeLabel: pickText(definitions.types[subject.type]!.labels, locale),
    labels: {
      license: label(softwareLicense),
      application: label(releaseOfSoftware),
      current: label(currentSoftwareRelease),
      version: label(softwareVersion),
      date: label(softwareReleaseDate),
      history: pickText(definitions.properties[releaseOfSoftware]?.relation?.inverseLabels ?? {}, locale),
    },
    licenses: statements(definitions, subject, softwareLicense, 'string').map(fact),
    links: kind === 'release' ? linkedSubjects(read, definitions, locale, spoiler) : [],
  };
  if (kind === 'application') return fields;
  const associated = selectedItem(definitions, subject, releaseOfSoftware);
  const summary = associated ? related[associated.id] : undefined;
  if (
    associated &&
    summary?.type &&
    !summary.redirect &&
    definitions.types[softwareApplicationType] &&
    definitions.properties[releaseOfSoftware]?.targets?.includes(softwareApplicationType) &&
    softwareReadingKind(definitions, summary.type) === 'application'
  ) {
    const application = destination(associated.id, pickText(summary.labels, locale));
    if (application) fields.application = { ...application, membership: associated.statement.id };
  }
  const version = singleton(definitions, subject, softwareVersion, 'string');
  const date = singleton(definitions, subject, softwareReleaseDate, 'time');
  if (version) fields.version = fact(version);
  if (date) fields.date = fact(date);
  return fields;
}

const concealed = (status: number) => status === 403 || status === 404 || status === 308;
const validCursor = (input: unknown): input is string =>
  typeof input === 'string' && input.length > 0 && input.length <= maxCursor;

function requestOptions({ headers, signal }: ReadOptions) {
  return { ...(headers ? { headers } : {}), fetch: { redirect: 'manual' as const, ...(signal ? { signal } : {}) } };
}

export async function readSoftwareCurrentRelease(
  client: KernelClient,
  read: SubjectRead,
  definitions: Definitions,
  locale: string,
  options: ReadOptions = {},
): Promise<SoftwareCurrent> {
  const { subject } = read;
  if (read.account || softwareReadingKind(definitions, subject.type) !== 'application') return { state: 'none' };
  const current = selectedItem(definitions, subject, currentSoftwareRelease);
  if (!current) return { state: 'none' };
  const summary = read.related[current.id];
  if (
    !summary?.type ||
    summary.redirect ||
    !definitions.types[softwareReleaseType] ||
    !definitions.properties[currentSoftwareRelease]?.targets?.includes(softwareReleaseType) ||
    !definitions.properties[releaseOfSoftware]?.targets?.includes(softwareApplicationType) ||
    softwareReadingKind(definitions, summary.type) !== 'release'
  )
    return { state: 'withheld' };
  try {
    const result = await client.subjects({ id: current.id }).get({
      ...requestOptions(options),
      query: { context: subject.context, language: locale },
    });
    if (result.status !== 200 || !result.data) return { state: concealed(result.status) ? 'withheld' : 'unavailable' };
    const target = result.data;
    if (
      target.account ||
      target.subject.id !== current.id ||
      target.subject.context !== subject.context ||
      softwareReadingKind(definitions, target.subject.type) !== 'release' ||
      selectedItem(definitions, target.subject, releaseOfSoftware)?.id !== subject.id
    )
      return { state: 'withheld' };
    if (encodedBytes(target) > maxWindowBytes) return { state: 'unavailable' };
    const release = destination(current.id, pickText(target.subject.labels, locale));
    if (!release) return { state: 'withheld' };
    const version = singleton(definitions, target.subject, softwareVersion, 'string');
    const date = singleton(definitions, target.subject, softwareReleaseDate, 'time');
    return {
      state: 'current',
      release,
      designation: fact(current.statement),
      ...(version ? { version: fact(version) } : {}),
      ...(date ? { date: fact(date) } : {}),
    };
  } catch {
    options.signal?.throwIfAborted();
    return { state: 'unavailable' };
  }
}

function historyAdmitted(definitions: Definitions): boolean {
  const relation = definitions.properties[releaseOfSoftware];
  return (
    definitions.types[softwareReleaseType]?.properties.includes(releaseOfSoftware) === true &&
    relation?.targets?.includes(softwareApplicationType) === true &&
    relation.relation?.inverse === 'rezics:softwareReleases'
  );
}

/** One authorized inverse window, retaining native order and continuation on sparse pages. */
export async function readSoftwareReleaseHistory(
  client: KernelClient,
  read: SubjectRead,
  definitions: Definitions,
  locale: string,
  options: ReadOptions & { cursor?: string } = {},
): Promise<SoftwareHistory> {
  const { subject } = read;
  if (read.account || softwareReadingKind(definitions, subject.type) !== 'application' || !historyAdmitted(definitions))
    return { state: 'unsupported' };
  const { cursor } = options;
  if (cursor !== undefined && !validCursor(cursor)) return { state: 'restart' };
  try {
    const result = await client.subjects({ id: subject.id }).links.get({
      ...requestOptions(options),
      query: {
        context: subject.context,
        language: locale,
        property: releaseOfSoftware,
        type: softwareReleaseType,
        limit: softwareHistoryLimit,
        ...(cursor !== undefined ? { cursor } : {}),
      },
    });
    return projectSoftwareReleaseHistory(result.data, {
      definitions,
      application: subject.id,
      status: result.status,
      ...(cursor !== undefined ? { cursor } : {}),
    });
  } catch {
    options.signal?.throwIfAborted();
    return { state: 'unavailable' };
  }
}

/** Optional facts belong only to the exact Global page that admitted this membership. */
function historyDetails(value: unknown, definitions: Definitions, digest: string): HistoryDetails {
  if (!isRecord(value) || value.definitions !== digest) return {};
  const supports = (property: string, datatype: string) => {
    const field = definitions.properties[property];
    return (
      definitions.types[softwareReleaseType]?.properties.includes(property) &&
      field?.datatype === datatype &&
      !field.multivalued &&
      !field.disclosure &&
      !field.relation
    );
  };
  const details: HistoryDetails = {};
  const { version, date } = value;
  if (
    supports(softwareVersion, 'string') &&
    typeof version === 'string' &&
    version &&
    version.trim() === version &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(version)
  )
    details.version = version;
  if (supports(softwareReleaseDate, 'time') && typeof date === 'string' && /^[0-9]/u.test(date)) {
    const calendar = readCalendarDate(date);
    if (calendar && calendar.year > 0) details.date = { dateTime: date, calendar };
  }
  return details;
}

/** Read the native window carried by a Subject View or the direct Semantic endpoint. */
export function projectSoftwareReleaseHistory(
  body: unknown,
  {
    definitions,
    application,
    status = 200,
    cursor,
    withheldSelection,
    globalDigest,
    limit = softwareHistoryLimit,
  }: {
    definitions: Definitions;
    application: string;
    status?: number | undefined;
    cursor?: string | undefined;
    withheldSelection?: Subject | undefined;
    globalDigest?: string | undefined;
    limit?: number | undefined;
  },
): SoftwareHistory {
  if (!historyAdmitted(definitions)) return { state: 'unsupported' };
  if (status === 400 && cursor !== undefined) return { state: 'restart' };
  if (status !== 200) return { state: concealed(status) ? 'withheld' : 'unavailable' };
  if (
    !uuid.test(application) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > softwareHistoryLimit ||
    !isRecord(body) ||
    !Array.isArray(body.links) ||
    body.links.length > limit ||
    !isRecord(body.freshness) ||
    typeof body.freshness.caught_up !== 'boolean' ||
    (body.next !== null && (!validCursor(body.next) || body.next === cursor)) ||
    encodedBytes(body) > maxWindowBytes
  )
    return { state: 'unavailable' };
  if (!body.freshness.caught_up) return { state: 'preparing' };
  const data = body as SubjectLinksResponse;
  // The inverse window may still contain the release denied by the newer point read.
  const concealedId =
    withheldSelection?.id === application
      ? selectedItem(definitions, withheldSelection, currentSoftwareRelease)?.id
      : undefined;
  const rows: Extract<SoftwareHistory, { state: 'ready' }>['rows'] = [];
  const seen = new Set<string>();
  for (const row of data.links) {
    if (!isRecord(row)) continue;
    const { assertion, property, subject: holder, statement, summary } = row;
    if (
      !isRecord(assertion) ||
      !isRecord(assertion.property) ||
      !isRecord(assertion.value) ||
      !isRecord(summary) ||
      !isRecord(summary.label) ||
      typeof summary.label.value !== 'string' ||
      typeof summary.label.language !== 'string' ||
      typeof holder !== 'string' ||
      holder === concealedId ||
      typeof statement !== 'string' ||
      !uuid.test(holder) ||
      !uuid.test(statement) ||
      summary.id !== holder ||
      typeof summary.type !== 'string' ||
      !definitions.types[summary.type] ||
      softwareReadingKind(definitions, summary.type) !== 'release' ||
      property !== releaseOfSoftware ||
      assertion.id !== statement ||
      assertion.property.id !== releaseOfSoftware ||
      assertion.property.data_type !== 'wikibase-item' ||
      (assertion.rank !== 'normal' && assertion.rank !== 'preferred') ||
      assertion.value.type !== 'value' ||
      assertion.value.content !== application ||
      seen.has(statement)
    )
      continue;
    const release = destination(holder, { text: summary.label.value, lang: summary.label.language });
    if (!release) continue;
    seen.add(statement);
    const detail = summary.description;
    const description =
      typeof detail?.value === 'string' &&
      typeof detail.language === 'string' &&
      detail.value.trim() &&
      detail.value.trim() !== release.label.trim()
        ? { text: detail.value.trim(), lang: detail.language }
        : undefined;
    const details =
      globalDigest && limit <= 12 && summary.type === softwareReleaseType
        ? historyDetails(row.softwareRelease, definitions, globalDigest)
        : {};
    rows.push({ statement, release, ...(description ? { description } : {}), ...details });
  }
  return { state: 'ready', rows, next: data.next, partial: data.partial === true || rows.length < data.links.length };
}
