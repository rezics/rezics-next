import { afterAll, expect, test } from 'bun:test';
import { act, useSyncExternalStore } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { activeRun, emptyRun, markTarget, saveRun } from './progress-model';
import { ProgressStore } from './progress-store';

const dom = installPostReadingDom();
const { fireEvent, getByRole, queryByRole } = await import('@testing-library/dom');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('../../tests/helpers/authoring-mount');
const { RunRow } = await import('./exploration-row');
const { m } = await import('../paraglide/messages.js');
afterAll(() => dom.restore());

test('return selects the private playthrough without putting its name or notes in a link, and loss of the source leaves edits available', async () => {
  setAuthoringFixtureLocale('en');
  const atlasId = '11111111-1111-4111-8111-111111111111';
  const id = '22222222-2222-4222-8222-222222222222';
  const first = {
    ...emptyRun(atlasId, id),
    label: 'Sunday',
    gameVersion: '2.0',
    mod: 'Winter',
    save: 'Slot 3',
    profile: 'Night',
  };
  const run = markTarget(markTarget(first, 'platform', 'toggle'), 'platform', { note: 'Last train' });
  const store = new ProgressStore('reader', window.localStorage);
  const initial = store.snapshot().book;
  store.edit(initial, saveRun(initial, run));
  function Row({ href }: { href: string | null }) {
    const state = useSyncExternalStore(store.subscribe, store.snapshot);
    const record = state.book.local.runs[0]!;
    return (
      <ul>
        <RunRow session={{ store, ...state, identity: 'visit' }} run={record} href={href} />
      </ul>
    );
  }
  const url = '/en/atlases/' + atlasId;
  const fixture = await mountAuthoringFixture(<Row href={url} />);
  try {
    const link = getByRole(fixture.host, 'link', { name: m.atlas_progress_resume() });
    expect(link.getAttribute('href')).toBe(url);
    link.addEventListener('click', (event) => event.preventDefault());
    await act(async () => link.click());
    expect(activeRun(new ProgressStore('reader', window.localStorage).snapshot().book, atlasId)).toEqual(run);
    await fixture.render(<Row href={null} />);
    expect(queryByRole(fixture.host, 'link')).toBeNull();
    expect(fixture.host.textContent).toContain('Sunday');
    expect(fixture.host.textContent).toContain('Winter');
    const inspect = fixture.host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    await act(async () => inspect.click());
    const panel = getByRole(document.body, 'dialog');
    const text = getByRole(panel, 'textbox', { name: m.atlas_progress_note() }) as HTMLTextAreaElement;
    expect(text.value).toBe('Last train');
    await act(async () => {
      fireEvent.input(text, { target: { value: '' } });
    });
    await act(async () => getByRole(panel, 'button', { name: m.atlas_progress_remove_note() }).click());
    expect(activeRun(store.snapshot().book, atlasId).targets).toEqual([
      { target: 'platform', note: '', visited: true },
    ]);
  } finally {
    await fixture.close();
  }
});
