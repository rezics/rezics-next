import { FILTER_LIMITS } from '@rezics/filter';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { addressOrId, pastedReference, referenceId } from '../subject/pasted-reference';
import { localizedLabel } from './results';
import { hitCalendarDate } from './release-search-date';
import { parsePickerPage, parseSuggestionPage } from './header-search/suggestion-page';
import { canSearchAll, pickerSearch, type PickerWindow } from './picker-suggestions';
import { searchResourceScopeClause, type SearchResourceScope } from './advanced-scope';
import { validSuggestionText } from './contracts/suggestion-prefix';

const resolutionConcurrency = 4;

export type ConditionEntityContext = Readonly<{
  locale: string;
  languages?: readonly string[];
  workContext?: boolean;
  reader?: string;
  release?: string;
  resourceScope?: SearchResourceScope;
  available: boolean;
}>;

export type ConditionEntityFailure = 'unavailable' | 'restart' | 'credentials' | 'invalid' | 'metadata' | 'preparing';
export type ConditionEntityValueFailure = 'unavailable' | 'invalid' | 'preparing';

export class ConditionEntityLookupError extends Error {
  constructor(readonly failure: ConditionEntityFailure) {
    super(`Condition entity lookup ${failure}`);
    this.name = 'ConditionEntityLookupError';
  }
}

export type ResolvedConditionEntity = Readonly<{ label: string; type: string }>;
export type ConditionEntityLabelResult = Readonly<{
  labels: Record<string, ResolvedConditionEntity>;
  withheld: readonly string[];
  failures: Readonly<Record<string, ConditionEntityValueFailure>>;
}>;

function identifier(value: string): string | undefined {
  return referenceId.test(value) ? value.toLowerCase() : undefined;
}

export function isConditionEntityIdentifier(value: string): boolean {
  return identifier(value) !== undefined;
}

/** Only released target types and the already selected native Search scope enter the suggestion predicate. */
export function conditionEntityFilter(targets: readonly string[], scope?: SearchResourceScope): string {
  const admittedTargets = [...new Set(targets.filter((target) => typeof target === 'string' && target.length > 0))];
  if (admittedTargets.length === 0 || admittedTargets.length > FILTER_LIMITS.in)
    throw new ConditionEntityLookupError('metadata');
  const clauses: Record<string, unknown>[] = [{ type: { in: admittedTargets } }];
  if (scope) {
    try {
      clauses.push(searchResourceScopeClause(scope));
    } catch {
      throw new ConditionEntityLookupError('unavailable');
    }
  }
  return JSON.stringify(clauses.length === 1 ? clauses[0] : { and: clauses });
}

/** A chooser value always comes from a native result's identity, never from its typed query text. */
export function appendConditionEntity(values: readonly string[], selectedId: string): string[] {
  const selected = identifier(selectedId);
  if (!selected) throw new ConditionEntityLookupError('invalid');
  if (values.some((value) => identifier(value) === selected)) return [...values];
  const empty = values.findIndex((value) => value === '' || !identifier(value));
  if (empty < 0) return [...values, selectedId];
  return values.map((value, index) => (index === empty ? selectedId : value));
}

export function conditionEntityRequestIdentity(
  occurrence: string,
  property: string,
  targets: readonly string[],
  context: ConditionEntityContext,
): string {
  return JSON.stringify([
    occurrence,
    property,
    targets,
    context.locale,
    context.languages,
    context.workContext,
    context.reader ?? 'anonymous',
    context.release ?? '',
    context.resourceScope?.kind ?? '',
    context.resourceScope?.id ?? '',
    context.available,
  ]);
}

function suggestionUrl(
  query: string,
  propertyTargets: readonly string[],
  context: ConditionEntityContext,
  page?: PickerWindow,
  exact?: string,
): string {
  if (!context.available) throw new ConditionEntityLookupError('unavailable');
  if (!exact && !validSuggestionText(query)) throw new ConditionEntityLookupError('invalid');
  const params = new URLSearchParams({
    locale: context.locale,
    filter: conditionEntityFilter(propertyTargets, context.resourceScope),
  });
  if (exact) params.set('match', exact);
  else {
    params.set('q', query);
    if (page) params.set('page', '1');
    else params.set('limit', '10');
    if (page?.cursor) params.set('cursor', page.cursor);
  }
  for (const language of context.languages ?? []) params.append('language', language);
  if (context.release) params.set('release', context.release);
  return `/api/search/suggestions?${params.toString()}`;
}

function entityUrl(id: string, propertyTargets: readonly string[], context: ConditionEntityContext): string {
  if (!context.available) throw new ConditionEntityLookupError('unavailable');
  const params = new URLSearchParams({
    id,
    locale: context.locale,
    filter: conditionEntityFilter(propertyTargets, context.resourceScope),
  });
  for (const language of context.languages ?? []) params.append('language', language);
  if (context.release) params.set('release', context.release);
  return `/api/search/suggestions?${params.toString()}`;
}

async function readConditionEntityPage(
  query: string,
  targets: readonly string[],
  context: ConditionEntityContext,
  signal: AbortSignal,
  page?: PickerWindow,
  exact?: string,
) {
  signal.throwIfAborted();
  const url = suggestionUrl(query, targets, context, page, exact);
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ConditionEntityLookupError('unavailable');
  }
  signal.throwIfAborted();
  if (response.status === 202) throw new ConditionEntityLookupError('preparing');
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { code?: unknown } | undefined;
    signal.throwIfAborted();
    if (
      [
        'search_index_not_ready',
        'search_source_not_ready',
        'search_preparing',
        'index_not_ready',
        'source_not_ready',
        'semantic_not_ready',
      ].includes(String(body?.code))
    )
      throw new ConditionEntityLookupError('preparing');
    const failure =
      response.status === 409
        ? 'restart'
        : response.status === 401 || response.status === 403
          ? 'credentials'
          : response.status === 400 || response.status === 422
            ? 'invalid'
            : 'unavailable';
    throw new ConditionEntityLookupError(failure);
  }
  try {
    const result = await response.json();
    signal.throwIfAborted();
    return exact || page
      ? parsePickerPage(result, exact, page?.cursor)
      : { ...parseSuggestionPage(result), next: null };
  } catch {
    if (signal.aborted) throw signal.reason;
    throw new ConditionEntityLookupError('unavailable');
  }
}

function operandLabel(labels: Record<string, string>, context: ConditionEntityContext): string {
  for (const language of context.languages ?? []) {
    const label = labels[language];
    if (label?.trim()) return label;
  }
  return localizedLabel(labels, context.locale).text;
}

/** Return distinct native identities with the current locale's imported label and released type context. */
export async function searchConditionEntityWindow(
  query: string,
  targets: readonly string[],
  context: ConditionEntityContext,
  signal: AbortSignal,
  position?: PickerWindow,
): Promise<{ items: EntityPickerSubject[]; next: string | null }> {
  const precise = addressOrId(query);
  const id = precise ? identifier(pastedReference(query, 'subject')) : undefined;
  if (precise && !id) return { items: [], next: null };
  // A point proves visibility and type. A scoped field additionally requires a disclosed native scope hit.
  if (id && context.resourceScope) {
    if (!context.release) throw new ConditionEntityLookupError('metadata');
    const result = await readConditionEntityLabel(id, targets, context, signal);
    if ('withheld' in result) return { items: [], next: null };
    query = [...result.label.label.trim()].slice(0, 64).join('');
    position ??= {};
  }
  const page = await readConditionEntityPage(
    query,
    targets,
    context,
    signal,
    position,
    context.resourceScope ? undefined : id,
  );
  const labelled = page.subjects.flatMap((subject) => {
    if (id && subject.id.toLowerCase() !== id) return [];
    const title = operandLabel(subject.labels, context);
    return title ? [{ subject, title }] : [];
  });
  const items = labelled.map(({ subject, title }) => {
    const types = [...new Set([subject.type, ...(subject.summary?.types ?? [])])];
    const typeLabel = operandLabel(page.types[subject.type] ?? {}, context) || subject.type;
    const work = context.workContext && subject.workContext?.status === 'available' ? subject.workContext : undefined;
    const contextLabel = work
      ? [
          `${work.creator.role.value}: ${work.creator.label.value}`,
          work.relation?.label.value,
          work.relation?.date?.state === 'value' ? work.relation.date.value : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    const titleWithContext = contextLabel ? `${title} · ${contextLabel}` : title;
    return {
      id: subject.id,
      title: titleWithContext,
      types,
      typeLabel,
      year: hitCalendarDate(subject.facts)?.year ?? null,
      cover: subject.summary?.cover ?? null,
    };
  });
  return { items, next: id && items.length ? null : page.next };
}

export function conditionEntityPicker(
  targets: readonly string[],
  context: ConditionEntityContext,
  report?: (error?: unknown) => void,
) {
  const search = pickerSearch(async (query, signal, page) => {
    report?.();
    try {
      return await searchConditionEntityWindow(query, targets, context, signal, page);
    } catch (error) {
      if (!signal.aborted) report?.(error);
      throw error;
    }
  });
  if (context.resourceScope) {
    search.canSearchAll = (query) => canSearchAll(query) || !!identifier(pastedReference(query, 'subject'));
  }
  return search;
}

async function readConditionEntityLabel(
  id: string,
  targets: readonly string[],
  context: ConditionEntityContext,
  signal: AbortSignal,
): Promise<{ label: ResolvedConditionEntity; type: string } | { withheld: true }> {
  signal.throwIfAborted();
  const url = entityUrl(id, targets, context);
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ConditionEntityLookupError('unavailable');
  }
  signal.throwIfAborted();
  if (response.status === 202) throw new ConditionEntityLookupError('preparing');
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { code?: unknown } | undefined;
    signal.throwIfAborted();
    if (
      [
        'search_index_not_ready',
        'search_source_not_ready',
        'search_preparing',
        'index_not_ready',
        'source_not_ready',
        'semantic_not_ready',
      ].includes(String(body?.code))
    )
      throw new ConditionEntityLookupError('preparing');
    const failure =
      response.status === 409
        ? 'restart'
        : response.status === 401 || response.status === 403
          ? 'credentials'
          : response.status === 400 || response.status === 422
            ? 'invalid'
            : 'unavailable';
    throw new ConditionEntityLookupError(failure);
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    if (signal.aborted) throw signal.reason;
    throw new ConditionEntityLookupError('unavailable');
  }
  signal.throwIfAborted();
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new ConditionEntityLookupError('unavailable');
  const result = value as Record<string, unknown>;
  if (result.id !== id || (result.state !== 'ready' && result.state !== 'withheld'))
    throw new ConditionEntityLookupError('invalid');
  if (result.state === 'withheld') return { withheld: true };
  if (
    typeof result.type !== 'string' ||
    result.labels === null ||
    typeof result.labels !== 'object' ||
    Array.isArray(result.labels) ||
    result.typeLabels === null ||
    typeof result.typeLabels !== 'object' ||
    Array.isArray(result.typeLabels)
  )
    throw new ConditionEntityLookupError('unavailable');
  const labels = Object.fromEntries(
    Object.entries(result.labels as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  const typeLabels = Object.fromEntries(
    Object.entries(result.typeLabels as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
  const label = operandLabel(labels, context);
  if (!label) throw new ConditionEntityLookupError('invalid');
  return { label: { label, type: operandLabel(typeLabels, context) || result.type }, type: result.type };
}

function uniqueResolvableIds(values: readonly string[]): string[] {
  const ids = new Map<string, string>();
  for (const value of values) {
    const key = identifier(value);
    if (key && !ids.has(key)) ids.set(key, value);
    if (ids.size === FILTER_LIMITS.in) break;
  }
  return [...ids.values()];
}

function linkedSignal(parent: AbortSignal, controller: AbortController): () => void {
  const abort = () => controller.abort(parent.reason);
  if (parent.aborted) abort();
  else parent.addEventListener('abort', abort, { once: true });
  return () => parent.removeEventListener('abort', abort);
}

/** Resolve only admitted UUID operands, with at most four current reads in flight and no name-based substitution. */
export async function resolveConditionEntityLabels(
  values: readonly string[],
  targets: readonly string[],
  context: ConditionEntityContext,
  signal: AbortSignal,
): Promise<ConditionEntityLabelResult> {
  const ids = uniqueResolvableIds(values);
  if (!ids.length) return { labels: {}, withheld: [], failures: {} };
  if (!context.available) throw new ConditionEntityLookupError('unavailable');
  const controller = new AbortController();
  const unlink = linkedSignal(signal, controller);
  const labels: Record<string, ResolvedConditionEntity> = {};
  const withheld: string[] = [];
  const failures: Record<string, ConditionEntityValueFailure> = {};
  let next = 0;
  let contextFailure: ConditionEntityLookupError | undefined;

  const readOne = async (id: string) => {
    const result = await readConditionEntityLabel(id, targets, context, controller.signal);
    const key = id.toLowerCase();
    if ('label' in result) labels[key] = result.label;
    else withheld.push(key);
  };

  const worker = async () => {
    while (!controller.signal.aborted) {
      const index = next++;
      const id = ids[index];
      if (id === undefined) return;
      try {
        await readOne(id);
      } catch (error) {
        if (signal.aborted || controller.signal.aborted) return;
        if (!(error instanceof ConditionEntityLookupError)) throw error;
        if (error.failure === 'credentials' || error.failure === 'restart' || error.failure === 'metadata') {
          contextFailure ??= error;
          controller.abort(error);
          return;
        }
        failures[id.toLowerCase()] = error.failure;
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(resolutionConcurrency, ids.length) }, worker));
    signal.throwIfAborted();
    if (contextFailure) throw contextFailure;
    return { labels, withheld, failures };
  } finally {
    unlink();
    controller.abort();
  }
}
