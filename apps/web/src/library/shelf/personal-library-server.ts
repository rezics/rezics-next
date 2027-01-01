import { inventoryRow, type InventoryRow } from './inventory/csv';
import { subjectOf } from '../subject-summary';
import { nameLibraryPage } from './shelf-page-labels';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { KernelClient } from '@rezics/client';
import { kernelClient, requestLocale } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import {
  PERSONAL_SHELF_PAGE_LIMIT,
  loadPersonalLibrary,
  readEntryPage,
  type PersonalLibraryView,
} from './entries-read';
import { loadContinueState, type ContinueResult } from '../continue/continue-read';
import { continueAddress } from '../continue/continue-address';
import { loadLibraryNavigation, type LibraryNavigationRead } from '../workspace/pins-read';
import {
  shelfAddressIssues,
  shelfTitleFilter,
  type ShelfTitleFilter,
  shelfSort,
  validateShelfSearch,
  type ShelfSearch,
  type ShelfSort,
} from './shelf-params';

export type PersonalLibraryAddress = ShelfSort &
  ShelfTitleFilter & {
    type: string | null;
    state: string | null;
    cursor: string | null;
    page?: number;
    locale: string;
  };
export function personalLibraryAddress(input: ShelfSearch, locale: string): PersonalLibraryAddress {
  const search = validateShelfSearch(input as Record<string, unknown>);
  return {
    ...shelfTitleFilter(search),
    type: search.type ?? null,
    state: search.state ?? null,
    cursor: search.cursor ?? null,
    ...(search.page ? { page: Number(search.page) } : {}),
    ...shelfSort(search),
    locale,
  };
}
export function samePersonalLibraryAddress(a: PersonalLibraryAddress, b: PersonalLibraryAddress): boolean {
  return (
    a.titleContains === b.titleContains &&
    a.titlePrefix === b.titlePrefix &&
    a.type === b.type &&
    a.state === b.state &&
    a.cursor === b.cursor &&
    a.page === b.page &&
    a.orderBy === b.orderBy &&
    a.direction === b.direction &&
    a.locale === b.locale
  );
}
export type PersonalLibraryCurrentRead = {
  sessionSubject: string | null;
  requested: PersonalLibraryAddress;
  page: PersonalLibraryView;
  continueEntries: ContinueResult;
  navigation: LibraryNavigationRead;
};
export type PersonalContinueRead = {
  sessionSubject: string | null;
  requested: PersonalLibraryAddress;
  result: ContinueResult;
};
export type ShelfLabelReviewPage = {
  sessionSubject: string;
  requested: PersonalLibraryAddress;
  entries: {
    subjectId: string;
    revision: number;
    incarnationId?: string | null;
    audience?: 'private' | 'public';
    inventory?: InventoryRow | null;
  }[];
};
export type ShelfTitlePreparationReceipt = NonNullable<
  Awaited<ReturnType<KernelClient['libraryShelfTitlePreparation']['post']>>['data']
>;
export type ShelfScorePreparationReceipt = NonNullable<
  Awaited<ReturnType<KernelClient['libraryShelfScorePreparation']['post']>>['data']
>;
export async function prepareShelfTitleStep(
  client: KernelClient,
  authorization: string,
  key: string,
): Promise<ShelfTitlePreparationReceipt> {
  const headers = { authorization, 'idempotency-key': JSON.stringify(key) };
  const response = await client.libraryShelfTitlePreparation.post(undefined, {
    headers,
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (response.error || !response.data) throw new Error('Library title preparation failed');
  return response.data;
}
export async function prepareShelfScoreStep(
  client: KernelClient,
  authorization: string,
  key: string,
): Promise<ShelfScorePreparationReceipt> {
  const headers = { authorization, 'idempotency-key': JSON.stringify(key) };
  const response = await client.libraryShelfScorePreparation.post(undefined, {
    headers,
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (response.error || !response.data) throw new Error('Library score preparation failed');
  return response.data;
}

function validateInput(input: unknown): ShelfSearch {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  if (shelfAddressIssues(raw).length) throw new Error('Invalid shelf address');
  return validateShelfSearch(raw);
}
function prepared(request: Request) {
  const subject = sessionSubject(request);
  const credential = viewerCredential(request);
  return subject && credential ? { subject, credential } : undefined;
}

function validatePreparationKey(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
    throw new Error(`Invalid ${label} key`);
  return value;
}

function validateTitlePreparationInput(input: unknown): { search: ShelfSearch; key: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid title preparation');
  const value = input as Record<string, unknown>;
  const rawSearch = value.search;
  if (!rawSearch || typeof rawSearch !== 'object' || Array.isArray(rawSearch))
    throw new Error('Invalid title preparation address');
  const search = validateInput(rawSearch);
  if (search.orderBy !== 'title') throw new Error('Invalid title preparation address');
  return { search, key: validatePreparationKey(value.key, 'title preparation') };
}

function validateScorePreparationInput(input: unknown): { search: ShelfSearch; key: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid score preparation');
  const value = input as Record<string, unknown>;
  const rawSearch = value.search;
  if (!rawSearch || typeof rawSearch !== 'object' || Array.isArray(rawSearch))
    throw new Error('Invalid score preparation address');
  const search = validateInput(rawSearch);
  if (search.orderBy !== 'personalScore') throw new Error('Invalid score preparation address');
  return { search, key: validatePreparationKey(value.key, 'score preparation') };
}

/** Each native reader prepares its own request. No WeakMap entry or asserted viewer is shared between readers. */
export async function loadPersonalLibraryCurrent(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: ShelfSearch,
): Promise<PersonalLibraryCurrentRead> {
  const requested = personalLibraryAddress(input, requestLocale(request) ?? 'en');
  const requests = [request.clone(), request.clone(), request.clone()] as [Request, Request, Request];
  const [shelfRequest, continueRequest, navigationRequest] = requests;
  const [page, continueEntries, navigation] = await Promise.all([
    loadPersonalLibrary(client, shelfRequest, sessionEnv, validateInput(input)),
    loadContinueState(client, continueRequest, sessionEnv),
    loadLibraryNavigation(client, navigationRequest, sessionEnv, 8),
  ]);
  const origins = requests.map(prepared);
  const origin = origins[0];
  if (
    !origin ||
    !origins.every((value) => value?.subject === origin.subject && value.credential === origin.credential)
  ) {
    return {
      sessionSubject: null,
      requested,
      page: page.signedIn
        ? { signedIn: true, entries: [], next: null, readState: page.readState ?? 'unavailable' }
        : page,
      continueEntries: continueEntries.state === 'loaded' ? { state: 'unavailable' } : continueEntries,
      navigation: {
        pins: navigation.pins.state === 'loaded' ? { state: 'unavailable' } : navigation.pins,
        collections: [],
        collectionsState: 'unavailable',
      },
    };
  }
  return { sessionSubject: origin.subject, requested, page, continueEntries, navigation };
}

export const readPersonalLibraryCurrent = createServerFn({ method: 'GET' })
  .validator(validateInput)
  .handler(async ({ data }): Promise<PersonalLibraryCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const result = await loadPersonalLibraryCurrent(
      kernelClient(requestLocale(request)),
      request,
      env as Partial<SessionEnv>,
      data,
    );
    return result.sessionSubject
      ? { ...result, page: await nameLibraryPage(result.page, result.requested.locale) }
      : result;
  });

/** One current Shelf page after an observed change. Leave navigation and Continue independent. */
export const readShelfAfterBulk = createServerFn({ method: 'GET' })
  .validator(validateInput)
  .handler(
    async ({ data }): Promise<Pick<PersonalLibraryCurrentRead, 'sessionSubject' | 'requested' | 'page'> | null> => {
      setResponseHeader('cache-control', 'private, no-store');
      const request = getRequest();
      const locale = requestLocale(request);
      const requested = personalLibraryAddress(data, locale ?? 'en');
      const result = await loadPersonalLibrary(kernelClient(locale), request, env as Partial<SessionEnv>, data);
      const actor = prepared(request);
      if (!actor || !result.signedIn) return null;
      return { sessionSubject: actor.subject, requested, page: await nameLibraryPage(result, requested.locale) };
    },
  );

/** Refresh the exact Shelf window for selection review without restarting a rejected cursor. */
export const readShelfLabelReviewPage = createServerFn({ method: 'GET' })
  .validator((input: { search: ShelfSearch; viewer: string; inventory?: true }) => {
    if (
      !input ||
      typeof input.viewer !== 'string' ||
      !input.viewer ||
      !input.search ||
      typeof input.search !== 'object' ||
      Array.isArray(input.search)
    )
      return null;
    const search = validateShelfSearch(input.search);
    const addressFields = [
      'titleContains',
      'titlePrefix',
      'type',
      'state',
      'cursor',
      'page',
      'orderBy',
      'direction',
    ] as const;
    const allowedFields: readonly string[] = [...addressFields, 'layout', 'size', 'columns'];
    if (
      shelfAddressIssues(input.search).length ||
      Object.keys(input.search).some((field) => !allowedFields.includes(field)) ||
      addressFields.some((field) => search[field] !== input.search[field])
    )
      return null;
    return { search, viewer: input.viewer, inventory: input.inventory === true };
  })
  .handler(async ({ data }): Promise<ShelfLabelReviewPage | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!data) return null;
    const request = getRequest();
    const locale = requestLocale(request);
    const requested = personalLibraryAddress(data.search, locale ?? 'en');
    const { type, state, cursor, orderBy, direction } = requested;
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
      const origin = prepared(request);
      if (!origin || origin.subject !== data.viewer) return null;
      const page = await readEntryPage(
        kernelClient(locale),
        origin.credential,
        cursor ?? undefined,
        state ?? undefined,
        PERSONAL_SHELF_PAGE_LIMIT,
        { orderBy, direction },
        type ?? undefined,
        shelfTitleFilter(requested),
        requested.page,
      );
      const current = prepared(request);
      if (!current || current.subject !== origin.subject || current.credential !== origin.credential) return null;
      const entries = page.libraryEntries.flatMap((row) => {
        if (!row.subject || row.subject.id !== row.subjectId) return [];
        const { subjectId, revision, incarnationId } = row;
        return [
          {
            subjectId,
            revision,
            ...(incarnationId === undefined ? {} : { incarnationId }),
            ...(data.inventory && row.audience ? { audience: row.audience } : {}),
            ...(data.inventory ? { inventory: inventoryRow({ ...row, subject: subjectOf(row.subject) }) } : {}),
          },
        ];
      });
      return { sessionSubject: origin.subject, requested, entries };
    } catch {
      return null;
    }
  });

/** One explicit native title-preparation command, bound to its current address and viewer. */
export const preparePersonalLibraryTitle = createServerFn({ method: 'POST' })
  .validator(validateTitlePreparationInput)
  .handler(async ({ data }) => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale(request) ?? 'en';
    const requested = personalLibraryAddress(data.search, locale);
    if (await prepareSession(request, env as Partial<SessionEnv>)) throw new Error('Library session unavailable');
    const authorization = viewerCredential(request);
    const subject = sessionSubject(request);
    if (!authorization || !subject) throw new Error('Library session unavailable');
    const preparation = await prepareShelfTitleStep(kernelClient(locale), authorization, data.key);
    const current = sessionSubject(request) === subject && viewerCredential(request) === authorization;
    return { sessionSubject: current ? subject : null, requested, preparation };
  });

/** One explicit native score-preparation command, bound to its current address and viewer. */
export const preparePersonalLibraryScore = createServerFn({ method: 'POST' })
  .validator(validateScorePreparationInput)
  .handler(async ({ data }) => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    const locale = requestLocale(request) ?? 'en';
    const requested = personalLibraryAddress(data.search, locale);
    if (await prepareSession(request, env as Partial<SessionEnv>)) throw new Error('Library session unavailable');
    const authorization = viewerCredential(request);
    const subject = sessionSubject(request);
    if (!authorization || !subject) throw new Error('Library session unavailable');
    const preparation = await prepareShelfScoreStep(kernelClient(locale), authorization, data.key);
    const current = sessionSubject(request) === subject && viewerCredential(request) === authorization;
    return { sessionSubject: current ? subject : null, requested, preparation };
  });

/** Refresh only the existing bounded Continue source, with that reader's actual preparation. */
export const readPersonalLibraryContinue = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const raw: Record<string, unknown> =
      input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
    const { continuePosition, ...shelf } = raw;
    const position = continueAddress({ cursor: continuePosition });
    if (position.malformed) throw new Error('Invalid Continue position');
    return { ...validateInput(shelf), ...(position.cursor ? { continuePosition: position.cursor } : {}) };
  })
  .handler(async ({ data }): Promise<PersonalContinueRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest().clone() as Request;
    const locale = requestLocale(request) ?? 'en';
    const requested = personalLibraryAddress(data, locale);
    const result = await loadContinueState(kernelClient(locale), request, env as Partial<SessionEnv>, {
      cursor: data.continuePosition,
    });
    const origin = prepared(request);
    return {
      sessionSubject: origin?.subject ?? null,
      requested,
      result: !origin && result.state === 'loaded' ? { state: 'unavailable' } : result,
    };
  });
