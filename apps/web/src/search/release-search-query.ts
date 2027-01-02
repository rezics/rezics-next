import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { admittedReleaseSearchControls, admittedReleaseSearchTypes } from '@rezics/filter';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { refreshRelease } from '../subject/definitions';
import { localizedLabel } from './results';
import { catalogueBase, discoveryFailure, parseCatalogueCard, type DiscoveryState } from './discovery';
import {
  parseReleaseSearch,
  releaseSearchRequest,
  type ParsedReleaseSearch,
  type ReleaseSearchRequest,
  type ReleaseChildrenRequest,
  type ReleaseSearchSelections,
  type ReleaseSearchType,
} from './release-search';
import { evidencePageWithinLimit } from './match-evidence';
import { browserObservation } from '../session';
import { assertReaderCurrent } from '../session/reader';

export type ReleaseSearchResult = {
  parsed?: ParsedReleaseSearch;
  types?: ReleaseSearchType[];
  selections?: ReleaseSearchSelections;
  state: ReleaseSearchState;
};

type FailureState = { status: Exclude<DiscoveryState['status'], 'ready' | 'preparing'> };
type SearchPage = NonNullable<Awaited<ReturnType<typeof postGrouped>>['data']>;
type Groups = Extract<SearchPage, { groups: unknown }>;
type Children = Extract<SearchPage, { children: unknown }>;
const workLink = v.picklist(['missing', 'unknown', 'conflicting', 'unavailable', 'unproven']);
export type ReleaseSearchCard = NonNullable<ReturnType<typeof parseCatalogueCard>> & {
  kind: string;
  base: v.InferOutput<typeof catalogueBase>;
};
export type ReleaseSearchGroup =
  | { kind: 'work'; id: string; work: ReleaseSearchCard; releases: ReleaseSearchCard[]; next: string | null }
  | {
      kind: 'release';
      id: string;
      release: ReleaseSearchCard;
      workLink: Extract<Groups['groups'][number], { kind: 'release' }>['workLink'];
    };
export type ReleaseSearchGroupsPage = Omit<Groups, 'groups'> & { groups: ReleaseSearchGroup[] };
export type ReleaseSearchChildrenPage = Omit<Children, 'children'> & { children: ReleaseSearchCard[] };
export type ReleaseSearchState =
  | FailureState
  | { status: 'ready'; page: ReleaseSearchGroupsPage }
  | { status: 'preparing'; page: ReleaseSearchGroupsPage };
export type ReleaseSearchChildrenState =
  | FailureState
  | { status: 'ready'; page: ReleaseSearchChildrenPage }
  | { status: 'preparing'; page: ReleaseSearchChildrenPage };

const cursorLimit = 4864;

function postGrouped(
  request: ReleaseSearchRequest | ReleaseChildrenRequest,
  locale: string,
  signal: AbortSignal | undefined,
) {
  return kernelClient(locale).subjects.$search.post(request, signal ? { fetch: { signal } } : {});
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cursor(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.length > 0 && value.length <= cursorLimit);
}

function timestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function releaseCard(value: unknown): ReleaseSearchCard | undefined {
  if (!record(value)) return;
  const subject = parseCatalogueCard(value);
  if (!subject?.figure || value.kind !== subject.type) return;
  const parsed = v.safeParse(catalogueBase, value.base);
  if (!parsed.success) return;
  const base = parsed.output;
  if (base.id !== subject.id || base.url.id !== subject.id || base.kind !== subject.type) return;
  return { ...subject, kind: subject.type, base };
}

export function parseReleaseSearchGroupsPage(value: unknown): ReleaseSearchGroupsPage | undefined {
  if (
    !record(value) ||
    (value.status !== 'ready' && value.status !== 'preparing') ||
    !Array.isArray(value.groups) ||
    value.groups.length > 20 ||
    !cursor(value.next) ||
    !timestamp(value.as_of) ||
    (value.status === 'preparing' && (value.groups.length > 0 || value.next === null))
  )
    return;
  const identities = new Set<string>();
  const groups: ReleaseSearchGroup[] = [];
  for (const raw of value.groups) {
    if (!record(raw) || typeof raw.id !== 'string') return;
    if (raw.kind === 'work') {
      const work = releaseCard(raw.work);
      if (
        !work ||
        work.id !== raw.id ||
        !Array.isArray(raw.releases) ||
        raw.releases.length < 1 ||
        raw.releases.length > 3 ||
        !cursor(raw.next)
      )
        return;
      const releases: ReleaseSearchCard[] = [];
      const workIdentity = `work:${work.id}`;
      if (identities.has(workIdentity)) return;
      identities.add(workIdentity);
      for (const card of raw.releases) {
        const release = releaseCard(card);
        if (!release) return;
        releases.push(release);
        const identity = `release:${release.id}`;
        if (identities.has(identity)) return;
        identities.add(identity);
      }
      groups.push({ kind: 'work', id: raw.id, work, releases, next: raw.next });
    } else if (raw.kind === 'release') {
      const release = releaseCard(raw.release);
      const link = v.safeParse(workLink, raw.workLink);
      if (!release || release.id !== raw.id || !link.success || identities.has(`release:${release.id}`)) return;
      identities.add(`release:${release.id}`);
      groups.push({
        kind: 'release',
        id: raw.id,
        release,
        workLink: link.output,
      });
    } else return;
  }
  const cards = groups.flatMap((group) => (group.kind === 'work' ? [group.work, ...group.releases] : [group.release]));
  if (!evidencePageWithinLimit(cards.map((card) => card.matchEvidence))) return;
  return { status: value.status, groups, next: value.next, as_of: value.as_of };
}

export function parseReleaseSearchChildrenPage(value: unknown): ReleaseSearchChildrenPage | undefined {
  if (
    !record(value) ||
    (value.status !== 'ready' && value.status !== 'preparing') ||
    !Array.isArray(value.children) ||
    value.children.length > 20 ||
    !cursor(value.next) ||
    !timestamp(value.as_of) ||
    (value.status === 'preparing' && (value.children.length > 0 || value.next === null))
  )
    return;
  const children: ReleaseSearchCard[] = [];
  const identities = new Set<string>();
  for (const card of value.children) {
    const child = releaseCard(card);
    if (!child || identities.has(child.id)) return;
    children.push(child);
    identities.add(child.id);
  }
  if (!evidencePageWithinLimit(children.map((child) => child.matchEvidence))) return;
  return { status: value.status, children, next: value.next, as_of: value.as_of };
}

async function sendGrouped(
  request: ReleaseSearchRequest,
  locale: string,
  signal: AbortSignal | undefined,
): Promise<ReleaseSearchState> {
  const response = await postGrouped(request, locale, signal);
  if (response.error || response.status !== 200) return failureState(response.status, response.error ?? response.data);
  const page = parseReleaseSearchGroupsPage(response.data);
  return page ? { status: page.status, page } : { status: 'unavailable' };
}

async function sendChildren(
  request: ReleaseChildrenRequest,
  locale: string,
  signal: AbortSignal | undefined,
): Promise<ReleaseSearchChildrenState> {
  const response = await postGrouped(request, locale, signal);
  if (response.error || response.status !== 200) return failureState(response.status, response.error ?? response.data);
  const page = parseReleaseSearchChildrenPage(response.data);
  return page ? { status: page.status, page } : { status: 'unavailable' };
}

function failureState(status: number, error: unknown): FailureState {
  const failure = discoveryFailure(status, error);
  if (failure.status === 'preparing') return { status: 'not-ready' };
  return { status: failure.status };
}

const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readSelections(parsed: ParsedReleaseSearch, locale: string): Promise<ReleaseSearchSelections> {
  const request = getRequest();
  const { readSubjectSuggestions } = await import('./subject-suggestions');
  const { viewerCredential } = await import('../session/request');
  const credential = viewerCredential(request);
  const languages = [...new Set([locale, 'en'])];
  const client = kernelClient(locale);
  const names = ['platform', 'developer', 'publisher'] as const;
  const values = await Promise.all(
    names.map(async (name) => {
      const id = parsed.form[name];
      if (!id) return [name, undefined] as const;
      let label: string | undefined;
      let type: string | undefined;
      if (subjectId.test(id)) {
        try {
          const page = await readSubjectSuggestions(
            client,
            { q: id, limit: 10, languages },
            credential,
            request.signal,
          );
          const subject = page.subjects.find((entry) => entry.id.toLowerCase() === id.toLowerCase());
          if (subject) {
            label = localizedLabel(subject.labels, locale).text || undefined;
            type = subject.type;
          }
        } catch (error) {
          if (request.signal.aborted) throw error;
        }
      }
      return [name, { id, ...(label ? { label } : {}), ...(type ? { type } : {}) }] as const;
    }),
  );
  return Object.fromEntries(values.filter((entry) => entry[1] !== undefined)) as ReleaseSearchSelections;
}

export const readReleaseSearch = createServerFn({ method: 'GET' })
  .validator(v.parser(v.object({ locale: v.string(), rawJson: v.pipe(v.string(), v.maxLength(65536)) })))
  .handler(async ({ data }): Promise<ReleaseSearchResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const release = await refreshRelease();
    const raw = v.parse(v.record(v.string(), v.unknown()), JSON.parse(data.rawJson));
    const parsed = parseReleaseSearch(raw, release, data.locale);
    const types = admittedReleaseSearchTypes(release).map((id) => {
      const controls = admittedReleaseSearchControls(release, id)!;
      return {
        id,
        label: localizedLabel(release.types[id]?.labels ?? {}, data.locale).text || id,
        controls: {
          platform: controls.platform,
          language: controls.language,
          date: controls.date,
          ageRating: controls.ageRating,
          producers: controls.producers,
        },
      };
    });
    const selections = await readSelections(parsed, data.locale);
    if (parsed.invalid.length) return { parsed, types, selections, state: { status: 'invalid' } };
    const request = releaseSearchRequest(parsed.search, release);
    const state = await sendGrouped(request, data.locale, getRequest().signal);
    return { parsed, types, selections, state };
  });

export const readReleaseSearchChildren = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.object({
        locale: v.string(),
        rawJson: v.pipe(v.string(), v.maxLength(65536)),
        work: v.pipe(v.string(), v.regex(subjectId)),
        cursor: v.pipe(v.string(), v.minLength(1), v.maxLength(cursorLimit)),
      }),
    ),
  )
  .handler(async ({ data }): Promise<ReleaseSearchChildrenState> => {
    const release = await refreshRelease();
    const raw = v.parse(v.record(v.string(), v.unknown()), JSON.parse(data.rawJson));
    const parsed = parseReleaseSearch(raw, release, data.locale);
    if (parsed.invalid.length) return { status: 'invalid' };
    const { cursor: _cursor, ...request } = releaseSearchRequest(parsed.search, release);
    return sendChildren({ ...request, work: data.work, childCursor: data.cursor }, data.locale, getRequest().signal);
  });

export function releaseSearchQueryOptions(locale: string, raw: Record<string, unknown>, principal: string) {
  return queryOptions({
    queryKey: ['release-search', locale, principal, raw],
    queryFn: async ({ signal, client }): Promise<ReleaseSearchResult> => {
      const store = browserObservation(client);
      const stop = typeof window === 'undefined' ? undefined : store.subscribe(() => {});
      const observation = store.getSnapshot();
      const current = () => store.getSnapshot() === observation;
      try {
        assertReaderCurrent(current, signal);
        const result = await readReleaseSearch({ data: { locale, rawJson: JSON.stringify(raw) }, signal });
        signal.throwIfAborted();
        // A reader replacement is a settled unavailable read, never a route error or an accepted old DTO.
        return current() ? result : { state: { status: 'unavailable' } };
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
        return { state: { status: 'unavailable' } };
      } finally {
        stop?.();
      }
    },
    staleTime: 0,
    // Keep the just-finished loader read through the observer handoff; the visit removes retired queries.
    gcTime: 60_000,
    retry: false,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: false,
  });
}
