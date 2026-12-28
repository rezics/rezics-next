import { curatedCollectionFields } from '../src/kernel/fixtures/collection-subject';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed.ts';
// The display release is already cached by the Subject page. No remote reads in this slot budget.
const readRelease = mock(async () => ({
  types: { book: { library: { profileId: 'reading' } } },
  properties: {},
  libraryProfiles: {
    reading: { entryStateSet: { states: [{ id: 'planned', role: 'planned', labels: { en: 'Plan', fr: 'À lire' } }] } },
  },
}));
mock.module('../src/subject/definitions', () => ({ readRelease }));
const { loadSubjectLibraryCollections } = await import('../src/library/subject-collection-journey/chooser-read.ts');
const { loadSubjectLibrarySlot } = await import('../src/library/subject-slot-read.ts');
const { loadLibraryEntryVisit } = await import('../src/library/entry-read.ts');
import type { SessionEnv } from '../src/session/client.ts';
import type { SessionStore } from '../src/session/store.ts';

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const sessionId = 'a'.repeat(43);
const sizes = [1, 10, 100];
const stamp = '2026-04-02T15:04:05.000Z';

function sessionEnv(observed: () => void) {
  const stub = {
    async credential() {
      observed();
      return { status: 'active', subject: 'owner', accessToken: 'access-token', csrfToken: 'csrf-token' };
    },
  };
  const sessions = {
    idFromName: (id: string) => id,
    get: () => stub,
  } as unknown as DurableObjectNamespace<SessionStore>;
  return {
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.rezics.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'rezics-web-cost',
    WEBSITE_CLIENT_KEY: 'unused-by-this-read',
    SESSIONS: sessions,
  } as Partial<SessionEnv>;
}

test('subject library slot stays within its bound as its collections grow', async () => {
  const counts = { D: 0, K: 0, R: 0, A: 0 };
  let size = 1;
  let gate = 'admitted';
  const observations: Array<string | null> = [];
  let points = 0;
  const client = withPlatformClosedRecognition(
    createKernelClient('https://kernel.example.test', {
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname.startsWith('/auth/')) {
          counts.A += 1;
          return new Response(null, { status: 404 });
        }
        counts.K += 1;
        expect(request.method).toBe('GET');
        if (url.pathname === '/v1/platform/exposure') {
          observations.push(request.headers.get('authorization'));
          if (gate === 'unavailable') return new Response(null, { status: 503 });
          if (gate === 'malformed') return Response.json({ admitted: [null] });
          return Response.json({
            admitted: gate === 'closed' ? ['library_label.assignment_list', 'collections'] : ['personal_library'],
          });
        }
        expect(url.searchParams.get('view')).toBe('FULL');
        if (url.pathname === '/v1/libraryLabelAssignments') {
          expect(request.headers.get('authorization')).toBe('Bearer access-token');
          expect(url.searchParams.get('subjectId')).toBe(subjectId);
          return Response.json({ assignments: [], next: null });
        }
        if (url.pathname === `/v1/libraryEntries/${subjectId}`) {
          points++;
          if (gate === 'revoked') return new Response(null, { status: 403 });
          if (gate === 'empty') return new Response(null, { status: 404 });
          return Response.json({
            libraryEntry: {
              subjectId,
              state: 'planned',
              revision: 1,
              createdAt: stamp,
              updatedAt: stamp,
              subject: { id: subjectId, type: 'book', label: 'Cost subject' },
            },
          });
        }
        if (url.pathname === `/v1/subjects/${subjectId}/collections`) {
          expect(url.searchParams.get('limit')).toBe('20');
          expect(url.searchParams.get('cursor')).toBeNull();
          const limit = Number(url.searchParams.get('limit') ?? '20');
          return Response.json({
            collections: Array.from({ length: Math.min(size, limit) }, (_, index) => ({
              id: `public-${index}`,
              curatorAccountId: `curator-${index}`,
              title: `Public ${index}`,
              multiplicity: index + 1,
              curator: { id: `curator-${index}`, handle: `user-${index}`, displayName: `User ${index}` },
            })),
            count: { value: size, exact: true },
            next: size > limit ? 'opaque-next' : null,
          });
        }
        if (url.pathname === '/v1/collections') {
          expect(url.searchParams.get('limit')).toBe('20');
          expect(url.searchParams.get('cursor')).toBeNull();
          const limit = Number(url.searchParams.get('limit') ?? '20');
          return Response.json({
            collections: Array.from({ length: Math.min(size, limit) }, (_, index) => ({
              id: `mine-${index}`,
              curatorAccountId: 'owner',
              ...curatedCollectionFields(),
              title: `Mine ${index}`,
              description: null,
              visibility: 'private',
              revision: 1,
              memberCount: 0,
              createdAt: stamp,
              updatedAt: stamp,
              curator: { id: 'owner', handle: 'reader', displayName: 'Reader' },
            })),
            next: size > limit ? 'opaque-next' : null,
          });
        }
        throw new Error(`unexpected kernel request: ${request.method} ${url.pathname}`);
      }) as typeof fetch,
    }),
  );

  for (const scale of sizes) {
    size = scale;
    for (const scenario of [
      { signedIn: true, pickerOpen: false, gate: 'admitted' },
      { signedIn: true, pickerOpen: true, gate: 'admitted' },
      { signedIn: true, pickerOpen: false, gate: 'closed' },
      { signedIn: true, pickerOpen: false, gate: 'unavailable' },
      { signedIn: true, pickerOpen: false, gate: 'malformed' },
      { signedIn: true, pickerOpen: false, gate: 'revoked' },
      { signedIn: true, pickerOpen: false, gate: 'empty' },
      { signedIn: false, pickerOpen: false, gate: 'absent' },
    ]) {
      gate = scenario.gate;
      observations.length = 0;
      points = 0;
      counts.D = 0;
      counts.K = 0;
      counts.R = 0;
      counts.A = 0;
      const env = sessionEnv(() => counts.D++);
      const request = new Request('https://site.example.test/en/subjects/subject', {
        headers: scenario.signedIn ? { cookie: `__Host-rezics_session=${sessionId}` } : {},
      });
      const inlineChooser = gate === 'closed';
      readRelease.mockClear();
      const data = await loadSubjectLibrarySlot(client, request, env, subjectId, { loadCollections: inlineChooser });
      expect(readRelease).toHaveBeenCalledTimes(data.entry ? 1 : 0);
      expect(observations).toEqual(scenario.signedIn ? ['Bearer access-token'] : []);
      expect(points).toBe(scenario.signedIn && gate !== 'closed' ? 1 : 0);
      expect(data.publicCollections).toHaveLength(Math.min(scale, 20));
      expect(data.publicCollectionsCount).toEqual({ kind: 'exact', value: scale });
      if (inlineChooser) {
        expect(counts).toEqual({ D: 1, K: 4, R: 0, A: 0 });
        expect(data).toMatchObject({
          entryAvailable: false,
          entry: null,
          provenance: { subjectId, viewer: 'owner', csrfToken: 'csrf-token' },
          labels: [],
          collectionsLoaded: true,
        });
        expect(data.collections).toHaveLength(Math.min(scale, 20));
        continue;
      }
      expect(data.collections).toBeNull();
      if (scenario.signedIn) {
        expect(counts).toEqual({ D: 1, K: 3, R: 0, A: 0 });
        expect(data.entryAvailable).toBe(gate !== 'revoked');
        if (gate === 'empty' || gate === 'revoked') expect(data.entry).toBeNull();
        else expect(data.entry?.subjectId).toBe(subjectId);
        if (scenario.pickerOpen) {
          const collectionPage = await loadSubjectLibraryCollections(client, new Request(request), env);
          expect(collectionPage.state).toBe('loaded');
          expect(collectionPage.collections).toHaveLength(Math.min(scale, 20));
          expect(collectionPage.next).toBe(scale > 20 ? 'opaque-next' : null);
          expect(counts).toEqual({ D: 2, K: 4, R: 0, A: 0 });
        }
      } else {
        expect(counts).toEqual({ D: 0, K: 1, R: 0, A: 0 });
      }
    }
  }
});

test('private Entry resolves first-save choices without loading labels or Collections and checks the addressed Subject', async () => {
  let credentials = 0;
  const env = sessionEnv(() => credentials++);
  const request = new Request(`https://site.example.test/fr/library/entries/${subjectId}`, {
    headers: { cookie: `__Host-rezics_session=${sessionId}` },
  });
  const paths: string[] = [];
  let saved = false;
  let embeddedId = subjectId;
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const { pathname, searchParams } = new URL(request.url);
      paths.push(pathname);
      expect(request.headers.get('authorization')).toBe('Bearer access-token');
      if (pathname === '/v1/platform/exposure')
        return Response.json({ admitted: ['personal_library', 'collections', 'library_label.assignment_list'] });
      if (pathname === `/v1/subjects/${subjectId}`)
        return Response.json({ subject: { id: subjectId, type: 'book', labels: { fr: 'Premier livre' } } });
      if (pathname === `/v1/libraryEntries/${subjectId}`) {
        expect(searchParams.get('view')).toBe('FULL');
        if (!saved) return new Response(null, { status: 404 });
        return Response.json({
          libraryEntry: {
            subjectId,
            state: 'planned',
            revision: 1,
            createdAt: stamp,
            updatedAt: stamp,
            subject: { id: embeddedId, type: 'book', label: 'Saved book' },
          },
        });
      }
      throw new Error(`Unexpected private read ${pathname}`);
    }) as typeof fetch,
  });
  const read = () => loadLibraryEntryVisit(client, request, env, subjectId, 'fr');
  const point = ['/v1/platform/exposure', `/v1/libraryEntries/${subjectId}`];
  expect(await read()).toMatchObject({
    state: 'ready',
    subject: { id: subjectId, type: 'book', label: { value: 'Premier livre', language: 'fr' } },
    data: {
      entryAvailable: true,
      entry: null,
      provenance: { subjectId, viewer: 'owner', csrfToken: 'csrf-token' },
      stateOptions: [{ id: 'planned', role: 'planned', label: { lang: 'fr', text: 'À lire' } }],
    },
  });
  expect(paths.splice(0)).toEqual([...point, `/v1/subjects/${subjectId}`]);
  saved = true;
  expect(await read()).toMatchObject({
    state: 'ready',
    subject: { id: subjectId, label: 'Saved book' },
    data: { entry: { subjectId, updatedAt: stamp }, entryStateLabel: 'À lire' },
  });
  expect(paths.splice(0)).toEqual(point);
  embeddedId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  expect(await read()).toEqual({ state: 'unavailable' });
  expect(paths.splice(0)).toEqual(point);
  expect(credentials).toBe(3);
  expect(await loadLibraryEntryVisit(client, new Request(request.url), env, subjectId, 'fr')).toEqual({
    state: 'signed-out',
  });
  expect(paths).toEqual([]);
});
