import { planReads, platformRegistry, zonePageIndex } from '@rezics/composition';
import { createKernelClient } from '@rezics/client';
import recorded from '../../../kernel/recorded/definitions-release.json';
import { conditionMetadata } from '../../../search/condition-editor-model';
import { eventExampleConfiguration } from '../../../kernel/fake/zone-candidates/events/configuration';
import { eventCollectionId, languageIndex, type Example } from '../../../kernel/fake/zone-candidates/events/catalogue';
import { mathematicsExample } from '../../../kernel/fake/zone-candidates/events/mathematics';
import { exampleSource } from '../../../kernel/fake/zone-candidates/events/source';
import { exampleWindow } from '../../../kernel/fake/zone-candidates/events/window';
import type { Release } from '../../../subject/definitions';
import { staticZoneHomeFake } from '../../../kernel/fixtures/static-zones';
import { collections, loadConfiguration, mutate, preview } from '../../../features/zones/editor/api';
import type {
  Loaded,
  Transport,
  Visibility,
  ZoneConfigureInput,
  ZoneConfigurationResponse,
} from '../../../features/zones/editor/model';

/** Contract-shaped fake API for isolated UI outcomes; it does not prove native authorization. */
export function zoneEditorFixture(
  visibility: Visibility = 'private',
  events: boolean | Example = false,
  language = 'en',
) {
  const example = typeof events === 'object' ? events : undefined;
  const includeEvents = !!events;
  const availableCollections = example
    ? [{ id: eventCollectionId, title: mathematicsExample.timelines[1]!.title[languageIndex(language)] }]
    : [{ id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e88', title: 'Reading list' }];
  const id = staticZoneHomeFake.zone.id;
  const authorization = 'Bearer current-zone-reader';
  let resource: ZoneConfigurationResponse = {
    zone: {
      ...structuredClone(staticZoneHomeFake.zone),
      revision: '900719925474099312345',
      visibility,
      ownerId: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e99',
      deletedAt: null,
      restoreUntil: null,
    },
    configuration: {
      labels: structuredClone(staticZoneHomeFake.zone.labels),
      primaryLanguage: staticZoneHomeFake.zone.primaryLanguage,
      pages: [
        {
          id: '9ba29021-f190-4f7f-8e75-1d03ff47234d',
          route: '',
          document: structuredClone(staticZoneHomeFake.document),
        },
      ],
      scope: [],
    },
    mounts: [],
  };
  if (example) {
    const { configuration, mounts } = structuredClone(eventExampleConfiguration(example));
    resource.configuration = configuration;
    resource.mounts = mounts;
    resource.zone.labels = { ...configuration.labels };
    resource.zone.primaryLanguage = configuration.primaryLanguage;
    resource.zone.navigation = configuration.pages.map(({ route }) => ({ route }));
  }
  const release: Release = {
    ...(recorded.release as Release),
    digest: recorded.digest,
    filters: {
      'books/fiction': { filter: { type: { in: ['schema:Book'] } } },
      ...(includeEvents ? { 'event/all': (recorded.release as Release).filters!['event/all']! } : {}),
    },
  };
  const calls: Pick<Request, 'url' | 'headers' | 'method' | 'json'>[] = [];
  const mode = {
    mutationStatus: 0,
    previewStatus: 200,
    readStatus: 200,
    configure: true,
    publish: true,
    actionsAvailable: true,
    actionsStatus: 200,
    optionsAvailable: true,
  };
  const receipts = new Map<string, { signature: string; value: ZoneConfigurationResponse['zone'] }>();
  function moveToTrash() {
    const now = Date.now();
    resource.zone.deletedAt = new Date(now).toISOString();
    resource.zone.restoreUntil = new Date(now + 30 * 86_400_000).toISOString();
  }
  function advance() {
    resource.zone.revision = (BigInt(resource.zone.revision) + 1n).toString();
  }
  function response(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { 'cache-control': 'private, no-store', 'retry-after': '1' } });
  }
  function problem(status: number, code: string) {
    return response({ status, code }, status);
  }
  const client = createKernelClient('https://kernel.fixture.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push(request.clone());
      const url = new URL(request.url);
      if (request.headers.get('authorization') !== authorization) return problem(401, 'unauthorized');
      if (url.pathname === '/v1/zones' && request.method === 'POST') {
        const body = (await request.json()) as ZoneConfigureInput;
        resource.configuration = structuredClone(body.configuration);
        resource.mounts = [...body.mounts];
        resource.zone.labels = { ...body.configuration.labels };
        resource.zone.primaryLanguage = body.configuration.primaryLanguage;
        if (body.configuration.headerMode) resource.zone.headerMode = body.configuration.headerMode;
        else delete resource.zone.headerMode;
        if (body.configuration.sidebar) resource.zone.sidebar = true;
        else delete resource.zone.sidebar;
        resource.zone.revision = '1';
        return response({ zone: resource.zone }, 201);
      }
      if (url.pathname === '/v1/viewerActions' && mode.actionsStatus !== 200)
        return problem(mode.actionsStatus, 'invalid_request');
      if (url.pathname === '/v1/viewerActions')
        return mode.actionsAvailable
          ? response({
              resources: [
                {
                  type: 'semantic.zone',
                  id,
                  viewerActions: [
                    ...(mode.configure ? [{ action: 'zone:configure', operations: ['zone.configure'] }] : []),
                    ...(mode.publish ? [{ action: 'zone:publish', operations: ['zone.publish'] }] : []),
                  ],
                },
              ],
            })
          : problem(503, 'dependency_unavailable');
      if (url.pathname === '/v1/collections')
        return mode.optionsAvailable
          ? response({
              collections: availableCollections,
              next: null,
            })
          : problem(503, 'semantic_not_ready');
      if (url.pathname === `/v1/zones/${id}/configuration` && request.method === 'GET')
        return mode.readStatus === 200
          ? response(resource)
          : problem(mode.readStatus, mode.readStatus === 404 ? 'not_found' : 'forbidden');
      if (url.pathname === `/v1/zones/${id}:readPage`) {
        const body = (await request.json()) as { target: { route: string } };
        if (mode.previewStatus === 202 && url.searchParams.get('cursor') !== 'opaque-continuation')
          return response({ next: 'opaque-continuation' }, 202);
        if (mode.previewStatus !== 200 && mode.previewStatus !== 202)
          return problem(
            mode.previewStatus,
            mode.previewStatus === 503
              ? 'semantic_not_ready'
              : mode.previewStatus === 404
                ? 'not_found'
                : 'platform_closed',
          );
        const pages = resource.configuration.pages;
        const page = pages[zonePageIndex(pages, body.target.route)];
        if (!page) return problem(404, 'not_found');
        const { ownerId: _owner, deletedAt: _deleted, restoreUntil: _restore, ...zone } = resource.zone;
        const reads: Record<string, unknown> = {};
        if (includeEvents) {
          const plan = planReads(platformRegistry, page.document, { subject: null });
          for (const [key, descriptor] of Object.entries(plan.reads)) {
            if (descriptor.kind === 'eventTimeline') {
              if (example) {
                const source = exampleSource(descriptor.source, descriptor.scope);
                if (!source) return problem(404, 'not_found');
                reads[key] = { status: 200, body: exampleWindow(source, {}, language, undefined, descriptor.limit) };
                continue;
              }
              reads[key] = {
                status: 200,
                body: {
                  representation: 'events-v1',
                  state: 'ready',
                  events: [],
                  next: null,
                  as_of: '2026-12-01T00:00:00Z',
                },
              };
            }
          }
        }
        return response({
          zone,
          profile: staticZoneHomeFake.profile,
          template: { scope: 'route', key: page.route },
          ...(page.route === body.target.route ? {} : { alias: body.target.route }),
          document: page.document,
          reads:
            JSON.stringify(page.document) === JSON.stringify(staticZoneHomeFake.document)
              ? staticZoneHomeFake.reads
              : reads,
        });
      }
      if (request.method === 'DELETE' && url.pathname === `/v1/zones/${id}`) {
        if (mode.mutationStatus)
          return problem(
            mode.mutationStatus,
            mode.mutationStatus === 412 ? 'precondition_failed' : 'dependency_unavailable',
          );
        const key = request.headers.get('idempotency-key') ?? '';
        const signature = JSON.stringify([url.pathname, request.headers.get('if-match'), 'delete']);
        const receipt = receipts.get(key);
        if (receipt)
          return receipt.signature === signature
            ? response({ zone: receipt.value })
            : problem(422, 'idempotency_conflict');
        if (request.headers.get('if-match') !== `"${resource.zone.revision}"`)
          return problem(412, 'precondition_failed');
        moveToTrash();
        advance();
        receipts.set(key, { signature, value: structuredClone(resource.zone) });
        return response({ zone: resource.zone });
      }
      if (
        request.method === 'POST' &&
        (url.pathname === `/v1/zones/${id}:restore` || url.pathname === `/v1/zones/${id}/$restore`)
      ) {
        if (mode.mutationStatus)
          return problem(
            mode.mutationStatus,
            mode.mutationStatus === 412 ? 'precondition_failed' : 'dependency_unavailable',
          );
        const key = request.headers.get('idempotency-key') ?? '';
        const signature = JSON.stringify([url.pathname, request.headers.get('if-match'), 'restore']);
        const receipt = receipts.get(key);
        if (receipt)
          return receipt.signature === signature
            ? response({ zone: receipt.value })
            : problem(422, 'idempotency_conflict');
        if (request.headers.get('if-match') !== `"${resource.zone.revision}"`)
          return problem(412, 'precondition_failed');
        resource.zone.deletedAt = null;
        resource.zone.restoreUntil = null;
        advance();
        receipts.set(key, { signature, value: structuredClone(resource.zone) });
        return response({ zone: resource.zone });
      }
      if (request.method === 'PUT' || url.pathname === `/v1/zones/${id}:publish`) {
        if (mode.mutationStatus)
          return problem(
            mode.mutationStatus,
            mode.mutationStatus === 412 ? 'precondition_failed' : 'dependency_unavailable',
          );
        if (request.method === 'PUT' && !mode.configure) return problem(403, 'forbidden');
        const key = request.headers.get('idempotency-key') ?? '';
        const body = (await request.json()) as ZoneConfigureInput & { visibility: Visibility };
        const signature = JSON.stringify([url.pathname, request.headers.get('if-match'), body]);
        const receipt = receipts.get(key);
        if (receipt)
          return receipt.signature === signature
            ? response({ zone: receipt.value })
            : problem(422, 'idempotency_conflict');
        if (request.headers.get('if-match') !== `"${resource.zone.revision}"`)
          return problem(412, 'precondition_failed');
        if (request.method === 'PUT') {
          resource.configuration = body.configuration;
          resource.mounts = body.mounts;
          resource.zone.labels = body.configuration.labels;
          resource.zone.primaryLanguage = body.configuration.primaryLanguage;
          if (body.configuration.headerMode) resource.zone.headerMode = body.configuration.headerMode;
          else delete resource.zone.headerMode;
          if (body.configuration.sidebar) resource.zone.sidebar = true;
          else delete resource.zone.sidebar;

          resource.zone.navigation = body.configuration.pages.map((page: { route: string }) => ({ route: page.route }));
        } else resource.zone.visibility = body.visibility;
        advance();
        receipts.set(key, { signature, value: structuredClone(resource.zone) });
        return response({ zone: resource.zone });
      }
      return problem(404, 'not_found');
    }) as typeof fetch,
  });
  const readRelease = async () => {
    if (!mode.optionsAvailable) throw new Error('Definitions unavailable');
    return release;
  };
  const transport: Transport = {
    load: (advanced) => loadConfiguration(client, id, authorization, readRelease, advanced),
    mutate: (input) => mutate(client, authorization, input),
    lifecycle: async (input) => {
      if (mode.mutationStatus)
        return {
          kind: 'failure',
          status: mode.mutationStatus,
          code: mode.mutationStatus === 412 ? 'precondition_failed' : 'dependency_unavailable',
        };
      const signature = JSON.stringify([input.operation, input.revision, input.id]);
      const receipt = receipts.get(input.key);
      if (receipt)
        return receipt.signature === signature
          ? {
              kind: 'ready',
              value: {
                revision: receipt.value.revision,
                deletedAt: receipt.value.deletedAt,
                restoreUntil: receipt.value.restoreUntil,
              },
            }
          : { kind: 'failure', status: 422, code: 'idempotency_conflict' };
      if (input.revision !== resource.zone.revision)
        return { kind: 'failure', status: 412, code: 'precondition_failed' };
      if (input.operation === 'delete') {
        moveToTrash();
      } else {
        resource.zone.deletedAt = null;
        resource.zone.restoreUntil = null;
      }
      advance();
      receipts.set(input.key, { signature, value: structuredClone(resource.zone) });
      return {
        kind: 'ready',
        value: {
          revision: resource.zone.revision,
          deletedAt: resource.zone.deletedAt,
          restoreUntil: resource.zone.restoreUntil,
        },
      };
    },
    preview: (route, previous) =>
      preview(client, authorization, id, route, language, previous?.kind === 'preparing' ? previous.cursor : undefined),
    collections: (cursor) => collections(client, authorization, cursor),
  };
  const initial: Loaded = {
    resource: { kind: 'ready', value: structuredClone(resource) },
    permissions: { configure: true, publish: true, available: true },
    options: {
      scopes: { kind: 'ready', value: { metadata: conditionMetadata(release), ids: Object.keys(release.filters!) } },
      collections: {
        kind: 'ready',
        value: { items: availableCollections, next: null },
      },
    },
  };
  return {
    id,
    client,
    authorization,
    calls,
    mode,
    transport,
    initial,
    current: () => structuredClone(resource),
    externalChange: () => {
      advance();
      resource.configuration.labels.en = 'Changed elsewhere';
    },
  };
}
