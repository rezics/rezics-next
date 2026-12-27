import { installWindowGlobals } from './support/dom-globals.ts';
import { selectTrigger } from './support/select';
import { expect, mock, test } from 'bun:test';
import type { ReactNode } from 'react';
import type {
  GuideAddress,
  GuidePageRead,
  GuideRead,
  GuideTransport,
  GuideTypeRead,
} from '../src/features/catalogue/definition-guide';

mock.module('cloudflare:workers', () => ({ env: {} }));

// UNRUN: mounted composition and request-bound witnesses. Browser stories own native keyboard and geometry proof.
async function mounted(run: (mountedSurface: Awaited<ReturnType<typeof surface>>) => Promise<void>) {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://guide.test/en/catalogue/definitions' });
  const names = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLButtonElement',
    'NodeFilter',
    'ShadowRoot',
    'Document',
    'ResizeObserver',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'Element',
    'Node',
    'DocumentFragment',
    'MutationObserver',
    'getComputedStyle',
    'IS_REACT_ACT_ENVIRONMENT',
  ] as const;
  const restoreDomGlobals = installWindowGlobals(window, names);
  const current = await surface();
  try {
    await run(current);
  } finally {
    await current.act(async () => current.root.unmount());
    current.client.clear();
    current.restoreLocale();
    await window.happyDOM.abort();
    restoreDomGlobals();
  }
}

async function surface() {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { DefinitionGuide, DefinitionGuideContent, DefinitionGuideLink } =
    await import('../src/features/catalogue/definition-guide-view');
  const { definitionGuideFixture, historicalGuideDigest } = await import('../src/kernel/fake/definition-guide');
  const { definitionText } = await import('../src/features/catalogue/definition-guide');
  const { m } = await import('../src/paraglide/messages.js');
  const { languageName } = await import('../src/subject/language');
  const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
  const previousLocale = getLocale;
  overwriteGetLocale(() => 'en');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const render = async (children: ReactNode) => {
    await act(async () => root.render(<QueryClientProvider client={client}>{children}</QueryClientProvider>));
    // React Query's notification scheduler runs after the native-shaped response settles.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  };
  const changeText = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      // The native setter leaves React's previous-value tracker intact until the input event.
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (!setter) throw new Error('Missing input setter');
      setter.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  };
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document, delay: null });
  const keyboardClick = async (element: HTMLElement) => {
    element.focus();
    await user.keyboard('{Enter}');
  };
  const pointerClick = (element: HTMLElement) => user.click(element);
  return {
    act,
    root,
    client,
    host,
    render,
    changeText,
    keyboardClick,
    pointerClick,
    DefinitionGuide,
    DefinitionGuideContent,
    DefinitionGuideLink,
    definitionGuideFixture,
    historicalGuideDigest,
    definitionText,
    m,
    languageName,
    restoreLocale: () => overwriteGetLocale(previousLocale),
  };
}

test('paged prefix browsing, exact lookup and selected Type ignore late results from an older query or selection', async () => {
  await mounted(
    async ({
      host,
      render,
      act,
      changeText,
      DefinitionGuide,
      definitionGuideFixture,
      m,
      definitionText,
      pointerClick,
    }) => {
      const fixture = definitionGuideFixture();
      const [bookRead, recipeRead] = await Promise.all([
        fixture.transport.exact('en', 'schema:Book'),
        fixture.transport.exact('en', 'schema:Recipe'),
      ]);
      if (!bookRead.ok || !recipeRead.ok) throw new Error('Expected Type descriptors');
      const summary = (typeId: string, label: string) => ({
        typeId,
        releaseDigest: bookRead.descriptor.releaseDigest,
        label,
        language: 'en',
        parents: [],
        description: null,
        descriptionLanguage: null,
      });
      const first = Array.from({ length: 20 }, (_, index) => summary(`schema:Type${index}`, `Type ${index}`));
      const initial: GuideRead = {
        ok: true,
        pin: 'active',
        page: { types: first, next: 'cursor-2' },
      };
      let settleOldPrefix!: (page: GuidePageRead) => void;
      let settleOldType!: (result: GuideTypeRead) => void;
      const directoryCalls: { query: string; cursor?: string }[] = [];
      const exactCalls: string[] = [];
      let delayedBook = true;
      let directoryUnavailable = true;
      const transport: GuideTransport = {
        read: async () => initial,
        directory: async (_locale: string, query: string, cursor?: string) => {
          directoryCalls.push({ query, ...(cursor ? { cursor } : {}) });
          if (cursor === 'cursor-2')
            return { ok: true as const, page: { types: [summary('schema:Type20', 'Type 20')], next: null } };
          if (query === 'Bo')
            return new Promise<GuidePageRead>((resolve) => {
              settleOldPrefix = resolve;
            });
          if (query === 'Rec')
            return {
              ok: true as const,
              page: {
                types: [summary('schema:Book', 'Book result'), summary('schema:Recipe', 'Recipe result')],
                next: null,
              },
            };
          if (query === 'Down') {
            if (directoryUnavailable) {
              directoryUnavailable = false;
              return { ok: false as const, reason: 'unavailable' as const };
            }
            return { ok: true as const, page: { types: [summary('schema:Down', 'Down result')], next: null } };
          }
          return { ok: true as const, page: { types: [], next: null } };
        },
        exact: async (_locale: string, typeId: string) => {
          exactCalls.push(typeId);
          if (typeId === 'schema:Book' && delayedBook) {
            delayedBook = false;
            return new Promise<GuideTypeRead>((resolve) => {
              settleOldType = resolve;
            });
          }
          if (typeId === 'schema:Book') return bookRead;
          if (typeId === 'schema:Recipe') return recipeRead;
          return { ok: false as const, reason: 'no-match' as const };
        },
      };
      const component = <DefinitionGuide address={{}} locale="en" transport={transport} initial={initial} />;
      await render(component);
      expect(host.querySelectorAll('article ul li')).toHaveLength(20);
      const prefix = host.querySelector<HTMLInputElement>('input')!;
      const search = [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_search())!;
      const next = [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_next_page())!;
      await act(async () => next.click());
      await render(component);
      expect(directoryCalls).toContainEqual({ query: '', cursor: 'cursor-2' });
      expect(host.querySelectorAll('article ul li')).toHaveLength(1);
      expect(host.textContent).toContain('Type 20');

      await changeText(prefix, 'Bo');
      await act(async () => search.click());
      await render(component);
      expect(host.textContent).toContain('Type 20');
      expect(host.querySelector('[data-guide-directory]')?.getAttribute('aria-busy')).toBe('true');
      await changeText(prefix, 'Rec');
      await act(async () => search.click());
      await render(component);
      expect(host.textContent).toContain('Book result');
      expect(host.textContent).toContain('Recipe result');
      await act(async () =>
        settleOldPrefix({ ok: true, page: { types: [summary('schema:Old', 'Old result')], next: null } }),
      );
      await render(component);
      expect(host.textContent).not.toContain('Old result');

      await act(async () =>
        pointerClick(
          [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Book result'))!,
        ),
      );
      await render(component);
      await act(async () =>
        pointerClick(
          [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Recipe result'))!,
        ),
      );
      await render(component);
      expect(host.querySelector('h2')!.textContent).toBe(
        definitionText(recipeRead.descriptor.definition.labels, 'en').text,
      );
      expect(document.activeElement).not.toBe(host.querySelector('h2'));
      await act(async () => settleOldType(bookRead));
      await render(component);
      expect(host.querySelector('h2')!.textContent).toBe(
        definitionText(recipeRead.descriptor.definition.labels, 'en').text,
      );
      expect(exactCalls).toEqual(['schema:Book', 'schema:Recipe']);
      const chosen = host.querySelector('button[aria-current="true"]')!;
      expect(chosen.textContent).toBe('Recipe result');
      expect(host.querySelector('[data-guide-selection] header button code')?.textContent).toBe('schema:Recipe');
      expect(chosen.getAttribute('aria-controls')).toBe(host.querySelector('[data-guide-selection]')!.id);

      const lookup = host.querySelector<HTMLDetailsElement>('[data-guide-exact]')!;
      expect(lookup.open).toBe(false);
      await act(async () => lookup.querySelector('summary')!.click());
      const exact = lookup.querySelector<HTMLInputElement>('input')!;
      await changeText(exact, 'missing:type');
      await act(async () => lookup.querySelector('button')!.click());
      await render(component);
      expect(host.textContent).toContain(m.guide_no_exact_match());
      expect(document.activeElement).toBe(host.querySelector('[data-guide-selection]'));
      await changeText(exact, 'schema:Book');
      await act(async () => lookup.querySelector('button')!.click());
      await render(component);
      expect(host.querySelector('h2')!.textContent).toBe(
        definitionText(bookRead.descriptor.definition.labels, 'en').text,
      );
      expect(directoryCalls.some((call) => call.query === 'Rec')).toBe(true);

      await changeText(prefix, 'Down');
      await act(async () =>
        [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_search())!.click(),
      );
      await render(component);
      expect(host.textContent).toContain(m.guide_unavailable());
      await act(async () =>
        [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_retry())!.click(),
      );
      await render(component);
      expect(host.textContent).toContain('Down result');
    },
  );
});

test('pinned field rows retain native list order, exact links, missing meaning and language fallback in the shared frame', async () => {
  await mounted(
    async ({ host, render, changeText, DefinitionGuideContent, definitionGuideFixture, m, languageName }) => {
      const fixture = definitionGuideFixture('pinned');
      const read = await fixture.transport.read();
      if (!read.ok || read.pin !== 'pinned') throw new Error('Expected pinned definitions');
      const release = structuredClone(read.release);
      release.properties['schema:author']!.labels = { fr: 'Auteur de cette œuvre dans son édition originale' };
      release.properties['schema:wordCount']!.labels = {};
      delete release.properties['schema:datePublished'];
      const back = '/en/subjects/00000000-0000-4000-8000-000000000001/a-book/edit?statement=selected#value';
      await render(
        <DefinitionGuideContent
          address={{ type: 'schema:Book', release: fixture.address.release, returnTo: back }}
          locale="en"
          read={{ ...read, release }}
          retry={() => {
            throw new Error('Unexpected retry');
          }}
        />,
      );
      const list = host.querySelector('ul')!;
      const rows = [...list.children];
      const order = read.release.types['schema:Book']!.properties;
      expect(rows).toHaveLength(order.length);
      for (const [index, id] of order.entries()) {
        const row = rows[index]!;
        expect(row.tagName).toBe('LI');
        expect(row.querySelector('li')).toBeNull();
        const link = row.querySelector('a');
        if (id === 'schema:datePublished') {
          expect(link).toBeNull();
          expect(row.textContent).toBe(m.guide_missing());
        } else {
          expect(link?.getAttribute('href')).toBe(
            `/en/catalogue/definitions?type=schema%3ABook&property=${encodeURIComponent(id)}&release=${encodeURIComponent(fixture.address.release!)}&returnTo=${encodeURIComponent(back)}`,
          );
          expect(link!.querySelector('a, button, summary')).toBeNull();
        }
      }
      const author = rows[order.indexOf('schema:author')]!.querySelector('a')!;
      expect(author.querySelector('[lang="fr"]')!.textContent).toBe(release.properties['schema:author']!.labels.fr!);
      expect(author.querySelector('[lang="en"]')!.textContent).toBe(
        m.guide_fallback({ language: languageName('fr', 'en') ?? 'fr' }),
      );
      expect(rows[order.indexOf('schema:wordCount')]!.querySelector('[lang="en"]')!.textContent).toBe(
        m.guide_missing(),
      );
      expect(host.querySelector('h3')!.textContent).toBe(m.guide_fields());
      expect(host.querySelector('h4')).toBeNull();
      const filter = host.querySelector<HTMLInputElement>('input[type="search"]')!;
      filter.focus();
      await changeText(filter, 'auteur de cette œuvre');
      expect(host.querySelectorAll('ul a')).toHaveLength(1);
      expect(host.querySelector('ul a')).toBe(author);
      expect(document.activeElement).toBe(filter);
      await changeText(filter, 'SCHEMA:WORDCOUNT');
      expect(host.querySelector('ul a code')?.textContent).toBe('schema:wordCount');
      await changeText(filter, 'no such released field');
      expect(host.querySelector('[role="status"]')?.textContent).toBe(m.rwguilder_no_match());
      expect(host.querySelector('ul')).toBeNull();
      expect(host.querySelector('footer a')?.getAttribute('href')).toBe(back);
      await changeText(filter, '');
      expect(host.querySelectorAll('ul li')).toHaveLength(order.length);
      await render(
        <DefinitionGuideContent
          address={{ type: 'schema:Book', release: fixture.address.release, returnTo: 'https://other.test/edit' }}
          locale="en"
          read={{ ...read, release }}
          retry={() => {}}
        />,
      );
      expect(host.querySelector('footer')).toBeNull();
      expect(host.textContent).not.toContain(m.rwguilder_draft());
      expect(host.querySelector('a')?.textContent).toBe(m.catalogue_create_title());
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/catalogue/new');
      expect(fixture.calls).toHaveLength(1);
    },
  );
});

test('immutable pinned field constraints, ordered qualifiers, consent and exact references survive the family composition', async () => {
  await mounted(
    async ({
      host,
      render,
      DefinitionGuideContent,
      definitionGuideFixture,
      historicalGuideDigest,
      definitionText,
      m,
    }) => {
      for (const scenario of ['pinned'] as const) {
        const fixture = definitionGuideFixture(scenario);
        const read = await fixture.transport.read();
        if (!read.ok || read.pin !== 'pinned') throw new Error('Expected released definitions');
        const address: GuideAddress = {
          type: 'schema:Recipe',
          property: 'schema:cookTime',
          ...(scenario === 'pinned' ? { release: historicalGuideDigest } : {}),
        };
        await render(
          <DefinitionGuideContent
            key={`${scenario}:quantity`}
            address={address}
            locale="en"
            read={read}
            retry={() => {}}
          />,
        );
        expect(host.querySelector('summary')!.textContent).toBe(m.guide_pinned());
        expect(host.querySelector('code')!.textContent).toBe(read.release.digest);
        for (const meaning of [
          m.guide_quantity(),
          m.correction_single(),
          m.guide_integer(),
          m.guide_bounds(),
          'min',
          m.guide_no_qualifiers(),
        ])
          expect(host.textContent).toContain(meaning);
        expect([...host.querySelectorAll('dt')].map((node) => node.textContent)).toContain(m.guide_minimum());
        expect([...host.querySelectorAll('button code')].some((node) => node.textContent?.endsWith('Q7727'))).toBe(
          true,
        );
        const current = [...host.querySelectorAll('a')].find((link) => link.textContent === m.guide_active())!;
        expect(current.getAttribute('href')).toBe(
          '/en/catalogue/definitions?type=schema%3ARecipe&property=schema%3AcookTime',
        );
        await render(
          <DefinitionGuideContent
            key={`${scenario}:author`}
            address={{ ...address, type: 'schema:Book', property: 'schema:author' }}
            locale="en"
            read={read}
            retry={() => {}}
          />,
        );
        const section = [...host.querySelectorAll('h3')]
          .find((heading) => heading.textContent === m.guide_qualifiers())!
          .closest('section')!;
        const summaries = [...section.querySelectorAll('summary')];
        const qualifiers = read.release.properties['schema:author']!.qualifiers;
        expect(summaries.map((summary) => summary.firstElementChild?.textContent)).toEqual(
          qualifiers.map((id) => definitionText(read.release.properties[id]?.labels, 'en').text || m.guide_missing()),
        );
        for (const summary of summaries) {
          expect(summary.parentElement!.tagName).toBe('DETAILS');
          expect(summary.parentElement!.firstElementChild).toBe(summary);
          expect(summary.getAttribute('role')).toBeNull();
        }
        expect(host.textContent).toContain('person');
        expect([...host.querySelectorAll('code')].map((code) => code.textContent)).toContain('^[1-9][0-9]{0,3}$');
        await render(
          <DefinitionGuideContent
            key={`${scenario}:time`}
            address={{ ...address, type: 'schema:Book', property: 'schema:datePublished' }}
            locale="en"
            read={read}
            retry={() => {}}
          />,
        );
        for (const meaning of [m.correction_year(), m.correction_month(), m.correction_day(), m.correction_calendar()])
          expect(host.textContent).toContain(meaning);
        await render(
          <DefinitionGuideContent
            key={`${scenario}:consent`}
            address={{ ...address, type: 'schema:Person', property: 'rezics:penNameOf' }}
            locale="en"
            read={read}
            retry={() => {}}
          />,
        );
        expect(host.textContent).toContain(m.guide_consent());
        expect(fixture.calls.map((call) => call.path)).toEqual([`/v1/definitions/releases/${historicalGuideDigest}`]);
      }
    },
  );
});

test('pinned long names and exact regex, target, unit and field references remain complete with missing qualifiers distinct', async () => {
  await mounted(async ({ host, render, act, DefinitionGuideContent, definitionGuideFixture, m }) => {
    const fixture = definitionGuideFixture('pinned');
    const read = await fixture.transport.read();
    if (!read.ok || read.pin !== 'pinned') throw new Error('Expected pinned definitions');
    const release = structuredClone(read.release);
    const longName = 'Full localized field meaning — '.repeat(16);
    const exact = `https://example.test/${'original-reference-'.repeat(24)}?language=ja#unchanged`;
    const pattern = `^(?:${'original-format|'.repeat(24)}exact)$`;
    const fieldId = `schema:${'exact-field-'.repeat(24)}`;
    release.types['schema:Book']!.properties = [fieldId];
    release.types['schema:Book']!.labels = { en: longName };
    release.properties[fieldId] = {
      ...release.properties['schema:author']!,
      labels: { en: longName },
      targets: [exact],
      value: { type: 'string', pattern },
      qualifiers: ['schema:cookTime', 'missing:qualifier'],
    };
    release.properties['schema:cookTime'] = {
      ...release.properties['schema:cookTime']!,
      labels: { en: longName },
      units: [exact],
      maximum: 999,
    };
    await render(
      <DefinitionGuideContent
        address={{ type: 'schema:Book', property: fieldId, release: fixture.address.release }}
        locale="en"
        read={{ ...read, release }}
        retry={() => {}}
      />,
    );
    expect(host.querySelector('h2')!.textContent).toBe(longName);
    expect(host.querySelector('h3')!.textContent).toBe(longName);
    const codes = [...host.querySelectorAll('code')].map((code) => code.textContent);
    expect(codes).toContain(pattern);
    expect(codes).toContain(fieldId);
    expect(codes).toContain('missing:qualifier');
    expect(codes).not.toContain(exact);
    const copies = [...host.querySelectorAll('button code')].filter((node) => node.textContent?.endsWith('hanged'));
    expect(copies).toHaveLength(2);
    const values: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          values.push(value);
        },
      },
    });
    for (const code of copies) await act(async () => code.closest('button')!.click());
    expect(values).toEqual([exact, exact]);
    expect(host.textContent).toContain(m.guide_maximum());
    expect(host.textContent).toContain('999');
    expect(
      [...host.querySelectorAll('summary')].some((summary) => summary.textContent?.startsWith(m.guide_missing())),
    ).toBe(true);
    expect(host.querySelector('[title]')).toBeNull();
    expect(fixture.calls).toHaveLength(1);
  });
});

test('loading, failure eligibility, empty and missing meaning stay distinct and DOM identity survives recovery', async () => {
  await mounted(
    async ({ host, render, act, DefinitionGuideContent, DefinitionGuideLink, definitionGuideFixture, m }) => {
      const fixture = definitionGuideFixture('pinned');
      const read = await fixture.transport.read();
      if (!read.ok || read.pin !== 'pinned') throw new Error('Expected pinned definitions');
      const address = fixture.address;
      let retries = 0;
      const show = (next?: GuideRead) =>
        render(
          <DefinitionGuideContent
            address={address}
            locale="en"
            read={next}
            retry={() => {
              retries++;
            }}
          />,
        );
      await show(read);
      const id = selectTrigger(host).id;
      expect(id).not.toBe('');
      await show();
      expect(host.querySelector('[role="status"]')!.textContent).toBe(m.guide_loading());
      expect(host.querySelector('[role="alert"], select, button')).toBeNull();
      for (const [reason, meaning, eligible] of [
        ['denied', m.guide_denied(), true],
        ['concealed', m.guide_concealed(), false],
        ['invalid', m.guide_invalid(), false],
        ['unavailable', m.guide_unavailable(), true],
      ] as const) {
        await show({ ok: false, reason });
        expect(host.querySelector('[role="alert"]')!.textContent).toBe(meaning);
        expect(host.querySelector('[role="status"], select, [role="combobox"]')).toBeNull();
        expect(host.querySelector('button') !== null).toBe(eligible);
        if (eligible) await act(async () => host.querySelector('button')!.click());
      }
      expect(retries).toBe(2);
      await show({ ...read, release: { digest: read.release.digest, types: {}, properties: {} } });
      expect(host.querySelector('[role="status"]')!.textContent).toBe(m.guide_empty());
      expect(host.querySelector('[role="alert"], select, button')).toBeNull();
      await show(read);
      expect(selectTrigger(host).id).toBe(id);
      const back =
        '/en/subjects/00000000-0000-4000-8000-000000000001/a-book/edit?property=schema%3Aauthor&statement=uncertain#value';
      await render(<DefinitionGuideLink locale="en" address={{ ...address, returnTo: back }} field />);
      const link = host.querySelector('a')!;
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(new URL(link.href).searchParams.get('returnTo')).toBe(back);
      expect(link.textContent).toBe(`${m.guide_field_help()} · ${m.guide_new_tab()}`);
      expect(fixture.calls).toHaveLength(1);
    },
  );
});

test('active exact descriptor reads retry only on explicit eligible actions and fill missing qualifiers from that Type digest', async () => {
  for (const scenario of ['unavailable', 'denied'] as const) {
    await mounted(async ({ host, render, act, DefinitionGuide, definitionGuideFixture, m, pointerClick }) => {
      const fixture = definitionGuideFixture(scenario);
      const component = <DefinitionGuide locale="en" address={fixture.address} transport={fixture.transport} />;
      await render(component);
      expect(host.querySelector('[role="alert"]')!.textContent).toBe(
        scenario === 'unavailable' ? m.guide_unavailable() : m.guide_denied(),
      );
      expect(fixture.calls.map((call) => call.path)).toEqual(['/v1/definitionTypes/schema:Book']);
      const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_retry())!;
      expect(retry.textContent).toBe(m.guide_retry());
      retry.focus();
      await act(async () => pointerClick(retry));
      await render(component);
      const typeReads = fixture.calls.filter((call) => call.path === '/v1/definitionTypes/schema:Book');
      const releaseReads = fixture.calls.filter((call) => call.path.startsWith('/v1/definitions/releases/'));
      expect(typeReads).toHaveLength(2);
      if (scenario === 'unavailable') {
        expect(host.querySelector('[role="alert"]')).toBeNull();
        expect(host.querySelector('h2')).not.toBeNull();
        expect(document.activeElement).not.toBe(host.querySelector('h2'));
        expect(releaseReads).toHaveLength(1);
        expect(releaseReads[0]!.path).toMatch(/^\/v1\/definitions\/releases\/sha256:[a-f0-9]{64}$/);
        expect([...host.querySelectorAll('button')].some((button) => button.textContent === m.guide_retry())).toBe(
          false,
        );
      } else {
        expect(host.querySelector('[role="alert"]')!.textContent).toBe(m.guide_denied());
        expect(host.querySelector('input')).not.toBeNull();
        expect(releaseReads).toHaveLength(0);
      }
      expect(fixture.calls.some((call) => call.path === '/v1/definitions/active')).toBe(false);
      expect(fixture.calls.every((call) => call.method === 'GET')).toBe(true);
    });
  }
});

test('a delayed active Type result stays quiet after its query and focus intent retire', async () => {
  await mounted(
    async ({
      host,
      render,
      act,
      changeText,
      DefinitionGuide,
      definitionGuideFixture,
      definitionText,
      keyboardClick,
      m,
    }) => {
      const fixture = definitionGuideFixture();
      const book = await fixture.transport.exact('en', 'schema:Book');
      if (!book.ok) throw new Error('Expected a Book Type descriptor');
      const entry = {
        typeId: 'schema:Book',
        releaseDigest: book.descriptor.releaseDigest,
        label: 'Book',
        language: 'en',
        parents: [],
        description: null,
        descriptionLanguage: null,
      };
      const initial: GuideRead = { ok: true, pin: 'active', page: { types: [entry], next: null } };
      let settle!: (read: GuideTypeRead) => void;
      let exactReads = 0;
      const transport: GuideTransport = {
        read: async () => initial,
        directory: async (_locale, query) => ({ ok: true, page: { types: query ? [] : [entry], next: null } }),
        exact: async () => {
          exactReads++;
          return new Promise<GuideTypeRead>((resolve) => {
            settle = resolve;
          });
        },
      };
      const component = <DefinitionGuide address={{}} locale="en" transport={transport} initial={initial} />;
      await render(component);
      const type = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('schema:Book'))!;
      await act(async () => keyboardClick(type));
      const panel = host.querySelector('[data-guide-selection]')!;
      expect(document.activeElement).toBe(panel);
      expect(panel.getAttribute('aria-busy')).toBe('true');
      const prefix = host.querySelector<HTMLInputElement>('input')!;
      prefix.focus();
      type.focus();
      prefix.focus();
      await changeText(prefix, 'retired query');
      const search = [...host.querySelectorAll('button')].find((button) => button.textContent === m.guide_search())!;
      await act(async () => search.click());
      await render(component);
      expect(host.textContent).toContain(m.guide_no_prefix_matches());
      await act(async () => settle(book));
      await render(component);
      expect(exactReads).toBe(1);
      expect(host.querySelector('h2')!.textContent).toBe(definitionText(book.descriptor.definition.labels, 'en').text);
      expect(document.activeElement).toBe(prefix);
    },
  );
});

test('keyboard pinned retries lock one read and preserve a surviving retry or focus returned guidance', async () => {
  for (const ending of ['field', 'empty', 'denied'] as const) {
    await mounted(
      async ({
        host,
        render,
        act,
        DefinitionGuide,
        definitionGuideFixture,
        definitionText,
        keyboardClick,
        pointerClick,
        m,
      }) => {
        const fixture = definitionGuideFixture('pinned');
        const read = await fixture.transport.read();
        if (!read.ok || read.pin !== 'pinned') throw new Error('Expected pinned definitions');
        const back = '/en/subjects/00000000-0000-4000-8000-000000000001/a-book/edit?statement=uncertain#value';
        const address = { ...fixture.address, returnTo: back };
        let reads = 0;
        let settle!: (read: GuideRead) => void;
        const transport: GuideTransport = {
          read: () => {
            reads++;
            return new Promise<GuideRead>((resolve) => {
              settle = resolve;
            });
          },
          directory: async () => ({ ok: true, page: { types: [], next: null } }),
          exact: async () => ({ ok: false, reason: 'no-match' }),
        };
        const component = (
          <DefinitionGuide
            address={address}
            locale="en"
            transport={transport}
            initial={{ ok: false, reason: 'unavailable' }}
          />
        );
        await render(component);
        expect(reads).toBe(0);
        expect(document.activeElement).toBe(document.body);
        const retry = host.querySelector('button')!;
        await act(async () => keyboardClick(retry));
        await act(async () => retry.click());
        await render(component);
        expect(reads).toBe(1);
        expect(retry.disabled).toBe(true);
        expect(retry.getAttribute('aria-busy')).toBe('true');
        expect(host.querySelector('[role="status"]')!.textContent).toBe(m.guide_loading());
        expect(host.querySelector('[role="alert"]')).toBeNull();
        if (ending === 'denied') host.querySelector('a')!.focus();
        await act(async () =>
          settle(
            ending === 'denied'
              ? { ok: false, reason: 'denied' }
              : ending === 'empty'
                ? { ...read, release: { digest: read.release.digest, types: {}, properties: {} } }
                : read,
          ),
        );
        await render(component);
        const target = host.querySelector(
          ending === 'field' ? 'h3' : ending === 'empty' ? '[role="status"]' : 'button',
        )!;
        if (ending === 'denied') {
          expect(target.textContent).toBe(m.guide_retry());
          expect(host.querySelector('[role="alert"]')!.textContent).toBe(m.guide_denied());
          expect(document.activeElement).toBe(host.querySelector('a'));
          const retryAgain = host.querySelector<HTMLButtonElement>('button')!;
          expect(retryAgain.disabled).toBe(false);
          await act(async () => pointerClick(retryAgain));
          await render(component);
          expect(reads).toBe(2);
          await act(async () => settle(read));
          await render(component);
          expect(host.querySelector('h3')).not.toBeNull();
          expect(document.activeElement).not.toBe(host.querySelector('h3'));
        } else {
          expect(document.activeElement).toBe(target);
          expect(target.getAttribute('tabindex')).toBe('-1');
          expect(target.textContent).toBe(
            ending === 'field'
              ? definitionText(read.release.properties[address.property!]!.labels, 'en').text
              : m.guide_empty(),
          );
        }
        expect(host.querySelector('[aria-live]')).toBeNull();
        expect(reads).toBe(ending === 'denied' ? 2 : 1);
        expect(host.querySelector('a')!.getAttribute('href')).toBe(back);
        if (ending === 'field') expect(host.querySelector('code')!.textContent).toBe(fixture.address.release!);
        expect(fixture.calls.map((call) => call.path)).toEqual([`/v1/definitions/releases/${fixture.address.release}`]);
      },
    );
  }
});

test('initial and retired-address completions stay silent across departure and return to the same pin', async () => {
  await mounted(async ({ host, render, act, DefinitionGuide, definitionGuideFixture }) => {
    const fixture = definitionGuideFixture('pinned');
    const read = await fixture.transport.read();
    if (!read.ok || read.pin !== 'pinned') throw new Error('Expected pinned definitions');
    let settle!: (read: GuideRead) => void;
    let reads = 0;
    const transport: GuideTransport = {
      read: () => {
        reads++;
        return new Promise<GuideRead>((resolve) => {
          settle = resolve;
        });
      },
      directory: async () => ({ ok: true, page: { types: [], next: null } }),
      exact: async () => ({ ok: false, reason: 'no-match' }),
    };
    const show = (address: GuideAddress, initial?: GuideRead) =>
      render(<DefinitionGuide address={address} locale="en" transport={transport} {...(initial ? { initial } : {})} />);
    await show(fixture.address);
    const back = host.querySelector('a')!;
    back.focus();
    await act(async () => settle({ ok: false, reason: 'denied' }));
    await show(fixture.address);
    expect(document.activeElement).toBe(back);
    await act(async () => host.querySelector('button')!.click());
    const oldCompletion = settle;
    await show({}, read);
    await show(fixture.address, read);
    back.focus();
    await act(async () => oldCompletion({ ok: false, reason: 'unavailable' }));
    await show(fixture.address, read);
    expect(document.activeElement).toBe(back);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain(read.release.digest);
    expect(reads).toBe(2);
  });
});
