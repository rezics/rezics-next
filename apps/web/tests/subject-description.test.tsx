import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fromMarkdown } from '@rezics/document';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { Subject } from '../src/subject/types';
import type { OverviewValue } from '../src/features/pages/overview';
import type { Stmt } from '../src/features/pages/shared';
import recording from '../src/kernel/recorded/subject-page.json';
import subjectRecording from '../src/kernel/recorded/subject.json';
import { subjectViewHref } from '../src/subject/subject-href';
import { renderedDocument } from './support/rendered-document';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/session/query.ts', () => ({ useSession: () => ({ state: 'unknown', csrfToken: null }) }));
type PublicTextResult = { ok: false } | { ok: true; document: Record<string, unknown> };
const readPublicSubjectDocument = mock(async (_input: unknown): Promise<PublicTextResult> => ({ ok: false }));
mock.module('../src/features/pages/subject-queries.ts', () => ({ readPublicSubjectDocument }));
const { Summary, OverviewContext } = await import('../src/features/pages/overview');
const { Window } = await import('happy-dom');

function reading(text: string, language = 'en', synopsis?: ReturnType<typeof rich>, subjectId?: string): OverviewValue {
  const subject = structuredClone(subjectRecording.subject) as Subject;
  if (subjectId) subject.id = subjectId;
  subject.descriptions = { [language]: text };
  subject.statements = { 'schema:abstract': synopsis ? [synopsis.statement] : [] } as Subject['statements'];
  const read = Object.values(
    planReads(platformRegistry, recording.document as CompositionDocument, { subject: subject.id }).reads,
  ).find((read) => read.kind === 'subject')!;
  const body = {
    subject,
    related: {},
    documents:
      synopsis?.text === undefined
        ? {}
        : { [synopsis.statement.id]: availableDocument(subject.id, synopsis, synopsis.text) },
  };
  return {
    subjectLabel: subjectRecording.subject.labels.en,
    locale: 'en',
    subject: subject.id,
    link: ({ children, ...props }) => <a {...props}>{children}</a>,
    reader: { spoilerLevel: 0, suitability: 'blur' },
    labels: {
      spoilerShow: 'Show spoilers',
      spoilerHide: 'Hide spoilers',
      documentSpoiler: 'Reveal inline spoiler',
      cover: { withheld: 'Withheld', reveal: 'Reveal', credit: 'Credit', via: 'Via' },
    },
    unlabelled: 'Unlabelled',
    spoilerShow: 'Show spoilers',
    details: 'Details',
    cover: 'Cover',
    coverVia: 'Via',
    licence: 'Licence',
    source: 'Source',
    sources: 'Sources',
    sections: new Map([['summary', { ok: true, read, body }]]),
    about: {
      statements: 'facts',
      facts: <div data-testid="facts">Facts</div>,
      tags: <div data-testid="tags">Tags</div>,
    },
    relations: {},
    relationNodes: [],
  };
}

function composition(value: OverviewValue) {
  return (
    <OverviewContext.Provider value={value}>
      <Summary id="summary" />
    </OverviewContext.Provider>
  );
}

function render(value: OverviewValue) {
  return renderedDocument(renderToStaticMarkup(composition(value))).body;
}

function rich(
  text?: string,
  level = 0,
  documentId = 'document-a',
  candidateId = '0494501a-36af-8cc7-95c9-d7ffe4728201',
) {
  const content = { language: 'en', document: documentId, digest: 'b'.repeat(64) };
  const statement: Stmt = {
    id: candidateId,
    rank: 'normal',
    property: { id: 'schema:abstract', data_type: 'document' },
    value: { type: 'value', content },
    qualifiers: level
      ? [
          {
            property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
            value: { type: 'value', content: { amount: `+${level}`, unit: '1' } },
          },
        ]
      : [],
    references: [],
  };
  return { text, statement, content };
}

function missingSummary(documentId: string, subjectId?: string) {
  const synopsis = rich(undefined, 0, documentId);
  const value = reading('', 'en', synopsis, subjectId);
  return { value, document: (text: string) => availableDocument(value.subject!, synopsis, text) };
}

function availableDocument(subjectId: string, { statement, content }: ReturnType<typeof rich>, text: string) {
  return {
    id: content.document,
    subjectId,
    candidateId: statement.id,
    digest: content.digest,
    language: content.language,
    revision: 1,
    availability: 'available',
    body: fromMarkdown(text, 'text'),
  };
}

async function mountSummary(value: OverviewValue) {
  const window = new Window({ url: 'https://site.invalid/en' });
  const globals = [
    'window',
    'document',
    'navigator',
    'HTMLElement',
    'HTMLButtonElement',
    'HTMLInputElement',
    'Element',
    'Node',
    'Document',
    'DocumentFragment',
    'ShadowRoot',
    'MutationObserver',
    'ResizeObserver',
    'Event',
    'MouseEvent',
    'PointerEvent',
    'KeyboardEvent',
    'FocusEvent',
    'CSS',
    'getComputedStyle',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'IS_REACT_ACT_ENVIRONMENT',
  ];
  const saved = new Map(globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const key of globals)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === 'window' ? window : key === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[key],
    });
  const { createRoot } = await import('react-dom/client');
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  await act(async () => root.render(composition(value)));
  return {
    window,
    host,
    render: async (next: OverviewValue) => act(async () => root.render(composition(next))),
    close: async () => {
      await act(async () => root.unmount());
      for (const key of globals) {
        const descriptor = saved.get(key);
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      await window.happyDOM.close();
    },
  };
}

test('short descriptions stay inline through the 420-character/two-paragraph boundary', () => {
  for (const text of ['A short description.', 'a'.repeat(420), 'First line\nSecond line\n\nSecond paragraph.']) {
    const body = render(reading(text));
    expect(body.querySelector('details')).toBeNull();
    expect([...body.querySelectorAll('p')].filter((paragraph) => paragraph.textContent === text)).toHaveLength(1);
    expect(body.querySelector('[data-slot="subject-text-unavailable"]')).toBeNull();
  }
});

test('Long fallback Subject descriptions remain bounded before explicit expansion while complete text language and spoiler controls stay accessible', () => {
  const text = `  ${'Une histoire de voyage. '.repeat(28)}\n\nLa suite.\nUne autre ligne.  `;
  const body = render(reading(text, 'fr'));
  const passage = body.querySelector('[data-slot="summary-disclosure"]')!;
  const details = passage.querySelector('details')!;
  const summary = details.querySelector('summary')!;
  const preview = passage.querySelector('[data-disclosure-preview] p')!;
  const full = details.querySelector('p')!;
  expect(details.hasAttribute('open')).toBe(false);
  expect(details.firstElementChild).toBe(summary);
  expect(summary.hasAttribute('role')).toBe(false);
  expect(summary.textContent).toContain(m.subject_summary_expand({}, { locale: 'en' }));
  expect(summary.textContent).toContain(m.subject_summary_collapse({}, { locale: 'en' }));
  expect(preview.getAttribute('lang')).toBe('fr');
  expect(preview.textContent!.length).toBeLessThanOrEqual(421);
  expect(summary.contains(preview)).toBe(false);
  expect(full.getAttribute('lang')).toBe('fr');
  expect(full.textContent).toBe(text);
  expect(details.querySelectorAll('p')).toHaveLength(1);
  // Native open changes reveal the same stored text; there is no JS body replacement or second full prose copy.
  details.open = true;
  expect(details.querySelector('p')).toBe(full);
  expect(full.textContent).toBe(text);
  details.open = false;
  expect(full.textContent).toBe(text);
  const languageName = new Intl.DisplayNames(['en'], { type: 'language' }).of('fr')!;
  expect(body.textContent).toContain(languageName);
  const about = body.querySelector('[data-slot="subject-summary"]')!;
  const children = [...about.querySelectorAll('[data-testid], a')];
  expect(children.indexOf(body.querySelector('[data-testid="facts"]')!)).toBeLessThan(
    children.indexOf(body.querySelector('[data-testid="tags"]')!),
  );
  expect(children.at(-1)?.textContent).toBe('Details');
});

test('excerpt preserves graphemes, paragraph boundaries, literal markup and unbroken tokens', () => {
  for (const cluster of ['😀', 'e\u0301', '👩🏽‍🚀', '🇫🇷']) {
    const text = `${'a'.repeat(419)}${cluster} trailing text`;
    const body = render(reading(text));
    expect(body.querySelector('[data-disclosure-preview] p')?.textContent).toBe(`${'a'.repeat(419)}…`);
    expect(body.querySelector('details p')?.textContent).toBe(text);
  }
  for (const separator of ['\n\n', '\r\n\r\n', '\r\r', '\n \t\n']) {
    const text = `First\nline${separator}Second paragraph${separator}Third paragraph`;
    const value = reading(text);
    const body = render(value);
    // HTML parsing may normalize CR/CRLF to LF; the serialized body still carries the original text.
    const lines = (text: string) => text.replace(/\r\n?/g, '\n');
    expect(lines(body.querySelector('[data-disclosure-preview] p')!.textContent!)).toBe(
      lines(`First\nline${separator}Second paragraph…`),
    );
    expect(lines(body.querySelector('details p')!.textContent!)).toBe(lines(text));
    expect(renderToStaticMarkup(composition(value))).toContain(text);
  }
  const token = `https://example.test/${'x'.repeat(1000)}`;
  const text = `<script>alert('literal')</script> <a href="/private">plain text</a> ${token}`;
  const body = render(reading(text));
  expect(body.querySelector('script')).toBeNull();
  expect(body.querySelector('details a')).toBeNull();
  expect(body.querySelector('details p')?.textContent).toBe(text);
});

test('unavailable rich text stays unavailable alongside bounded fallback; selected rich summaries retain links and spoiler boundaries', () => {
  const unavailable = rich();
  const fallback = 'Fallback only. '.repeat(60);
  const body = render(reading(fallback, 'en', unavailable));
  expect(body.querySelector('[data-slot="subject-text-unavailable"]')).not.toBeNull();
  expect(body.querySelector('details p')?.textContent).toBe(fallback);

  const markdown = `Visible start >!secret ending!< ${'ordinary prose '.repeat(50)} [Complete link](https://example.test/complete)`;
  const selected = render(reading('Fallback must not render.', 'en', rich(markdown)));
  expect(selected.textContent).not.toContain('Fallback must not render.');
  expect(selected.querySelector('[data-disclosure-preview]')?.textContent).not.toContain('secret ending');
  expect(selected.querySelector('[data-disclosure-preview] a')).toBeNull();
  expect(selected.querySelector('details [data-slot="document-body"] a')?.getAttribute('href')).toBe(
    'https://example.test/complete',
  );
  expect(selected.querySelector('button[aria-label="Reveal inline spoiler"]')).not.toBeNull();

  const gated = render(reading('Fallback must not render.', 'en', rich(markdown, 1)));
  expect(gated.querySelector('button[aria-label="Show spoilers"]')).not.toBeNull();
  expect(gated.querySelector('[inert][aria-hidden="true"]')?.textContent).toContain('Visible start');
  expect(gated.textContent).not.toContain('secret ending');
  expect(gated.querySelector('details')).toBeNull();
  const permitted = reading('Fallback must not render.', 'en', rich(markdown, 1));
  permitted.reader = { spoilerLevel: 1, suitability: 'blur' };
  expect(render(permitted).querySelector('details')).not.toBeNull();
});

test('failed public text retries in place, blocks overlapping clicks, and renders the recovered document', async () => {
  readPublicSubjectDocument.mockReset();
  let rejectFirst!: (result: PublicTextResult) => void;
  let calls = 0;
  const fixture = missingSummary('text-retry');
  readPublicSubjectDocument.mockImplementation(() => {
    calls += 1;
    return calls === 1
      ? new Promise((resolve) => (rejectFirst = resolve))
      : Promise.resolve({
          ok: true,
          document: fixture.document('Recovered prose.'),
        });
  });
  const mounted = await mountSummary(fixture.value);
  try {
    const retry = mounted.host.querySelector('a')!;
    expect(retry.getAttribute('href')).toBe(
      subjectViewHref({ id: fixture.value.subject!, label: fixture.value.subjectLabel! }, 'en', 'details'),
    );
    await act(async () => retry.click());
    await act(async () => retry.click());
    expect(calls).toBe(1);
    expect(readPublicSubjectDocument.mock.calls[0]?.[0]).toMatchObject({
      data: { documentId: 'text-retry', locale: 'en', reader: null },
    });
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      rejectFirst({ ok: false });
      await Promise.resolve();
    });
    expect(mounted.host.querySelector('[data-slot="subject-text-unavailable"]')).not.toBeNull();
    await act(async () => {
      mounted.host.querySelector('a')!.click();
      await Promise.resolve();
    });
    expect(calls).toBe(2);
    expect(mounted.host.textContent).toContain('Recovered prose.');
    expect(mounted.host.querySelector('[data-slot="subject-text-unavailable"]')).toBeNull();
  } finally {
    await mounted.close();
  }
});

test('late text for another Subject is discarded and an available empty document clears the failure', async () => {
  readPublicSubjectDocument.mockReset();
  const first = missingSummary('text-first', 'subject-first');
  const second = missingSummary('text-second', 'subject-second');
  let finishFirst!: (result: PublicTextResult) => void;
  let finishSecond!: (result: PublicTextResult) => void;
  readPublicSubjectDocument
    .mockImplementationOnce(() => new Promise<PublicTextResult>((resolve) => (finishFirst = resolve)))
    .mockImplementationOnce(() => new Promise<PublicTextResult>((resolve) => (finishSecond = resolve)));
  const mounted = await mountSummary(first.value);
  try {
    const retry = () => mounted.host.querySelector('[data-slot="subject-text-unavailable"] a')!;
    await act(async () => retry().click());
    const initial = readPublicSubjectDocument.mock.calls[0]![0] as { signal: AbortSignal };
    await mounted.render(second.value);
    expect(initial.signal.aborted).toBe(true);
    await act(async () => retry().click());
    expect(readPublicSubjectDocument).toHaveBeenCalledTimes(2);
    await act(async () => finishFirst({ ok: true, document: first.document('Late first Subject text.') }));
    expect(mounted.host.textContent).not.toContain('Late first Subject text.');
    expect(retry().getAttribute('aria-busy')).toBe('true');
    await act(async () => finishSecond({ ok: true, document: second.document('') }));
    expect(mounted.host.querySelector('[data-slot="subject-text-unavailable"]')).toBeNull();
    expect(mounted.host.querySelector('[data-slot="document-body"]')).not.toBeNull();
  } finally {
    await mounted.close();
  }
});

test('the summary reveals once by keyboard and resets for a different statement', async () => {
  const mounted = await mountSummary(reading('', 'en', rich('Hidden story. '.repeat(60), 1)));
  const { window, host } = mounted;
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-slot="spoiler-blur-toggle"]')!;
    expect(button.getAttribute('aria-label')).toBe('Show spoilers');
    await act(async () => user.tab());
    expect(window.document.activeElement).toBe(button);
    await act(async () => user.keyboard('{Enter}'));
    expect(host.querySelector('[data-slot="spoiler-blur-toggle"]')).toBeNull();
    expect(window.document.activeElement).toBe(host.querySelector('[data-slot="spoiler-blur-content"]'));
    expect(host.querySelector('[data-slot="summary-disclosure"] details')?.open).toBe(false);
    await act(async () => user.keyboard(' '));
    expect(host.querySelector('[data-slot="spoiler-blur"]')?.getAttribute('data-state')).toBe('revealed');
    const changed = rich(
      'Different hidden story. '.repeat(60),
      1,
      'document-b',
      '0494501a-36af-8cc7-95c9-d7ffe4728202',
    );
    await mounted.render(reading('', 'en', changed));
    expect(host.querySelector('button[aria-label="Show spoilers"]')).not.toBeNull();
    expect(host.querySelector('[inert][aria-hidden="true"]')?.textContent).toContain('Different hidden story.');
    expect(host.querySelector('[data-slot="document-body"]')).toBeNull();
  } finally {
    await mounted.close();
  }
});
