import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { PublicationChange, PublicationOutcome } from '../src/community/publication-controls';
import type { BookRealmHomeRead } from '../src/community/book-realm-placement-read';
import type { PublicationPrepare } from '../src/community/realm-publication-preparation';
import * as start from '../.storybook/react-start';
import { preparationFixture } from './realm-publication-preparation-fixture';

const work = '00000000-0000-4000-8000-000000000001';
const realm = '00000000-0000-4000-8000-000000000002';
const secondRealm = '00000000-0000-4000-8000-000000000005';
const head = '00000000-0000-4000-8000-000000000003';
const withdrawnHead = '00000000-0000-4000-8000-000000000004';

// The Web preload imports the application in beforeAll. Install its DOM and
// server-function boundary before the preload and React DOM capture an SSR host.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/subjects/book/literary' });
const restoreDomGlobals = installReactGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  HTMLInputElement: window.HTMLInputElement,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
// The injected transport is deliberately not evidence of a native production round-trip.
mock.module('../src/community/realm-publication-actions', () => ({
  changeRealmPublication: () => {
    throw new Error('Unexpected native write');
  },
  resolveBookPublicationRealmAddress: () => {
    throw new Error('Unexpected native Space lookup');
  },
  readRealmPublicationPreparation: () => {
    throw new Error('Unexpected native read');
  },
}));

test('Book Realm editor prepares only the fixed work, then publishes, withdraws, and republishes after remount', async () => {
  const { BookRealmPublication, bookPublicationDestination } =
    await import('../src/features/catalogue/book-realm-publication');
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { sessionQuery } = await import('../src/session/query');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
  const previousLocale = getLocale;
  overwriteGetLocale(() => 'en');
  const viewer = { state: 'signed-in', subject: 'fixture-curator', csrfToken: 'fixture-csrf' };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, viewer);
  const container = document.createElement('main');
  document.body.append(container);
  const root = createRoot(container);
  const reads: Parameters<PublicationPrepare>[0][] = [];
  const writes: PublicationChange[] = [];
  const inventoryReads: string[] = [];
  const inventoryScope = { scope: 'same-home', allRealms: 'preparing' } as const;
  const admittedRealms = [
    { realmId: realm, title: 'Realm A' },
    { realmId: secondRealm, title: 'Realm B' },
  ];
  let inventoryValue: Extract<BookRealmHomeRead, { kind: 'read' }>['value'] = {
    ...inventoryScope,
    state: 'ready',
    items: admittedRealms,
    next: null,
  };
  let inventoryGate: Promise<void> | undefined;
  let decision: string | null = null;
  let verdict: 'adopt' | 'withdraw' = 'adopt';
  let deny = false;
  let unavailableWrite = false;
  const prepare: PublicationPrepare = async (input) => {
    reads.push(input);
    return deny ? { kind: 'denied' } : preparationFixture(viewer.subject, () => decision, verdict)(input);
  };
  const send = async (input: PublicationChange): Promise<PublicationOutcome> => {
    writes.push(input);
    if (unavailableWrite) return { kind: 'unavailable' };
    verdict = input.action === 'withdraw' ? 'withdraw' : 'adopt';
    decision = input.action === 'withdraw' ? withdrawnHead : head;
    return { kind: 'saved', head: decision };
  };
  const transport = {
    prepare,
    send,
    async inventory(subject: string, _signal: AbortSignal, cursor?: string): Promise<BookRealmHomeRead> {
      inventoryReads.push(cursor ?? subject);
      if (inventoryGate) await inventoryGate;
      return { kind: 'read', reader: viewer.subject, value: inventoryValue };
    },
  };
  const render = async (key: string) => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <BookRealmPublication key={key} work={work} title="Exact Book" transport={transport} />
        </QueryClientProvider>,
      ),
    );
  };
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find(
      (x) => x.textContent === label || x.getAttribute('aria-label') === label,
    );
  const click = async (label: string) => {
    const target = button(label);
    expect(target?.disabled).toBe(false);
    await act(async () => target!.click());
  };
  const enter = async (value: string) => {
    const input = container.querySelector<HTMLInputElement>('input')!;
    const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set!;
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  };
  const select = async (value: string) => {
    await enter(value);
    const form = container.querySelector<HTMLInputElement>('input')!.form!;
    await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  };
  try {
    expect(bookPublicationDestination('https://elsewhere.test/en/realms/' + realm, window.location.origin)).toBeNull();
    expect(
      bookPublicationDestination('/en/realms/by-address/Example?node=publications', window.location.origin),
    ).toEqual({
      kind: 'address',
      address: 'example',
    });
    expect(bookPublicationDestination('Example', window.location.origin)).toEqual({
      kind: 'address',
      address: 'example',
    });
    expect(bookPublicationDestination('/realms/by-address/not-a-realm/settings', window.location.origin)).toBeNull();
    await render('first');
    const destination = container.querySelector<HTMLInputElement>('input')!;
    expect(button(m.realm_publication_read())?.disabled).toBe(false);
    expect(destination.labels?.[0]?.textContent).toBe(m.realm_publication_destination());
    await select('https://elsewhere.test/en/realms/' + realm);
    expect(reads).toEqual([]);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await select('https://site.test/en/realms/' + realm + '?node=publications');
    expect(reads).toEqual([{ realmId: realm, subjectId: work }]);
    expect(writes).toHaveLength(0);
    expect(container.querySelectorAll('input')).toHaveLength(1);
    const previousPublish = button(m.realm_publication_publish());
    expect(previousPublish?.disabled).toBe(false);
    await enter(secondRealm);
    expect(previousPublish?.isConnected).toBe(false);
    expect(button(m.realm_publication_publish())).toBeUndefined();
    expect(reads).toHaveLength(1);
    expect(writes).toHaveLength(0);
    await select(secondRealm);
    expect(reads.at(-1)).toEqual({ realmId: secondRealm, subjectId: work });
    expect(writes).toHaveLength(0);
    expect(container.textContent).toContain(m.realm_publication_reviewed_here());
    expect(button(realm)?.disabled).toBe(false);
    expect(button(secondRealm)).toBeUndefined();
    await click(realm);
    expect(reads).toEqual([
      { realmId: realm, subjectId: work },
      { realmId: secondRealm, subjectId: work },
      { realmId: realm, subjectId: work },
    ]);
    await click(m.realm_publication_publish());
    expect(container.querySelector('a[href*="node=publications"]')?.getAttribute('href')).toContain(
      `/realms/${realm}?node=publications#realm-publication-${work}`,
    );
    expect(writes[0]).toMatchObject({ realmId: realm, subjectId: work, action: 'publish', ifMatch: null });
    await select(realm);
    await click(m.realm_publication_withdraw());
    expect(writes[1]).toMatchObject({
      realmId: realm,
      subjectId: work,
      action: 'withdraw',
      ifMatch: JSON.stringify(head),
    });
    await render('fresh');
    expect(button(realm)).toBeUndefined();
    await select(realm);
    expect(container.textContent).toContain(m.realm_publication_current_withdrawn());
    expect(writes).toHaveLength(2);
    await click(m.realm_publication_publish());
    expect(writes[2]).toMatchObject({
      realmId: realm,
      subjectId: work,
      action: 'publish',
      ifMatch: JSON.stringify(withdrawnHead),
    });
    expect(inventoryReads).toEqual([]);
    const inventoryPending = Promise.withResolvers<void>();
    inventoryGate = inventoryPending.promise;
    const inventoryButton = button(m.realm_publication_same_home_read())!;
    inventoryButton.focus();
    await click(m.realm_publication_same_home_read());
    expect(inventoryButton.disabled).toBe(false);
    expect(inventoryButton.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(inventoryButton);
    expect(container.textContent).toContain(m.realm_publication_reading());
    await act(async () => inventoryButton.click());
    expect(inventoryReads).toEqual([work]);
    inventoryGate = undefined;
    await act(async () => inventoryPending.resolve());
    expect(inventoryButton.getAttribute('aria-disabled')).not.toBe('true');
    expect(document.activeElement).toBe(inventoryButton);
    expect(button('Realm A')?.disabled).toBe(false);
    await click('Realm B');
    expect(reads.at(-1)).toEqual({ realmId: secondRealm, subjectId: work });
    const beforeRecovery = reads.length;
    unavailableWrite = true;
    await click(m.realm_publication_withdraw());
    expect(writes).toHaveLength(4);
    const remembered = button(realm)!;
    expect(remembered.disabled).toBe(true);
    expect(button('Realm A')?.disabled).toBe(true);
    expect(inventoryButton.disabled).toBe(true);
    await act(async () => remembered.click());
    expect(reads).toHaveLength(beforeRecovery);
    expect(button(m.realm_publication_retry())).toBeDefined();
    unavailableWrite = false;
    await click(m.realm_publication_retry());
    expect(writes).toHaveLength(5);
    expect(writes[4]).toEqual(writes[3]);
    expect(button(realm)?.disabled).toBe(false);
    expect(container.textContent).toContain(m.realm_publication_removed());
    expect(container.querySelector('a[href*="node=publications"]')?.getAttribute('href')).toContain(
      `/realms/${secondRealm}?node=publications#realm-published-heading`,
    );
    expect(button('Realm B')).toBeUndefined();
    inventoryValue = { ...inventoryScope, state: 'preparing' };
    await click(m.realm_publication_same_home_read());
    expect(container.textContent).toContain(m.realm_publication_same_home_unavailable());
    expect(container.textContent).not.toContain(m.realm_publication_same_home_empty());
    expect(container.textContent).toContain(m.realm_publication_removed());
    inventoryValue = { ...inventoryScope, state: 'ready', items: [], next: 'private-position' };
    await click(m.realm_publication_same_home_read());
    expect(container.textContent).not.toContain(m.realm_publication_same_home_empty());
    inventoryValue = { ...inventoryScope, state: 'preparing' };
    await click(m.realm_publication_same_home_next());
    inventoryValue = { ...inventoryScope, state: 'ready', items: [admittedRealms[0]!], next: null };
    await click(m.realm_shelf_retry());
    expect(button(m.realm_publication_same_home_next())).toBeUndefined();
    expect(button('Realm A')).toBeDefined();
    expect(button('Realm B')).toBeUndefined();
    expect(inventoryReads).toEqual([work, work, work, 'private-position', 'private-position']);
    expect(writes).toHaveLength(5);
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, { ...viewer, subject: 'another-curator' });
    });
    expect(button(realm)).toBeUndefined();
    expect(button(secondRealm)).toBeUndefined();
    expect(button('Realm A')).toBeUndefined();
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, viewer);
    });
    await render('no-authority');
    deny = true;
    await select(realm);
    expect(container.textContent).toContain(m.realm_publication_check_denied());
    expect(container.textContent).not.toContain(m.realm_publication_denied());
    expect(button(m.realm_publication_publish())).toBeUndefined();
    expect(writes).toHaveLength(5);
  } finally {
    await act(async () => root.unmount());
    overwriteGetLocale(previousLocale);
    client.clear();
    await window.happyDOM.close();
    restoreDomGlobals();
  }
});
