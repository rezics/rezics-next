import { chooseSelect } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import recordedSubject from '../src/kernel/recorded/subject.json';
import * as start from '../.storybook/react-start';
import { summaryReadingFragment } from '../src/features/pages/subject-visit-navigation';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const composition = {
  root: { props: {} },
  content: [
    { type: 'Summary', props: { id: 'about' } },
    { type: 'Sources', props: { id: 'sources' } },
  ],
} satisfies CompositionDocument;

test('mounted About chooses exact supplied language and candidate, shows selected evidence, and returns to that reading', async () => {
  const { window, host, root, client, close } = await mountDiscovery('https://site.test/en/subjects/reading');
  const synopsis = () => host.querySelector<HTMLButtonElement>('button[id$="-synopsis-choice"]')!;
  const { PageData, dataComponents } = await import('../src/features/pages/data');
  const { CompositionRender } = await import('../src/features/pages/render');
  const { pageDefinitions } = await import('../src/features/pages/layout');
  const { sessionQuery } = await import('../src/session/query');
  const { m } = await import('../src/paraglide/messages.js');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = (async (input) => {
    requests.push(String(input));
    throw new Error('A filled synopsis must not fetch another language or evidence');
  }) as typeof fetch;
  const body = structuredClone(recordedSubject) as any;
  body.subject.type = 'schema:Book';
  const base = structuredClone(body.subject.statements['schema:abstract'][0]);
  const specifications = [
    ['00000000-0000-4000-8000-000000000101', 'en', 'English first synopsis.', 'https://evidence.test/first'],
    [
      '00000000-0000-4000-8000-000000000102',
      'en',
      `${'Second candidate paragraph. '.repeat(24)}`,
      'https://evidence.test/second',
    ],
    ['00000000-0000-4000-8000-000000000103', 'ja', '日本語のあらすじ。'.repeat(60), 'https://evidence.test/japanese'],
    ['00000000-0000-4000-8000-000000000104', 'fr', 'Le quai.[^a]\n\n[^a]: Une gare.', 'https://evidence.test/gated'],
  ] as const;
  const candidates = specifications.map(([id, language, text, evidence]) => {
    const statement = structuredClone(base);
    const documentId = `document-${id}`;
    const digest = id.replaceAll('-', '').padEnd(64, '0');
    statement.id = id;
    statement.rank = 'preferred';
    statement.value = { type: 'value', content: { document: documentId, digest, language } };
    statement.qualifiers =
      language === 'fr'
        ? [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+1', unit: '1' } },
            },
          ]
        : [];
    statement.references = [
      {
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' },
            value: { type: 'value', content: evidence },
          },
        ],
      },
    ];
    return {
      statement,
      document: {
        id: documentId,
        subjectId: body.subject.id,
        candidateId: id,
        digest,
        language,
        availability: 'available',
        body: language === 'fr' ? fromMarkdown(text, 'text') : fromPlainText(text),
      },
    };
  });
  body.subject.statements = { 'schema:abstract': candidates.map(({ statement }) => statement) };
  body.documents = Object.fromEntries(candidates.map(({ statement, document }) => [statement.id, document]));
  const plan = planReads(platformRegistry, composition, { subject: body.subject.id });
  const reads = Object.fromEntries(Object.keys(plan.reads).map((key) => [key, { status: 200, body }]));
  let renderCount = 0;
  async function show(viewer?: {
    state: 'anonymous' | 'account';
    account?: string;
    context: string;
    actions: { statementPropose: 'allowed' | 'denied' | 'unavailable' };
  }) {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <PageData
            key={++renderCount}
            locale="en"
            readingView="overview"
            subject={body.subject.id}
            document={composition}
            reads={reads}
            reader={{ spoilerLevel: 0, suitability: 'blur' }}
            {...(viewer ? { viewer } : {})}
            messages={{
              unknown: 'Unknown',
              none: 'None',
              unlabelled: 'Unlabelled',
              sources: 'Sources',
              aliases: '',
              search: '',
              spoilerShow: 'Show spoilers',
            }}
          >
            <CompositionRender document={composition} definitions={pageDefinitions} components={dataComponents} />
          </PageData>
        </QueryClientProvider>,
      );
    });
  }
  try {
    await show({ state: 'anonymous', context: body.subject.context, actions: { statementPropose: 'denied' } });
    const english = (number: number) => `English · ${m.subject_synopsis_candidate({ number }, { locale: 'en' })}`;
    expect(synopsis().textContent).toBe(english(1));
    expect(host.textContent).toContain('English first synopsis.');
    const about = host.querySelector('[data-slot="subject-summary"]')!;
    expect(about.querySelector('a[href*="/sources"], a[href*="/authored"], #subject-summary-evidence')).toBeNull();
    const source = (name: string) =>
      host.querySelector(`[data-slot="subject-sources"] a[href="https://evidence.test/${name}"]`);
    expect(source('first')).not.toBeNull();
    expect(source('second')).toBeNull();
    expect(host.querySelector('a[href^="/auth/sign-in"]')?.textContent).toBe(m.account_sign_in({}, { locale: 'en' }));

    await chooseSelect(synopsis(), english(2));
    expect(synopsis().textContent).toBe(english(2));
    expect(host.textContent).toContain('Second candidate paragraph.');
    expect(source('second')).not.toBeNull();
    expect(source('first')).toBeNull();
    const disclosure = host.querySelector('details') as HTMLDetailsElement;
    await act(async () => user.click(disclosure.querySelector('summary')!));
    expect(disclosure.open).toBe(true);

    await chooseSelect(synopsis(), 'Japanese');
    expect(synopsis().textContent).toBe('Japanese');
    expect(host.querySelector('[data-slot="document-body"]')?.parentElement?.getAttribute('lang')).toBe('ja');
    expect((host.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect(host.textContent).toContain('日本語のあらすじ。');
    expect(source('japanese')).not.toBeNull();
    expect(source('second')).toBeNull();

    // A separate footer must never retain a hidden synopsis's references or footnotes.
    await chooseSelect(synopsis(), 'French');
    const notes = () => host.querySelector('[data-slot="subject-sources"] [data-slot="document-footnotes"]');
    expect(source('japanese')).toBeNull();
    expect(source('gated')).toBeNull();
    expect(notes()).toBeNull();
    const gate = () => about.querySelector<HTMLButtonElement>('[data-slot="spoiler-blur-toggle"]');
    await act(async () => user.click(gate()!));
    expect(gate()).toBeNull();
    expect(window.document.activeElement).toBe(about.querySelector('[data-slot="spoiler-blur-content"]'));
    expect(source('gated')).not.toBeNull();
    expect(about.querySelector('[data-slot="document-footnotes"]')).toBeNull();
    const more = about.querySelector('[data-slot="summary-disclosure"] details > summary');
    if (more) await act(async () => user.click(more));
    const reference = () => about.querySelector<HTMLAnchorElement>('a[href^="#document-footnote-"]')!;
    await act(async () => user.click(reference()));
    expect(notes()?.querySelector('details')?.open).toBe(true);
    expect(window.document.activeElement).toBe(notes()?.querySelector('summary'));
    await act(async () => user.click(notes()!.querySelector('button')!));
    expect(window.document.activeElement).toBe(reference());
    expect(gate()).toBeNull();
    expect(source('gated')).not.toBeNull();
    await chooseSelect(synopsis(), 'Japanese');
    expect(source('gated')).toBeNull();
    expect(notes()).toBeNull();
    await chooseSelect(synopsis(), 'French');
    expect(gate()).not.toBeNull();
    expect(source('gated')).toBeNull();
    expect(notes()).toBeNull();
    expect(host.querySelector('#subject-summary-evidence')).toBeNull();

    const [returnId, returnLanguage] = specifications[1];
    const returnDocument = candidates[1]!.document;
    window.location.hash = summaryReadingFragment({
      candidateId: returnId,
      documentId: returnDocument.id,
      digest: returnDocument.digest,
      language: returnLanguage,
      locale: 'en',
      context: body.subject.context,
      source: String(body.subject.revision),
      subjectRelease: body.subject.release,
      expanded: true,
      focus: 'reading',
    })!;
    await act(async () => window.dispatchEvent(new window.Event('hashchange')));
    expect(synopsis().textContent).toBe(english(2));
    expect((host.querySelector('details') as HTMLDetailsElement).open).toBe(true);
    expect(window.document.activeElement?.id).toBe('subject-summary-reading');

    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'account-1', csrfToken: null });
    await show({
      state: 'account',
      account: 'account-1',
      context: body.subject.context,
      actions: { statementPropose: 'allowed' },
    });
    expect(host.querySelector('a[href*="/authored?"]')).not.toBeNull();
    await show({
      state: 'account',
      account: 'account-1',
      context: body.subject.context,
      actions: { statementPropose: 'denied' },
    });
    expect(host.textContent).toContain(m.subject_synopsis_advice_refused({}, { locale: 'en' }));
    await show(undefined);
    expect(host.textContent).toContain(m.subject_synopsis_advice_unavailable({}, { locale: 'en' }));
    expect(requests).toEqual([]);
  } finally {
    try {
      await close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});
