import { occupationIds } from '../discovery/occupations';
import type { KernelClient, ZoneDirectoryPage } from '@rezics/client';
import { isView, type View, type ZoneLanguage } from '@rezics/composition';
import { notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { readWithin } from '../kernel/read-deadline';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { loadSubjectPage } from '../features/pages/subject-page-load';
import type { SubjectPageData } from '../features/pages/page-model';
import { capturePageRead, type PageReadFailure } from '../features/pages/page-read-failure';
import { loadViewPages } from '../features/pages/subject-frame-model';
import { locales } from '../paraglide/runtime.js';
import type { ZonePageQuery, ZonePageReadProgress, ZonePageRequest, ZonePageResponse } from './appearance.ts';
import { isolatePublicZonePage, receiveZonePage, receiveZonePublic, type ReceivedZonePage } from './receive.ts';
import { nextKernelSession, zoneKernelHeaders } from './session.ts';
import { applyZoneTransport, zoneRequestTransport, zoneTransportHeaders } from './transport.ts';
import { readBookSelection, validZoneCursor, zoneConfiguredRoute } from './visit.ts';
import {
  admittedDirectoryZoneRole,
  validDirectoryCursor,
  validDirectoryLanguage,
  type DirectoryZoneEnvironment,
} from './directory/role';

export { zoneConfiguredRoute, zoneLocationSearch, zonePageSearch } from './visit';

export { isZoneSubjectId, zoneReturnHref, zoneRouteHref, zoneSubjectHref } from './destinations.ts';

type ZoneRouteClient = {
  zones(input: { id: string }): {
    $readPage: {
      post(
        body: ZonePageRequest,
        options?: {
          fetch?: { signal: AbortSignal };
          query?: ZonePageQuery;
          headers?: { authorization?: string; [header: string]: string | undefined };
        },
      ): Promise<{
        status: number;
        data: ZonePageResponse | ZonePageReadProgress | null;
        error?: { value?: unknown } | null;
        response: Response;
      }>;
    };
  };
};

// A restart changes which opening window may be used for return links, even across later 202 responses.
type ZoneWindow = { cursorRestarted?: true };

type ZoneReadStatus =
  | { kind: 'preparing'; cursor?: string; retryAfter: string }
  | { kind: 'unavailable'; retryAfter: string }
  | { kind: 'missing'; listOrigin?: { id: string; locale: string; route: string } }
  | { kind: 'error' };

export type ZonePageOutcome = ZoneWindow & ({ kind: 'page'; page: ReceivedZonePage } | ZoneReadStatus);

export type ZonePageRouteOutcome = ZoneWindow &
  (
    | {
        kind: 'page';
        page: ReceivedZonePage;
        directory?:
          | { kind: 'catalogue'; occupations: ReturnType<typeof occupationIds> }
          | { kind: 'realms' }
          | { kind: 'books' }
          | { kind: 'zones'; listing: { kind: 'ready'; page: ZoneDirectoryPage } | PageReadFailure };
        common?: {
          page: SubjectPageData;
          overview: SubjectPageData;
          view: View;
          frame?: import('../features/pages/subject-frame-model').SubjectFrameData;
          tabs?: readonly import('../features/pages/views').ViewTab[];
          type?: { label?: string; ratio?: import('@rezics/ui/cover').CoverRatio };
          relations?: Record<string, import('../subject/relations').RelationDefinition>;
        };
      }
    | ZoneReadStatus
    | { kind: 'redirect'; id: string }
  );

export type ZonePageInput = {
  id: string;
  locale: string;
  target: ZonePageRequest['target'];
  selection?: ZonePageRequest['selection'];
  cursor?: ZonePageQuery['cursor'];
  returnRoute?: string;
  directoryCursor?: string;
  directoryPrimaryLanguage?: ZoneLanguage;
  credentialMode?: ReadCredentialMode;
};

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTarget(value: unknown): value is ZonePageRequest['target'] {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === 'route' && typeof value.route === 'string')
    return zoneConfiguredRoute(value.route) === value.route;
  if (
    (keys.length === 1 || keys.length === 2) &&
    keys.includes('subject') &&
    (keys.length === 1 || keys.includes('view')) &&
    typeof value.subject === 'string' &&
    idPattern.test(value.subject) &&
    (keys.length === 1 || isView(value.view))
  )
    return true;
  return false;
}

export function validateZonePageInput(input: unknown): ZonePageInput {
  const selection = isRecord(input) && input.selection !== undefined ? readBookSelection(input.selection) : undefined;
  const allowedKeys = new Set([
    'id',
    'locale',
    'target',
    'cursor',
    'selection',
    'returnRoute',
    'directoryCursor',
    'directoryPrimaryLanguage',
    'credentialMode',
  ]);
  if (
    !isRecord(input) ||
    Object.keys(input).some((key) => !allowedKeys.has(key)) ||
    typeof input.id !== 'string' ||
    !idPattern.test(input.id) ||
    typeof input.locale !== 'string' ||
    !locales.includes(input.locale as (typeof locales)[number]) ||
    !validTarget(input.target) ||
    (input.returnRoute !== undefined &&
      (!('subject' in input.target) ||
        typeof input.returnRoute !== 'string' ||
        zoneConfiguredRoute(input.returnRoute) !== input.returnRoute)) ||
    (input.selection !== undefined && (!('route' in input.target) || !selection)) ||
    ('cursor' in input && input.cursor !== undefined && !validCursor(input.cursor)) ||
    ('directoryCursor' in input &&
      input.directoryCursor !== undefined &&
      (!('route' in input.target) || input.target.route !== '' || !validDirectoryCursor(input.directoryCursor))) ||
    (input.directoryPrimaryLanguage !== undefined &&
      (!('route' in input.target) ||
        input.target.route !== '' ||
        !validDirectoryLanguage(input.directoryPrimaryLanguage))) ||
    ('credentialMode' in input &&
      input.credentialMode !== undefined &&
      input.credentialMode !== 'anonymous' &&
      input.credentialMode !== 'session')
  )
    throw notFound();
  return {
    id: input.id,
    locale: input.locale,
    target: input.target,
    ...(typeof input.returnRoute === 'string' ? { returnRoute: input.returnRoute } : {}),
    ...(selection ? { selection } : {}),
    ...(typeof input.cursor === 'string' ? { cursor: input.cursor } : {}),
    ...(typeof input.directoryCursor === 'string' ? { directoryCursor: input.directoryCursor } : {}),
    ...(input.directoryPrimaryLanguage !== undefined
      ? { directoryPrimaryLanguage: input.directoryPrimaryLanguage }
      : {}),
    ...(input.credentialMode === 'session' ? { credentialMode: 'session' } : {}),
  };
}

function validCursor(value: unknown): value is string {
  return validZoneCursor(value);
}

function retryAfter(response: Response): string {
  return response.headers.get('retry-after') ?? '1';
}

function problemCode(result: { data: unknown; error?: { value?: unknown } | null }): string | undefined {
  const body = result.error?.value ?? result.data;
  return isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
}

/** Read the typed Zone page operation through the generated Eden client, following at most four continuations. */
export async function readZonePage(
  client: KernelClient,
  id: string,
  request: ZonePageRequest,
  options: {
    cursor?: ZonePageQuery['cursor'];
    followContinuations?: boolean;
    authorization?: string;
    kernelSession?: string;
    session?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<ZonePageOutcome> {
  const zone = (client as unknown as ZoneRouteClient).zones({ id });
  let cursor = options.cursor;
  let kernelSession = options.kernelSession;
  let windowState: ZoneWindow = {};
  const follow = options.followContinuations !== false;
  const subjectTarget = 'subject' in request.target;
  for (let follows = 0; ;) {
    let result: Awaited<ReturnType<typeof zone.$readPage.post>>;
    try {
      const binding = {
        ...(options.authorization === undefined ? {} : { authorization: options.authorization }),
        ...(kernelSession === undefined ? {} : { kernelSession }),
      };
      const headers = zoneKernelHeaders(binding);
      const call: {
        fetch?: { signal: AbortSignal };
        query?: ZonePageQuery;
        headers?: NonNullable<ReturnType<typeof zoneKernelHeaders>>;
      } = {};
      if (options.signal) call.fetch = { signal: options.signal };
      if (cursor !== undefined) call.query = { cursor };
      if (headers !== undefined) call.headers = headers;
      result = await zone.$readPage.post(request, call);
    } catch (error) {
      if (subjectTarget && isPlatformClosedError(error)) return { kind: 'missing' };
      return { kind: 'error', ...windowState };
    }
    kernelSession = nextKernelSession(result.response, kernelSession);
    if (result.status === 404 || result.status === 401) return { kind: 'missing' };
    if (subjectTarget && isPlatformClosedProblem(result.status, result.error?.value ?? result.data))
      return { kind: 'missing' };
    if (result.status === 200 && result.data) {
      const received = receiveZonePage(result.data);
      if (!received || received.zone.id !== id) return { kind: 'error', ...windowState };
      if (
        'route' in request.target
          ? received.template.scope !== 'route' || (received.alias ?? received.template.key) !== request.target.route
          : request.selection || received.alias !== undefined
      )
        return { kind: 'error', ...windowState };
      return {
        kind: 'page',
        ...windowState,
        page: isolatePublicZonePage(received, options.session === true && options.authorization !== undefined),
      };
    }
    if (result.status === 503) return { kind: 'unavailable', retryAfter: retryAfter(result.response), ...windowState };
    if (
      result.status === 409 &&
      problemCode(result) === 'stale_cursor' &&
      cursor !== undefined &&
      !windowState.cursorRestarted
    ) {
      windowState = { cursorRestarted: true };
      cursor = undefined;
      continue;
    }
    if (result.status !== 202 || !result.data || !validCursor((result.data as ZonePageReadProgress).next))
      return { kind: 'error', ...windowState };
    cursor = (result.data as ZonePageReadProgress).next;
    if (!follow || follows === 4)
      return { kind: 'preparing', cursor, retryAfter: retryAfter(result.response), ...windowState };
    follows++;
  }
}

/** The Zone page is authoritative; common subject reads supply the existing frame and view context. */
export async function readZonePageForRoute(
  client: KernelClient,
  input: ZonePageInput,
  options: {
    followContinuations?: boolean;
    authorization?: string;
    kernelSession?: string;
  } = {},
): Promise<ZonePageRouteOutcome> {
  const result = await readZonePage(
    client,
    input.id,
    { target: input.target, languages: [input.locale], ...(input.selection ? { selection: input.selection } : {}) },
    {
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      ...(options.followContinuations === undefined ? {} : { followContinuations: options.followContinuations }),
      ...(options.authorization === undefined ? {} : { authorization: options.authorization }),
      ...(options.kernelSession === undefined ? {} : { kernelSession: options.kernelSession }),
      session: input.credentialMode === 'session',
    },
  );
  if (result.kind !== 'page' || !('subject' in input.target)) return result;

  const view = input.target.view;
  if (view && view !== 'overview') {
    const loaded = await loadViewPages(client, input.target.subject, view);
    if (loaded.kind !== 'page') return loaded;
    return { ...result, common: { page: loaded.page, overview: loaded.overview, view } };
  }

  const loaded = await loadSubjectPage(client, input.target.subject, view as View | undefined);
  if (loaded.kind !== 'page') return loaded;
  return { ...result, common: { page: loaded.page, overview: loaded.page, view: 'overview' as const } };
}

function setReadResponse(outcome: ZonePageRouteOutcome, serverRender: boolean): void {
  if (outcome.kind === 'preparing') {
    setResponseHeader('cache-control', 'no-store');
    setResponseHeader('retry-after', outcome.retryAfter);
    if (serverRender) setResponseStatus(503, 'Service Unavailable');
    return;
  }
  if (outcome.kind === 'unavailable') {
    setResponseHeader('cache-control', 'no-store');
    setResponseHeader('retry-after', outcome.retryAfter);
    setResponseStatus(503, 'Service Unavailable');
    return;
  }
  if (outcome.kind === 'missing' || outcome.kind === 'error') setResponseHeader('cache-control', 'no-store');
}

async function readForRequest(input: ZonePageInput, followContinuations: boolean): Promise<ZonePageRouteOutcome> {
  const { kernelClient } = await import('../kernel/client');
  const request = getRequest();
  const transport = applyZoneTransport(
    await zoneRequestTransport(request, env as Partial<SessionEnv>, input.credentialMode),
  );
  const headers = zoneTransportHeaders(transport);
  const client = kernelClient(input.locale);
  let outcome = await readZonePageForRoute(client, input, {
    followContinuations,
    ...(headers?.authorization === undefined ? {} : { authorization: headers.authorization }),
    ...(transport.kernelSession === undefined ? {} : { kernelSession: transport.kernelSession }),
  });
  if (outcome.kind === 'page' && outcome.common) {
    const { page, overview, view } = outcome.common;
    const { pageRelationProperties, subjectPageType } = await import('../features/pages/subject-page-summary');
    const { subjectFrame } = await import('../features/pages/subject-frame-model');
    const { subjectTabs } = await import('../features/pages/views');
    const { relationLabels, typeFrame } = await import('../subject/definitions');
    const type = subjectPageType(overview);
    const [frame, typeDetails, relations] = await Promise.all([
      view === 'overview' ? Promise.resolve(undefined) : Promise.resolve(subjectFrame(overview, input.locale)),
      type ? typeFrame(type, input.locale) : Promise.resolve({}),
      relationLabels(pageRelationProperties(outcome.page as unknown as SubjectPageData), input.locale),
    ]);
    if (view !== 'overview' && !frame) outcome = { kind: 'missing' };
    else
      outcome = {
        ...outcome,
        common: {
          page,
          overview,
          view,
          ...(frame ? { frame } : {}),
          tabs: subjectTabs(overview),
          type: typeDetails,
          relations,
        },
      };
  }
  if (outcome.kind === 'page' && outcome.page.classifications?.some((term) => term.property === 'schema:genre')) {
    const { relationLabels } = await import('../subject/definitions');
    const definitions = await relationLabels(['schema:genre'], input.locale);
    const genreLabel = definitions['schema:genre']?.forwardLabel;
    if (genreLabel) outcome = { ...outcome, page: { ...outcome.page, genreLabel } };
  }
  if (outcome.kind === 'page') {
    const role = admittedDirectoryZoneRole(env as DirectoryZoneEnvironment, input, outcome.page);
    if (role === 'catalogue')
      outcome = {
        ...outcome,
        directory: {
          kind: role,
          occupations: occupationIds((env as { DISCOVER_OCCUPATIONS?: string }).DISCOVER_OCCUPATIONS),
        },
      };
    if (role === 'realms' || role === 'books') outcome = { ...outcome, directory: { kind: role } };
    if (role === 'zones') {
      const { readZoneDirectoryPage } = await import('./directory/read.server');
      const listing = await capturePageRead(async () => ({
        kind: 'ready' as const,
        page: await readZoneDirectoryPage(input.locale, request.signal, {
          ...(input.directoryCursor ? { cursor: input.directoryCursor } : {}),
          ...(input.directoryPrimaryLanguage ? { primaryLanguage: input.directoryPrimaryLanguage } : {}),
        }),
      }));
      outcome = { ...outcome, directory: { kind: role, listing } };
    }
  }
  if (
    outcome.kind === 'missing' &&
    'subject' in input.target &&
    input.returnRoute !== undefined &&
    !transport.revoked
  ) {
    // A missing member says nothing about the Zone. Recheck the requested route with this same reader.
    const result = await readWithin(
      (signal) =>
        client.zones({ id: input.id }).get({
          ...(headers ? { headers } : {}),
          fetch: { signal, cache: 'no-store', redirect: 'manual' },
        }),
      request.signal,
      3_000,
    ).catch(() => request.signal.throwIfAborted());
    const zone = result && result.status === 200 && result.data ? receiveZonePublic(result.data.zone) : undefined;
    if (zone?.id === input.id && zone.navigation.some((entry) => entry.route === input.returnRoute))
      outcome = { kind: 'missing', listOrigin: { id: input.id, locale: input.locale, route: input.returnRoute } };
  }
  setReadResponse(outcome, followContinuations);
  return outcome;
}

export const readZonePageRequest = createServerFn({ method: 'GET', strict: false })
  .validator(validateZonePageInput)
  .handler(async ({ data }) => {
    const outcome = await readForRequest(data, true);
    if (outcome.kind === 'missing') throw notFound(outcome.listOrigin ? { data: outcome.listOrigin } : {});
    if (outcome.kind === 'redirect')
      throw redirect({ href: `/${data.locale}/subjects/${outcome.id}`, statusCode: 308 });
    if (outcome.kind === 'error') throw new Error('The Zone page could not be read.');
    return outcome;
  });

export const continueZonePageRequest = createServerFn({ method: 'GET', strict: false })
  .validator(validateZonePageInput)
  .handler(async ({ data }) => {
    const outcome = await readForRequest(data, false);
    if (outcome.kind === 'redirect')
      throw redirect({ href: `/${data.locale}/subjects/${outcome.id}`, statusCode: 308 });
    return outcome;
  });
