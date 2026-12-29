import './support/ensure-document.ts';
import { expect, mock, test } from 'bun:test';
import { act, createElement as h } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import * as session from '../src/session/query';
import definitions from '../src/kernel/recorded/definitions-release.json';
import { peopleFactsExample } from '../src/stories/subjects/people/people-facts-examples';
import { personGroups, personScalarFields } from '../src/features/catalogue/person-reader/model';
import {
  admitFacts,
  factAddress,
  factVisitBounds,
  sameFactReading,
} from '../src/features/catalogue/people-facts/model';
import type { ValueRequest } from '../src/features/catalogue/value-address';
import { readValueExplanation, type ValueRead } from '../src/features/catalogue/value-explanation';
import type { ProfileReading } from '../src/features/catalogue/person-reader/contract';

let read: (request: ValueRequest) => Promise<ValueRead> = async () => ({ kind: 'unavailable' });
const requests: ValueRequest[] = [];
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
// The mounted fixture supplies an anonymous observation; native session receiving remains in its own suite.
const anonymousSession = {
  ...session,
  useSession: () => ({ state: 'signed-out' as const, csrfToken: null, subject: null }),
};
mock.module('../src/session/query', () => anonymousSession);
mock.module('../src/features/catalogue/value-explanation-actions', () => ({
  loadValueExplanation: ({ data }: { data: ValueRequest }) => {
    requests.push(data);
    return read(data);
  },
}));
const { PageVisitBinding } = await import('../src/subject/page-visit-binding');
const { PersonReader, PersonOverview } = await import('../src/features/catalogue/person-reader/reader');
const { CharacterReader, CharacterOverview } = await import('../src/features/pages/showcase-people/character');
const { m } = await import('../src/paraglide/messages.js');

async function mounted(character = false, overview = false) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/profile' });
  const keys = [
    'window',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'scrollTo',
    'document',
    'navigator',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLButtonElement',
    'Document',
    'ShadowRoot',
    'ResizeObserver',
    'Element',
    'Node',
    'MutationObserver',
    'getComputedStyle',
    'IS_REACT_ACT_ENVIRONMENT',
  ];
  const previous = keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  for (const key of keys)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value:
        key === 'window'
          ? window
          : key === 'IS_REACT_ACT_ENVIRONMENT'
            ? true
            : ['scrollTo', 'requestAnimationFrame', 'cancelAnimationFrame'].includes(key)
              ? window[key].bind(window)
              : window[key],
    });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-out', csrfToken: null, subject: null });
  const fixture = peopleFactsExample(character);
  let source = {};
  let reading: ProfileReading = {
    public: fixture.read,
    release: fixture.release,
    documents: fixture.documents,
    locale: 'en',
  };
  const draw = () =>
    act(async () => {
      const body = overview
        ? h(character ? CharacterOverview : PersonOverview, { ...reading, source, viewer: null })
        : h(character ? CharacterReader : PersonReader, reading);
      root.render(h(QueryClientProvider, { client }, h(PageVisitBinding, { children: body })));
    });
  const click = (element: Element) =>
    act(async () => {
      element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 0 }));
    });
  const button = (text: string, within: ParentNode = host) =>
    Array.from(within.querySelectorAll('button')).find((element) => element.textContent === text)!;
  await draw();
  return {
    host,
    window,
    fixture,
    client,
    draw,
    click,
    button,
    preferences(reader: ProfileReading['reader']) {
      reading = { ...reading, reader };
    },
    replace(publicRead = structuredClone(fixture.read)) {
      source = {};
      reading = { ...reading, public: publicRead };
    },
    async close() {
      await act(async () => root.unmount());
      client.clear();
      window.happyDOM.abort();
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

test('each fact field keeps its page and filter when another field opens or closes', async () => {
  const page = await mounted();
  try {
    const { host, fixture, click, button, window } = page;
    const next = structuredClone(fixture.read);
    const languages = next.subject.statements['schema:knowsLanguage']!;
    const language = () => host.querySelector('[id="profile-fact-schema%3AknowsLanguage"]')!.parentElement!;
    expect(button(m.people_facts_browse(), language())).toBeUndefined();
    languages.push({ ...languages[0]!, id: '00000000-0000-4000-8000-000000000099' });
    page.replace(next);
    await page.draw();
    const occupation = host.querySelector('[id="profile-fact-wdt%3AP106"]')!.parentElement!;
    await click(button(m.people_facts_browse(), occupation));
    await click(button(m.people_facts_next(), occupation));
    expect(window.document.activeElement).toBe(occupation.querySelector('h4'));
    const input = occupation.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, 'nothing here');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(occupation.textContent).toContain(m.people_facts_empty());
    await click(button(m.people_facts_browse(), language()));
    expect(language().querySelector('input')).not.toBeNull();
    expect(button(m.people_facts_next(), language())).toBeUndefined();
    expect(occupation.querySelector('input')?.value).toBe('nothing here');
    expect(occupation.textContent).toContain(m.people_facts_empty());
    await click(button(m.people_facts_reset(), occupation));
    expect(occupation.textContent).toContain('Condition 21');
    await click(button(m.people_facts_collapse(), occupation));
    expect(button(m.people_facts_collapse(), language()).getAttribute('aria-expanded')).toBe('true');
    expect(occupation.querySelector('li[hidden]')).toBeNull();
    expect(occupation.textContent).toContain('最初 العربية');
    expect(button(m.people_facts_next(), occupation)).toBeUndefined();
    expect(occupation.querySelector('input')).toBeNull();
  } finally {
    await page.close();
  }
});

test('Person and Character overviews retain facts, selection and evidence through first preferences, then retire on replacement', async () => {
  for (const character of [false, true]) {
    const page = await mounted(character, true);
    try {
      const { host, fixture, click, button, window } = page;
      fixture.rows[21]!.qualifiers.push({
        property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '+1', unit: '1' } },
      });
      page.replace(fixture.read);
      await page.draw();
      requests.length = 0;
      const field = host.querySelector(`[id="profile-fact-${encodeURIComponent(fixture.property)}"]`)!.parentElement!;
      const disclosure = field.closest('details');
      if (disclosure)
        await act(async () => {
          disclosure.open = true;
          disclosure.dispatchEvent(new window.Event('toggle'));
        });
      expect(field.querySelectorAll('li[data-statement]')).toHaveLength(20);
      expect(field.textContent).toContain('Condition 2');
      expect(field.textContent).toContain('最初 العربية');
      expect(field.textContent).toContain('https://example.org/biography');
      await click(button(m.people_facts_browse(), field));
      await click(button(m.people_facts_next(), field));
      expect(field.textContent).toContain('Condition 21');
      expect(field.textContent).not.toContain('Condition 22');
      expect(field.textContent).not.toContain('Condition 43');
      const input = field.querySelector('input')!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
        setter.call(input, 'no such visible value');
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
      expect(field.textContent).toContain(m.people_facts_empty());
      await click(button(m.people_facts_reset(), field));
      expect(field.querySelectorAll('li[hidden]')).toHaveLength(0);
      expect(requests).toHaveLength(0);
      let address: ValueRequest | undefined;
      read = async (request) => {
        address = request;
        return { kind: 'denied' };
      };
      const origin = field.querySelector('a[href*="/value?"]') as HTMLAnchorElement;
      origin.focus();
      const modified = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true, button: 0 });
      await act(async () => {
        origin.dispatchEvent(modified);
      });
      expect(modified.defaultPrevented).toBe(false);
      expect(requests).toHaveLength(0);
      await click(origin);
      expect(address).toMatchObject({
        id: fixture.read.subject.id,
        property: fixture.property,
        statement: fixture.rows[20]!.id,
        context: fixture.read.subject.context,
        locale: 'en',
        expectedReader: null,
      });
      expect(host.querySelectorAll('[data-slot="people-fact-visit"]')).toHaveLength(1);
      expect(host.querySelector('h1')).toBeNull();
      expect(host.textContent).toContain(m.value_denied());
      expect(window.document.activeElement?.getAttribute('data-slot')).toBe('people-fact-visit');
      const inspection = host.querySelector('[data-slot="people-fact-visit"]');
      page.preferences({ spoilerLevel: 2, suitability: 'show' });
      await page.draw();
      expect(host.querySelector('[data-slot="people-fact-visit"]')).toBe(inspection);
      expect(field.textContent).toContain('Condition 21');
      expect(field.textContent).toContain('Condition 22');
      expect(field.textContent).toContain('https://example.org/biography');
      expect(requests).toHaveLength(1);
      if (disclosure)
        await act(async () => {
          disclosure.open = false;
          disclosure.dispatchEvent(new window.Event('toggle'));
        });
      await act(async () => {
        window.document.activeElement!.dispatchEvent(
          new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        );
      });
      expect(window.document.activeElement).toBe(origin);
      if (disclosure) expect(disclosure.open).toBe(true);
      expect(field.textContent).toContain('Condition 21');
      expect(field.querySelector('input')?.value).toBe('');
      let finish!: (result: ValueRead) => void;
      read = () => new Promise((resolve) => (finish = resolve));
      await click(origin);
      const oldReturn = button(m.people_facts_return());
      page.preferences({ spoilerLevel: 2, suitability: 'blur' });
      await page.draw();
      page.preferences({ spoilerLevel: 2, suitability: 'show' });
      await page.draw();
      await act(async () => finish({ kind: 'denied' }));
      await click(oldReturn);
      expect(host.querySelector('[data-slot="people-fact-visit"]')).toBeNull();
      expect(host.textContent).not.toContain('Condition 21');
      page.replace();
      await page.draw();
      read = async () => ({ kind: 'unavailable' });
      await click(host.querySelector('a[href*="/value?"]')!);
      expect(host.textContent).toContain(m.value_error());
      expect(host.textContent).not.toContain(m.value_denied());
    } finally {
      await page.close();
    }
  }
});

test('exact currentness loss returns to the field; held results cannot survive source A-B-A or browser replacement', async () => {
  const page = await mounted();
  try {
    const { host, fixture, click, window } = page;
    read = async () => ({
      kind: 'ready',
      page: {
        id: fixture.read.subject.id,
        title: { text: 'Person', lang: undefined },
        typeLabel: { text: 'Person', lang: undefined },
        propertyLabel: { text: 'Occupation', lang: undefined },
        href: '/en/profile',
        context: fixture.read.subject.context,
        related: {},
        labels: {},
        absence: 'not-selected',
      },
    });
    const field = host.querySelector(`[id="profile-fact-${encodeURIComponent(fixture.property)}"]`)!.parentElement!;
    await click(field.querySelector('a[href*="/value?"]')!);
    expect(host.textContent).toContain(m.value_not_selected());
    expect(field.textContent).toContain(m.people_facts_changed());
    await click(page.button(m.people_facts_return()));
    expect(window.document.activeElement?.id).toBe(`profile-fact-${encodeURIComponent(fixture.property)}`);
    let finish: ((value: ValueRead) => void) | undefined;
    read = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await click(field.querySelector('a[href*="/value?"]')!);
    const heldReturn = page.button(m.people_facts_return());
    page.replace();
    await page.draw();
    page.replace(fixture.read);
    await page.draw();
    await act(async () => finish!({ kind: 'denied' }));
    await click(heldReturn);
    expect(host.querySelector('[data-slot="people-fact-visit"]')).toBeNull();
    expect(host.textContent).not.toContain(m.value_denied());
    read = async () => ({ kind: 'unavailable' });
    await click(host.querySelector('a[href*="/value?"]')!);
    expect(host.textContent).toContain(m.value_error());
    await act(async () =>
      page.client.setQueryData(['session'], {
        state: 'signed-in',
        subject: crypto.randomUUID(),
        csrfToken: 'A'.repeat(22),
      }),
    );
    expect(host.querySelector('[data-slot="people-fact-visit"]')).toBeNull();
  } finally {
    await page.close();
  }
});

test('native withheld inspection and missing target disclosure do not expose an alternate view', async () => {
  const page = await mounted();
  try {
    const { fixture, host, click } = page;
    const first = fixture.rows[0]!;
    first.qualifiers.push({
      property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
      value: { type: 'value', content: { amount: '+1', unit: '1' } },
    });
    page.replace();
    await page.draw();
    let calls = 0;
    const native = createKernelClient('https://people-facts.test', {
      fetch: (async (input, init) => {
        calls++;
        const request = input instanceof Request ? input : new Request(String(input), init);
        return new URL(request.url).pathname === `/v1/subjects/${fixture.read.subject.id}`
          ? Response.json(fixture.read)
          : Response.json({ code: 'overloaded' }, { status: 503 });
      }) as typeof fetch,
    });
    read = (request) => readValueExplanation(native, request);
    let row = host.querySelector(`[data-statement="${first.id}"]`)!;
    expect(row.textContent).not.toContain('最初 العربية');
    expect(row.querySelector('a[href*="/value?"]')).toBeNull();
    await click(row.querySelector('[data-slot="spoiler-blur-toggle"]')!);
    const origin = row.querySelector('a[href*="/value?"]')!;
    await click(origin);
    expect(host.textContent).toContain(m.value_withheld());
    expect(calls).toBe(1);
    await click(page.button(m.people_facts_return()));
    expect(host.querySelector('[data-slot="people-fact-visit"]')).toBeNull();
    expect(host.ownerDocument.activeElement).toBe(origin);
    expect(row.querySelector('a[href*="/value?"]')).toBe(origin);
    page.replace();
    await page.draw();
    row = host.querySelector(`[data-statement="${first.id}"]`)!;
    expect(row.querySelector('a[href*="/value?"]')).toBeNull();
    first.qualifiers.pop();
    delete fixture.read.related[fixture.occupation];
    page.replace();
    await page.draw();
    row = host.querySelector(`[data-statement="${first.id}"]`)!;
    await click(row.querySelector('a[href*="/value?"]')!);
    const inspection = host.querySelector('[data-slot="people-fact-visit"]')!;
    expect(inspection.textContent).toContain(m.candidate_value_unavailable());
    expect(inspection.innerHTML).not.toContain(fixture.occupation);
  } finally {
    await page.close();
  }
});

test('whole admission and native-compatible composition charge actual calls and bytes at three unrelated history scales', async () => {
  const charges: unknown[] = [];
  for (const scale of [64, 512, 4096]) {
    const page = await mounted();
    try {
      const fixture = page.fixture;
      const reading = { public: fixture.read, release: fixture.release, locale: 'en', documents: fixture.documents };
      const fields = [
        ...personScalarFields(fixture.release, fixture.read),
        ...personGroups(fixture.release, fixture.read, 'en').flatMap((group) => group.fields.map((field) => field.id)),
      ];
      const projection = admitFacts(reading, fields)!;
      expect(projection.fields[fixture.property]).toHaveLength(43);
      const subjects = new Map(
        Array.from({ length: scale }, (_, index) => [`unrelated-${index}`, { obsolete: 'old'.repeat(1024) }]),
      );
      const history = new Map(Array.from({ length: scale }, (_, index) => [index + 100, 'obsolete'.repeat(1024)]));
      const calls: string[] = [];
      let decoded = 0;
      const native = createKernelClient('https://people-facts.test', {
        fetch: (async (input, init) => {
          const request = input instanceof Request ? input : new Request(String(input), init);
          const url = new URL(request.url);
          calls.push(url.pathname);
          let body: unknown = { code: 'overloaded' };
          let status = 503;
          if (url.pathname === `/v1/subjects/${fixture.read.subject.id}`) {
            body = fixture.read;
            status = 200;
          } else if (url.pathname.includes('/definitions/releases/')) {
            body = definitions;
            status = 200;
          } else if (url.pathname.endsWith('/candidates')) {
            body = { candidates: [], adoption: null, next: null };
            status = 200;
          }
          const encoded = JSON.stringify(body);
          decoded += new TextEncoder().encode(encoded).byteLength;
          return new Response(encoded, { status, headers: { 'content-type': 'application/json' } });
        }) as typeof fetch,
      });
      read = (request) => readValueExplanation(native, request);
      const field = page.host.querySelector(
        `[id="profile-fact-${encodeURIComponent(fixture.property)}"]`,
      )!.parentElement!;
      await page.click(page.button(m.people_facts_browse(), field));
      await page.click(page.button(m.people_facts_next(), field));
      await page.click(page.button(m.people_facts_previous(), field));
      expect(calls).toHaveLength(0);
      const origin = field.querySelector('a[href*="/value?"]') as HTMLAnchorElement;
      origin.focus();
      await page.click(origin);
      expect(page.host.textContent).toContain(m.value_not_returned());
      expect(page.host.textContent).toContain(m.value_change_unavailable());
      await page.click(page.button(m.people_facts_return()));
      expect(page.window.document.activeElement).toBe(origin);
      expect(calls).toHaveLength(4);
      expect(subjects.size).toBe(scale);
      expect(history.size).toBe(scale);
      charges.push({
        scale,
        requests: calls.length,
        decodedBytes: decoded,
        admittedBytes: projection.bytes,
        retainedWindows: page.host.querySelectorAll('[data-window-active="true"]').length,
        mountedRows: page.host.querySelectorAll('li[data-statement]').length,
        maximumMountedRowsPerField: Math.max(
          ...Array.from(
            page.host.querySelectorAll('[data-slot="people-fact-window"]'),
            (window) => window.children.length,
          ),
        ),
      });
      const overflow = structuredClone(reading);
      overflow.public.subject.statements[fixture.property]![0]!.references[0]!.parts[0]!.value = {
        type: 'value',
        content: '界'.repeat(factVisitBounds.bytes / 2),
      };
      expect(admitFacts(overflow, fields)).toBeUndefined();
    } finally {
      await page.close();
    }
  }
  const stable = charges as { decodedBytes: number; admittedBytes: number }[];
  expect(new Set(stable.map((charge) => charge.decodedBytes)).size).toBe(1);
  expect(new Set(stable.map((charge) => charge.admittedBytes)).size).toBe(1);
  console.info('Consumer fixture charges (not native examined-row proof):', JSON.stringify(charges));
});

test('a Realm value requires the same profile and population even when the assertion text matches', () => {
  const { read, release, rows } = peopleFactsExample(true);
  const realm = '0193e000-0000-7000-8000-000000000281';
  const context = '0193e000-0000-7000-8000-000000000282';
  const statement = rows[0]!;
  read.subject.context = context;
  const selection = { id: context, population: { kind: 'realm' as const, id: realm, title: 'Harbour readers' } };
  const reading = { public: read, release, locale: 'en', selection };
  const visit = factAddress(reading, statement)!;
  expect(visit.address).toMatchObject({ realm, context, statement: statement.id });
  expect(new URL(visit.href, 'https://site.test').searchParams.get('realm')).toBe(realm);
  expect(factAddress({ ...reading, selection: { ...selection, id: realm } }, statement)).toBeUndefined();
  const title = { text: 'Sora', lang: 'en' };
  const page = {
    id: read.subject.id,
    context,
    realm,
    statement,
    title,
    typeLabel: title,
    propertyLabel: title,
    href: visit.href,
    related: read.related,
    labels: {},
  };
  expect(sameFactReading(reading, statement, page)).toBe(true);
  expect(sameFactReading(reading, statement, { ...page, realm: context })).toBe(false);
  expect(sameFactReading(reading, statement, { ...page, id: realm })).toBe(false);
});
