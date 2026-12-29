import {
  preparePublicationWriters,
  publicationSubjectTypes,
  seedPublicationSubjects,
  sitemapBookKeys,
} from './web-publication-subjects';
import { pickText, resolveCatalogueSubjectView, type PresentationProfile } from '@rezics/composition';
import platformProfile from '@rezics/composition/profiles/platform.json' with { type: 'json' };
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { slug } from '@rezics/definitions/slug';
import publicationData from '../../../../specs/fixtures/web-publication.json';
import { readFile } from 'node:fs/promises';
import { startNativeWebStack, type NativeCredentials, type NativeWebServices, type NativeWebStack } from './stack';
import { currentNativeLifecycle, NativeTestLifecycle, nativeProcessIsSame, inspectNativeProcess } from './lifecycle.ts';
import {
  openPublicationVerification,
  provisionCommunityPublication,
  provisionVerifiedPublication,
} from './publication-community-fixture.ts';
import { observePublicationSitemap } from './publication-sitemap-fixture.ts';
import { publicationFixtureSelection, traversalSources } from './publication-fixture-selection.ts';
import type { WebPublicationDriver, PublicationFixture, Persona } from '../../../../specs/web-publication-driver';

const traversalViews = ['editions', 'contents', 'cast', 'crew', 'inverse', 'relations'] as const;
const defaultPublicOrigin = 'https://rezics.example.test';
const fixtureTypeByKey: Record<string, string> = {
  book: 'Book',
  recipe: 'Recipe',
  game: 'VideoGame',
  release: 'released game release profile',
  person: 'Person',
  organization: 'Organization',
  automated: 'released automated agent profile',
};
const subjectPath = (id: string, label: string, locale = 'en') =>
  `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}/${slug(label)}`;
function responseProblem(body: string): { code?: string } | null {
  try {
    return JSON.parse(body) as { code?: string } | null;
  } catch {
    return null;
  }
}

type ProcessInfo = {
  pid: number;
  command: string;
  environment: string[];
  identity: NonNullable<ReturnType<typeof inspectNativeProcess>>;
};

async function processInfo(pid: number): Promise<ProcessInfo | undefined> {
  try {
    const [command, environment] = await Promise.all([
      readFile(`/proc/${pid}/cmdline`, 'utf8'),
      readFile(`/proc/${pid}/environ`, 'utf8'),
    ]);
    const identity = inspectNativeProcess(pid);
    return identity
      ? { pid, command: command.replaceAll('\0', ' '), environment: environment.split('\0'), identity }
      : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ESRCH')
      return undefined;
    throw error;
  }
}

async function childPids(pid: number): Promise<number[]> {
  try {
    const children = await readFile(`/proc/${pid}/task/${pid}/children`, 'utf8');
    return children.trim().split(/\s+/).filter(Boolean).map(Number);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ESRCH')
      return [];
    throw error;
  }
}

async function ownedStackHost(exclude: ReadonlySet<number>): Promise<ProcessInfo> {
  for (const pid of await childPids(process.pid)) {
    if (exclude.has(pid)) continue;
    const info = await processInfo(pid);
    if (info?.command.includes('tests/native/stack.ts') && info.environment.includes('NATIVE_WEB_STACK_HOST=1'))
      return info;
  }
  throw new Error("Could not find this publication driver's native stack host process");
}

async function durableWorker(hostPid: number): Promise<ProcessInfo> {
  for (const pid of await childPids(hostPid)) {
    const info = await processInfo(pid);
    if (
      info?.command.includes('src/worker.ts') &&
      info.environment.some((entry) => /^KERNEL_EXECUTOR_ID=native-web-/.test(entry))
    )
      return info;
  }
  throw new Error("Could not find this publication driver's durable-work worker process");
}

async function waitForProcessState(
  identity: NonNullable<ReturnType<typeof inspectNativeProcess>>,
  stopped: boolean,
): Promise<void> {
  const { pid } = identity;
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (!nativeProcessIsSame(identity)) {
      if (stopped) throw new Error(`Owned process ${pid} exited before interruption took effect`);
      return;
    }
    const status = await readFile(`/proc/${pid}/status`, 'utf8').catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ESRCH')
        return '';
      throw error;
    });
    if (!status) {
      if (stopped) throw new Error(`Owned process ${pid} exited before interruption took effect`);
      return;
    }
    const state = /^State:\s+(\S+)/m.exec(status)?.[1];
    if ((state === 'T' || state === 't') === stopped) return;
    await Bun.sleep(10);
  }
  throw new Error(`Owned process ${pid} did not ${stopped ? 'stop' : 'resume'} in time`);
}

function assertReleasedDefinitions(data: typeof import('../../../../specs/fixtures/web-publication.json')): void {
  const types = bundledRelease.types as Record<string, unknown>;
  const properties = bundledRelease.properties as Record<string, unknown>;
  for (const [key, type] of Object.entries(publicationSubjectTypes)) {
    if (!Object.hasOwn(data.subjects, key) || !types[type])
      throw new Error(`Missing released definition for fixture subject ${key}: ${type}`);
  }
  for (const [key, subject] of Object.entries(data.subjects)) {
    const type = publicationSubjectTypes[key];
    if (!type || fixtureTypeByKey[key] !== subject.type)
      throw new Error(`Missing released definition for fixture subject ${key}: ${subject.type}`);
    const definition = bundledRelease.types[type];
    if (definition?.schemaOrgType !== `https://schema.org/${subject.schemaOrgType}`)
      throw new Error(`Missing released Schema.org definition for fixture subject ${key}: ${subject.schemaOrgType}`);
  }
  const views = new Set(data.traversal.views);
  if (data.traversal.views.length !== traversalViews.length || traversalViews.some((view) => !views.has(view)))
    throw new Error(`Unexpected publication traversal views: ${data.traversal.views.join(', ')}`);
  for (const property of [
    data.definitions.wordCount,
    'wdt:P7937',
    'schema:author',
    'schema:keywords',
    'schema:suitableForDiet',
    'schema:cookTime',
    'schema:recipeIngredient',
    'schema:recipeInstructions',
  ]) {
    if (!properties[property]) throw new Error(`Missing released definition for fixture fact ${property}`);
  }
}

export async function createWebPublicationDriver(startupTimeoutMs = 180_000): Promise<WebPublicationDriver> {
  const factoryStarted = performance.now();
  const selection = publicationFixtureSelection();
  const sitemapExportToken = !selection || selection.sitemap ? crypto.randomUUID() : undefined;
  assertReleasedDefinitions(publicationData);
  const existingChildren = new Set(await childPids(process.pid));
  const lifecycle = new NativeTestLifecycle('native web publication driver', currentNativeLifecycle());
  let onServicesReady!: (services: NativeWebServices) => void;
  const servicesReady = new Promise<NativeWebServices>((resolve) => {
    onServicesReady = resolve;
  });
  const websiteReady = lifecycle.run(
    'start native web publication driver',
    startupTimeoutMs,
    () =>
      startNativeWebStack({
        onServicesReady,
        ...(sitemapExportToken ? { sitemapExportToken } : {}),
        ...(selection?.sitemap ? { bundledClient: true } : {}),
      }),
    false,
  );
  const services = await Promise.race([servicesReady, websiteReady]);
  let host: ProcessInfo;
  try {
    host = await ownedStackHost(existingChildren);
  } catch (error) {
    await lifecycle.close();
    throw error;
  }
  let publicOrigin = defaultPublicOrigin;
  let closed: Promise<void> | undefined;
  const interruptionRestores = new Set<() => Promise<void>>();
  const directCredentials = new Map<Persona, NativeCredentials>();
  const setupActors = new Map<string, ReturnType<typeof services.authPersona>>();
  const setupActor = (persona: string) => {
    let actor = setupActors.get(persona);
    if (!actor) {
      actor = services.authPersona(persona);
      setupActors.set(persona, actor);
    }
    return actor;
  };
  let ownerReadInterrupted = false;
  let competingDate: (() => Promise<void>) | undefined;
  let withdrawBook: (() => Promise<void>) | undefined;
  let provisioned:
    | {
        data: typeof import('../../../../specs/fixtures/web-publication.json');
        sitemapNativeIds: Record<keyof PublicationFixture['sitemap'], string[]> | undefined;
      }
    | undefined;
  const feedMeasurements = new Map<string, { times: number[]; retries: number }>();
  // Only native setup/control requests retry. Served documents must retain their
  // original HTTP response, including retryable failures and manual redirects.
  const kernel: NativeWebStack['kernel'] = async (path, init, persona) => {
    // Fixture authors write to Kernel with their issued bearer. Website sessions belong to served reads.
    const headers = new Headers(init?.headers);
    if (persona && persona !== 'anonymous') headers.set('authorization', (await setupActor(persona)).authorization);
    for (let attempt = 0; ; attempt++) {
      const started = performance.now();
      const response = await services.kernel(path, { ...init, headers });
      const measurements = feedMeasurements.get(new URL(path, services.kernelOrigin).pathname);
      measurements?.times.push(performance.now() - started);
      if (response.ok) return response;
      const problem = (await response
        .clone()
        .json()
        .catch(() => null)) as { retryable?: unknown; request_id?: unknown } | null;
      if (problem?.retryable !== true || attempt === 3) return response;
      if (measurements) measurements.retries++;
      console.info(
        `web-publication-driver-retry: route=${path} status=${response.status} request_id=${String(problem.request_id)} retry=${attempt + 1}`,
      );
      await response.body?.cancel();
      await Bun.sleep(1000 * 2 ** attempt);
    }
  };
  const request: WebPublicationDriver['request'] = async (url, persona, headers) => {
    const stack = await websiteReady;
    const before = stack.kernelRequests().length;
    let response: Response;
    if (ownerReadInterrupted) {
      const requested = new URL(url, publicOrigin);
      const target = new URL(stack.web);
      target.pathname = requested.pathname;
      target.search = requested.search;
      const supplied = new Headers(headers);
      if (persona && persona !== 'anonymous') {
        let credentials = directCredentials.get(persona);
        if (!credentials) {
          credentials = await stack.credentials(persona);
          directCredentials.set(persona, credentials);
        }
        supplied.set('authorization', credentials.authorization);
        if (credentials.cookie)
          supplied.set('cookie', [supplied.get('cookie'), credentials.cookie].filter(Boolean).join('; '));
      }
      // The stack host is intentionally paused during owner-read. Send this real
      // HTTP request to the same production Worker without asking that paused host
      // to acknowledge its diagnostic observation before returning the Response.
      response = await fetch(target, { headers: supplied, redirect: 'manual' });
    } else {
      response = await stack.request(url, persona, headers);
    }
    const address = new URL(url, publicOrigin);
    const kernelRequests = stack.kernelRequests().length - before;
    console.info(`web-publication-driver-document: path=${address.pathname} kernel-requests=${kernelRequests}`);
    if (response.status === 404 && kernelRequests === 0 && address.search && address.pathname.endsWith('/credits')) {
      const parameters = Array.from(address.searchParams, ([name, value]) => ({
        name: /^(?:amp;)?(?:node|cursor|realm|streamProperty|streamDirection|via)$/.test(name) ? name : 'other',
        length: value.length,
      }));
      console.info(`web-publication-driver-continuation: stage=before-kernel parameters=${JSON.stringify(parameters)}`);
    }
    return response;
  };
  const provision = async (data: typeof import('../../../../specs/fixtures/web-publication.json')) => {
    const started = performance.now();
    assertReleasedDefinitions(data);
    const setup = new AbortController();
    const signal = AbortSignal.any([lifecycle.signal, setup.signal]);
    void websiteReady.catch((error: unknown) => setup.abort(error));
    const prepare: typeof kernel = (path, init, persona) => {
      signal.throwIfAborted();
      return kernel(path, { ...init, signal }, persona);
    };
    const active = await prepare('/v1/definitions/active');
    if (!active.ok) throw new Error(`Could not read released definition: ${active.status} ${await active.text()}`);
    const activeBody = (await active.json()) as { digest: string };
    if (activeBody.digest !== bundledDigest)
      throw new Error(
        `Native stack released definition mismatch: expected ${bundledDigest}, received ${activeBody.digest}`,
      );

    const origin = publicOrigin;
    const writers = selection?.verifiedAgent
      ? undefined
      : await preparePublicationWriters(prepare, setupActor, selection);
    if (writers) {
      console.info(
        `web-publication-driver-provision: native writers ready at ${Math.round(performance.now() - factoryStarted)}ms`,
      );
    }
    const provisionVerified = () =>
      provisionVerifiedPublication(prepare, setupActor, origin, data.routing.verifiedHandle, subjectPath);
    const alice = !selection || selection.sitemap ? await setupActor('alice') : undefined;
    // Drain any active writes before returning a setup failure.
    const inventories = [
      writers && seedPublicationSubjects(prepare, writers, data, selection),
      alice && writers
        ? provisionCommunityPublication({
            kernel: (path, init, persona = writers.baseWriter) => prepare(path, init, persona),
            publicOrigin: origin,
            locales: data.locales,
            eligiblePerKind: data.discovery.eligiblePerKind,
            aliceId: alice.accountId,
            sentinel: data.withheld[2]!,
            ...(!selection ? { provisionVerified } : {}),
          })
        : undefined,
      selection?.verifiedAgent ? provisionVerified() : undefined,
      selection?.verifiedReader
        ? openPublicationVerification(prepare).then(() => setupActor('verified-agent'))
        : undefined,
    ] as const;
    const [seeded, community, verified] = await Promise.all(inventories).catch(async (error: unknown) => {
      setup.abort(error);
      await Promise.allSettled(inventories);
      throw error;
    });
    const created = seeded?.created;
    console.info(
      `web-publication-driver-provision: fixture writes complete at ${Math.round(performance.now() - factoryStarted)}ms fixture-subjects=${created?.size ?? 0}`,
    );
    competingDate = seeded?.proposeCompetingDate;
    withdrawBook = seeded?.withdrawSitemapBook;

    const urlFor = (key: string, locale = 'en') => {
      const subject = created?.get(key);
      if (!subject) throw new Error(`Fixture subject ${key} was not created`);
      return new URL(subjectPath(subject.id, pickText(subject.labels, locale).text, locale), origin).href;
    };
    const subjects = Object.fromEntries(
      [...(created?.keys() ?? [])].map((key) => [key, urlFor(key)]),
    ) as PublicationFixture['subjects'];
    const views = Object.fromEntries(
      (seeded?.views ?? []).map((name) => {
        const view = name === 'inverse' ? 'works' : name === 'cast' ? 'characters' : name === 'crew' ? 'credits' : name;
        return [name, `${urlFor(traversalSources[name])}/${view}`];
      }),
    ) as PublicationFixture['views'];
    const sitemapSubjects = [...Object.keys(publicationSubjectTypes), ...sitemapBookKeys];
    const subjectIds = community
      ? [...sitemapSubjects.map((key) => created!.get(key)!.id), ...community.topics.map(({ id }) => id)]
      : [];
    const facts =
      community &&
      (await observePublicationSitemap(
        services.databaseUrl,
        origin,
        data.locales,
        subjectIds,
        community.nativeIds.thread,
      ));
    const agents = facts?.agents;
    if (agents && (agents.handles.length < data.discovery.eligibleAgents || agents.inventory.excluded.length === 0))
      throw new Error('Publication fixture is missing eligible or excluded Agent handles');
    const sitemapNativeIds = community &&
      facts && {
        agent: facts.agents.handles,
        subject: subjectIds,
        ...community.nativeIds,
      };
    // Use the installed profile and released page definitions to derive the authored
    // Subject's views independently of the feed and its sitemap projection.
    const subjectEntries = ({ id, type, labels }: { id: string; type: string; labels: Record<string, string> }) => {
      const page = resolveCatalogueSubjectView(
        platformProfile as PresentationProfile,
        bundledRelease,
        type,
        'overview',
      );
      if (!page) throw new Error(`Publication fixture Subject ${id} has no overview`);
      const lastmod = facts?.subjectTimes.get(id) ?? null;
      return data.locales.flatMap((locale) => {
        const path = subjectPath(id, pickText(labels, locale).text, locale);
        return page.views.map((view) => ({
          url: new URL(view === 'overview' ? path : `${path}/${view}`, origin).href,
          lastmod,
        }));
      });
    };
    const fixture: PublicationFixture = {
      releaseDigest: activeBody.digest,
      publicOrigin: origin,
      subjects,
      views,
      get details() {
        return `${urlFor('book')}/details`;
      },
      get qualifiedCredit() {
        return urlFor('game');
      },
      get staleBookZhHans() {
        return urlFor('book', 'zh-Hans').replace(/\/[^/]+$/, '/former-lantern-title');
      },
      get canonicalBookZhHans() {
        return urlFor('book', 'zh-Hans');
      },
      get verifiedSubject() {
        const url = verified?.subjectUrl ?? community?.verified?.subjectUrl;
        if (!url) throw new Error('Publication fixture is missing the verified Subject');
        return url;
      },
      get verifiedProfile() {
        const url = verified?.profileUrl ?? community?.verified?.profileUrl;
        if (!url) throw new Error('Publication fixture is missing the verified profile');
        return url;
      },
      get publicPage() {
        return urlFor('book');
      },
      personalRead: new URL('/v1/subjects/00000000-0000-4000-8000-000000000000', services.kernelOrigin).href,
      get bannedRead() {
        if (!community) throw new Error('Publication fixture is missing the protected Realm');
        return community.bannedRead;
      },
      get privateCollection() {
        if (!community) throw new Error('Publication fixture is missing the private collection');
        return community.privateCollection;
      },
      unknownCollection: new URL('/en/collections/00000000-0000-4000-8000-000000000001', origin).href,
      emptyPublicList: new URL('/en/subjects', origin).href,
      get preparingView() {
        return `${urlFor('person')}/works`;
      },
      get unavailableView() {
        return `${urlFor('person')}/works`;
      },
      searchZhHans: new URL('/zh-Hans/search?q=%E7%81%AF%E7%AC%BC%E6%A1%A3%E6%A1%88', origin).href,
      get sitemapBook() {
        const book = created?.get('book');
        if (!book) throw new Error('Publication fixture is missing the sitemap Book');
        return {
          overviews: Object.fromEntries(data.locales.map((locale) => [locale, urlFor('book', locale)])),
          urls: subjectEntries(book).map(({ url }) => url),
        };
      },
      get sitemap() {
        if (!community || !facts) throw new Error('Publication fixture is missing the sitemap inventory');
        return {
          ...community.sitemap,
          agent: facts.agents.inventory,
          thread: {
            excluded: community.sitemap.thread.excluded,
            eligible: community.sitemap.thread.eligible.map(({ url, id }) => {
              const lastmod = facts.threadTimes.get(id);
              if (!lastmod) throw new Error(`Native sitemap fixture thread ${id} has no publication time`);
              return { url, lastmod };
            }),
          },
          subject: {
            eligible: [
              ...sitemapSubjects.flatMap((key) => subjectEntries(created!.get(key)!)),
              ...community.topics.flatMap(({ id, label }) =>
                subjectEntries({ id, type: 'skos:Concept', labels: { en: label } }),
              ),
            ],
            excluded: ['excluded-withheld', 'excluded-private', 'excluded-taken-down'].flatMap((key) =>
              data.locales.map((locale) => urlFor(key, locale)),
            ),
          },
        };
      },
    };
    provisioned = { data: structuredClone(data), sitemapNativeIds };
    if (selection?.sitemap) return fixture;
    const stack = await websiteReady;
    console.info(
      `web-publication-driver-growth: setup=${Math.round(performance.now() - factoryStarted)}ms provision=${Math.round(performance.now() - started)}ms peak-memory=${stack.peakMemoryBytes()}bytes fixture-subjects=${created?.size ?? 0}`,
    );
    return fixture;
  };

  const publishSitemap = async (deadline: number) => {
    if (!sitemapExportToken) return;
    const stack = await websiteReady;
    const response = await fetch(new URL('/_native/sitemap-export', stack.web), {
      method: 'POST',
      headers: { 'x-native-sitemap-export-key': sitemapExportToken },
      redirect: 'manual',
      signal: AbortSignal.any([lifecycle.signal, AbortSignal.timeout(Math.max(1, deadline - performance.now()))]),
    });
    if (response.status !== 204)
      throw new Error(`Native sitemap export returned ${response.status}: ${await response.text()}`);
    console.info(`web-publication-driver-sitemap: published at ${Math.round(performance.now() - factoryStarted)}ms`);
  };

  const settle = async () => {
    if (!provisioned) throw new Error('settle requires a provisioned publication fixture');
    const { data, sitemapNativeIds } = provisioned;
    if (!sitemapNativeIds) return;
    const deadline = performance.now() + 180_000;
    if (selection?.sitemap) {
      // The installed exporter exhausts every native feed. The scenario checks its exact output.
      await publishSitemap(deadline);
      return;
    }
    const routes = [
      ['agent', '/v1/agent-pages'],
      ['collection', '/v1/sitemap/collections'],
      ['realm', '/v1/sitemap/realms'],
      ['thread', '/v1/sitemap/threads'],
      ['subject', '/v1/subject-pages'],
    ] as const;
    const pending = new Map<string, Set<string>>(
      routes.map(([kind, route]) => [route, new Set(sitemapNativeIds[kind])]),
    );
    const expected = new Map([...pending].map(([route, ids]) => [route, new Set(ids)]));
    let missingTitles = [...data.search.matchingBooks];
    let searchPending = !selection;
    let round = 0;
    const unmet = () => [
      ...[...pending].map(([route, ids]) => `${route} missing IDs=${JSON.stringify([...ids])}`),
      ...(searchPending ? [`/v1/subjects:search missing titles=${JSON.stringify(missingTitles)}`] : []),
    ];
    while (true) {
      try {
        for (const [kind, route] of routes) {
          if (!pending.has(route)) continue;
          const missing = new Set(expected.get(route)!);
          pending.set(route, missing);
          let cursor: string | null = null;
          let pages = 0;
          let emptyPages = 0;
          const measurements = { times: [] as number[], retries: 0 };
          feedMeasurements.set(route, measurements);
          try {
            do {
              if (performance.now() >= deadline) break;
              const query = new URLSearchParams({ limit: kind === 'agent' ? '1000' : '100' });
              if (cursor !== null) query.set('cursor', cursor);
              const response = await kernel(`${route}?${query}`);
              if (!response.ok) {
                const body = await response.text();
                const problem = responseProblem(body);
                if (kind !== 'agent' && response.status === 503 && problem?.code === 'semantic_not_ready') {
                  console.info(`web-publication-driver-feed: route=${route} unavailable=semantic_not_ready`);
                  break;
                }
                throw new Error(`Native sitemap feed ${route} returned ${response.status}: ${body}`);
              }
              const page = (await response.json()) as {
                items?: { id: string }[];
                agentPages?: { handle: string }[];
                subjectPages?: { id: string }[];
                next: unknown;
              };
              const items = kind === 'agent' ? page.agentPages : kind === 'subject' ? page.subjectPages : page.items;
              if (!Array.isArray(items) || (page.next !== null && typeof page.next !== 'string'))
                throw new Error(`Native sitemap feed ${route} omitted its items or continuation`);
              for (const item of items) {
                const id = 'handle' in item ? item.handle : item.id;
                if (!missing.delete(id) && kind === 'agent')
                  throw new Error(`Native sitemap feed ${route} returned unexpected or repeated handle ${id}`);
              }
              pages++;
              if (items.length === 0) emptyPages++;
              cursor = page.next;
              // Empty candidate pages carry progress too. Exhaust the native cursor
              // even when all fixture IDs appeared before the end of the feed.
            } while (cursor !== null);
          } finally {
            feedMeasurements.delete(route);
            const times = measurements.times.sort((a, b) => a - b);
            const middle = Math.floor(times.length / 2);
            const median =
              times.length === 0 ? 0 : times.length % 2 ? times[middle]! : (times[middle - 1]! + times[middle]!) / 2;
            console.info(
              `web-publication-driver-feed: route=${route} requests=${times.length} pages=${pages} empty-pages=${emptyPages} retries=${measurements.retries} median=${Math.round(median)}ms slowest=${Math.round(times.at(-1) ?? 0)}ms`,
            );
          }
          if (pages > 0 && cursor === null && missing.size === 0) pending.delete(route);
        }
        if (searchPending && performance.now() < deadline) {
          const response = await kernel('/v1/subjects:search', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ text: data.search.query, languages: [data.search.locale], limit: 100 }),
          });
          if (!response.ok) {
            const body = await response.text();
            if (response.status === 503 && responseProblem(body)?.code === 'index_not_ready') {
              console.info('web-publication-driver-search: unavailable=index_not_ready');
              searchPending = false;
            } else {
              throw new Error(`Native search returned ${response.status}: ${body}`);
            }
          } else {
            const result = (await response.json()) as { subjects: { type: string; labels: Record<string, string> }[] };
            const titles = new Set(
              result.subjects
                .filter(({ type }) => type === 'schema:Book')
                .map(({ labels }) => labels[data.search.locale]),
            );
            missingTitles = data.search.matchingBooks.filter((title) => !titles.has(title));
            searchPending = missingTitles.length !== 0;
          }
        }
      } finally {
        console.info(`web-publication-driver-settle: round=${++round} unmet=${JSON.stringify(unmet())}`);
      }
      if (pending.size === 0 && !searchPending) break;
      const remaining = deadline - performance.now();
      if (remaining <= 0)
        throw new Error(`Publication fixture did not settle within 180 seconds: ${unmet().join('; ')}`);
      await Bun.sleep(Math.min(1000 * 2 ** Math.min(round - 1, 3), remaining));
    }

    await publishSitemap(deadline);
  };

  return {
    provision,
    request,
    settle,
    async withdrawSitemapBook() {
      if (!withdrawBook) throw new Error('withdrawSitemapBook requires a provisioned fixture');
      await withdrawBook();
    },
    async exportSitemap() {
      if (!sitemapExportToken) throw new Error('exportSitemap requires a sitemap fixture');
      await publishSitemap(performance.now() + 180_000);
    },
    async proposeCompetingDate() {
      if (!competingDate) throw new Error('proposeCompetingDate requires a provisioned fixture');
      await competingDate();
    },
    async revokeAlice() {
      throw new Error('revokeAlice is delivered by a later task');
    },
    async configurePublicOrigin(origin) {
      const stack = await websiteReady;
      await stack.restartWeb({ publicOrigin: origin });
      publicOrigin = origin;
    },
    async interrupt(kind) {
      const stack = await websiteReady;
      const target = kind === 'subject-view' ? await durableWorker(host.pid) : host;
      if (kind === 'owner-read') {
        // Cache fixture bearer credentials before stopping the stack host. The
        // served page request remains ordinary HTTP through the production web Worker.
        for (const persona of ['alice', 'bob', 'editor', 'verified-agent', 'suspended'] as const)
          directCredentials.set(persona, { authorization: (await stack.authPersona(persona)).authorization });
      }
      try {
        if (!nativeProcessIsSame(target.identity))
          throw new Error(`Owned ${kind} process ${target.pid} changed identity before interruption`);
        process.kill(target.pid, 'SIGSTOP');
      } catch (error) {
        throw new Error(`Could not stop owned ${kind} process ${target.pid}: ${String(error)}`, { cause: error });
      }
      await waitForProcessState(target.identity, true);
      if (kind === 'owner-read') ownerReadInterrupted = true;

      let restored = false;
      const restore = async () => {
        if (restored) return;
        restored = true;
        interruptionRestores.delete(restore);
        if (kind === 'owner-read') ownerReadInterrupted = false;
        try {
          if (nativeProcessIsSame(target.identity)) process.kill(target.pid, 'SIGCONT');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
        }
        await waitForProcessState(target.identity, false);
      };
      interruptionRestores.add(restore);
      return restore;
    },
    async nativeSearch() {
      if (!provisioned || selection) throw new Error('nativeSearch requires a provisioned Search fixture');
      const { requestLanguages } = await import('../../src/kernel/languages.ts');
      const { query, locale } = provisioned.data.search;
      // The served URL has only q. Read the native Subject page and both classification
      // facets independently, without narrowing the results to the expected Books.
      const predicate = { text: query, languages: requestLanguages(locale) };
      const post = { method: 'POST', headers: { 'content-type': 'application/json' }, signal: lifecycle.signal };
      const [results, facets] = await Promise.all([
        services.kernel('/v1/subjects:search', {
          ...post,
          body: JSON.stringify({ ...predicate, descriptions: true, limit: 10 }),
        }),
        services.kernel('/v1/subjects:facets', {
          ...post,
          body: JSON.stringify({
            ...predicate,
            facets: [
              { property: 'wdt:P7937', size: 10 },
              { property: 'schema:keywords', size: 10 },
            ],
          }),
        }),
      ]);
      return { results, facets };
    },
    close() {
      return (closed ??= (async () => {
        for (const restore of [...interruptionRestores]) await restore();
        await lifecycle.close();
      })());
    },
  };
}
