import { awaitVisibleRead } from './support/await-visible-read';
import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { subjectOfferFixture as offer } from '../src/kernel/fake/subject-offers';
import type { SubjectOffersData, SubjectOffersInput } from '../src/checkout/subject-offers';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/subjects/example' });
const restoreDomGlobals = installReactGlobals(
  window,
  {
    ShadowRoot: window.ShadowRoot,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    getComputedStyle: window.getComputedStyle.bind(window),
  },
  { preserveWritability: true },
);
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const alternative = { ...offer, id: '0192f3a0-6c1e-7b2a-9d4e-000000000099', revision: offer.revision + 1 };
const page: SubjectOffersData = {
  kind: 'ready',
  offers: [offer, alternative],
  next: 'native/+?=#cursor',
  projectionState: 'ready',
};
const calls: SubjectOffersInput[] = [];
let currentSignal: AbortSignal;
let read = async (): Promise<SubjectOffersData> => page;
mock.module('../src/checkout/subject-offers', () => ({
  readSubjectOffers: ({ data, signal }: { data: SubjectOffersInput; signal: AbortSignal }) => {
    calls.push(data);
    currentSignal = signal;
    return read();
  },
}));
const { LoadingFeedbackProvider } = await import('@rezics/ui/loading-feedback');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createRoot } = await import('react-dom/client');
const { CurrentSubjectOffersRegion: SubjectOffersRegion } = await import('../src/routes/-subject-purchase');
const { browserObservation } = await import('../src/session/index');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
afterAll(async () => {
  restoreDomGlobals();
  await window.happyDOM.close();
});

test('current page: local choices emit no reads and retire on equal replacements pages credentials origins and exposure without reviving A/B/A', async () => {
  setLocale('en', { reload: false });
  const client = new QueryClient();
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let context = { subjectId: offer.targetSubjectId, subjectType: 'work', locale: 'en' };
  const observe = (state = 'signed-in', subject = 'reader-a') =>
    client.setQueryData(['session'], { state, subject, csrfToken: null });
  const exposureKey = () => {
    const viewer = browserObservation(client).getSnapshot();
    if (viewer.state !== 'signed-in') throw new Error('Missing viewer');
    return viewerExposureQuery(viewer.observation).queryKey;
  };
  const grants = { subject: 'reader-a', admitted: ['purchases'] };
  const progress = () => host.querySelector('[role="progressbar"]');
  const render = () =>
    root.render(
      <QueryClientProvider client={client}>
        <LoadingFeedbackProvider label="Loading">
          <SubjectOffersRegion {...context} />
        </LoadingFeedbackProvider>
      </QueryClientProvider>,
    );
  const flush = async (change = () => {}) => {
    await act(async () => {
      change();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  };
  const click = async (label: string) =>
    flush(() => {
      const button = [...host.querySelectorAll('button')].find((node) => node.textContent === label);
      expect(button).toBeDefined();
      button!.click();
    });
  const rows = () => host.querySelectorAll('[data-content-item-slot="title"]').length;
  const choose = async () => {
    await flush(() => host.querySelector('li button')!.click());
    expect(host.querySelector('[data-offer-inspection]')).not.toBeNull();
  };
  const noSelection = () => {
    expect(
      host.querySelector('[data-offer-inspection], [data-offer-comparison], button[aria-pressed="true"]'),
    ).toBeNull();
  };
  try {
    observe();
    await flush(render);
    await flush();
    expect(rows()).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.credentialMode).toBe('session');
    const key = client.getQueryCache().findAll({ queryKey: ['subject-offers'] })[0]!.queryKey;
    const directory = Promise.withResolvers<SubjectOffersData>();
    read = () => directory.promise;
    host.querySelector('details')!.open = true;
    await choose();
    const focused = host.querySelector('[data-offer-inspection] h2')!;
    expect(window.document.activeElement).toBe(focused);
    await flush(() => void client.refetchQueries({ queryKey: key, exact: true }));
    expect(calls).toHaveLength(2);
    expect(rows()).toBe(2);
    expect(window.document.activeElement).toBe(focused);
    expect(progress()).toBeNull();
    await flush(() => directory.resolve(page));
    noSelection();
    read = async () => page;
    await choose();
    const beforeChoice = calls.length;
    await flush(() => observe());
    const exposure = Promise.withResolvers<typeof grants>();
    await flush(() => {
      client.setQueryData(exposureKey(), grants);
      client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: [] });
      void client.fetchQuery({ queryKey: exposureKey(), queryFn: () => exposure.promise });
    });
    const inspection = host.querySelector('[data-offer-inspection]');
    expect(inspection).not.toBeNull();
    expect(progress()).toBeNull();
    await flush(() => exposure.resolve({ ...grants, admitted: ['personal_library', 'purchases'] }));
    expect(host.querySelector('[data-offer-inspection]')).toBe(inspection);
    expect(calls).toHaveLength(beforeChoice);
    await flush(() => host.querySelector('li button[aria-pressed]')!.click());
    await flush(() => host.querySelectorAll('li button[aria-pressed]')[1]!.click());
    await click(m.subject_choice_compare());
    expect(host.querySelector('[data-offer-comparison]')).not.toBeNull();
    expect(calls).toHaveLength(beforeChoice);
    const equal = client.getQueryData(key);
    await flush(() => client.setQueryData(key, equal));
    noSelection();
    await choose();
    await flush(() => {
      client.setQueryData(key, { ...page, offers: [alternative] });
      client.setQueryData(key, equal);
    });
    noSelection();
    await choose();
    await flush(() => {
      client.removeQueries({ queryKey: key, exact: true });
      client.setQueryData(key, equal);
    });
    noSelection();
    await choose();
    await flush(() => {
      window.history.pushState({}, '', '/en/subjects/other');
      window.dispatchEvent(new window.PopStateEvent('popstate'));
      window.history.pushState({}, '', '/en/subjects/example');
      window.dispatchEvent(new window.PopStateEvent('popstate'));
    });
    noSelection();
    await choose();
    await flush(() => window.dispatchEvent(new window.Event('pagehide')));
    await flush(() => window.dispatchEvent(new window.Event('pageshow')));
    noSelection();
    expect(calls).toHaveLength(beforeChoice);
    await choose();
    read = async () => {
      if (calls.at(-1)?.cursor === page.next) return { ...page, offers: [], next: 'next-window' };
      throw new Error('Second window interrupted');
    };
    await click(m.subject_purchase_next());
    await awaitVisibleRead(() => !!host.textContent?.includes(m.subject_purchase_unavailable()));
    expect(calls.slice(beforeChoice).map((input) => input.cursor)).toEqual([page.next, 'next-window']);
    expect(rows()).toBe(0);
    noSelection();
    expect(host.textContent).toContain(m.subject_purchase_unavailable());
    const retry = Promise.withResolvers<SubjectOffersData>();
    read = () => retry.promise;
    await click(m.subject_purchase_retry());
    expect(progress()).not.toBeNull();
    expect(host.textContent).toContain(m.subject_purchase_unavailable());
    await flush(() => retry.resolve(page));
    expect(progress()).toBeNull();
    expect(calls.at(-1)!.cursor).toBe('next-window');
    expect(rows()).toBe(2);
    expect(host.textContent).not.toContain(m.subject_purchase_next());
    read = async () => page;
    await click(m.subject_purchase_restart());
    await flush();
    expect(calls.at(-1)!.cursor).toBeUndefined();
    for (const change of [
      () => {
        observe('signed-in', 'reader-b');
        observe();
      },
      () => {
        client.setQueryData(exposureKey(), { ...grants, admitted: [] });
        client.setQueryData(exposureKey(), grants);
      },
      () =>
        client.setQueryData(['session'], {
          state: 'signed-in',
          subject: 'reader-a',
          csrfToken: 'replacement-credential',
        }),
      () => {
        context = { ...context, subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000099' };
        render();
      },
      () => {
        context = { ...context, locale: 'fr' };
        render();
      },
    ]) {
      await choose();
      const next = Promise.withResolvers<SubjectOffersData>();
      read = () => next.promise;
      await click(m.subject_purchase_next({}, { locale: context.locale as 'en' | 'fr' }));
      const signal = currentSignal;
      expect(rows()).toBe(2);
      expect(progress()).not.toBeNull();
      await flush(() => host.querySelector('li button')!.click());
      noSelection();
      read = async () => page;
      await flush(change);
      await flush();
      expect(signal.aborted).toBe(true);
      expect(progress()).toBeNull();
      expect(rows()).toBe(2);
      expect(calls.at(-1)!.cursor).toBeUndefined();
      noSelection();
      await flush(() => next.resolve({ kind: 'denied', status: 403, code: null }));
      expect(rows()).toBe(2);
    }
    const beforeDenial = calls.length;
    await flush(() => client.setQueryData(exposureKey(), { ...grants, admitted: [] }));
    expect(rows()).toBe(0);
    expect(host.querySelector('[data-slot="subject-buy"]')).toBeNull();
    expect(calls).toHaveLength(beforeDenial);
    await flush(() => observe('unavailable'));
    const before = calls.length;
    expect(rows()).toBe(0);
    await flush();
    expect(calls).toHaveLength(before);
    read = async () => ({ kind: 'denied', status: 403, code: null });
    await flush(() => observe());
    await flush();
    expect(calls).toHaveLength(before + 1);
    expect(host.textContent).toContain(m.subject_purchase_denied({}, { locale: 'fr' }));
    expect(calls.every((input) => input.credentialMode === 'session')).toBe(true);
    const empty = Promise.withResolvers<SubjectOffersData>();
    read = () => empty.promise;
    await flush(() => observe('signed-out'));
    await flush();
    expect(calls.at(-1)!.credentialMode).toBe('anonymous');
    expect(host.children).toHaveLength(0);
    await flush(() => empty.resolve({ ...page, offers: [], next: null }));
    expect(host.textContent).toBe('');
  } finally {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  }
});
