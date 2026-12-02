import { expect, mock, test } from 'bun:test';
import { act, useReducer } from 'react';
import { installPostReadingDom } from './post-reading-dom';
import type { useGeoAdmission } from '../src/features/geography/admission';
import type { readGeoSubject } from '../src/features/geography/transport';

type Admission = ReturnType<typeof useGeoAdmission>;
type Lookup = Parameters<typeof readGeoSubject>[0];
type Request = { lookup: Lookup; signal: AbortSignal; resolve: (located: boolean) => void };

const firstSubject = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const secondSubject = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const zone = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const firstReader = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const secondReader = '0192f3a0-6c1e-7b2a-9d4e-000000000005';

let admission: Admission = { state: 'denied' };
const requests: Request[] = [];
mock.module('../src/features/geography/admission', () => ({ useGeoAdmission: () => admission }));
mock.module('../src/features/geography/transport', () => ({
  readGeoSubject: (lookup: Lookup, signal: AbortSignal) =>
    new Promise<boolean>((resolve) => requests.push({ lookup, signal, resolve })),
}));

function admit(subject: string, revision: number) {
  const reader = {
    state: 'ready',
    subject,
    revision,
    isCurrent: () => admission === reader,
    canImport: false,
    canManage: false,
  } as const;
  admission = reader;
}

test('Subject map link needs a current exact placement and retires across viewer and grant changes', async () => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
    await import('@tanstack/react-router');
  const { SubjectGeographyEntry } = await import('../src/features/geography/subject-entry');
  const { m } = await import('../src/paraglide/messages.js');
  await import('../src/features/geography/transport');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  let subjectId = firstSubject;
  let refresh: () => void;
  const rootRoute = createRootRoute({ component: Outlet });
  const sourceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: function SubjectPage() {
      [, refresh] = useReducer((version: number) => version + 1, 0);
      return <SubjectGeographyEntry subjectId={subjectId} locale="en" zone={zone} />;
    },
  });
  const mapRoute = createRoute({ getParentRoute: () => rootRoute, path: '/geography' });
  const router = createRouter({
    routeTree: rootRoute.addChildren([sourceRoute, mapRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const mapLink = () => host.querySelector<HTMLAnchorElement>('[data-slot="subject-geography-entry"]');
  try {
    await act(async () => root.render(<RouterProvider router={router} />));
    expect(requests).toHaveLength(0);
    expect(mapLink()).toBeNull();

    admit(firstReader, 1);
    await act(async () => refresh());
    expect(requests).toHaveLength(1);
    expect(requests[0]!.lookup).toEqual({ subjectId: firstSubject, zone, locale: 'en', expectedReader: firstReader });
    expect(mapLink()).toBeNull();

    admit(secondReader, 2);
    await act(async () => refresh());
    expect(requests).toHaveLength(2);
    expect(requests[0]!.signal.aborted).toBe(true);
    await act(async () => requests[0]!.resolve(true));
    expect(mapLink()).toBeNull();

    subjectId = secondSubject;
    await act(async () => refresh());
    expect(requests).toHaveLength(3);
    expect(requests[1]!.signal.aborted).toBe(true);
    await act(async () => requests[1]!.resolve(true));
    expect(mapLink()).toBeNull();

    await act(async () => requests[2]!.resolve(true));
    expect(mapLink()?.textContent).toBe(m.geography_view_map({}, { locale: 'en' }));
    const address = new URL(mapLink()!.href);
    expect(address.pathname).toBe('/geography');
    expect([...address.searchParams]).toEqual([
      ['subject', secondSubject],
      ['zone', zone],
    ]);
    admission = { state: 'denied' };
    await act(async () => refresh());
    expect(mapLink()).toBeNull();
    expect(requests[2]!.signal.aborted).toBe(true);

    admit(secondReader, 3);
    await act(async () => refresh());
    expect(requests).toHaveLength(4);
    await act(async () => requests[3]!.resolve(false));
    expect(mapLink()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    await dom.restore();
  }
});
