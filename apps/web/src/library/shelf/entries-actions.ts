import { nameLibraryPage } from './shelf-page-labels';
import { shelfAddressIssues, shelfTitleFilter, validateShelfSearch, type ShelfSearch } from './shelf-params';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { Locale } from '../../paraglide/runtime.js';
import { kernelClient, requestLocale } from '../../kernel/client';
import { nameSubjectTypes, readRelease } from '../../subject/definitions';
import { m } from '../../paraglide/messages.js';
import type { SessionEnv } from '../../session/client';
import {
  changePersonalLibraryEntry,
  libraryEntryStateWrite,
  loadPersonalLibrary,
  removePersonalLibraryEntry,
  restorePersonalLibraryEntry,
  type LibraryChangeInput,
  type LibraryMutationResult,
  type LibraryRemoveInput,
  validateLibraryRestoreInput,
  type LibraryRestoreResult,
  type PersonalLibraryView,
  type ReloadedLibraryEntry,
} from './entries-read';
import { libraryStateLabel, libraryStateOptions } from '../profiles';
import { isLibraryEntryRestoreCredential } from '../entry-restore-credential';

/** Present only states released for the chosen work. Recovery rechecks the exact target at review. */
export const readEntryStateChoices = createServerFn({ method: 'GET' })
  .validator((type: string) => {
    if (typeof type !== 'string' || !type || type.length > 128) throw new Error('Invalid work type');
    return type;
  })
  .handler(async ({ data: type }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const release = await readRelease();
    return Object.hasOwn(release.types, type) ? libraryStateOptions(release, type, requestLocale() ?? 'en') : [];
  });

async function nameConflict(result: LibraryMutationResult): Promise<LibraryMutationResult> {
  if (!result.ok && result.reason === 'conflict') {
    const type = result.entry.subject?.type;
    const locale = requestLocale() ?? 'en';
    await nameSubjectTypes([result.entry.subject], locale);
    const release = await readRelease().catch(() => undefined);
    if (!release || !type)
      return {
        ...result,
        entry: { ...result.entry, stateLabel: m.library_other({}, { locale: locale as Locale }), stateOptions: [] },
      };
    return {
      ...result,
      entry: {
        ...result.entry,
        stateLabel:
          libraryStateLabel(release, type, result.entry.state, locale)?.text ??
          m.library_other({}, { locale: locale as Locale }),
        stateOptions: libraryStateOptions(release, type, locale),
      },
    };
  }
  return result;
}

async function nameRestoredEntry(entry: ReloadedLibraryEntry): Promise<ReloadedLibraryEntry> {
  const locale = requestLocale() ?? 'en';
  await nameSubjectTypes([entry.subject], locale);
  const release = await readRelease().catch(() => undefined);
  const type = entry.subject?.type;
  return {
    ...entry,
    stateLabel:
      release && type
        ? (libraryStateLabel(release, type, entry.state, locale)?.text ??
          m.library_other({}, { locale: locale as Locale }))
        : m.library_other({}, { locale: locale as Locale }),
  };
}

async function nameRestoreResult(result: LibraryRestoreResult): Promise<LibraryRestoreResult> {
  if (result.ok) return { ...result, entry: await nameRestoredEntry(result.entry) };
  if (result.reason === 'occupied' && result.entry) return { ...result, entry: await nameRestoredEntry(result.entry) };
  return result;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateRead(
  input: unknown,
): Pick<ShelfSearch, 'titleContains' | 'titlePrefix' | 'type' | 'state' | 'cursor' | 'page' | 'orderBy' | 'direction'> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const raw = input as Record<string, unknown>;
  if (shelfAddressIssues(raw).length) throw new Error('Invalid shelf address');
  const search = validateShelfSearch(raw);
  const { type, state, cursor, page, orderBy, direction } = search;
  return {
    ...(type ? { type } : {}),
    ...(state ? { state } : {}),
    ...(cursor ? { cursor } : {}),
    ...(page ? { page } : {}),
    ...shelfTitleFilter(search),
    ...(orderBy ? { orderBy } : {}),
    ...(direction ? { direction } : {}),
  };
}

function readIdentity(
  value: Record<string, unknown>,
): { subjectId: string; revision: number; idempotencyKey: string; incarnationId?: string | null } | undefined {
  if (
    typeof value.subjectId !== 'string' ||
    value.subjectId.length === 0 ||
    value.subjectId.length > 128 ||
    typeof value.revision !== 'number' ||
    !Number.isInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.idempotencyKey !== 'string' ||
    !uuid.test(value.idempotencyKey) ||
    (value.incarnationId !== undefined &&
      value.incarnationId !== null &&
      (typeof value.incarnationId !== 'string' || !uuid.test(value.incarnationId)))
  )
    return undefined;
  return {
    subjectId: value.subjectId,
    revision: value.revision,
    idempotencyKey: value.idempotencyKey,
    ...(value.incarnationId === undefined ? {} : { incarnationId: value.incarnationId as string | null }),
  };
}

function validateChange(input: unknown): LibraryChangeInput {
  if (!input || typeof input !== 'object') throw new Error('Invalid library entry');
  const value = input as Record<string, unknown>;
  const identity = readIdentity(value);
  const state = typeof value.state === 'string' ? libraryEntryStateWrite(value.state) : undefined;
  if (!identity || !state) throw new Error('Invalid library entry');
  return { ...identity, state };
}

function validateRemove(input: unknown): LibraryRemoveInput {
  if (!input || typeof input !== 'object') throw new Error('Invalid library entry');
  const identity = readIdentity(input as Record<string, unknown>);
  if (!identity) throw new Error('Invalid library entry');
  const credential = (input as Record<string, unknown>).credential;
  if (credential !== undefined && !isLibraryEntryRestoreCredential(credential))
    throw new Error('Invalid library entry');
  return { ...identity, ...(credential ? { credential } : {}) };
}

export const readPersonalLibrary = createServerFn({ method: 'GET' })
  .validator(validateRead)
  .handler(async ({ data }): Promise<PersonalLibraryView> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const locale = requestLocale(request) ?? 'en';
    const view = await loadPersonalLibrary(kernelClient(locale), request, env as Partial<SessionEnv>, data);
    return nameLibraryPage(view, locale);
  });

export const savePersonalLibraryEntry = createServerFn({ method: 'POST' })
  .validator(validateChange)
  .handler(async ({ data }): Promise<LibraryMutationResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return nameConflict(
      await changePersonalLibraryEntry(kernelClient(), getRequest(), env as Partial<SessionEnv>, data),
    );
  });

export const deletePersonalLibraryEntry = createServerFn({ method: 'POST' })
  .validator(validateRemove)
  .handler(async ({ data }): Promise<LibraryMutationResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return nameConflict(
      await removePersonalLibraryEntry(kernelClient(), getRequest(), env as Partial<SessionEnv>, data),
    );
  });

export const restorePersonalLibraryEntryAction = createServerFn({ method: 'POST' })
  .validator(validateLibraryRestoreInput)
  .handler(async ({ data }): Promise<LibraryRestoreResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return nameRestoreResult(
      await restorePersonalLibraryEntry(kernelClient(), getRequest(), env as Partial<SessionEnv>, data),
    );
  });
