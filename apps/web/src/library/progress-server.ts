import { createServerFn } from '@tanstack/react-start';
import * as v from 'valibot';
import { hostedProgressSourceSchema, hostedCheckpointViewerSchema } from './hosted-checkpoint-source';
import { progressIndexAddress, progressSessionAddress } from './progress-address';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { progressProfileChoices, progressFormChoices, type ProgressChoices } from './progress-profile';
import { readRelease } from '../subject/definitions';
import { requestLocale } from '../kernel/client';
import { isPlatformClosedError } from '../session/reading-policy';
import { kernelClient } from '../kernel/client';
import { nameSubjectTypes } from '../subject/definitions';
import { configured, type SessionEnv } from '../session/client';
import { cookie, SESSION_COOKIE, validId } from '../session/cookies';
import { sessionSubject, viewerCredential } from '../session/request';
import {
  finishProgress,
  loadProgressIndex,
  loadProgressSession,
  recordProgress,
  startProgress,
  type ProgressFailure,
  type ProgressFinishInput,
  type ProgressIndex,
  type ProgressRecorded,
  type ProgressRecordInput,
  type ProgressSessionPage,
  type ProgressStartInput,
  type ProgressStarted,
} from './progress-reads';

function requiredString(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max)
    throw new Error('Invalid progress request');
  return value;
}

function additionalMeasures(value: unknown): { unit: string; total?: string }[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > 7) throw new Error('Invalid progress request');
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid progress request');
    const measure = item as Record<string, unknown>;
    const total = measure.total === undefined ? undefined : requiredString(measure.total, 32);
    return {
      unit: requiredString(measure.unit, 128),
      ...(total === undefined ? {} : { total }),
    };
  });
}

function validateStart(input: unknown): ProgressStartInput {
  if (!input || typeof input !== 'object') throw new Error('Invalid progress request');
  const value = input as Record<string, unknown>;
  const total = value.total === undefined ? undefined : requiredString(value.total, 32);
  const versionSubjectId =
    value.versionSubjectId === undefined ? undefined : requiredString(value.versionSubjectId, 128);
  const extras = additionalMeasures(value.additionalMeasures);
  return {
    subjectId: requiredString(value.subjectId, 128),
    ...(versionSubjectId === undefined ? {} : { versionSubjectId }),
    mode: requiredString(value.mode, 32),
    unit: requiredString(value.unit, 128),
    idempotencyKey: requiredString(value.idempotencyKey, 64),
    ...(total === undefined ? {} : { total }),
    ...(extras === undefined ? {} : { additionalMeasures: extras }),
  };
}

function stringList(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
    throw new Error('Invalid progress request');
  return value;
}

function validateRecord(input: unknown): ProgressRecordInput {
  if (!input || typeof input !== 'object') throw new Error('Invalid progress request');
  const value = input as Record<string, unknown>;
  if (typeof value.revision !== 'number') throw new Error('Invalid progress request');
  if (value.clear !== undefined && value.clear !== true) throw new Error('Invalid progress request');
  const add = stringList(value.add);
  const remove = stringList(value.remove);
  return {
    sessionId: requiredString(value.sessionId, 128),
    revision: value.revision,
    idempotencyKey: requiredString(value.idempotencyKey, 64),
    ...(value.measureId === undefined ? {} : { measureId: requiredString(value.measureId, 128) }),
    ...(value.clear === true ? { clear: true as const } : {}),
    ...(value.amount === undefined ? {} : { amount: requiredString(value.amount, 32) }),
    ...(value.locator === undefined ? {} : { locator: requiredString(value.locator, 256) }),
    ...(value.position === undefined ? {} : { position: requiredString(value.position, 32) }),
    ...(add === undefined ? {} : { add }),
    ...(remove === undefined ? {} : { remove }),
  };
}

function validateFinish(input: unknown): ProgressFinishInput {
  if (!input || typeof input !== 'object') throw new Error('Invalid progress request');
  const value = input as Record<string, unknown>;
  const action = value.action;
  if (action !== 'complete' && action !== 'abandon') throw new Error('Invalid progress request');
  if (typeof value.revision !== 'number') throw new Error('Invalid progress request');
  return {
    sessionId: requiredString(value.sessionId, 128),
    action,
    revision: value.revision,
    idempotencyKey: requiredString(value.idempotencyKey, 64),
  };
}

/** Presentation consumes the already bounded page; it never repeats authentication or the list. */
async function presentProgressIndex(page: ProgressIndex, locale: string): Promise<ProgressIndex> {
  if (
    !page.signedIn ||
    (page.viewerState && page.viewerState !== 'signed_in') ||
    page.addressIssue ||
    page.staleContinuation
  )
    return page;
  await nameSubjectTypes(
    [page.selectedSubject, ...page.sessions.flatMap((session) => [session.subject, session.versionSubject])],
    locale,
  );
  try {
    const release = await readRelease();
    page.profileChoices = progressProfileChoices(release, locale);
    if (page.selectedSubject) page.progressChoices = progressFormChoices(release, page.selectedSubject.type, locale);
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    if (page.selectedSubject) page.choicesUnavailable = true;
  }
  return page;
}

export const readProgressIndex = createServerFn({ method: 'GET' })
  .validator(progressIndexAddress)
  .handler(async ({ data }): Promise<ProgressIndex> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const locale = requestLocale(request) ?? 'en';
    const page = await loadProgressIndex(kernelClient(locale), request, env as Partial<SessionEnv>, data);
    return presentProgressIndex(page, locale);
  });

export type CurrentViewerProgressIndex = {
  viewer: string | null;
  requested: {
    subjectId: string;
    state?: string;
    mode?: string;
    profileId?: string;
    cursor: string | null;
  };
  locale: string;
  page: ProgressIndex;
};

/** The viewer comes from the preparation performed by this exact successful reader. */
export const readCurrentViewerProgressIndex = createServerFn({ method: 'GET' })
  .validator(progressIndexAddress)
  .handler(async ({ data }): Promise<CurrentViewerProgressIndex> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const locale = requestLocale(request) ?? 'en';
    const requested = {
      subjectId: data.subjectId ?? '',
      ...(data.state === undefined ? {} : { state: data.state }),
      ...(data.mode === undefined ? {} : { mode: data.mode }),
      ...(data.profileId === undefined ? {} : { profileId: data.profileId }),
      cursor: data.cursor ?? null,
    };
    // With these preconditions, a signed-in reader necessarily prepared the cookie's active
    // credential/subject pair. Explicit bearer requests have no such subject association;
    // missing cookies/configuration must never reuse WeakMap state left on a retained request.
    const associated =
      configured(env as Partial<SessionEnv>) &&
      validId(cookie(request, SESSION_COOKIE)) &&
      !request.headers.has('authorization');
    const empty = (idempotencyKey: string): CurrentViewerProgressIndex => ({
      viewer: null,
      requested,
      locale,
      page: {
        signedIn: false,
        viewerState: 'signed_out',
        subjectId: requested.subjectId,
        ...(requested.state === undefined ? {} : { state: requested.state }),
        ...(requested.mode === undefined ? {} : { mode: requested.mode }),
        ...(requested.profileId === undefined ? {} : { profileId: requested.profileId }),
        selectedSubject: null,
        sessions: [],
        next: null,
        emptyKind:
          !requested.subjectId &&
          requested.state === undefined &&
          requested.mode === undefined &&
          requested.profileId === undefined
            ? 'owner-empty'
            : 'filtered-empty',
        idempotencyKey,
      },
    });
    if (!associated) return empty(crypto.randomUUID());
    const page = await loadProgressIndex(kernelClient(locale), request, env as Partial<SessionEnv>, data);
    const viewer = page.signedIn && viewerCredential(request) ? sessionSubject(request) : undefined;
    if (!viewer) return empty(page.idempotencyKey);
    return { viewer, requested, locale, page: await presentProgressIndex(page, locale) };
  });

export const readProgressSession = createServerFn({ method: 'GET' })
  .validator(progressSessionAddress)
  .handler(async ({ data }): Promise<ProgressSessionPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const locale = requestLocale(request) ?? 'en';
    const page = await loadProgressSession(kernelClient(locale), request, env as Partial<SessionEnv>, data);
    if (page.signedIn) await nameSubjectTypes([page.session.subject, page.session.versionSubject], locale);
    return page;
  });

export const startProgressSession = createServerFn({ method: 'POST' })
  .validator(validateStart)
  .handler(async ({ data }): Promise<ProgressStarted | ProgressFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    return startProgress(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

const hostedProgressStart = v.strictObject({
  subjectId: hostedCheckpointViewerSchema,
  viewer: hostedCheckpointViewerSchema,
  idempotencyKey: v.pipe(v.string(), v.uuid()),
  source: hostedProgressSourceSchema,
});

export const startHostedReaderProgress = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(hostedProgressStart, input))
  .handler(async ({ data }): Promise<ProgressStarted | ProgressFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const expectedCredential = request.headers.get('X-CSRF-Token');
    if (!expectedCredential) return { ok: false, reason: 'forbidden' };
    return startProgress(
      kernelClient(),
      request,
      env as Partial<SessionEnv>,
      { subjectId: data.subjectId, mode: 'scalar_amount', unit: 'page', idempotencyKey: data.idempotencyKey },
      { source: data.source, expected: { expectedReader: data.viewer, expectedCredential } },
    );
  });

export const recordProgressSession = createServerFn({ method: 'POST' })
  .validator(validateRecord)
  .handler(async ({ data }): Promise<ProgressRecorded | ProgressFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    return recordProgress(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const finishProgressSession = createServerFn({ method: 'POST' })
  .validator(validateFinish)
  .handler(async ({ data }): Promise<ProgressRecorded | ProgressFailure> => {
    setResponseHeader('cache-control', 'private, no-store');
    return finishProgress(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

/** Picker results already identify the accepting type; resolving its choices needs no subject request. */
export const readProgressChoices = createServerFn({ method: 'GET' })
  .validator((type: string) => requiredString(type, 256))
  .handler(async ({ data }): Promise<ProgressChoices> => {
    setResponseHeader('cache-control', 'private, no-store');
    return progressFormChoices(await readRelease(), data, requestLocale() ?? 'en');
  });
