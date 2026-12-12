import { expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { createKernelClient } from '@rezics/client';
import { valueExplanationFixture } from '../src/kernel/fake/value-explanation';
import {
  readAnonymousValueSubject,
  readValueExplanation,
  valueExplanationHref,
} from '../src/features/catalogue/value-explanation';

mock.module('cloudflare:workers', () => ({ env: {} }));

test('the copy destination uses exact anonymous Global selection and its public title', async () => {
  const fixture = valueExplanationFixture();
  const publicRead = structuredClone(fixture.read);
  publicRead.subject.labels = { en: 'Public catalogue title' };
  const requests: Request[] = [];
  let body: unknown = publicRead;
  let status = 200;
  const client = createKernelClient('https://public-catalogue.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json(body, { status });
    }) as typeof fetch,
  });
  const read = () =>
    readValueExplanation(
      fixture.client,
      { ...fixture.address, session: 'viewer-read-token' },
      { authorization: 'Bearer current-viewer', readAnonymousSubject: (id) => readAnonymousValueSubject(client, id) },
    );
  const result = await read();
  if (result.kind !== 'ready') throw new Error('Expected current explanation');
  expect(result.page.publicFactHref).toBe(
    valueExplanationHref({ ...fixture.address, title: 'Public catalogue title' }, 'en'),
  );
  expect(requests).toHaveLength(1);
  expect(requests[0]!.url).toBe(`https://public-catalogue.test/v1/subjects/${fixture.id}`);
  expect(requests[0]!.headers.get('authorization')).toBeNull();
  expect(requests[0]!.headers.get('rezics-session-token')).toBeNull();

  body = { ...publicRead, subject: { ...publicRead.subject, statements: {} } };
  const withdrawn = await read();
  expect(withdrawn.kind === 'ready' && withdrawn.page.statement?.id).toBe(fixture.selected.id);
  expect(withdrawn.kind === 'ready' && withdrawn.page.publicFactHref).toBeUndefined();

  status = 404;
  body = { code: 'not_found' };
  const concealed = await read();
  expect(concealed.kind === 'ready' && concealed.page.publicFactHref).toBeUndefined();

  const anonymous = valueExplanationFixture();
  const alreadyPublic = await readValueExplanation(anonymous.client, anonymous.address);
  expect(alreadyPublic.kind === 'ready' && alreadyPublic.page.publicFactHref).toBeDefined();
  expect(anonymous.calls.filter((call) => call.path === `/v1/subjects/${anonymous.id}`)).toHaveLength(1);
  const anonymousContinuation = await readValueExplanation(anonymous.client, {
    ...anonymous.address,
    expectedReader: null,
    ...(alreadyPublic.kind === 'ready' && alreadyPublic.session ? { session: alreadyPublic.session } : {}),
  });
  expect(anonymousContinuation.kind === 'ready' && anonymousContinuation.page.publicFactHref).toBeDefined();
  expect(anonymous.calls.filter((call) => call.path === `/v1/subjects/${anonymous.id}`)).toHaveLength(2);

  const contextual = valueExplanationFixture();
  const context = '00000000-0000-8000-8000-000000000099';
  contextual.read.subject.context = context;
  const nonGlobal = await readValueExplanation(contextual.client, { ...contextual.address, context });
  expect(nonGlobal.kind === 'ready' && nonGlobal.page.statement?.id).toBe(contextual.selected.id);
  expect(nonGlobal.kind === 'ready' && nonGlobal.page.publicFactHref).toBeUndefined();
});

test('the mounted control copies only the exact address and discards a retired completion', async () => {
  const require = createRequire(import.meta.url);
  const { Window } = await import(createRequire(require.resolve('@puckeditor/core')).resolve('happy-dom'));
  const window = new Window({ url: 'https://site.test/en/old-path?session=private#old' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { act, createElement } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { ValueExplanationPage } = await import('../src/features/catalogue/value-explanation-page');
  const { m } = await import('../src/paraglide/messages.js');
  const fixture = valueExplanationFixture('recorded');
  const result = await readValueExplanation(fixture.client, fixture.address);
  if (result.kind !== 'ready' || !result.page.publicFactHref) throw new Error('Expected publicly disclosed fact');
  const host = window.document.createElement('main') as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const writes: string[] = [];
  let complete: (() => void) | undefined;
  let hold = false;
  let current = true;
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        writes.push(text);
        if (hold) await new Promise<void>((resolve) => (complete = resolve));
      },
    },
  });
  try {
    await act(async () =>
      root.render(createElement(ValueExplanationPage, { result, locale: 'en', isCurrent: () => current })),
    );
    const revision = host.querySelector<HTMLAnchorElement>('a[href$="/changes?revision=2"]')!;
    expect(revision.getAttribute('href')).toBe(`${result.page.href}/changes?revision=2`);
    expect(revision.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(revision.hasAttribute('target')).toBe(false);
    const button = [...host.querySelectorAll('button')].find(
      (control) => control.textContent === m.value_copy_public_link({}, { locale: 'en' }),
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
    const url = new URL(writes[0]!);
    expect(url.href).toBe(new URL(result.page.publicFactHref, window.location.origin).href);
    expect(url.hash).toBe('');
    expect([...url.searchParams.keys()]).toEqual(['property', 'statement', 'context']);
    expect(url.searchParams.get('statement')).toBe(fixture.selected.id);
    expect(host.textContent).toContain(m.value_public_link_copied({}, { locale: 'en' }));

    hold = true;
    await act(async () => {
      button!.click();
      button!.click();
    });
    expect(writes).toHaveLength(2);
    current = false;
    for (const type of ['click', 'auxclick', 'contextmenu']) {
      const event = new window.MouseEvent(type, { bubbles: true, cancelable: true });
      revision.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    await act(async () => complete?.());
    expect(host.textContent).not.toContain(m.value_public_link_copied({}, { locale: 'en' }));
    await act(async () => button!.click());
    expect(writes).toHaveLength(2);
    await act(async () =>
      root.render(createElement(ValueExplanationPage, { result: { kind: 'missing' }, locale: 'en' })),
    );
    expect(host.textContent).not.toContain(m.value_copy_public_link({}, { locale: 'en' }));
    expect(host.querySelector('a[href*="/changes?revision="]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    window.happyDOM.abort();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
