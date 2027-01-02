import type { FilterDocument } from '@rezics/filter';
import type { EntityPickerSearch, EntityPickerSubject } from '@rezics/ui/entity-picker';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { classifySubjectInput } from '../subject/pasted-reference';
import { parsePickerPage, type PickerPage } from './header-search/suggestion-page';
import { validSuggestionText } from './contracts/suggestion-prefix';

export type PickerWindow = { cursor?: string | undefined };
export type PickerTarget = FilterDocument | { relationTargets: readonly string[] } | 'work' | 'subject' | 'global';

export function pickerInput(text: string) {
  return classifySubjectInput(text, globalThis.location?.origin ?? 'https://rezics.com');
}

export function canSearchAll(text: string) {
  return pickerInput(text).kind === 'name' && validSuggestionText(text.trim());
}

/** Never send link paths, private parameters or identities to a name index. */
export function pickerSuggestionRequest(
  text: string,
  locale: string,
  target: PickerTarget = 'subject',
  page?: PickerWindow,
) {
  const input = pickerInput(text);
  if (input.kind === 'invalid' || (input.kind === 'name' && !validSuggestionText(text.trim()))) return;
  const exactId = input.kind === 'exact' ? input.subjectId : undefined;
  const scope =
    target === 'global'
      ? ''
      : typeof target === 'string'
        ? `&picker=${target}`
        : 'relationTargets' in target
          ? `&picker=relation&filter=${encodeURIComponent(JSON.stringify({ type: { in: target.relationTargets } }))}`
          : `&filter=${encodeURIComponent(JSON.stringify(target))}`;
  const query = exactId ? 'match=' + exactId : 'q=' + encodeURIComponent(text.trim());
  const window = !exactId && page ? '&page=1' + (page.cursor ? '&cursor=' + encodeURIComponent(page.cursor) : '') : '';
  return {
    href: `/api/search/suggestions?${query}&locale=${encodeURIComponent(locale)}${scope}${window}`,
    exactId,
  };
}

export class PickerReadError extends Error {
  get resultsPending() {
    return this.status === 503 && (this.code === 'index_not_ready' || this.code === 'semantic_not_ready');
  }

  constructor(
    readonly status: number,
    readonly code: unknown,
    readonly retryAt?: number,
  ) {
    super('Suggestions unavailable');
  }
}

export async function readPickerResults(
  text: string,
  signal: AbortSignal,
  locale: string,
  target?: PickerTarget,
  page?: PickerWindow,
): Promise<PickerPage> {
  signal.throwIfAborted();
  const request = pickerSuggestionRequest(text, locale, target, page);
  if (!request) return { subjects: [], types: {}, next: null };
  const response = await fetch(request.href, { signal, credentials: 'same-origin', cache: 'no-store' });
  signal.throwIfAborted();
  if (response.status !== 200) {
    const retryAt = parseRetryAfterDeadline(response.headers.get('retry-after'), Date.now());
    const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
    signal.throwIfAborted();
    throw new PickerReadError(response.status, body?.code, retryAt);
  }
  const result = await response.json();
  signal.throwIfAborted();
  if (request.exactId || page) return parsePickerPage(result, request.exactId, page?.cursor);
  return parsePickerPage({
    subjects: result.subjects,
    types: result.types,
    ...(result.pickerTargets && { pickerTargets: result.pickerTargets }),
    next: null,
  });
}

/** The same field predicate and disclosure checks apply to every page, including sparse pages. */
export function pickerSearch<T extends EntityPickerSubject>(
  load: (text: string, signal: AbortSignal, page?: PickerWindow) => Promise<{ items: T[]; next: string | null }>,
) {
  return Object.assign(async (text: string, signal: AbortSignal) => (await load(text, signal)).items, {
    page: (text: string, signal: AbortSignal, cursor?: string) => load(text, signal, { cursor }),
    canSearchAll,
  });
}

/** Adapt an existing picker without losing a continuation when all current options are excluded. */
export function mapPicker(
  search: EntityPickerSearch,
  project: (
    items: readonly EntityPickerSubject[],
    signal: AbortSignal,
  ) => readonly EntityPickerSubject[] | Promise<readonly EntityPickerSubject[]>,
): EntityPickerSearch {
  const loadPage = search.page;
  const suggest = async (text: string, signal: AbortSignal) => {
    const items = await search(text, signal);
    signal.throwIfAborted();
    return project(items, signal);
  };
  if (!loadPage) return suggest;
  return Object.assign(suggest, {
    canSearchAll: search.canSearchAll ?? canSearchAll,
    async page(text: string, signal: AbortSignal, cursor?: string) {
      const { items, next } = await loadPage(text, signal, cursor);
      signal.throwIfAborted();
      return { items: await project(items, signal), next };
    },
  });
}
