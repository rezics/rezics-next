import type { CoverSummary } from '@rezics/ui/cover';
import type { SubjectSummary } from '../../../media/summary';
import { nativeSummary } from '../../pages/type-list-page-admission';
import type { Subject } from '../../../subject/types';
import { originalLanguage } from '../../../subject/language';
import { pageText } from '../../pages/shared';

const MAX_TITLES = 32;
const MAX_ALIASES = 48;
const MAX_DESCRIPTIONS = 16;

export type LiteraryName = { language: string; text: string };

export type LiteraryWorkIdentity = {
  id: string;
  title: ReturnType<typeof pageText>;
  titles: LiteraryName[];
  aliases: LiteraryName[];
  descriptions: LiteraryName[];
  limited?: boolean;
};

function languageEntries(value: Record<string, unknown> | undefined, maximum: number): LiteraryName[] {
  if (!value) return [];
  return Object.entries(value)
    .flatMap(([language, entry]) => {
      const values = Array.isArray(entry) ? entry : [entry];
      return values.flatMap((text) =>
        typeof text === 'string' && text.trim() ? [{ language, text: text.trim() }] : [],
      );
    })
    .slice(0, maximum);
}

/** The work retains every admitted language label without borrowing an edition's identity. */
export function literaryWorkIdentity(subject: Subject, locale: string): LiteraryWorkIdentity {
  return {
    id: subject.id,
    title: pageText(subject.labels, locale, originalLanguage(subject)),
    titles: languageEntries(subject.labels, MAX_TITLES),
    aliases: languageEntries(subject.aliases, MAX_ALIASES),
    descriptions: languageEntries(subject.descriptions, MAX_DESCRIPTIONS),
    limited:
      languageEntries(subject.labels, MAX_TITLES + 1).length > MAX_TITLES ||
      languageEntries(subject.aliases, MAX_ALIASES + 1).length > MAX_ALIASES ||
      languageEntries(subject.descriptions, MAX_DESCRIPTIONS + 1).length > MAX_DESCRIPTIONS,
  };
}

export type LiteraryReaderObservation = {
  source: object;
  subject: string;
  locale: string;
  context: string | null;
  authority: string | null;
};

/** A replacement source starts a fresh window; changes to the same source retire its displayed identity. */
export function literaryReaderRetired(
  captured: LiteraryReaderObservation,
  current: LiteraryReaderObservation,
): boolean {
  if (captured.source !== current.source || captured.subject !== current.subject) return false;
  return (
    captured.locale !== current.locale ||
    captured.context !== current.context ||
    (captured.authority !== null && captured.authority !== current.authority)
  );
}

export function literaryAuthorityKey(session: {
  state: string;
  subject?: string | null;
  csrfToken: string | null;
}): string | null {
  return session.state === 'unknown' ? null : `${session.state}:${session.subject ?? ''}:${session.csrfToken ?? ''}`;
}

// These are released identities, not names inferred from a URI or a numbered title.
import type { Release, ReleasedRelationDirectionResult } from '@rezics/definitions';
import type { Related } from '../../../subject/types';
import type { Reader } from '../../../subject/reader';
import type { ProfileRelationWindow } from '../../pages/views';
import { bestRank, isRecord, spoilerLevel, type Stmt } from '../../pages/shared';
import { relationItemRows } from '../../pages/relation-item-identity';

export type LiteraryDefinitions = Pick<Release, 'types' | 'properties'>;
export type LiteraryGrain = 'work' | 'series' | 'edition';
export type LiteraryState =
  | 'loading'
  | 'preparing'
  | 'empty'
  | 'sparse'
  | 'ready'
  | 'withheld'
  | 'unavailable'
  | 'unsupported';
export type LiteraryAssertion = { statement: Stmt; related: Related };
export type LiteraryRow = LiteraryAssertion & {
  id: string;
  label: ReturnType<typeof pageText>;
  type: string;
  key: string;
  cover?: CoverSummary;
  description?: NonNullable<SubjectSummary>['description'];
};
export type LiteraryWindow = {
  native: ProfileRelationWindow;
  state: LiteraryState;
  rows: LiteraryRow[];
  withheld: boolean;
};

/** Place bounded gap notices before exact ordinals in the current native page. */
export function literaryVolumeGaps({ native, state, rows, withheld }: LiteraryWindow, continued: boolean) {
  if (state !== 'ready' || withheld || native.property !== 'wdt:P179' || native.direction !== 'inverse') return;
  const gaps = new Map<string, { first: number; last: number }>();

  // An opaque cursor supplies no preceding position, and a stated count supplies no ending position.
  let previous = 0;
  let hasLowerBound = !continued && !native.cursor;
  for (const row of rows) {
    const qualifiers = row.statement.qualifiers.filter(({ property }) => property.id === 'schema:position');
    const qualifier = qualifiers[0];
    if (!qualifier) continue;

    // A statement with several positions can occupy an ordinal elsewhere in the sorted page.
    if (qualifiers.length > 1) return;

    // The series relation uses one-based integer strings. An ambiguous row cannot establish a gap.
    const position = qualifier.value.type === 'value' ? qualifier.value.content : undefined;
    if (
      qualifier.property.data_type !== 'string' ||
      typeof position !== 'string' ||
      !/^[1-9][0-9]{0,3}$/.test(position)
    ) {
      hasLowerBound = false;
      continue;
    }

    const ordinal = Number(position);
    if (ordinal < previous) return;
    if (hasLowerBound && ordinal > previous + 1) {
      gaps.set(row.key, { first: previous + 1, last: ordinal - 1 });
    }
    previous = ordinal;
    hasLowerBound = true;
  }
  return gaps;
}

/** Traverse only the delivered released hierarchy. An unknown Type never gains a literary identity. */
export function literaryGrain(type: string, definitions?: LiteraryDefinitions): LiteraryGrain | undefined {
  if (!definitions?.types[type]) return;
  const seen = new Set<string>();
  const pending = [type];
  while (pending.length) {
    const current = pending.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    if (current === 'bf:Instance') return 'edition';
    if (current === 'schema:BookSeries') return 'series';
    if (current === 'schema:Book') return 'work';
    pending.push(...(definitions.types[current]?.bases ?? []));
  }
  return;
}

/** Mount on actual supplied ancestry even when the current descriptor is unavailable. */
export { literaryReaderType } from '@rezics/composition';

export function literarySelected(subject: Subject, property: string, reader: Reader): Stmt[] {
  const statements = (subject.statements[property] ?? []) as Stmt[];
  return (subject.relationCounts ? statements : bestRank(statements)).filter(
    (statement) => statement.rank !== 'deprecated' && spoilerLevel(statement) <= reader.spoilerLevel,
  );
}

/** Focus addresses name only currently rendered assertions, never a concealed occurrence or a different stream. */
export function literaryFocuses(
  subject: Subject,
  definitions: LiteraryDefinitions,
  directions: readonly ReleasedRelationDirectionResult[] | undefined,
  digest: string | undefined,
  reader: Reader,
  properties: readonly string[],
  active: LiteraryWindow | undefined,
): string[] {
  const focuses: string[] = [];
  for (const property of properties) {
    if (!definitions.types[subject.type]?.properties.includes(property)) continue;
    if (definitions.properties[property]?.relation) {
      const direction = directions?.find((entry) => entry.property === property && entry.direction === 'forward');
      if (direction?.state !== 'admitted' || direction.release !== digest) continue;
    }
    for (const statement of literarySelected(subject, property, reader))
      focuses.push(`direct:${property}:${statement.id}`);
  }
  if (active && (active.state === 'ready' || active.state === 'preparing'))
    for (const row of active.rows) focuses.push(`${active.native.node}:${row.statement.id}`);
  return focuses;
}

export type LiteraryWindowKind = 'members' | 'editions';

const editionProperties = new Set(['schema:exampleOfWork', 'schema:workExample', 'rezics:representativeEdition']);
export function literaryWindowKind(
  window: ProfileRelationWindow,
  definitions: LiteraryDefinitions,
): LiteraryWindowKind | undefined {
  const property = definitions.properties[window.property];
  if (!property?.relation || property.datatype !== 'wikibase-item') return;
  if (property.relation.group === 'membership') return 'members';
  if (editionProperties.has(window.property)) return 'editions';
  return;
}

/** Every supplied released membership or edition window stays available in the source's native order. */
export function literaryWindows(
  windows: readonly ProfileRelationWindow[],
  definitions: LiteraryDefinitions,
): ProfileRelationWindow[] {
  return windows.filter((window) => literaryWindowKind(window, definitions) !== undefined);
}

function statement(value: unknown, property: string): value is Stmt {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isRecord(value.property) &&
    value.property.id === property &&
    value.property.data_type === 'wikibase-item' &&
    isRecord(value.value) &&
    Array.isArray(value.qualifiers) &&
    Array.isArray(value.references)
  );
}

/** Native direction, assertion identity and target disclosure all agree before any destination becomes a link. */
export function literaryWindow(
  native: ProfileRelationWindow,
  root: string,
  locale: string,
  reader: Reader,
): LiteraryWindow {
  return projectLiteraryWindow(native, root, locale, reader, true);
}

/** Validate a supplied stream for its choice state without retaining a second page of row projections. */
export function literaryWindowState(
  native: ProfileRelationWindow,
  root: string,
  locale: string,
  reader: Reader,
): LiteraryState {
  return projectLiteraryWindow(native, root, locale, reader, false).state;
}

function projectLiteraryWindow(
  native: ProfileRelationWindow,
  root: string,
  locale: string,
  reader: Reader,
  retainRows: boolean,
): LiteraryWindow {
  const result: LiteraryWindow = { native, state: 'unavailable', rows: [], withheld: false };
  if (native.status === undefined) return { ...result, state: 'loading' };
  if (native.status === 202) return { ...result, state: 'preparing' };
  if (native.status === 401 || native.status === 403) return { ...result, state: 'withheld' };
  if (
    native.status !== 200 ||
    !native.valid ||
    !native.limit ||
    native.rows.length > native.limit ||
    (!native.next && !native.complete)
  )
    return result;
  const rows = relationItemRows(native.rows, native.direction === 'inverse' ? 'links' : 'relations');
  if (!rows) return result;
  const invalid = () => ({ ...result, state: 'unavailable' as const, rows: [] });
  let disclosed = 0;
  for (const [index, row] of rows.entries()) {
    const assertion = native.direction === 'inverse' ? row.assertion : row.statement;
    if (
      !statement(assertion, native.property) ||
      (native.direction === 'inverse' && (row.property !== native.property || row.statement !== assertion.id))
    )
      return invalid();
    const id = native.direction === 'inverse' ? row.subject : row.target;
    if (assertion.value.type === 'value' && assertion.value.content !== (native.direction === 'inverse' ? root : id))
      return invalid();
    if (spoilerLevel(assertion) > reader.spoilerLevel || assertion.value.type !== 'value' || !isRecord(row.summary)) {
      result.withheld = true;
      continue;
    }
    if (typeof id !== 'string' || row.summary.id !== id || typeof row.summary.type !== 'string') return invalid();
    disclosed++;
    if (!retainRows) continue;
    const label =
      isRecord(row.summary.label) && typeof row.summary.label.value === 'string'
        ? {
            text: row.summary.label.value,
            lang: typeof row.summary.label.language === 'string' ? row.summary.label.language : undefined,
          }
        : pageText(row.label, locale);
    // This projection is scoped to this assertion. It never resolves a parent or hydrates a row.
    const related = (isRecord(row.related) ? row.related : {}) as Related;
    const summary = nativeSummary(row.summary, id, row.summary.type) ? row.summary : undefined;
    result.rows.push({
      id,
      key: `${native.node}:${native.direction}:${native.property}:${assertion.id}:${index}`,
      label,
      type: row.summary.type,
      ...(summary?.cover ? { cover: summary.cover } : {}),
      ...(summary?.description ? { description: summary.description } : {}),
      statement: assertion,
      related,
    });
  }
  result.state =
    native.caughtUp === false
      ? 'preparing'
      : disclosed > 0
        ? 'ready'
        : result.withheld
          ? 'withheld'
          : native.next
            ? 'sparse'
            : 'empty';
  return result;
}

/** Extra composition work: no requests or decoding; rows share the admitted native assertion and summaries. */
export function literaryCompositionCost(windows: readonly LiteraryWindow[]) {
  return {
    requests: 0,
    decodedBytes: 0,
    suppliedWindowBytes: new TextEncoder().encode(JSON.stringify(windows.map(({ native }) => native))).byteLength,
    windows: windows.length,
    rows: windows.reduce((count, window) => count + window.rows.length, 0),
    retainedBytes: new TextEncoder().encode(JSON.stringify(windows.map(({ rows }) => rows))).byteLength,
  };
}
