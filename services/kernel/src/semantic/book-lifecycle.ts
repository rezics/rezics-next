import { readNativeCalendarDate } from '@rezics/filter';
import { routeOf } from '../route/contract.ts';
import type { Item, ItemStatement } from './contract/item-values.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';

export const bookPublicationStates = ['ongoing', 'paused', 'cancelled', 'completed', 'reopened'] as const;
export type BookPublicationState = (typeof bookPublicationStates)[number];

/** Trusted editorial bindings to native identities, independent of translations and external labels. */
export type BookPublicationScheme = Readonly<Record<BookPublicationState | 'serialized' | 'scheme', string>>;
const bindingKeys = ['scheme', 'serialized', ...bookPublicationStates] as const;

/** Only the server composition root supplies this setting. Never resolve identities from reader input or labels. */
export function resolveBookPublicationScheme(
  env: Readonly<Record<string, string | undefined>>,
): BookPublicationScheme | undefined {
  const value = env.KERNEL_BOOK_PUBLICATION_SCHEME;
  if (!value || value.length > 1024) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const fields = parsed as Record<string, unknown>;
  if (Object.keys(fields).length !== bindingKeys.length) return;
  const ids = new Set<string>();
  for (const key of bindingKeys) {
    const id = fields[key];
    if (
      !Object.hasOwn(fields, key) ||
      typeof id !== 'string' ||
      routeOf(id) === null ||
      id === GLOBAL_SUBJECT_CONTEXT ||
      ids.has(id)
    )
      return;
    ids.add(id);
  }
  return Object.freeze(fields) as BookPublicationScheme;
}

export type FirstBookListing = Readonly<{
  work: string;
  original: string;
  transactionId: string;
  listedAt: string;
}>;

/** Fold original admissions under the current terminal. No evidence is moved by a merge or split. */
export function earlierBookListing(first: FirstBookListing | null, next: FirstBookListing) {
  if (first && first.work !== next.work) throw new TypeError('Mixed Book identity groups');
  return !first ||
    next.listedAt < first.listedAt ||
    (next.listedAt === first.listedAt && next.original < first.original)
    ? next
    : first;
}

export type BookEffectiveDate = Readonly<{
  time: string;
  precision: 9 | 10 | 11;
  calendarmodel: string;
  timezone?: number;
  before?: number;
  after?: number;
}>;

const format = 'wdt:P7937';
const status = 'schema:creativeWorkStatus';
const start = 'schema:startDate';
const snak = (id: string, content: string | BookEffectiveDate) => ({
  property: { id },
  value: { type: 'value' as const, content },
});

/** Ordinary Subject create input. Import each assertion as a separate facts proposal. */
export function bookPublicationStatements(
  bindings: BookPublicationScheme,
  input: { state: BookPublicationState; source: string; effectiveDate?: BookEffectiveDate },
) {
  const references = [{ parts: [snak('schema:url', input.source)] }];
  return {
    [format]: [{ ...snak(format, bindings.serialized), references }],
    [status]: [
      {
        ...snak(status, bindings[input.state]),
        references,
        qualifiers: input.effectiveDate ? [snak(start, input.effectiveDate)] : [],
      },
    ],
  };
}

export type BookLifecycle = Readonly<{
  work: string;
  context: string;
  release: string;
  revision: number;
  serialized: boolean;
  serialization: ItemStatement | null;
  status: Exclude<BookPublicationState, 'reopened'> | null;
  statusStatement: ItemStatement | null;
  reopened: boolean;
  effectiveDate: BookEffectiveDate | null;
  completionDay: Readonly<{ year: number; month: number; day: number }> | null;
}>;

function selected(item: Item, property: string) {
  if (item.resolution[property]) return [];
  const rows = item.statements[property] ?? [];
  const rank = rows.some((row) => row.rank === 'preferred') ? 'preferred' : 'normal';
  return rows.filter((row) => row.rank === rank && row.property.id === property);
}

function pointsAt(statement: ItemStatement, target: string) {
  return (
    statement.property.data_type === 'wikibase-item' &&
    statement.value.type === 'value' &&
    statement.value.content === target
  );
}

function cited(statement: ItemStatement) {
  return statement.references.some((reference) => reference.parts.some((part) => part.value.type === 'value'));
}

function effectiveDate(statement: ItemStatement): BookEffectiveDate | null {
  const dates = statement.qualifiers.filter((part) => part.property.id === start);
  const date = dates[0];
  if (dates.length !== 1 || date?.property.data_type !== 'time' || date.value.type !== 'value') return null;
  // The released time datatype has already validated the source calendar, precision and uncertainty.
  return date.value.content as BookEffectiveDate;
}

/** All inputs must come from the current disclosed Global read, including Concept and scheme membership. */
export function selectBookLifecycle(
  work: Item,
  bindings: BookPublicationScheme,
  vocabulary: ReadonlyMap<string, Item>,
): BookLifecycle | null {
  if (work.type !== 'schema:Book' || work.context !== GLOBAL_SUBJECT_CONTEXT) return null;
  const empty: BookLifecycle = {
    work: work.id,
    context: work.context,
    release: work.release,
    revision: work.revision,
    serialized: false,
    serialization: null,
    status: null,
    statusStatement: null,
    reopened: false,
    effectiveDate: null,
    completionDay: null,
  };
  const matches = (id: string, type: string) => {
    const item = vocabulary.get(id);
    return item?.type === type && item.id === id && item.context === work.context && item.release === work.release
      ? item
      : null;
  };
  const keys = bindingKeys.map((key) => bindings[key]);
  if (new Set(keys).size !== keys.length || !matches(bindings.scheme, 'skos:ConceptScheme')) return empty;
  const member = (id: string) => {
    const concept = matches(id, 'skos:Concept');
    return concept && selected(concept, 'skos:inScheme').some((row) => pointsAt(row, bindings.scheme));
  };
  const serialization = selected(work, format).find((row) => pointsAt(row, bindings.serialized) && cited(row));
  if (!serialization || !member(bindings.serialized)) return empty;
  const serial = { ...empty, serialized: true, serialization };
  const statuses = selected(work, status);
  const statement = statuses[0];
  // A competing top-ranked assertion cannot lend its date or citation to another candidate.
  if (statuses.length !== 1 || !statement || !cited(statement)) return serial;
  const state = bookPublicationStates.find((key) => pointsAt(statement, bindings[key]));
  if (!state || !member(bindings[state])) return serial;
  const date = effectiveDate(statement);
  const comparable = state === 'completed' ? readNativeCalendarDate(date) : undefined;
  return {
    ...serial,
    status: state === 'reopened' ? 'ongoing' : state,
    reopened: state === 'reopened',
    statusStatement: statement,
    effectiveDate: date,
    completionDay:
      comparable?.month && comparable.day
        ? { year: comparable.year, month: comparable.month, day: comparable.day }
        : null,
  };
}
