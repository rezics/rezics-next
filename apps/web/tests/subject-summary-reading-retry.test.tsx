import { chooseSelect } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { expect, mock, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import type { SubjectRead } from '@rezics/client';
import recording from '../src/kernel/recorded/subject-page.json';
import subjectFixture from '../src/kernel/recorded/subject.json';
import * as start from '../.storybook/react-start';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
type PublicTextResult = { ok: false } | { ok: true; document: Record<string, unknown> };
type PublicTextInvocation = { data: unknown; signal?: AbortSignal };
const readPublicSubjectDocument = mock(async (_input: PublicTextInvocation): Promise<PublicTextResult> => ({
  ok: false,
}));
const queryUnavailable = () => ({ queryKey: [], queryFn: async () => undefined });
mock.module('../src/features/pages/subject-queries.ts', () => ({
  readPublicSubjectDocument,
  subjectLibraryQuery: queryUnavailable,
  subjectOwnRatingQuery: queryUnavailable,
  subjectOwnReactionQuery: queryUnavailable,
  subjectRatingQuery: queryUnavailable,
  subjectReaderQuery: queryUnavailable,
}));
const { Summary } = await import('../src/features/pages/overview');
const { OverviewContext } = await import('../src/features/pages/overview-context');

const composition = {
  root: { props: {} },
  content: [{ type: 'Summary', props: { id: 'summary' } }],
} satisfies CompositionDocument;

test('an explicit missing synopsis reports failed retry and accepts only its exact bound response', async () => {
  const { host, root, client, close } = await mountDiscovery('https://site.test/en/subjects/reading');
  const synopsis = () => host.querySelector<HTMLButtonElement>('button[id$="-synopsis-choice"]')!;
  const { m } = await import('../src/paraglide/messages.js');
  const { sessionQuery } = await import('../src/session/query');
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error('Explicit text retry must use the existing server read');
  }) as typeof fetch;

  const body = structuredClone(subjectFixture) as any;
  body.subject.type = 'schema:Book';
  const template = structuredClone(body.subject.statements['schema:abstract']![0]!);
  const missing = structuredClone(template);
  missing.id = '00000000-0000-4000-8000-000000000201';
  missing.rank = 'preferred';
  missing.value = {
    type: 'value',
    content: { language: 'en', document: 'missing-synopsis', digest: 'b'.repeat(64) },
  };
  missing.references = [];
  const other = structuredClone(missing);
  other.id = '00000000-0000-4000-8000-000000000202';
  other.value = {
    type: 'value',
    content: { language: 'ja', document: 'other-synopsis', digest: 'c'.repeat(64) },
  };
  body.subject.statements = { 'schema:abstract': [missing, other] } as SubjectRead['subject']['statements'];
  const filled = {
    [other.id]: {
      id: 'other-synopsis',
      subjectId: body.subject.id,
      candidateId: other.id,
      digest: 'c'.repeat(64),
      language: 'ja',
      availability: 'available',
      body: fromPlainText('Other language body.'),
    },
  };
  const plan = planReads(platformRegistry, recording.document as CompositionDocument, { subject: body.subject.id });
  const planned = Object.values(plan.reads).find((read) => read.kind === 'subject')!;
  const section = {
    ok: true as const,
    read: planned,
    body: { subject: body.subject, related: body.related, documents: filled },
  };
  const value = {
    locale: 'en',
    subject: body.subject.id,
    subjectLabel: 'Bound work',
    link: ({
      href,
      children,
      lang,
      className,
    }: {
      href: string;
      children: ReactNode;
      lang?: string;
      className?: string;
    }) => (
      <a href={href} lang={lang} className={className}>
        {children}
      </a>
    ),
    reader: { spoilerLevel: 0, suitability: 'blur' as const },
    labels: {
      spoilerShow: 'Show',
      spoilerHide: 'Hide',
      documentSpoiler: 'Reveal',
      cover: { withheld: '', reveal: '', credit: '', via: '' },
    },
    unlabelled: 'Unlabelled',
    spoilerShow: 'Show',
    details: 'Details',
    cover: 'Cover',
    coverVia: 'via',
    licence: 'Licence',
    source: 'Source',
    sources: 'Sources',
    sections: new Map([['summary', section]]),
    viewer: {
      state: 'anonymous' as const,
      context: body.subject.context,
      actions: { statementPropose: 'denied' as const },
    },
    relations: {},
    relationNodes: [],
  };

  async function show() {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <OverviewContext.Provider value={value}>
            <Summary id="summary" />
          </OverviewContext.Provider>
        </QueryClientProvider>,
      ),
    );
  }
  try {
    readPublicSubjectDocument.mockReset();
    readPublicSubjectDocument.mockResolvedValue({ ok: false });
    await show();
    expect(synopsis().textContent).toBe('English');
    expect(host.textContent).toContain(m.subject_synopsis_missing({}, { locale: 'en' }));
    await chooseSelect(synopsis(), 'Japanese');
    expect(host.textContent).toContain('Other language body.');
    expect(readPublicSubjectDocument).not.toHaveBeenCalled();
    await chooseSelect(synopsis(), 'English');
    const retry = host.querySelector('[data-slot="subject-text-unavailable"] a') as HTMLAnchorElement;
    expect(retry.textContent).toBe(m.subject_synopsis_retry({}, { locale: 'en' }));
    await act(async () => {
      retry.click();
      await Promise.resolve();
    });
    expect(readPublicSubjectDocument).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain(m.subject_synopsis_failed({}, { locale: 'en' }));

    const exact = {
      id: 'missing-synopsis',
      subjectId: body.subject.id,
      candidateId: missing.id,
      digest: 'b'.repeat(64),
      language: 'en',
      availability: 'available',
      body: fromPlainText('Recovered exact synopsis.'),
    };
    let finishRetired!: (result: PublicTextResult) => void;
    let finishCurrent!: (result: PublicTextResult) => void;
    let retiredSignal: AbortSignal | undefined;
    let currentSignal: AbortSignal | undefined;
    readPublicSubjectDocument.mockImplementationOnce((input) => {
      retiredSignal = input.signal;
      return new Promise((resolve) => (finishRetired = resolve));
    });
    await act(async () => {
      (host.querySelector('[data-slot="subject-text-unavailable"] a') as HTMLAnchorElement).click();
      await Promise.resolve();
    });
    await chooseSelect(synopsis(), 'Japanese');
    expect(retiredSignal?.aborted).toBe(true);
    await chooseSelect(synopsis(), 'English');
    readPublicSubjectDocument.mockImplementationOnce((input) => {
      currentSignal = input.signal;
      return new Promise((resolve) => (finishCurrent = resolve));
    });
    await act(async () => {
      (host.querySelector('[data-slot="subject-text-unavailable"] a') as HTMLAnchorElement).click();
      await Promise.resolve();
    });
    expect(currentSignal).not.toBe(retiredSignal);
    expect(currentSignal?.aborted).toBe(false);
    const currentRetry = host.querySelector('[data-slot="subject-text-unavailable"] a') as HTMLAnchorElement;
    currentRetry.focus();
    await act(async () => {
      finishRetired({ ok: true, document: { ...exact, body: fromPlainText('Retired synopsis.') } });
      await Promise.resolve();
    });
    expect(host.textContent).not.toContain('Retired synopsis.');
    expect(currentRetry.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(currentRetry);
    await act(async () => {
      finishCurrent({ ok: true, document: exact });
      await Promise.resolve();
    });
    expect(host.textContent).toContain('Recovered exact synopsis.');
    expect(host.textContent).not.toContain(m.subject_synopsis_missing({}, { locale: 'en' }));
  } finally {
    try {
      await close();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});
