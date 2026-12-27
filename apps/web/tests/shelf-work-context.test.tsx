import { expect, mock, spyOn, test } from 'bun:test';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import type { Locale } from '../src/paraglide/runtime.js';
import { currentShelfWorkContext, prepareShelfWorkContext } from '../src/library/shelf/shelf-work-context/context';
import {
  contextExampleRelease,
  shelfContextExamples,
  shelfExampleId,
} from '../src/stories/library/shelf/work-context-examples';
import { ShelfWorkContextView } from '../src/library/shelf/shelf-work-context/view';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { shelfEditionPeers } from '../src/library/shelf/received-entry-reading/edition';
import { ReceivedEntryReader } from '../src/library/shelf/received-entry-reading/view';
import type { ShelfRow } from '../src/library/shelf/shelf-rows';
import { shelfHref } from '../src/library/shelf/shelf-params';
import { displayLibraryTitle } from '../src/library/title';
import { subjectHref } from '../src/subject/subject-href';
import * as start from '../.storybook/react-start';

const html = (entry: ReturnType<typeof shelfContextExamples>[number], locale = 'en', isCurrent = () => true) =>
  renderToStaticMarkup(createElement(ShelfWorkContextView, { entry, locale, isCurrent }));

function readingHtml(entry: ReturnType<typeof shelfContextExamples>[number], locale = 'en', peers?: readonly string[]) {
  const row: ShelfRow = { entry, conflict: false, failure: null };
  return renderToStaticMarkup(
    createElement(ReceivedEntryReader, {
      id: 'entry-reading-test',
      peers,
      headingRef: createRef<HTMLHeadingElement>(),
      row,
      locale,
      isCurrent: () => true,
      progressAdmitted: true,
      close: () => {},
      position: { index: 0, count: 1, choose: () => {} },
      openProgress: () => {},
    }),
  );
}

test('homonyms retain exact creator roles, localized destinations and partial date precision, separate from state', () => {
  const entries = shelfContextExamples('en');
  const original = structuredClone(entries);
  expect(html(entries[0]!)).toContain('Author');
  expect(html(entries[1]!)).toContain('Director');
  expect(html(entries[1]!)).not.toContain('Author');
  expect(html(entries[0]!)).toContain(`/en/subjects/${shelfExampleId(500)}/`);
  expect(html(entries[1]!)).toContain(`/en/subjects/${shelfExampleId(501)}/`);
  expect(entries[0]!.workContext!.facts[1]!.text).toBe('2020');
  expect(entries[1]!.workContext!.facts[1]!.text).toBe('May 2021');
  expect(entries[2]!.workContext!.facts[1]!.text).toBe('May 3, 2022');
  expect(html(entries[2]!)).toContain('Based on');
  const ja = shelfContextExamples('ja')[1]!;
  expect(html(ja, 'ja')).toContain('監督');
  expect(html(ja, 'ja')).toContain(`/ja/subjects/${shelfExampleId(501)}/`);
  for (const entry of entries) expect(html(entry)).not.toMatch(/In progress|12|score|rating/);
  expect(entries).toEqual(original);
});

test('missing, withheld, stale or replaced contexts have no link; released bounds cannot hydrate another row', () => {
  const entry = shelfContextExamples('en')[0]!;
  for (const changed of [
    { ...entry, subject: null },
    { ...entry, revision: 8 },
    { ...entry, incarnationId: shelfExampleId(999) },
    { ...entry, subjectId: shelfExampleId(998) },
    { ...entry, subject: { ...entry.subject!, id: shelfExampleId(997) } },
  ])
    expect(currentShelfWorkContext(changed, 'en')).toBeNull();
  expect(html(entry, 'en', () => false)).toBe('');
  expect(html(entry, 'ja')).toBe('');
  expect(html(shelfContextExamples('en')[3]!)).toBe('');
  expect(html(shelfContextExamples('en')[4]!)).toBe('');
  expect(prepareShelfWorkContext(entry, undefined, 'en')).toBeNull();
  const withheld = {
    ...entry,
    facts: { 'schema:author': [{ kind: 'item' as const, id: shelfExampleId(500), labels: {} }] },
  };
  expect(prepareShelfWorkContext(withheld, contextExampleRelease, 'en')?.facts).toEqual([]);
  const many = {
    ...entry,
    facts: {
      'schema:author': Array.from({ length: 100 }, (_, n) => ({
        kind: 'item' as const,
        id: shelfExampleId(500 + n),
        labels: { en: `Creator ${n}` },
      })),
    },
  };
  expect(prepareShelfWorkContext(many, contextExampleRelease, 'en')?.facts).toHaveLength(3);
  const assignment = {
    ...entry,
    id: shelfExampleId(800),
    labelId: shelfExampleId(801),
    entryIdentity: { subjectId: entry.subjectId, revision: entry.revision, incarnationId: entry.incarnationId ?? null },
  };
  const bound = { ...assignment, workContext: prepareShelfWorkContext(assignment, contextExampleRelease, 'en') };
  expect(
    currentShelfWorkContext({ ...bound, entryIdentity: { ...assignment.entryIdentity, revision: 8 } }, 'en'),
  ).toBeNull();
  expect(currentShelfWorkContext({ ...bound, id: shelfExampleId(802) }, 'en')).toBeNull();
  expect(currentShelfWorkContext({ ...bound, labelId: shelfExampleId(803) }, 'en')).toBeNull();
});

test('actual label shelf list, grid and table retain context, state and progress without turning tombstones into links', async () => {
  mock.module('@tanstack/react-start', () => start);
  mock.module('@tanstack/react-start/server', () => start);
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const exposure = await import('../src/kernel/exposure');
  const admission = spyOn(exposure, 'useOperation').mockReturnValue(false);
  try {
    const { LabelShelfEntries } = await import('../src/library/shelf/shelf-view');
    const label = { id: shelfExampleId(800), name: 'Adaptations' };
    const entries = shelfContextExamples('en').map((entry, index) => {
      const row = { ...entry, id: shelfExampleId(900 + index), labelId: label.id };
      return { ...row, workContext: prepareShelfWorkContext(row, contextExampleRelease, 'en') };
    });
    for (const layout of ['list', 'grid', 'table'] as const) {
      const output = renderToStaticMarkup(
        createElement(LabelShelfEntries, { entries, label, locale: 'en', layout, size: 'm', csrfToken: null }),
      );
      expect(output.match(/data-slot="shelf-work-context"/g)).toHaveLength(3);
      expect(output).toContain('Director');
      expect(output).toContain('Currently reading');
      expect(output).toContain('Currently watching');
      expect(output).toContain('data-slot="tombstone"');
      expect(output).not.toContain(`/subjects/${entries[4]!.subjectId}/`);
      expect(output).not.toContain('href=""');
      const address = new URL(
        shelfHref('en', { label: label.id, type: 'schema:Book', layout, size: 'l', columns: 'title,status' }),
        'https://site.test',
      );
      expect(address.searchParams.get('label')).toBe(label.id);
      expect(address.searchParams.get('layout')).toBe(layout === 'grid' ? null : layout);
    }
  } finally {
    admission.mockRestore();
  }
});

test('same-title editions with matching ID ends keep distinct names on the record and its progress action', () => {
  const example = shelfContextExamples('en')[3]!;
  const ids = [shelfExampleId(1000100), shelfExampleId(2000100)];
  const rows = ids.map((subjectId) => ({
    entry: {
      ...example,
      subjectId,
      subject: { ...example.subject!, id: subjectId, type: 'bf:Instance', types: ['bf:Instance'] },
    },
    conflict: false,
    failure: null,
  }));
  const peers = shelfEditionPeers(rows, 'en');
  for (const { entry } of rows) {
    const reference = shortenIdentifier(entry.subjectId, ids);
    const record = readingHtml(entry, 'en', peers.get(entry.subjectId));
    expect(record.match(/<h2[^>]*>.*?<\/h2>/s)?.[0]).toContain(reference);
    expect(record.match(/<button[^>]*data-received-entry-progress-destination[^>]*>/)?.[0]).toContain(reference);
    expect(record).toContain('/en/subjects/' + entry.subjectId + '/');
  }
});

test('received Entry reading keeps supplied dates, active Progress and exact Work links in the nonmodal dialog', () => {
  for (const locale of ['en', 'zh-Hant', 'ja']) {
    const entry = shelfContextExamples(locale)[0]!;
    entry.createdAt = '2042-06-07T08:09:10.000Z';
    entry.updatedAt = '2043-07-08T09:10:11.000Z';
    entry.finishedAt = null;
    delete entry.lastActivityAt;
    entry.activeProgressSession = {
      mode: 'scalar_amount',
      unit: 'page',
      amount: '0.50',
      total: null,
      completedUnitCount: 0,
      locator: null,
      unitLabel: 'pages',
      unitLabelLanguage: 'en',
    };
    const output = readingHtml(entry, locale);
    const options = { locale: locale as Locale };
    const title = displayLibraryTitle(entry.subject!.label, locale).text;
    const work = subjectHref({ id: entry.subject!.id, label: title }, locale).href;

    expect(output).toContain('aria-labelledby="entry-reading-test-title"');
    expect(output).toContain(`href="${work}"`);
    expect(output).toContain('data-received-entry-progress-destination');
    expect(output).toContain(m.library_entry_reading_state_heading({}, options));
    expect(output.match(/data-entry-reading-exact-date=/g)).toHaveLength(1);
    expect(output).toContain(m.library_entry_reading_exact_value({}, options));
    expect(output).toContain('2042-06-07T08:09:10.000Z');
    expect(output).toContain('2043-07-08T09:10:11.000Z');
    expect(output).toContain(m.library_entry_reading_date_not_supplied({}, options));
    expect(output).toContain(m.library_entry_reading_date_empty({}, options));
    expect(output.match(/0\.50/g)).toHaveLength(1);
    expect(output).toContain('pages');
    expect(output).toContain(m.library_entry_reading_context_heading({}, options));
    expect(output).toContain(m.library_workspace_return({ title: m.library_workspace_shelf({}, options) }, options));
  }
});

test('entry details show the amount but withhold the visual share when the unit has no label', () => {
  const entry = shelfContextExamples('en')[0]!;
  entry.activeProgressSession = {
    mode: 'scalar_amount',
    unit: 'page',
    amount: '3',
    total: '12',
    completedUnitCount: 0,
    locator: null,
  };
  const unavailable = readingHtml(entry, 'en');
  expect(unavailable).toContain('3 / 12');
  expect(unavailable).toContain(m.library_progress_unit_unspecified());
  expect(unavailable).not.toContain('role="progressbar"');
  entry.activeProgressSession.unitLabel = 'pages';
  expect(readingHtml(entry, 'en')).toContain('role="progressbar"');
});

test('a cursor locator is shown once without implying a position or omitting the supplied total', () => {
  const entry = shelfContextExamples('en')[0]!;
  entry.activeProgressSession = {
    mode: 'cursor_position',
    unit: 'page',
    amount: null,
    total: '12',
    position: null,
    completedUnitCount: 0,
    locator: 'Afterword',
    unitLabel: 'pages',
  };
  const output = readingHtml(entry);
  expect(output.match(/Afterword/g)).toHaveLength(1);
  expect(output).toContain(m.library_entry_reading_total());
  expect(output).toContain('pages');
  expect(output).not.toContain('role="progressbar"');
  entry.activeProgressSession.position = '0';
  entry.activeProgressSession.locator = null;
  const positioned = readingHtml(entry);
  expect(positioned).toContain('0 / 12');
  expect(positioned).toContain(m.library_progress_locator());
  expect(positioned).toContain(m.library_entry_reading_value_unavailable());
});

test('an unavailable Subject keeps its state literal and has no Work or Progress destination', () => {
  const entry = shelfContextExamples('en')[4]!;
  entry.state = 'released-custom-state-id';
  delete entry.stateLabel;
  const output = readingHtml(entry);

  expect(output).toContain('released-custom-state-id');
  expect(output).toContain(m.library_entry_reading_state_unreleased());
  expect(output).toContain(m.library_subject_unavailable());
  expect(output).not.toContain(m.library_entry_reading_context_heading());
  expect(output).toContain(m.library_entry_reading_work_unavailable());
  expect(output).toContain(m.library_entry_reading_progress_destination_unavailable());
  expect(output).not.toContain('data-received-entry-work-destination');
  expect(output).not.toContain('data-received-entry-progress-destination');
  expect(output).not.toContain('href=');
});

test('an uncertain state action leaves the last received value as the reader state', () => {
  const entry = shelfContextExamples('en')[0]!;
  const row: ShelfRow = {
    entry,
    conflict: false,
    failure: null,
    unknownIntent: {
      subjectId: entry.subjectId,
      state: 'completed',
      revision: entry.revision,
      idempotencyKey: shelfExampleId(999),
    },
  };
  const output = renderToStaticMarkup(
    createElement(ReceivedEntryReader, {
      id: 'uncertain-entry-reading-test',
      headingRef: createRef<HTMLHeadingElement>(),
      row,
      locale: 'en',
      isCurrent: () => true,
      progressAdmitted: true,
      close: () => {},
      position: { index: 0, count: 1, choose: () => {} },
      openProgress: () => {},
    }),
  );
  const record = output.slice(output.indexOf('data-received-entry-record'));

  expect(record).toContain('Currently reading');
  expect(record).toContain(m.library_entry_reading_state_unknown());
  expect(record).toContain(m.library_entry_reading_last_received());
  expect(record).not.toContain('>Read<');
});
