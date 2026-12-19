import { expect, test } from 'bun:test';
import { act } from 'react';
import { readingStatusFile } from '../src/library/reading-status-file';
import { installLayoutGlobals } from './support/dom-globals.ts';

const subject = {
  id: '0193b000-0000-7000-8000-000000000001',
  type: 'bf:Instance',
  label: 'The Atlas of Borrowed Days',
  labels: ['private shelf'],
};
const entry = { subjectId: subject.id, state: 'reading', revision: 7, incarnationId: 'private', note: 'private' };
const choice = { id: entry.state, label: { text: '閱讀中', lang: 'zh-Hant' } };

test('a status file describes only this edition and its explicitly recorded state', () => {
  const file = readingStatusFile(subject, entry, [choice]);
  expect(JSON.parse(file!.json)).toEqual({
    format: 'rezics-reading-status',
    version: 1,
    subject_id: subject.id,
    subject_type: subject.type,
    title: subject.label,
    state: 'reading',
    state_label: '閱讀中',
    language: 'zh-Hant',
  });
  expect(readingStatusFile({ ...subject, type: 'schema:BookSeries' }, entry, [choice])).toBeNull();
  expect(readingStatusFile(subject, { ...entry, subjectId: crypto.randomUUID() }, [choice])).toBeNull();
  expect(readingStatusFile(subject, { ...entry, state: 'unsupported' }, [choice])).toBeNull();
  expect(readingStatusFile(subject, entry, [choice, choice])).toBeNull();
  expect(readingStatusFile({ ...subject, label: 'Wrong\u202etitle' }, entry, [choice])).toBeNull();
});

test('changing authority stops an open file handoff and a replacement entry requires a fresh preview', async () => {
  const { Window } = await import('happy-dom');
  const browser = new Window({ url: 'https://rezics.test/en/subjects/' + subject.id });
  const sent: File[] = [];
  Object.defineProperties(browser.navigator, {
    share: { configurable: true, value: async ({ files }: ShareData) => sent.push(...files!) },
    canShare: { configurable: true, value: () => true },
  });
  const restore = installLayoutGlobals(browser, { HTMLButtonElement: browser.HTMLButtonElement });
  const { createRoot } = await import('react-dom/client');
  const { ReadingStatusTransfer } = await import('../src/library/reading-status-transfer');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  let admitted = true;
  const lifetime = {
    active: true,
    seed: 'current',
    current: (operation?: string) => admitted && operation === 'library_entry.get',
  };
  const render = (revision: number) =>
    act(async () => {
      root.render(
        <ReadingStatusTransfer
          subject={subject}
          entry={{ ...entry, revision }}
          choices={[choice]}
          lifetime={lifetime}
        />,
      );
    });
  const preview = () =>
    act(async () => {
      const review = host.querySelector('details')!;
      review.open = true;
      review.dispatchEvent(new browser.Event('toggle') as unknown as Event);
    });
  const share = () =>
    act(async () => {
      Array.from(host.querySelectorAll('button'))
        .find((node) => node.textContent?.includes(m.library_reading_status_share()))!
        .click();
    });
  try {
    await render(7);
    await preview();
    expect(sent).toHaveLength(0);
    admitted = false;
    await share();
    expect(sent).toHaveLength(0);
    admitted = true;
    await render(8);
    expect(host.querySelector('pre')).toBeNull();
    await preview();
    const reviewed = host.querySelector('pre')!.textContent;
    await share();
    expect(sent).toHaveLength(1);
    expect(await sent[0]!.text()).toBe(reviewed);
    await act(async () => {
      browser.dispatchEvent(new browser.Event('pagehide'));
    });
    expect(host.querySelector('pre')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    restore();
    await browser.happyDOM.close();
  }
});
