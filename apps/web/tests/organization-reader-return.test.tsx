import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { organizationCurrent } from '../src/features/catalogue/organization-reader';
import type { PeopleRead } from '../src/features/catalogue/people-profile';
import { peopleProfileFixture } from '../src/kernel/fake/catalogue-people-profile';
import { personReaderExample } from '../src/features/catalogue/person-reader/examples';
import {
  connectionReturnHref,
  organizationHistoryVisitReturn,
  subjectVisitReturn,
  withSubjectVisitReturn,
} from '../src/features/pages/subject-visit-navigation';
import { m } from '../src/paraglide/messages.js';
import { defaultReader, type Reader } from '../src/subject/reader';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { OrganizationReader } = await import('../src/features/catalogue/organization-reader/view');
const { OrganizationOverview } = await import('../src/features/catalogue/organization-reader/overview');

function reading() {
  const { release, organization: publicRead } = peopleProfileFixture('ready', 'en', 'organization');
  const example = personReaderExample();
  const fact = example.read.subject.statements['schema:abstract']![0]!;
  publicRead.subject.statements['schema:abstract'] = [fact];
  const documents = structuredClone(example.documents) as Record<string, Record<string, unknown>>;
  documents[fact.id]!.subjectId = publicRead.subject.id;
  const read = organizationCurrent(
    { ok: true, public: publicRead, release, work: null, profiles: [], credits: [] },
    publicRead.subject.id,
    publicRead.subject.context,
  )!;
  return { read, documents, fact };
}

async function mounted(
  run: (context: {
    host: HTMLElement;
    window: Window;
    client: QueryClient;
    render: (element: React.ReactNode) => Promise<void>;
    click: (name: string) => Promise<void>;
  }) => Promise<void>,
) {
  const require = createRequire(import.meta.url);
  const { Window } = await import(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
  const window = new Window({ url: 'https://site.test/en/subjects/organization/studio' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host);
  // These entries stand in for the mounted Subject/session query observers; cleanup explicitly clears them.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  try {
    await run({
      host,
      window: window as unknown as Window,
      client,
      render: async (element) => {
        await act(async () => root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>));
      },
      click: async (name) => {
        await act(async () =>
          [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === name)!.click(),
        );
      },
    });
  } finally {
    await act(async () => root.unmount());
    client.clear();
    window.happyDOM.abort();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const preparationCases = test.each([defaultReader, { spoilerLevel: 2, suitability: 'show' } as const]);
preparationCases('prepared settings %j preserve exact inspection and return until replacement', async (prepared) => {
  await mounted(async ({ host, window, client, render, click }) => {
    const { read, documents, fact } = reading();
    const realm = '00000000-0000-4000-8000-00000000d401';
    const currentHref = connectionReturnHref(read.public.subject.id, 'Studio', 'en', realm, {
      stream: 'out:wdt:P1365',
    });
    let requests = 0;
    let preferences: Reader | null = null;
    const source = {};
    const fallback = async () => {
      requests++;
      return read;
    };
    const show = (source: object, current = read) =>
      render(
        <OrganizationOverview
          id={current.public.subject.id}
          context={current.public.subject.context}
          source={source}
          locale="en"
          reader={null}
          public={current.public}
          release={current.release}
          documents={documents}
          read={fallback}
          realm={realm}
          currentHref={currentHref}
          preferences={preferences}
        />,
      );
    await show(source);
    const details = host.querySelector<HTMLDetailsElement>('[data-slot="people-profile-details"]')!;
    await act(async () => details.querySelector('summary')!.click());
    expect(requests).toBe(0);
    expect(host.textContent).toContain('Mira directs independent films.');
    const opener = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === m.organization_reader_inspect(),
    )!;
    const hostAddress = window.location.href;
    opener.focus();
    await click(m.organization_reader_inspect());
    expect(window.location.href).toBe(hostAddress);
    const inspection = host.querySelector('[role="region"]')!;
    expect(window.document.activeElement).toBe(inspection);
    const correction = inspection.querySelector<HTMLAnchorElement>('a[href*="statement="]')!;
    expect(new URL(correction.href).searchParams.get('statement')).toBe(fact.id);
    const correctionAddress = new URL(correction.href);
    expect(correctionAddress.searchParams.get('context')).toBe(read.public.subject.context);
    expect(correctionAddress.searchParams.get('realm')).toBe(realm);
    const via = correctionAddress.searchParams.get('via')!;
    preferences = prepared;
    await show(source);
    await show(source);
    expect(host.querySelector('[role="region"]')).toBe(inspection);
    expect(details.open).toBe(true);
    expect(requests).toBe(0);
    const returned = subjectVisitReturn(via, 'en')!;
    expect(organizationHistoryVisitReturn(new URL(returned, 'https://site.test').hash)).toMatchObject({
      context: read.public.subject.context,
      property: fact.property.id,
      candidate: fact.id,
      focus: 'keyboard',
    });
    expect(host.textContent).toContain(m.organization_reader_navigation());
    const nested = withSubjectVisitReturn(correction.getAttribute('href')!, via, 'en');
    expect(new URL(nested, 'https://site.test').searchParams.getAll('via')).toEqual([via]);
    await click(m.organization_reader_return());
    expect(window.document.activeElement).toBe(opener);
    expect(window.location.href).toBe(hostAddress);
    const address = new URL(returned, hostAddress);
    window.history.replaceState({ index: 2 }, '', address.pathname);
    await click(m.organization_reader_inspect());
    expect(window.location.href).toBe(address.href);
    expect(window.history.state).toEqual({ index: 2 });
    await click(m.organization_reader_return());
    expect(window.location.hash).toBe('#connections');
    const otherContext = address.pathname + '?context=00000000-0000-4000-8000-00000000d402';
    window.history.replaceState({}, '', otherContext);
    await click(m.organization_reader_inspect());
    expect(window.location.href).toBe(new URL(otherContext, hostAddress).href);
    const replacement = structuredClone(read);
    replacement.public.subject.statements['schema:abstract'] = [];
    await show({}, replacement);
    expect(host.textContent).toContain(m.organization_reader_changed());
    expect(host.querySelector('[role="region"]')).toBeNull();
    expect(host.textContent).not.toContain('Mira directs independent films.');
    await click(m.organization_reader_return());
    expect(window.document.activeElement).toBe(host.querySelector('h2'));
    const boundSource = {};
    const cached = { kind: 'page', page: boundSource };
    await act(async () => client.setQueryData(['subject-page-fixture'], cached));
    await show(boundSource);
    expect(host.textContent).toContain('Mira directs independent films.');
    await click(m.organization_reader_inspect());
    await act(async () => client.setQueryData(['subject-page-fixture'], cached));
    expect(host.textContent).not.toContain('Mira directs independent films.');
    await act(async () => client.setQueryData(['session'], { state: 'signed-out', csrfToken: null }));
    expect(host.textContent).toContain(m.organization_reader_unavailable());
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });
});

preparationCases('pending settings %j retain one fallback and retire later locale/source work', async (prepared) => {
  await mounted(async ({ host, window, client, render }) => {
    const { read, documents } = reading();
    const realm = '00000000-0000-4000-8000-00000000d401';
    const currentHref = connectionReturnHref(read.public.subject.id, 'Studio', 'en', realm);
    const pending: { resolve: (read: PeopleRead) => void; reject: () => void; signal: AbortSignal }[] = [];
    const dependency = (_id: string, signal: AbortSignal) =>
      new Promise<PeopleRead>((resolve, reject) =>
        pending.push({ resolve, reject: () => reject(new Error('unavailable')), signal }),
      );
    let source = {};
    let preferences: Reader | null = null;
    const show = (locale = 'en') =>
      render(
        <OrganizationOverview
          id={read.public.subject.id}
          context={read.public.subject.context}
          source={source}
          locale={locale}
          reader={null}
          documents={documents}
          read={dependency}
          realm={realm}
          currentHref={currentHref}
          preferences={preferences}
        />,
      );
    await show();
    preferences = prepared;
    await show();
    expect(pending[0]!.signal.aborted).toBe(false);
    expect(host.textContent).toContain(m.candidate_loading());
    expect(host.querySelectorAll('button')).toHaveLength(0);
    await act(async () => pending[0]!.reject());
    expect(host.textContent).toContain(m.organization_reader_failed());
    const refresh = [...host.querySelectorAll<HTMLAnchorElement>('a')].find(
      (link) => link.textContent?.trim() === m.organization_reader_refresh(),
    )!;
    expect(new URL(refresh.href).searchParams.get('context')).toBe(read.public.subject.context);
    expect(new URL(refresh.href).searchParams.get('realm')).toBe(realm);
    expect(pending).toHaveLength(1);
    source = {};
    await show();
    const retired = pending[1]!;
    await show('ja');
    expect(retired.signal.aborted).toBe(true);
    await act(async () => retired.resolve(read));
    expect(host.textContent).not.toContain('Mira directs independent films.');
    source = {};
    await show('en');
    const old = pending[2]!;
    await act(async () => client.setQueryData(['exposure', 'viewer'], { revision: 1 }));
    expect(old.signal.aborted).toBe(true);
    await act(async () => old.resolve(read));
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(host.textContent).toContain(m.organization_reader_refresh());
    source = {};
    await show();
    const replaced = pending[3]!;
    preferences = { ...prepared, suitability: prepared.suitability === 'show' ? 'blur' : 'show' };
    await show();
    expect(replaced.signal.aborted).toBe(true);
    await act(async () => replaced.resolve(read));
    preferences = prepared;
    await show();
    expect(host.querySelectorAll('button')).toHaveLength(0);
    expect(pending).toHaveLength(4);
  });
});

test('explicit spoiler reveals and concealed identities never survive equal success, A/B/A or viewer replacement', async () => {
  await mounted(async ({ host, window, client, render, click }) => {
    const { read, documents, fact } = reading();
    fact.qualifiers = [
      {
        property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '+2', unit: '1' } },
      },
    ];
    // A spoiler-qualified document is not selected by the public document policy. Exercise a released text fact's reveal separately.
    read.release.properties['schema:abstract']!.datatype = 'string';
    fact.property.data_type = 'string';
    fact.value = { type: 'value', content: 'Private historical assertion' };
    const a = {},
      b = {};
    let preferences: Reader | null = null;
    const show = (source: object, locale = 'en', viewer: string | null = null) =>
      render(
        <OrganizationReader
          read={read}
          documents={documents}
          source={source}
          locale={locale}
          reader={viewer}
          preferences={preferences}
        />,
      );
    await show(a);
    expect(host.textContent).not.toContain('Private historical assertion');
    await click(m.subject_spoiler_show());
    expect(host.textContent).toContain('Private historical assertion');
    await click(m.subject_spoiler_hide());
    expect(host.textContent).not.toContain('Private historical assertion');
    await click(m.subject_spoiler_show());
    await click(m.organization_reader_inspect());
    const correction = host.querySelector('[role="region"] a')!;
    preferences = { spoilerLevel: 1, suitability: 'show' };
    await show(a);
    expect(host.querySelector('[role="region"]')).toBeNull();
    expect(host.textContent).not.toContain('Private historical assertion');
    expect(correction.isConnected).toBe(false);
    expect(organizationHistoryVisitReturn(window.location.hash)).toBeUndefined();
    await click(m.subject_spoiler_show());
    await show(b);
    await show(a);
    expect(host.textContent).not.toContain('Private historical assertion');
    await click(m.subject_spoiler_show());
    await act(async () => client.setQueryData(['session'], { state: 'signed-out', csrfToken: null }));
    expect(host.textContent).not.toContain('Private historical assertion');
    await act(async () => client.setQueryData(['session'], { state: 'signed-out', csrfToken: null }));
    expect(host.querySelectorAll('button')).toHaveLength(0);
    const viewer = '00000000-0000-4000-8000-00000000d409';
    await act(async () =>
      client.setQueryData(['session'], { state: 'signed-in', subject: viewer, csrfToken: 'first' }),
    );
    await show({}, 'en', viewer);
    await click(m.subject_spoiler_show());
    expect(host.textContent).toContain('Private historical assertion');
    await act(async () =>
      client.setQueryData(['session'], { state: 'signed-in', subject: viewer, csrfToken: 'replacement' }),
    );
    expect(host.textContent).not.toContain('Private historical assertion');
    await show({}, 'en', viewer);
    await click(m.subject_spoiler_show());
    await act(async () => window.dispatchEvent(new (window as unknown as { Event: typeof Event }).Event('pagehide')));
    expect(host.textContent).not.toContain('Private historical assertion');
  });
});
