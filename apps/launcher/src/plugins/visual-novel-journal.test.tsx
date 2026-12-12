import type { Instance, VisualNovelJournal, VisualNovelJournalDesktopApi } from '@rezics/launcher-contract';
import { expect, mock, test } from 'bun:test';
import type { HTMLElement as TestElement, HTMLTextAreaElement as TestArea } from 'happy-dom';
import { act } from 'react';
import { withDesktop } from '../renderer/desktop-test';

const instance: Instance = { id: 'game-test', kind: 'visual-novel', name: 'Frost' };
const original: VisualNovelJournal = {
  instanceId: instance.id,
  revision: 'a'.repeat(64),
  updatedAt: '2026-12-01T00:00:00.000Z',
  status: 'plan',
  rating: null,
  notes: 'Do not reveal the ending',
  routes: [],
};
const incoming = {
  title: 'Before dawn',
  draft: {
    status: 'paused' as const,
    rating: 8,
    notes: 'Imported ending',
    routes: [{ name: 'Festival', completed: true }],
  },
};

async function mount({ root, window, network }: Parameters<Parameters<typeof withDesktop>[0]>[0], journal = original) {
  const { VisualNovelJournalPanel } = await import('./visual-novel-journal');
  const refresh = mock(() => {});
  const api = {
    readVisualNovelJournal: mock<VisualNovelJournalDesktopApi['readVisualNovelJournal']>(async () => journal),
    updateVisualNovelJournal: mock<VisualNovelJournalDesktopApi['updateVisualNovelJournal']>(async (id, draft) => ({
      ...draft,
      instanceId: id,
      revision: 'b'.repeat(64),
      updatedAt: '2026-12-02T00:00:00.000Z',
    })),
    importVisualNovelJournal: mock<VisualNovelJournalDesktopApi['importVisualNovelJournal']>(async () => incoming),
    exportVisualNovelJournal: mock<VisualNovelJournalDesktopApi['exportVisualNovelJournal']>(async () => true),
  };
  await network(false);
  const show = (selected: Instance) =>
    act(async () => root.render(<VisualNovelJournalPanel api={api} instance={selected} refresh={refresh} />));
  await show(instance);
  const area = () => window.document.querySelector<TestArea>('textarea');
  const check = async () => {
    const item = window.document.querySelector<TestElement>('[role="checkbox"]');
    if (!item) throw new Error('Missing checkbox.');
    await act(async () => item.click());
  };
  return { api, refresh, show, area, check };
}

test('an offline player changes status, rates the story and checks a route without changing status automatically', () =>
  withDesktop(async (desktop) => {
    const { click, input, window, text, button } = desktop;
    const { api, refresh, check } = await mount(desktop);
    await click('Reading');
    expect(button('Reading')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => window.document.querySelector<TestElement>('[id$="-rating"]')!.click());
    const option = [...window.document.querySelectorAll<TestElement>('[role="option"]')].find(
      (row) => row.textContent === '9 / 10',
    );
    await act(async () => option!.click());
    await click('Add route');
    expect(button('Save journal')?.disabled).toBe(true);
    await input('route-1', 'Moon');
    await check();
    expect(text()).toContain('1 of 1 complete');
    await click('Add route');
    await input('route-2', 'moon');
    expect(text()).toContain('different name');
    expect(button('Save journal')?.disabled).toBe(true);
    await click('Remove route 2');
    await click('Save journal');
    expect(api.updateVisualNovelJournal).toHaveBeenCalledWith(
      instance.id,
      {
        status: 'reading',
        rating: 9,
        routes: [{ name: 'Moon', completed: true }],
        notes: original.notes,
      },
      original.revision,
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(text()).toContain('Journal saved.');
    expect(button('Save journal')?.disabled).toBe(true);
    expect(window.localStorage.length).toBe(0);
  }));

test('private notes leave the DOM on blur, save and instance change, and file copies require a separate opt-in', () =>
  withDesktop(async (desktop) => {
    const { click, text, window } = desktop;
    const { api, area, show, check } = await mount(desktop);
    expect(area()).toBeNull();
    expect(text()).not.toContain(original.notes);
    await click('Export journal');
    expect(api.exportVisualNovelJournal).toHaveBeenLastCalledWith(instance.id, original.revision, false);
    await click('Reveal notes');
    expect(area()?.value).toBe(original.notes);
    await check();
    await act(async () => {
      window.dispatchEvent(new window.Event('blur'));
    });
    expect(area()).toBeNull();
    await click('Export journal');
    expect(api.exportVisualNovelJournal).toHaveBeenLastCalledWith(instance.id, original.revision, false);
    await click('Reveal notes');
    await check();
    await click('Export journal');
    expect(api.exportVisualNovelJournal).toHaveBeenLastCalledWith(instance.id, original.revision, true);
    expect(area()).toBeNull();
    await click('Reveal notes');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!.set!.call(area(), 'Chapter 4');
      area()!.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await click('Save journal');
    expect(api.updateVisualNovelJournal.mock.calls[0]?.[1].notes).toBe('Chapter 4');
    expect(area()).toBeNull();
    await click('Reveal notes');
    expect(area()?.value).toBe('Chapter 4');
    api.readVisualNovelJournal.mockResolvedValueOnce({ ...original, instanceId: 'other' });
    await show({ ...instance, id: 'other' });
    expect(area()).toBeNull();
    expect(text()).not.toContain('Chapter 4');
  }));

test('a file is reviewed before use and existing notes survive unless explicitly replaced', () =>
  withDesktop(async (desktop) => {
    const { click, button, text } = desktop;
    const { api, check, area } = await mount(desktop);
    await click('Import journal');
    expect(text()).toContain('Before dawn');
    expect(text()).not.toContain(incoming.draft.notes);
    expect(button('Save journal')?.disabled).toBe(true);
    await click('Cancel import');
    expect(api.updateVisualNovelJournal).not.toHaveBeenCalled();
    await click('Import journal');
    await click('Use as draft');
    expect(text()).toContain('1 of 1 complete');
    expect(api.updateVisualNovelJournal).not.toHaveBeenCalled();
    expect(button('Import journal')?.disabled).toBe(true);
    await click('Reveal notes');
    expect(area()?.value).toBe(original.notes);
    await click('Discard draft');
    await click('Import journal');
    await check();
    await click('Use as draft');
    expect(area()).toBeNull();
    await click('Save journal');
    expect(api.updateVisualNovelJournal).toHaveBeenCalledWith(instance.id, incoming.draft, original.revision);
  }));

test('a rejected save keeps edits visible until an explicit reload, and optional playtime does not alter the draft', () =>
  withDesktop(async (desktop) => {
    const { click, button, text } = desktop;
    const { api, refresh } = await mount(desktop, { ...original, recordedSeconds: 'available' });
    expect(api.readVisualNovelJournal).toHaveBeenCalledTimes(1);
    await click('Paused');
    api.readVisualNovelJournal.mockResolvedValueOnce({ ...original, recordedSeconds: 3750 });
    await click('Check recorded time');
    expect(api.readVisualNovelJournal).toHaveBeenLastCalledWith(instance.id, true);
    expect(text()).toContain('1 h 2 min');
    api.updateVisualNovelJournal.mockRejectedValueOnce(new Error('The journal changed.'));
    await click('Save journal');
    expect(text()).toContain('journal changed');
    expect(button('Paused')?.getAttribute('aria-pressed')).toBe('true');
    expect(refresh).not.toHaveBeenCalled();
    api.readVisualNovelJournal.mockResolvedValueOnce({ ...original, status: 'completed', revision: 'c'.repeat(64) });
    await click('Discard draft and reload');
    expect(button('Completed')?.getAttribute('aria-pressed')).toBe('true');
    expect(text()).not.toContain('journal changed');
  }));
