import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement as h } from 'react';
import type { ChangesRead } from '../src/features/catalogue/subject-changes';
import type { OverviewValue, Section } from '../src/features/pages/overview';
import type { RelationGroupRequest } from '../src/features/pages/relation-stream-query';

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.test' } }));

test('relation readers and history keep exact selection across continuation keyboard retry and return', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://rezics.test/en/subjects/work/relations', width: 390 });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    getComputedStyle: window.getComputedStyle.bind(window),
    scrollTo: window.scrollTo.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const held: { request: RelationGroupRequest; resolve(value: Section): void; reject(error: Error): void }[] = [];
  const history: { input: unknown; resolve(value: ChangesRead): void }[] = [];
  const start = await import('../.storybook/react-start');
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => start);
  mock.module('../src/features/catalogue/subject-changes-actions', () => ({
    loadSubjectChanges: (input: unknown) => new Promise<ChangesRead>((resolve) => history.push({ input, resolve })),
    loadSubjectChange: () => {
      throw new Error('The embedded reading has no detail command');
    },
  }));
  const { relationGroupKey } = await import('../src/features/pages/relation-stream-query');
  mock.module('../src/features/pages/relation-stream-query', () => ({
    relationGroupKey,
    loadRelationGroup: ({ data }: { data: RelationGroupRequest }) =>
      new Promise<Section>((resolve, reject) => held.push({ request: data, resolve, reject })),
  }));
  const [
    { createRoot },
    { QueryClient, QueryClientProvider },
    routing,
    { RelationStream },
    { RelationHistorySlot },
    { SubjectChangesSession },
    { PageVisitBinding },
    { defaultReader },
    { sessionQuery },
    { setLocale },
    { m },
  ] = await Promise.all([
    import('react-dom/client'),
    import('@tanstack/react-query'),
    import('@tanstack/react-router'),
    import('../src/features/pages/relation-stream'),
    import('../src/features/pages/subject-history-view'),
    import('../src/features/catalogue/subject-changes-session'),
    import('../src/subject/page-visit-binding'),
    import('../src/subject/reader'),
    import('../src/session/query'),
    import('../src/paraglide/runtime.js'),
    import('../src/paraglide/messages.js'),
  ]);
  const testingLibrary = dirname(Bun.resolveSync('storybook/test', import.meta.dir));
  const { default: userEvent } = await import(Bun.resolveSync('@testing-library/user-event', testingLibrary));
  setLocale('zh-Hans', { reload: false });
  const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
  const value = {
    subject,
    subjectLabel: '旅程的作品',
    locale: 'zh-Hans',
    pageTarget: { subject },
    cacheReader: null,
    reader: defaultReader,
    link: ({ href, children, ...props }: { href: string; children?: unknown }) =>
      h('a', { ...props, href }, children as never),
    labels: { spoilerShow: '显示', cover: { withheld: '', reveal: '', credit: '', via: '' } },
    relations: {},
    sections: new Map(),
  } as unknown as OverviewValue;
  const page = (labels: string[], next: string | null): Section => ({
    ok: true,
    read: { kind: 'relations', id: subject, property: 'ex:appearance', limit: 5 },
    body: {
      relations: labels.map((label, index) => ({
        target: `0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1${index}`,
        statement: {
          id: `statement-${index}`,
          property: { id: 'ex:appearance', data_type: 'wikibase-item' },
          value: { type: 'value', content: `0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1${index}` },
          qualifiers:
            index === 0
              ? [
                  {
                    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
                    value: { type: 'value', content: { amount: '+2', unit: '1' } },
                  },
                ]
              : [],
          references: [
            {
              parts: [
                { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.test/original' } },
              ],
            },
          ],
          rank: 'normal',
        },
        summary: {
          id: `0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e1${index}`,
          type: 'ex:Person',
          label: { value: label, language: 'ja' },
        },
        label,
      })),
      next,
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null });
  const currentHref = `/zh-Hans/subjects/${subject}/work/relations`;
  const reading = page(['人物0', '人物1', '人物2', '人物3', '人物4'], 'page-two');
  const route = routing.createRootRoute({
    component: () =>
      h(
        RelationHistorySlot.Provider,
        {
          value: (relationSelection) =>
            h(SubjectChangesSession, { id: subject, locale: 'zh-Hans', currentHref, relationSelection }),
        },
        h(RelationStream, {
          value,
          section: reading,
          node: 'appearances',
          view: 'relations',
          title: '関係',
        }),
      ),
  });
  const router = routing.createRouter({
    routeTree: route,
    history: routing.createMemoryHistory({ initialEntries: [currentHref] }),
  });
  await router.load();
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const user = userEvent.setup({ document: window.document });
  const render = () =>
    act(async () =>
      root.render(
        h(QueryClientProvider, { client }, h(PageVisitBinding, { children: h(routing.RouterProvider, { router }) })),
      ),
    );
  const flush = () =>
    act(async () => {
      await Bun.sleep(0);
    });
  try {
    await render();
    const historyPage = (revision: number, next: string | null): ChangesRead => ({
      kind: 'ready',
      session: 'history-session',
      page: {
        id: subject,
        title: { text: '旅程的作品', lang: 'zh-Hans' },
        typeLabel: { text: '', lang: undefined },
        href: currentHref,
        revisions: [{ revision, kind: 'adopt' }],
        next,
      },
    });
    expect(history[0]!.input).toMatchObject({ data: { id: subject, expectedReader: null, cursor: undefined } });
    await act(async () => history[0]!.resolve(historyPage(4, 'history-two')));
    expect(history).toHaveLength(1);
    expect(host.querySelector('[data-slot="subject-history-count"]')?.textContent?.trim()).toBe('');
    expect(host.querySelector('[data-slot="subject-history-stream"]')?.textContent).toContain('appearances');
    expect(host.querySelector('[data-slot="subject-history-stream"]')?.textContent).toContain('forward');
    expect(host.querySelector('[data-slot="subject-history-changes"]')?.getAttribute('href')).toContain('via=');
    const more = host.querySelector<HTMLAnchorElement>('[data-slot="continue-group"]')!;
    more.focus();
    expect(window.document.activeElement).toBe(more);
    await act(async () => user.keyboard('{Enter}'));
    await flush();
    expect(history).toHaveLength(1);
    expect(held[0]!.request).toMatchObject({
      subject,
      locale: 'zh-Hans',
      view: 'relations',
      node: 'appearances',
      cursor: 'page-two',
    });
    held[0]!.resolve(page(['人物5', '人物6', '人物7', '人物8', '人物9'], null));
    await flush();
    expect(host.textContent).toContain('人物6');
    expect(host.querySelector('[data-slot="continue-group"]')).toBeNull();
    expect(history).toHaveLength(1);
    const changes = host.querySelector<HTMLAnchorElement>('[data-slot="subject-history-changes"]')!;
    const via = new URL(changes.href).searchParams.get('via')!;
    expect(new URL(via, window.location.origin).searchParams.get('cursor')).toBe('page-two');
    expect(host.querySelector('[data-slot="subject-history-stream"]')?.textContent).not.toContain('page-two');
    const historyMore = host.querySelector<HTMLButtonElement>('[data-slot="subject-history-more"]')!;
    historyMore.focus();
    await act(async () => user.keyboard('{Enter}'));
    await flush();
    const continued = {
      data: { id: subject, expectedReader: null, cursor: 'history-two', session: 'history-session' },
    };
    expect(history[1]!.input).toMatchObject(continued);
    await act(async () => history[1]!.resolve({ kind: 'unavailable' }));
    expect(host.querySelector('[data-slot="subject-history-revisions"]')?.textContent).toContain('4');
    const historyRetry = host.querySelector<HTMLButtonElement>('[data-changes-focus="failure"] button')!;
    await act(async () => user.click(historyRetry));
    expect(history[2]!.input).toMatchObject(continued);
    await act(async () => history[2]!.resolve(historyPage(5, 'history-three')));
    expect(host.querySelector('[data-slot="subject-history-revisions"]')?.textContent).toContain('5');
    await act(async () => user.click(host.querySelector<HTMLButtonElement>('[data-slot="subject-history-more"]')!));
    expect(history[3]!.input).toMatchObject({ data: { cursor: 'history-three' } });
    await act(async () => client.removeQueries({ queryKey: sessionQuery.queryKey }));
    await act(async () => history[3]!.resolve(historyPage(6, null)));
    expect(host.querySelector('[data-slot="subject-history-revisions"]')).toBeNull();
    const retry = host.querySelector<HTMLAnchorElement>('[data-slot="subject-history-retry"]')!;
    expect(new URL(retry.href).searchParams.get('node')).toBe('appearances');
    expect(new URL(retry.href).searchParams.get('streamDirection')).toBe('forward');
    window.happyDOM.setWindowSize({ width: 1280, height: 800 });
    expect(window.innerWidth).toBe(1280);
    expect(retry.className).toContain('hitbox-[9px]');
    expect(retry.className).toContain('min-h-7');
    expect(m.changes_title({}, { locale: 'zh-Hans' as never })).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    mock.restore();
    for (const [key, descriptor] of previous)
      descriptor ? Object.defineProperty(globalThis, key, descriptor) : Reflect.deleteProperty(globalThis, key);
    await window.happyDOM.close();
  }
});
