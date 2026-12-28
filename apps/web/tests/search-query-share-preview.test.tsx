import { afterAll, beforeEach, expect, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest } from '../src/search/search-request';
import { act } from 'react';
import { QuerySharePreview } from '../src/search/query-share-preview';
import type { QueryShare } from '../src/search/query-share';
import { m } from '../src/paraglide/messages.js';
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library?cursor=private#search?q=draft' });
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
}))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { createRoot } = await import('react-dom/client');
const host = document.createElement('main');
document.body.append(host);
const root = createRoot(host);
afterAll(async () => {
  await act(async () => root.unmount());
  window.happyDOM.abort();
});
const share: QueryShare = {
  viewer: 'anonymous',
  action: 'allowed',
  reason: 'ready',
  document: { text: '"complete text"', filter: null, languages: ['ja', 'en'], sort: null },
  parameters: 'q=%22complete+text%22&language=ja&language=en',
  selections: [],
};
const button = (text: string) =>
  [...document.body.querySelectorAll('button')].find((node) => node.textContent === text)!;
const action = m.search_share_action({}, { locale: 'en' });
const click = async (text: string) => {
  await act(async () => {
    button(text).focus();
    button(text).click();
  });
};

const client = new QueryClient();
const session = { state: 'signed-in', subject: 'reader', csrfToken: null };
const mount = (prepare: (signal: AbortSignal) => Promise<QueryShare>, key = 'visit', locale = 'en', changed = true) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <QuerySharePreview key={key} locale={locale} changed={changed} prepare={prepare} />
      </QueryClientProvider>,
    ),
  );
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const clipboard = (writeText: (url: string) => Promise<void>) =>
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
const elsewhere = document.createElement('button');
document.body.append(elsewhere);
beforeEach(async () => {
  await act(async () => root.render(null));
  client.setQueryData(['session'], session);
});

test('complete executed preview visit keeps draft edits separate, copies and reopens, then deliberately selects refused copy', async () => {
  let copied = '';
  let preparations = 0;
  const prepare = async () => {
    preparations++;
    return share;
  };
  clipboard(async (url) => {
    copied = url;
  });
  await mount(prepare);
  await click(action);
  expect(document.body.textContent).toContain(m.search_share_draft({}, { locale: 'en' }));
  expect(document.body.textContent).toContain('"complete text"');
  expect(document.activeElement?.closest('[role=dialog]')).toBe(document.querySelector('[data-search-link-preview]'));
  await mount(prepare, 'visit', 'en', false);
  expect(preparations).toBe(1);
  expect(document.body.textContent).toContain(m.search_share_executed({}, { locale: 'en' }));
  const preview = document.querySelector<HTMLInputElement>('[data-search-link-preview] input')!;
  expect(preview.readOnly).toBe(true);
  expect(preview.value).toBe('https://site.test/en/search?' + share.parameters);
  expect(preview.value).not.toContain('private');
  await click('Copy link');
  expect(copied).toBe(preview.value);
  expect(copied).toBe('https://site.test/en/search?' + share.parameters);
  expect(document.body.textContent).toContain('Link copied.');
  const url = new URL(copied);
  const request = discoveryRequest(
    searchLoaderDeps({ q: url.searchParams.get('q'), language: url.searchParams.getAll('language') }),
    ['fr'],
  );
  expect(request.text).toBe(share.document!.text);
  expect(request.languages).toEqual(['ja', 'en']);
  expect(request.cursor).toBeUndefined();
  clipboard(async () => {
    throw new Error('refused');
  });
  await click('Copy link');
  expect(document.body.textContent).toContain(m.search_share_refused({}, { locale: 'en' }));
  expect(document.activeElement).toBe(button('Copy link'));
  await click('Select link');
  const fallback = document.querySelector<HTMLInputElement>('[data-search-link-preview] input')!;
  expect(document.activeElement).toBe(fallback);
  expect(fallback.value).toBe(copied);
  expect(fallback.selectionEnd).toBe(copied.length);
  await act(async () => fallback.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(document.querySelector('[data-search-link-preview][data-open]')).toBeNull();
  expect(document.activeElement).toBe(button(action));
});

test('missing clipboard leaves the exact link selectable and retry retires a conflicting projection', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  let current = share;
  await mount(async () => current);
  await click(action);
  await click('Copy link');
  expect(document.body.textContent).toContain(m.search_share_refused({}, { locale: 'en' }));
  await click('Select link');
  const field = document.querySelector<HTMLInputElement>('[data-search-link-preview] input')!;
  expect(document.activeElement).toBe(field);
  expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe(
    'https://site.test/en/search?' + share.parameters,
  );
  current = { ...share, parameters: share.parameters + '&cursor=private' };
  await click('Prepare again');
  expect(document.body.textContent).toContain(m.search_share_unavailable({}, { locale: 'en' }));
  expect(document.querySelector<HTMLInputElement>('[data-search-link-preview] input')).toBeNull();
  expect(button('Copy link')).toBeUndefined();
  expect(button('Select link')).toBeUndefined();
});

test('synchronous duplicate commands dispatch once; retry preserves context and close aborts preparation', async () => {
  const preparation = deferred<QueryShare>();
  let calls = 0;
  let signal!: AbortSignal;
  await mount((value) => {
    signal = value;
    calls++;
    return calls === 1 ? Promise.resolve(share) : preparation.promise;
  });
  await act(async () => {
    button(action).click();
    button(action).click();
  });
  expect(calls).toBe(1);
  const writing = deferred<void>();
  let writes = 0;
  clipboard(() => {
    writes++;
    return writing.promise;
  });
  await act(async () => {
    button('Copy link').click();
    button('Copy link').click();
    button('Prepare again').click();
  });
  expect(writes).toBe(1);
  expect(calls).toBe(1);
  expect(document.body.textContent).toContain('Copying link');
  await act(async () => writing.resolve());
  await act(async () => {
    button('Prepare again').click();
    button('Prepare again').click();
  });
  expect(calls).toBe(2);
  expect(document.body.textContent).toContain('"complete text"');
  expect(button('Copy link').disabled).toBe(true);
  await click('Close preview');
  expect(signal.aborted).toBe(true);
  await click(action);
  await act(async () => preparation.resolve(share));
  expect(calls).toBe(3);
  expect(document.body.textContent).toContain('"complete text"');
});

for (const replacement of ['reader', 'request', 'locale', 'unmount', 'close'] as const) {
  test(`${replacement} retirement rejects late preparation and clipboard work without focus recovery`, async () => {
    const replace = async (prepare: () => Promise<QueryShare>) => {
      if (replacement === 'reader') await act(async () => client.setQueryData(['session'], { ...session }));
      else if (replacement === 'close') await click('Close preview');
      else if (replacement === 'unmount') await act(async () => root.render(null));
      else
        await mount(
          prepare,
          replacement === 'request' ? 'replacement' : 'visit',
          replacement === 'locale' ? 'fr' : 'en',
        );
    };
    const preparation = deferred<QueryShare>();
    let signal!: AbortSignal;
    const prepare = (value: AbortSignal) => {
      signal = value;
      return preparation.promise;
    };
    await mount(prepare);
    await click(action);
    await replace(async () => share);
    expect(signal.aborted).toBe(true);
    elsewhere.focus();
    await act(async () => preparation.resolve(share));
    expect(document.querySelector('[data-search-link-preview][data-open]')).toBeNull();
    expect(document.activeElement).toBe(elsewhere);
    // A new visit can issue one write; neither successful nor refused late completion revives it.
    for (const refused of [false, true]) {
      await act(async () => root.render(null));
      await mount(async () => share);
      await click(action);
      const writing = deferred<void>();
      let writes = 0;
      clipboard(() => {
        writes++;
        return writing.promise;
      });
      await click('Copy link');
      await replace(async () => share);
      elsewhere.focus();
      await act(async () => (refused ? writing.reject(new Error('refused')) : writing.resolve()));
      expect(writes).toBe(1);
      expect(document.querySelector('[data-search-link-preview][data-open]')).toBeNull();
      expect(document.activeElement).toBe(elsewhere);
    }
  });
}

test('an asynchronous refusal leaves focus on the link selected by the reader', async () => {
  const writing = deferred<void>();
  clipboard(() => writing.promise);
  await mount(async () => share);
  await click(action);
  await click('Copy link');
  const field = document.querySelector<HTMLInputElement>('[data-search-link-preview] input')!;
  field.focus();
  await act(async () => writing.reject(new Error('refused')));
  expect(document.activeElement).toBe(field);
  await click('Close preview');
  expect(document.activeElement).toBe(button(action));
});

test('native private, unsupported, oversized and unavailable advice remains distinct and retryable', async () => {
  const explanations = {
    private_context: 'private conditions',
    unsupported: 'cannot be shared in a link',
    oversized: 'too large for a link',
    unavailable: 'Sharing is unavailable',
  };
  for (const [reason, explanation] of Object.entries(explanations)) {
    await mount(
      async () => ({
        ...share,
        reason: reason as QueryShare['reason'],
        action: reason === 'unavailable' ? 'unavailable' : 'disabled',
        parameters: null,
      }),
      reason,
    );
    await click(action);
    expect(document.body.textContent).toContain(explanation);
    expect(document.body.textContent).toContain('"complete text"');
    expect(document.querySelector<HTMLInputElement>('[data-search-link-preview] input')).toBeNull();
    expect(button('Copy link')).toBeUndefined();
    await click('Prepare again');
    expect(document.body.textContent).toContain(explanation);
  }
});
