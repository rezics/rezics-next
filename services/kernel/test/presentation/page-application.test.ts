import { expect, test } from 'bun:test';
import { createPageApplication, unbindPageApplication } from '../../src/presentation/page-application.ts';
import type { PageExecution } from '../../src/presentation/page-contract.ts';
import type { PageApplicationPorts } from '../../src/presentation/page-semantic-port.ts';
import type { PresentationProfile } from '@rezics/composition';

const published: PresentationProfile = {
  format: 'https://rezics.com/presentation/profile/1',
  generic: { root: { props: {} }, content: [] },
  bases: [],
  types: [],
  routes: [],
};
const working: PresentationProfile = {
  ...published,
  routes: [{ route: '/draft', document: { root: { props: {} }, content: [] } }],
};

function fakePorts(overrides: Partial<PageApplicationPorts> = {}): PageApplicationPorts {
  const semantic: PageApplicationPorts['semantic'] = {
    characterDocumentProperties: (_release, type, available) =>
      type === 'wd:Q95074' ? [...available].filter((id) => id === 'schema:description').sort() : [],
    activeRelease: async () => null,
    hasVerifiedReleaseDigest: () => false,
    readItemTypes: async () => new Map(),
    readItemDetails: async () => new Map(),
    readSubjectPageStates: async () => [],
    globalReadEligibility: () => ({}),
    relatedReadEligibility: () => ({}),
    withReadTransaction: async (_pool, read) => read({} as never),
  };
  const selected: PageApplicationPorts['selected'] = {
    selectPage: async () => {
      throw new Error('selectPage');
    },
    guardSelectedPage: async () => undefined,
  };
  const profiles: PageApplicationPorts['profiles'] = {
    activeProfile: async () => ({ digest: 'sha256:published', head: 3, profile: published }),
    readProfile: async () => published,
    publishProfile: (async () => {
      throw new Error('publishProfile');
    }) as PageApplicationPorts['profiles']['publishProfile'],
    activateProfile: (async () => {
      throw new Error('activateProfile');
    }) as PageApplicationPorts['profiles']['activateProfile'],
    bootstrapProfile: async () => 'sha256:published',
  };
  const pageRead: PageApplicationPorts['pageRead'] = {
    readPage: async () => ({ results: {}, session: null, documents: {} }),
    createBudget: () =>
      ({
        reads: 0,
        cost: 0,
        reserve: () => () => undefined,
        admit: () => undefined,
        charge: () => undefined,
      }) as never,
  };
  return {
    semantic: overrides.semantic ?? semantic,
    selected: overrides.selected ?? selected,
    profiles: overrides.profiles ?? profiles,
    pageRead: overrides.pageRead ?? pageRead,
  };
}

test('constructed instance supplies Character document properties from its Semantic port', () => {
  const application = createPageApplication(fakePorts());
  const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
  expect(
    application.characterPageDocuments(
      null,
      { types: { 'wd:Q95074': { properties: ['schema:description'] } } },
      'wd:Q95074',
      subject,
      ['schema:description', 'schema:name'],
    ),
  ).toEqual({ kind: 'documents', id: subject, properties: ['schema:description'] });
  expect(
    application.characterPageDocuments(null, undefined, 'schema:Book', subject, ['schema:description']),
  ).toBeNull();
  expect(application.semanticPageView).toBe(createPageApplication(fakePorts()).semanticPageView);
});

test('selected published profile is the read authority over a working draft body', async () => {
  unbindPageApplication();
  const application = createPageApplication(
    fakePorts({
      profiles: {
        ...fakePorts().profiles,
        activeProfile: async () => ({ digest: 'sha256:published', head: 3, profile: published }),
        readProfile: async () => working,
      },
    }),
  );
  const active = await application.activeProfile({} as never);
  const workingBody = await application.readProfile({} as never, 'sha256:working');
  expect(active?.digest).toBe('sha256:published');
  expect(active?.profile.routes).toEqual([]);
  expect(workingBody?.routes[0]?.route).toBe('/draft');
  expect(application.preparePublicSemanticPageMetadata).toBe(application.preparePublicSemanticPageMetadata);
});

test('a Global guest overview uses its publication snapshot for opening authority before admitting Subject work', async () => {
  const calls: string[] = [];
  const pool = {
    async connect() {
      throw new Error('Unexpected separate opening checkout');
    },
  } as unknown as PageExecution['pool'];
  const client = {} as Parameters<PageExecution['admit']>[0];
  let insideSnapshot = false;
  let allowed = false;
  let profilePresent = true;
  const base = fakePorts();
  const application = createPageApplication(
    fakePorts({
      semantic: {
        ...base.semantic,
        async withReadTransaction(target, read) {
          expect(target).toBe(pool);
          expect(insideSnapshot).toBe(false);
          insideSnapshot = true;
          calls.push('open');
          try {
            return await read(client);
          } finally {
            insideSnapshot = false;
            calls.push('close');
          }
        },
      },
      profiles: {
        ...base.profiles,
        async activeProfile() {
          expect(insideSnapshot).toBe(true);
          calls.push('profile');
          return profilePresent ? { digest: 'sha256:published', head: 3, profile: published } : null;
        },
      },
      pageRead: {
        ...base.pageRead,
        async readPage() {
          expect(insideSnapshot).toBe(false);
          calls.push('subject');
          return { results: { probe: { status: 404, body: { code: 'not_found' } } }, session: null, documents: {} };
        },
      },
    }),
  );
  const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
  const read = () =>
    application.readConfiguredPage({
      target: { subject },
      execution: {
        pool,
        routeKey: new Uint8Array(32),
        access: {} as PageExecution['access'],
        tokens: { current: 1, keys: new Map([[1, new Uint8Array(32)]]) },
        clock: () => new Date(),
        deadlineNow: Date.now,
        dispatch: async () => {
          throw new Error('Unexpected direct dispatch');
        },
        bookCatalogue: {
          async readRelease() {
            expect(insideSnapshot).toBe(true);
            calls.push('release');
            return null;
          },
          open() {
            throw new Error('Unexpected catalogue operation');
          },
        },
        actor: { kind: 'anonymous' },
        deadline: Date.now() + 5_000,
        request: new Request('https://kernel.test/v1/pages:read'),
        run: (work) => work(),
        record: () => undefined,
        sessionComponents: () => [],
        async admit(opening) {
          expect(opening).toBe(client);
          expect(insideSnapshot).toBe(true);
          calls.push('authorize');
          return allowed;
        },
        draftPreview: false,
        includeEligibility: true,
      },
    });

  await expect(read()).rejects.toMatchObject({ code: 'not_found' });
  expect(calls.splice(0)).toEqual(['open', 'authorize', 'close']);
  allowed = true;
  profilePresent = false;
  await expect(read()).rejects.toMatchObject({ code: 'presentation_not_ready' });
  expect(calls.splice(0)).toEqual(['open', 'authorize', 'profile', 'close']);
  profilePresent = true;
  expect(await read()).toMatchObject({ status: 404, body: { code: 'not_found' } });
  expect(calls).toEqual(['open', 'authorize', 'profile', 'release', 'close', 'subject']);
});
