import { isCalendarDate } from '@rezics/filter';
import type { CopyProfile } from './copies-profiles';
import type { CopyInventoryOptions } from './copy-inventory-filters';
import type { CopyReadingContext, NativeCopyListContext, NativeCopyListRow } from './copy-reading-context/types';
import { copyListContextFromNativeRow } from './copy-reading-context/read';
import { deletionEvidence, type DeletionEvidence } from './copies-receipt';
import {
  COPY_CONDITION_VALUES,
  type CopyPlatformFields,
  type CopyConditionDisplay,
  type CopyConditionEditing,
  type CopyConditionPatch,
  type CopyConditionValue,
  type KernelClient,
} from '@rezics/client';
import {
  nativeCopyInventory,
  nativeCopyPresentation,
  nativeCopyPresentationQuery,
  type NativeCopy,
  type NativeCopyListQuery,
} from './copies-server';
import { isPlatformClosedError, isPlatformClosedProblem, PlatformClosedError } from '../session/reading-policy';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import {
  copiesLocationSearch,
  copiesSubjectId,
  matchesInventory,
  validCopiesLocation,
  type CopiesLocationFilter,
} from './copies-query';
import { type LibraryLabel, subjectOf as presentSubject, type LibrarySubject } from './subject-summary';
import { LibraryReadForbiddenError, readLibraryResult, StaleCursorError } from './read-result';
import { libraryListQuery } from './read-query';

export type CopyPurchase = NativeCopy['purchase'];
export type CopyStatusWrite = string;
export type CopyStatusRead = string;

/** A copy the page can render. Only disclosed work summaries and the viewer’s private platform references are carried forward. */
export type CopyItem = CopyPlatformFields & {
  id: string;
  status: CopyStatusRead;
  kind: string | null;
  revision: number;
  location: string | null;
  source: string | null;
  purchase?: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
  platformLabel?: string | undefined;
  subject: LibrarySubject | null;
  idempotencyKey: string;
  profile?: CopyProfile | undefined;
  kindLabel?: string | undefined;
  statusLabel?: string | undefined;
  kindLabelLanguage?: string | undefined;
  statusLabelLanguage?: string | undefined;
  meaning?: 'known' | 'unknown' | 'unavailable' | undefined;
  statusEditing?:
    | {
        state: 'supported' | 'unsupported' | 'unavailable';
        statuses?: { id: string; label: string; labelLanguage?: string }[];
      }
    | undefined;
  mediaCondition?: CopyConditionDisplay | undefined;
  packagingCondition?: CopyConditionDisplay | undefined;
  conditionEditing?: CopyConditionEditing | undefined;
  readingContext?: CopyReadingContext | undefined;
};

type LoadedCopyItem = CopyItem & { nativeReadingContext?: NativeCopyListContext };
export type LoadedCopiesPageData = Omit<CopiesPageData, 'copies'> & { copies: LoadedCopyItem[] };

export type CopiesPageData = CopiesLocationFilter & {
  signedIn: boolean;
  subjectId: string | null;
  platformLabel?: string | undefined;
  selectedSubject?: LibrarySubject;
  kind?: string | null;
  status?: string | null;
  filterOptions?: CopyInventoryOptions;
  /** Unsupported predicates and native permission refusal remain distinct inventory outcomes. */
  inventoryState?: 'forbidden' | 'unavailable';
  /** Original requested cursor, including when the existing invalid-cursor fallback reads page one. */
  requestedCursor?: string | null;
  cursorRestarted?: boolean;
  copies: CopyItem[];
  next: string | null;
  addKey: string;
  profile?: CopyProfile | undefined;
  csrfToken?: string | null;
};

export type SavedCopy = CopyPlatformFields & {
  id: string;
  status: CopyStatusRead;
  kind: string;
  revision: number;
  location: string | null;
  source: string | null;
  purchase?: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
};

export type CopyWriteFailure = {
  ok: false;
  reason: 'closed' | 'conflict' | 'forbidden' | 'invalid' | 'unavailable' | 'unsupported';
};
export type CopySaved = {
  ok: true;
  copy: SavedCopy;
  /** A create receipt can name a different canonical subject from the submitted one. */
  matchesRequestedSubject?: boolean;
};
export type CopyRemoved = { ok: true; undo?: DeletionEvidence };
export type CopyWriteResult = CopySaved | CopyWriteFailure;
export type CopyRemoveResult = CopyRemoved | CopyWriteFailure;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const textLimit = { location: 200, source: 200, note: 1000 } as const;

type RawSubject = {
  id?: string;
  type?: string;
  types?: readonly string[];
  label?: LibraryLabel;
  cover?: unknown;
} | null;
type RawCopy = CopyPlatformFields & {
  id: string;
  subjectId: string;
  status: CopyStatusRead;
  kind: string;
  revision: number;
  location: string | null;
  source: string | null;
  purchase?: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
  subject?: RawSubject;
};
type CopyFields = CopyPlatformFields & {
  status: CopyStatusWrite;
  location: string | null;
  source: string | null;
  purchase?: CopyPurchase;
  acquiredOn: string | null;
  disposedOn: string | null;
  note: string | null;
} & CopyConditionPatch;
type CreateInput = CopyFields & { subjectId: string; kind: string; idempotencyKey: string };
type UpdateInput = Omit<CopyFields, 'status'> & { status?: string } & {
  id: string;
  revision: number;
  idempotencyKey: string;
};
type CopyTarget = { id: string; revision: number; idempotencyKey: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function within(value: string, max: number): boolean {
  let count = 0;
  for (const _character of value) {
    count += 1;
    if (count > max) return false;
  }
  return true;
}

function isoDate(value: string): boolean {
  if (value.length !== 10) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1 && isCalendarDate({ year, month, day });
}

function identifier(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length < 1 || value.length > 128 || /[\s/]/.test(value)) return undefined;
  return value;
}

function keyOf(value: unknown): string | undefined {
  return typeof value === 'string' && uuid.test(value) ? value : undefined;
}

function statusWriteOf(value: unknown): CopyStatusWrite | undefined {
  return identifier(value);
}

function textOf(value: unknown, max: number): string | null | undefined {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !within(value, max)) return undefined;
  return value;
}

function dateOf(value: unknown): string | null | undefined {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !isoDate(value)) return undefined;
  return value;
}

function revisionOf(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value >= 2_147_483_647)
    return undefined;
  return value;
}

function conditionOf(
  record: Record<string, unknown>,
  field: keyof CopyConditionPatch,
): CopyConditionValue | null | false | undefined {
  if (!Object.hasOwn(record, field)) return undefined;
  const value = record[field];
  if (value === null) return null;
  if (typeof value === 'string' && (COPY_CONDITION_VALUES as readonly string[]).includes(value))
    return value as CopyConditionValue;
  return false;
}

function platformFields(copy: CopyPlatformFields): CopyPlatformFields {
  return {
    ...(copy.platformId === undefined ? {} : { platformId: copy.platformId }),
    ...(copy.externalItemId === undefined ? {} : { externalItemId: copy.externalItemId }),
    ...(copy.platformAccount === undefined ? {} : { platformAccount: copy.platformAccount }),
  };
}

function fieldsOf(record: Record<string, unknown>): CopyFields | undefined {
  const status = statusWriteOf(record.status);
  const platform: CopyPlatformFields = {};
  if (Object.hasOwn(record, 'platformId')) {
    const id = record.platformId === null || record.platformId === '' ? null : copiesSubjectId(record.platformId);
    if (id === undefined) return undefined;
    platform.platformId = id;
  }
  for (const field of ['externalItemId', 'platformAccount'] as const) {
    if (!Object.hasOwn(record, field)) continue;
    const item = textOf(record[field], 200);
    if (item === undefined) return undefined;
    platform[field] = item;
  }
  const location = textOf(record.location, textLimit.location);
  const source = textOf(record.source, textLimit.source);
  let purchase: CopyPurchase | undefined;
  if (Object.hasOwn(record, 'purchase')) {
    const value = record.purchase;
    if (value !== 'purchased' && value !== 'other' && value !== null) return undefined;
    purchase = value;
  }
  const acquiredOn = dateOf(record.acquiredOn);
  const disposedOn = dateOf(record.disposedOn);
  const note = textOf(record.note, textLimit.note);
  const mediaCondition = conditionOf(record, 'mediaCondition');
  const packagingCondition = conditionOf(record, 'packagingCondition');
  if (
    status === undefined ||
    location === undefined ||
    source === undefined ||
    acquiredOn === undefined ||
    disposedOn === undefined ||
    note === undefined ||
    mediaCondition === false ||
    packagingCondition === false
  )
    return undefined;
  return {
    status,
    ...platform,
    location,
    source,
    ...(purchase === undefined ? {} : { purchase }),
    acquiredOn,
    disposedOn,
    note,
    ...(mediaCondition === undefined ? {} : { mediaCondition }),
    ...(packagingCondition === undefined ? {} : { packagingCondition }),
  };
}

function parseCreate(input: unknown): CreateInput | undefined {
  if (!isRecord(input)) return undefined;
  const subjectId = identifier(input.subjectId);
  const kind = identifier(input.kind);
  const idempotencyKey = keyOf(input.idempotencyKey);
  const fields = fieldsOf(input);
  if (!subjectId || !kind || !idempotencyKey || !fields) return undefined;
  return { subjectId, kind, idempotencyKey, ...fields };
}

function parseUpdate(input: unknown): UpdateInput | undefined {
  if (!isRecord(input)) return undefined;
  const id = identifier(input.id);
  const revision = revisionOf(input.revision);
  const idempotencyKey = keyOf(input.idempotencyKey);
  const fields = fieldsOf({ ...input, status: input.status ?? 'unchanged' });
  if (!id || revision === undefined || !idempotencyKey || !fields) return undefined;
  const { status: _status, ...metadata } = fields;
  const status = Object.hasOwn(input, 'status') ? statusWriteOf(input.status) : undefined;
  if (Object.hasOwn(input, 'status') && status === undefined) return undefined;
  return { id, revision, idempotencyKey, ...metadata, ...(status === undefined ? {} : { status }) };
}

function parseCopyTarget(input: unknown): CopyTarget | undefined {
  if (!isRecord(input)) return undefined;
  const id = identifier(input.id);
  const revision = revisionOf(input.revision);
  const idempotencyKey = keyOf(input.idempotencyKey);
  if (!id || revision === undefined || !idempotencyKey) return undefined;
  return { id, revision, idempotencyKey };
}

function copySubjectOf(subject: RawSubject | undefined): LibrarySubject | null {
  if (!subject || typeof subject.id !== 'string' || typeof subject.type !== 'string') return null;
  return presentSubject({ ...subject, id: subject.id, type: subject.type, label: subject.label ?? null });
}

function present(copy: RawCopy): CopyItem {
  return {
    id: copy.id,
    status: copy.status,
    kind: copy.kind,
    revision: copy.revision,
    ...platformFields(copy),
    location: copy.location,
    source: copy.source,
    purchase: copy.purchase ?? null,
    acquiredOn: copy.acquiredOn,
    disposedOn: copy.disposedOn,
    note: copy.note,
    subject: copySubjectOf(copy.subject),
    idempotencyKey: crypto.randomUUID(),
  };
}

function presentListCopy(copy: NativeCopyListRow): LoadedCopyItem {
  return {
    ...present(copy),
    platformLabel: copy.platformLabel,
    nativeReadingContext: copyListContextFromNativeRow(copy),
  };
}

function saved(copy: SavedCopy): SavedCopy {
  return {
    id: copy.id,
    status: copy.status,
    kind: copy.kind,
    revision: copy.revision,
    ...platformFields(copy),
    location: copy.location,
    source: copy.source,
    purchase: copy.purchase ?? null,
    acquiredOn: copy.acquiredOn,
    disposedOn: copy.disposedOn,
    note: copy.note,
  };
}

function problemBody(error: unknown): unknown {
  return isRecord(error) && 'value' in error ? error.value : undefined;
}

export function writeFailure(status: number | undefined, error: unknown): CopyWriteFailure {
  const body = problemBody(error);
  if (isPlatformClosedProblem(status, body)) return { ok: false, reason: 'closed' };
  if (status === 409) return { ok: false, reason: 'conflict' };
  if (status === 422 && isRecord(body) && body.code === 'unsupported_library_profile')
    return { ok: false, reason: 'unsupported' };
  if (status === 400 || status === 422) return { ok: false, reason: 'invalid' };
  if (status === 401 || status === 403) return { ok: false, reason: 'forbidden' };
  return { ok: false, reason: 'unavailable' };
}

function writeHeaders(authorization: string, idempotencyKey: string): { 'idempotency-key': string } {
  return { authorization, 'idempotency-key': JSON.stringify(idempotencyKey) } as { 'idempotency-key': string };
}

async function bearer(request: Request, sessionEnv: Partial<SessionEnv>): Promise<string | CopyWriteFailure> {
  if (await prepareSession(request, sessionEnv)) return { ok: false, reason: 'forbidden' };
  const authorization = viewerCredential(request);
  if (!authorization) return { ok: false, reason: 'forbidden' };
  return authorization;
}

class CopyFilterUnavailableError extends Error {
  constructor() {
    super('Copy inventory filter unavailable');
    this.name = 'CopyFilterUnavailableError';
  }
}

type CopyPageInput = CopiesLocationFilter & { subjectId?: string; kind?: string; status?: string; cursor?: string };

async function readCopyPage(client: KernelClient, authorization: string, input: CopyPageInput, recovered?: () => void) {
  const read = async (pageCursor?: string) => {
    const query: NativeCopyListQuery = {
      ...libraryListQuery(pageCursor),
      ...(input.subjectId ? { subjectId: input.subjectId } : {}),
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...copiesLocationSearch(input),
    };
    const result = await client.copies.get({
      query,
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    const body = problemBody(result.error);
    if (result.status === 400 && isRecord(body) && body.code === 'invalid_cursor') throw new StaleCursorError();
    if (
      result.status === 400 &&
      (input.platformId || input.kind || input.status || input.location !== undefined || input.locationState)
    )
      throw new CopyFilterUnavailableError();
    const page = readLibraryResult(result);
    // Check the raw identity before an unavailable summary can lose it.
    if (
      page.copies.some(
        (copy) => (input.subjectId && copy.subjectId !== input.subjectId) || !matchesInventory(copy, input),
      )
    )
      throw new CopyFilterUnavailableError();
    return page;
  };
  try {
    return await read(input.cursor);
  } catch (error) {
    if (!(error instanceof StaleCursorError) || !input.cursor) throw error;
    recovered?.();
    return read();
  }
}

/** One credential read and one raw page of the viewer's exact filtered inventory. */
export async function loadCopiesPage(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: CopyPageInput,
  onPrepared?: (authorization: string) => void,
): Promise<LoadedCopiesPageData> {
  const refused = await prepareSession(request, sessionEnv);
  const authorization = refused ? null : viewerCredential(request);
  const subjectId = copiesSubjectId(input.subjectId) ?? null;
  const kind = input.kind ?? null;
  const status = input.status ?? null;
  const location = copiesLocationSearch(input);
  const provenance = input.cursor ? { requestedCursor: input.cursor } : {};
  if (!authorization)
    return {
      signedIn: false,
      subjectId,
      kind,
      status,
      ...location,
      ...provenance,
      copies: [],
      next: null,
      addKey: crypto.randomUUID(),
    };
  onPrepared?.(authorization);
  let cursorRestarted = false;
  let page: Awaited<ReturnType<typeof readCopyPage>>;
  try {
    page = await readCopyPage(
      client,
      authorization,
      {
        ...(subjectId ? { subjectId } : {}),
        ...(kind ? { kind } : {}),
        ...(status ? { status } : {}),
        ...location,
        ...(input.cursor ? { cursor: input.cursor } : {}),
      },
      () => {
        cursorRestarted = true;
      },
    );
  } catch (error) {
    if (error instanceof CopyFilterUnavailableError) {
      return {
        signedIn: true,
        subjectId,
        kind,
        status,
        ...location,
        ...provenance,
        ...(cursorRestarted ? { cursorRestarted: true } : {}),
        inventoryState: 'unavailable',
        copies: [],
        next: null,
        addKey: crypto.randomUUID(),
      };
    }
    if (!(error instanceof LibraryReadForbiddenError)) throw error;
    return {
      signedIn: true,
      subjectId,
      kind,
      status,
      ...location,
      ...provenance,
      ...(cursorRestarted ? { cursorRestarted: true } : {}),
      inventoryState: 'forbidden',
      copies: [],
      next: null,
      addKey: crypto.randomUUID(),
    };
  }
  // The activated profile choice is part of every current copy create request,
  // including an empty filtered page. Do not infer producer support from rows.
  const copies = page.copies.map(presentListCopy);
  const filterOptions = nativeCopyInventory(page);
  return {
    signedIn: true,
    subjectId,
    kind,
    status,
    ...location,
    ...provenance,
    ...(cursorRestarted ? { cursorRestarted: true } : {}),
    ...(filterOptions === undefined ? {} : { filterOptions }),
    copies,
    next: page.next,
    addKey: crypto.randomUUID(),
  };
}

export type CopyDetailResult =
  | { ok: true; copy: CopyItem }
  | { ok: false; reason: 'closed' | 'forbidden' | 'unavailable' };

/** Explicit inspection only: one credential-bound point read, with no list/profile follow-up. */
export async function loadCopyDetail(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<CopyDetailResult> {
  const id = isRecord(input) ? identifier(input.id) : undefined;
  if (!id) return { ok: false, reason: 'unavailable' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return { ok: false, reason: 'forbidden' };
    const language = request.headers.get('accept-language');
    const result = await client.copies({ copyId: id }).get({
      query: { view: 'FULL', ...nativeCopyPresentationQuery() },
      headers: { authorization, ...(language ? { 'accept-language': language } : {}) },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
    if (isPlatformClosedProblem(result.status, problemBody(result.error))) return { ok: false, reason: 'closed' };
    // The native point read also conceals denied rows as 404. It is no deletion evidence.
    if ([401, 403, 404].includes(result.status)) return { ok: false, reason: 'forbidden' };
    if (result.error || !result.data?.copy || result.data.copy.id !== id) return { ok: false, reason: 'unavailable' };
    const copy: NativeCopy = result.data.copy;
    return { ok: true, copy: { ...present(copy), ...nativeCopyPresentation(copy) } };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    return { ok: false, reason: 'unavailable' };
  }
}

/** Only an explicitly changed, observed native choice may enter an enhanced status update. */
export function copyStatusChange(copy: CopyItem, status: string): { status?: string } | undefined {
  if (status === copy.status) return {};
  return copy.statusEditing?.state === 'supported' &&
    copy.statusEditing.statuses?.some((choice) => choice.id === status)
    ? { status }
    : undefined;
}

/** One create write. Preserve the receipt's subject match without exposing a new Subject ID. */
export async function submitCopy(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<CopyWriteResult> {
  const draft = parseCreate(input);
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client.copies.post(
      {
        subjectId: draft.subjectId,
        kind: draft.kind,
        status: draft.status,
        ...platformFields(draft),
        location: draft.location,
        source: draft.source,
        ...(draft.purchase === undefined ? {} : { purchase: draft.purchase }),
        acquiredOn: draft.acquiredOn,
        disposedOn: draft.disposedOn,
        note: draft.note,
        ...(draft.mediaCondition === undefined ? {} : { mediaCondition: draft.mediaCondition }),
        ...(draft.packagingCondition === undefined ? {} : { packagingCondition: draft.packagingCondition }),
      },
      { headers: writeHeaders(authorization, draft.idempotencyKey) },
    );
    if (result.error || !result.data?.copy) return writeFailure(result.status, result.error);
    return {
      ok: true,
      copy: saved(result.data.copy),
      matchesRequestedSubject: result.data.copy.subjectId === draft.subjectId,
    };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

/** One revisioned update. A conflict leaves the stored copy untouched. */
export async function saveCopy(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<CopyWriteResult> {
  // The shelf review sends exactly one field. Never normalize unrelated empty strings into clears.
  const sparse = isRecord(input) && Object.keys(input).length === 4 && Object.hasOwn(input, 'location');
  const location = sparse && validCopiesLocation(input.location) ? input.location : '';
  const move = location.trim() ? parseCopyTarget(input) : undefined;
  const draft = sparse ? undefined : parseUpdate(input);
  const target = draft ?? move;
  if (!target) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client.copies({ copyId: target.id }).patch(
      draft
        ? {
            revision: draft.revision,
            ...(draft.status === undefined ? {} : { status: draft.status }),
            ...platformFields(draft),
            location: draft.location,
            source: draft.source,
            ...(draft.purchase === undefined ? {} : { purchase: draft.purchase }),
            acquiredOn: draft.acquiredOn,
            disposedOn: draft.disposedOn,
            note: draft.note,
            ...(draft.mediaCondition === undefined ? {} : { mediaCondition: draft.mediaCondition }),
            ...(draft.packagingCondition === undefined ? {} : { packagingCondition: draft.packagingCondition }),
          }
        : { revision: target.revision, location },
      { headers: writeHeaders(authorization, target.idempotencyKey) },
    );
    if (sparse && result.status === 404) return { ok: false, reason: 'forbidden' };
    if (result.error || !result.data?.copy) return writeFailure(result.status, result.error);
    return { ok: true, copy: saved(result.data.copy) };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

/** One deletion. The revision the page read is sent as `?revision=`. */
export async function removeCopy(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<CopyRemoveResult> {
  const draft = parseCopyTarget(input);
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client.copies({ copyId: draft.id }).delete(undefined, {
      query: { revision: draft.revision },
      headers: writeHeaders(authorization, draft.idempotencyKey),
    });
    if (result.error) return writeFailure(result.status, result.error);
    const undo = deletionEvidence(result.response.headers, 'Copy');
    return { ok: true, ...(undo ? { undo } : {}) };
  } catch (error) {
    if (isPlatformClosedError(error) || error instanceof PlatformClosedError) return { ok: false, reason: 'closed' };
    throw error;
  }
}

/** Restore one retained native copy; no recreation, profile substitution or follow-up read. */
export async function restoreCopy(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: unknown,
): Promise<CopyWriteResult> {
  if (!isRecord(input) || !uuid.test(String(input.deletionId))) return { ok: false, reason: 'invalid' };
  const draft = parseCopyTarget(input);
  if (!draft) return { ok: false, reason: 'invalid' };
  try {
    const authorization = await bearer(request, sessionEnv);
    if (typeof authorization !== 'string') return authorization;
    const result = await client
      .copies({ copyId: draft.id })
      .$restore.post(
        { deletionId: String(input.deletionId), revision: draft.revision },
        { headers: writeHeaders(authorization, draft.idempotencyKey) },
      );
    if (result.error || !result.data?.copy) return writeFailure(result.status, result.error);
    return { ok: true, copy: saved(result.data.copy) };
  } catch (error) {
    return { ok: false, reason: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
