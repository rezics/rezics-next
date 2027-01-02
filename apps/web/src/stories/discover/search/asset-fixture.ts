import { compareDecimals, parseDiscoveryFilter, type DiscoveryFilterDocument } from '@rezics/filter';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { fixtureAsOf, fixtureWindow } from '../../../kernel/fake/collection-search-window';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { chosenLabels, isRecord } from '../../../kernel/fake/languages';
import {
  gameDefinitions,
  gameId,
  gameSubjectMap,
  gameSummary,
  gameSubjectRead,
  gameStatement,
  inspectionAssets,
} from '../../../kernel/fixtures/game-showcase';
import type { DiscoveryHit, DiscoveryPage, DiscoveryRequest } from '../../../search/discovery';
import type { FacetPage, FacetRequest } from '../../../search/refinement/request';
import type { Fact } from '../../../search/results';
import { prepareDirectories } from '../browse-directories';

type Asset = NonNullable<ReturnType<typeof gameSubjectMap.get>>;

function values(asset: Asset, property: string) {
  if (property === 'type') return [asset.type];
  return (asset.statements[property] ?? []).flatMap(({ value }) =>
    value.type === 'value' && typeof value.content === 'string' ? [value.content] : [],
  );
}

// Browse sends a conjunction of Type alternatives, code selections and inclusive ranges on one record.
function matches(asset: Asset, filter: DiscoveryFilterDocument): boolean {
  if ('and' in filter) return filter.and.every((child) => matches(asset, child));
  if ('type' in filter) return filter.type.in.includes(asset.type);
  if ('kind' in filter) return filter.kind.in.includes(asset.type);
  if (!('statement' in filter)) return false;
  const { statement } = filter;
  if ('in' in statement) return values(asset, statement.property).some((value) => statement.in.includes(value));
  const { unit, gte, lte } = statement.range;
  return (asset.statements[statement.property] ?? []).some(({ value }) => {
    const point = value.type === 'value' && value.content;
    if (!isRecord(point) || point.unit !== unit || typeof point.amount !== 'string') return false;
    const lower = gte === undefined ? 0 : compareDecimals(point.amount, String(gte));
    const upper = lte === undefined ? 0 : compareDecimals(point.amount, String(lte));
    return lower !== undefined && lower >= 0 && upper !== undefined && upper <= 0;
  });
}

function hit(asset: Asset, locale: string): DiscoveryHit {
  const { id, type, labels, descriptions } = asset;
  const listPresentation = gameDefinitions.types[type]!.listPresentation!;
  const facts: Record<string, Fact[]> = {};
  for (const property of listPresentation.keyFacts) {
    facts[property] = values(asset, property).map((value): Fact => {
      const target = gameSubjectMap.get(value);
      return target ? { kind: 'item', id: value, labels: target.labels } : { kind: 'code', value };
    });
  }
  return {
    key: { owner: 'semantic', kind: type, route: 0, id },
    summary: { kind: 'subject', value: gameSummary(id, locale) },
    matchEvidence: { state: 'unavailable' },
    labels,
    descriptions,
    listPresentation,
    facts,
  };
}

function facets(rows: Asset[], body: FacetRequest): FacetPage {
  return {
    as_of: fixtureAsOf,
    facets: body.facets.map(({ property, size = 10 }) => {
      const options = new Set(rows.flatMap((asset) => values(asset, property)));
      return {
        property,
        values: [...options]
          .sort()
          .slice(0, size)
          .map((value) => {
            const labels =
              property === 'type' ? gameDefinitions.types[value]?.labels : gameSubjectMap.get(value)?.labels;
            return { value, labels: labels ? chosenLabels(labels, body.languages ?? []) : {} };
          }),
        next: null,
      };
    }),
  };
}

let submitted: DiscoveryRequest | undefined;
export const assetSearchRequest = () => submitted;

export const inspectionReads: string[] = [];
export function prepareAssetSearch({
  includeBeacon = false,
  indexNotReady = false,
  firstFacetStatus = 200,
  inspect = false,
  interrupted = false,
  partialSheet = false,
  revisedModels = false,
  splitModels = false,
} = {}) {
  const ids = [400, 401, 414, 411, 424, 425];
  if (includeBeacon) ids.push(435, 437);
  const assets = inspect
    ? inspectionAssets
    : ids.map((id) => gameSubjectMap.get(gameId(id))!).sort((a, b) => a.labels.en!.localeCompare(b.labels.en!));
  const types = [...new Set(assets.map(({ type }) => type))].sort();
  const releaseServer = prepareStoryServerRequests();
  const releaseGame = prepareGameShowcase('rich');
  const releaseDirectories = prepareDirectories();
  const previous = globalThis.fetch;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const { origin, pathname } = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (origin === storyKernelOrigin && inspect && pathname.startsWith('/v1/subjects/')) {
      const id = pathname.slice('/v1/subjects/'.length);
      if (assets.some((asset) => asset.id === id)) {
        const request = new Request(input instanceof Request ? input.clone() : input, init);
        inspectionReads.push(
          request.method === 'GET' &&
            !request.headers.has('authorization') &&
            request.credentials === 'omit' &&
            request.redirect === 'manual' &&
            !new URL(request.url).searchParams.has('context')
            ? id
            : 'unexpected request',
        );
        if (splitModels && id === gameId(461) && inspectionReads.filter((item) => item === id).length > 1) {
          const read = gameSubjectRead(id);
          return Response.json({ ...read, subject: { ...read.subject, revision: read.subject.revision + 1 } });
        }
        if (revisedModels) {
          const firstRead = inspectionReads.filter((item) => item === id).length === 1;
          if (id === gameId(462) && firstRead) return Response.json({}, { status: 503 });
          const read = gameSubjectRead(id);
          const property = 'rezics:triangleCount';
          const point = { amount: '+46080', unit: '1' };
          read.subject.revision = id === gameId(462) ? 4 : firstRead ? 2 : 3;
          read.subject.statements = {
            ...read.subject.statements,
            [property]:
              id === gameId(462)
                ? [gameStatement(property, { amount: '+0', unit: '1' })]
                : firstRead
                  ? [gameStatement(property, point), gameStatement(property, point)]
                  : [gameStatement(property, { ...point, lowerBound: point.amount, upperBound: point.amount })],
          };
          return Response.json(read);
        }
        if (partialSheet) {
          const read = gameSubjectRead(id);
          read.subject.statements = {
            ...read.subject.statements,
            'rezics:pixelWidth': [
              gameStatement('rezics:pixelWidth', {
                amount: '+128',
                lowerBound: '+127',
                upperBound: '+129',
                unit: 'https://rezics.com/vocab/pixel',
              }),
            ],
            'rezics:spriteRows': [
              gameStatement('rezics:spriteRows', { amount: '+2', unit: 'https://rezics.com/vocab/pixel' }),
            ],
          };
          return Response.json(read);
        }
        if (interrupted) {
          if (inspectionReads.length === 1) return Response.json({}, { status: 503 });
          const read = gameSubjectRead(id);
          read.subject.statements = {
            ...read.subject.statements,
            'rezics:versionLabel': [gameStatement('rezics:versionLabel', '1.3')],
          };
          return Response.json(read);
        }
      }
    }
    if (origin !== storyKernelOrigin || !['/v1/subjects:search', '/v1/subjects:facets'].includes(pathname))
      return previous(input, init);
    const request = new Request(input instanceof Request ? input.clone() : input, init);
    // Public result facts are identical under either Search admission. Only inspection is anonymous.
    if (request.method !== 'POST') return previous(input, init);
    const body = (await request.json()) as DiscoveryRequest | FacetRequest;
    if (!body.filter || (!('facets' in body) && (body.representation !== 'discovery-v1' || body.prepareShare)))
      return previous(input, init);
    const filter = parseDiscoveryFilter(body.filter);
    const clauses = 'and' in filter ? filter.and : [filter];
    const assetScope = clauses.some((leaf) => 'type' in leaf && leaf.type.in.some((type) => types.includes(type)));
    const kindOnly =
      clauses.length === 1 &&
      clauses.some((leaf) => 'statement' in leaf && leaf.statement.property === 'rezics:assetKind');
    if (!assetScope && !kindOnly) return previous(input, init);
    const text = body.text ?? '';
    if (typeof text !== 'string' && !('value' in text)) return previous(input, init);
    const term = (typeof text === 'string' ? text : text.value).trim().toLowerCase();
    const rows = assets.filter(
      (item) =>
        matches(item, filter) &&
        [item.labels.en, item.descriptions.en].some((value) => value?.toLowerCase().includes(term)),
    );
    if ('facets' in body) {
      const status = firstFacetStatus;
      firstFacetStatus = 200;
      if (status !== 200)
        return Response.json({ code: status === 202 ? 'preparing' : 'service_unavailable' }, { status });
      return Response.json(facets(rows, body));
    }
    // Header previews request one or three results. Keep the actual submitted search for the story.
    if (body.limit === 10) {
      submitted = body;
      if (indexNotReady) {
        indexNotReady = false;
        return Response.json({ code: 'index_not_ready' }, { status: 503, headers: { 'Retry-After': '1' } });
      }
    }
    const page = fixtureWindow(
      { key: 'quay-assets', size: rows.length },
      body.cursor ?? null,
      splitModels ? 1 : (body.limit ?? 10),
      (index) => hit(rows[index]!, body.languages[0] ?? 'en'),
    );
    if (!page) return Response.json({ code: 'search_restart_required' }, { status: 409 });
    return Response.json({
      as_of: fixtureAsOf,
      applicability: { type: 'all', statement: 'all' },
      hits: page.rows,
      kinds: {
        values: types.map((id) => ({ id, labels: gameDefinitions.types[id]!.labels, icon: 'catalogue' })),
        next: null,
      },
      next: page.next,
    } satisfies DiscoveryPage);
  }) as typeof fetch;
  globalThis.fetch = fetcher;
  return () => {
    if (globalThis.fetch === fetcher) globalThis.fetch = previous;
    inspectionReads.length = 0;
    submitted = undefined;
    releaseDirectories();
    releaseGame();
    releaseServer();
  };
}
