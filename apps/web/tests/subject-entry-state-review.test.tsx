import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, test } from 'bun:test';
import { chooseSelect, selectOptions, selectTrigger } from './support/select';
import { m } from '../src/paraglide/messages.js';
import { act, type ComponentProps } from 'react';
import type { LibraryStateChoice } from '../src/library/profiles';
import type { SlotLifetime } from '../src/library/subject-library-current-origin';
import type { SubjectReference } from '../src/library/subject-ref';
import type { ReviewedEntryState } from '../src/library/subject-entry-state-review/review';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/subjects/subject/reader', width: 390, height: 844 });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLDivElement: window.HTMLDivElement,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  FocusEvent: window.FocusEvent,
  CSS: window.CSS,
  PointerEvent: window.PointerEvent,
  KeyboardEvent: window.KeyboardEvent,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
});

const { createRoot } = await import('react-dom/client');
const { SubjectEntryStateReview } = await import('../src/library/subject-entry-state-review/review');

const subject: SubjectReference = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000042',
  type: 'schema:Book',
  label: 'A supplied title that remains readable in a narrow review panel',
  typeLabel: 'Book',
};
const choices: LibraryStateChoice[] = [
  { id: 'planned', label: { text: 'Planned', lang: 'en' } },
  { id: 'in_progress', label: { text: 'In progress', lang: 'en' } },
  { id: 'completed', label: { text: 'Completed', lang: 'en' } },
  { id: 'paused', label: { text: 'Paused', lang: 'en' } },
  { id: 'remove', label: { text: 'Removed state', lang: 'en' } },
];
function lifetime(seed: string): SlotLifetime {
  const life: SlotLifetime = { seed, active: true, current: () => life.active };
  return life;
}
function button(host: HTMLElement, label: string): HTMLButtonElement {
  const found = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label,
  );
  expect(found).toBeDefined();
  return found!;
}

type EditorProps = ComponentProps<typeof SubjectEntryStateReview>;
function scenario(options: Partial<EditorProps>) {
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const saves: ReviewedEntryState[] = [];
  let props: EditorProps = {
    subject,
    locale: 'en',
    entry: null,
    receivedLabel: 'Other',
    stateOptions: choices,
    originKey: 'reader',
    lifetime: lifetime('reader'),
    disabled: false,
    busy: false,
    uncertain: false,
    conflict: null,
    onSave: async (review) => {
      saves.push(review);
      return { result: 'saved' };
    },
    onDismissConflict: () => {
      props = { ...props, conflict: null };
      root.render(<SubjectEntryStateReview {...props} />);
    },
    ...options,
  };
  return {
    host,
    saves,
    choose: (label: string) => chooseSelect(selectTrigger(host), label),
    render: async (next: Partial<EditorProps> = {}) => {
      props = { ...props, ...next };
      await act(async () => root.render(<SubjectEntryStateReview {...props} />));
    },
    close: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

afterAll(async () => {
  restoreDomGlobals();
  await window.happyDOM.close();
});

test('external saves require a current review through correction, unknown status and replacement', async () => {
  const currentLife = lifetime('entry-a1');
  const { host, saves, render, choose, close } = scenario({ mode: 'save', lifetime: currentLife });
  try {
    await render();
    await choose('In progress');
    const firstReview = host.querySelector<HTMLElement>('[data-entry-state-review-card]')!;
    expect(firstReview.textContent).not.toContain(subject.id);
    expect(firstReview.textContent).toContain(m.library_record_visibility());
    expect(firstReview.textContent).toContain(m.library_entry_review_absent());
    expect(firstReview.textContent).toContain('In progress');
    expect(saves).toHaveLength(0);
    expect(firstReview.getAttribute('aria-labelledby')).toBe(host.querySelector('h3')?.id);
    expect(window.document.activeElement).toBe(firstReview.querySelector('h3'));

    await act(async () => button(host, 'In progress' + m.library_entry_review_edit()).click());
    expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();
    expect(host.querySelector('[data-entry-state-editing]')?.textContent).toContain('In progress');
    expect(window.document.activeElement).toBe(selectTrigger(host));
    await choose('Planned');
    expect(host.querySelector('[data-entry-state-review-card]')?.textContent).toContain('Planned');
    await act(async () => button(host, m.library_entry_review_discard()).click());
    expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();
    expect(host.querySelector('[data-entry-state-editing]')).toBeNull();
    expect(window.document.activeElement).toBe(selectTrigger(host));
    expect(saves).toHaveLength(0);

    await choose('In progress');
    const save = button(host, m.library_entry_review_save());
    await act(async () => {
      save.click();
      save.click();
    });
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({
      subjectId: subject.id,
      subjectLabel: subject.label,
      state: 'in_progress',
      basis: null,
      originKey: 'reader',
      lifetime: currentLife,
    });
    expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();

    currentLife.active = false;
    await render({
      entry: { subjectId: subject.id, state: 'future_state', revision: 7, incarnationId: 'incarnation-a' },
      lifetime: lifetime('entry-a2'),
      originKey: 'entry-a2',
    });
    const trigger = selectTrigger(host);
    expect(trigger.textContent).toContain('Other');
    const options = await selectOptions(trigger);
    const unknown = options.find((item) => item.textContent?.trim() === 'Other');
    expect(unknown?.getAttribute('aria-disabled')).toBe('true');
    expect(options.some((item) => item.textContent?.includes('future_state'))).toBe(false);
    await choose('Planned');
    expect(host.querySelector('[data-entry-state-review-card]')?.textContent).toContain('Other');
    expect(host.querySelector('[data-entry-state-review-card]')?.textContent).toContain('Planned');
    expect(saves).toHaveLength(1);
    await act(async () => button(host, m.library_entry_review_save()).click());
    expect(saves).toHaveLength(2);
    expect(saves[1]?.basis).toEqual({
      subjectId: subject.id,
      state: 'future_state',
      revision: 7,
      incarnationId: 'incarnation-a',
    });

    const entry = { subjectId: subject.id, state: 'completed', revision: 8, incarnationId: 'incarnation-b' };
    const active = lifetime('entry-a3');
    await render({
      entry,
      receivedLabel: 'Completed',
      originKey: 'entry-a3',
      lifetime: active,
      conflict: {
        state: 'paused',
        stateLabel: 'Paused',
        stateLabelLanguage: 'en',
        originKey: 'entry-a3',
        hasAcceptedBasis: true,
        acceptedEntry: entry,
      },
    });
    expect(host.querySelector('[data-entry-state-conflict]')?.textContent).toContain('Completed');
    expect(host.querySelector('[data-entry-state-conflict]')?.textContent).toContain('Paused');
    await act(async () => button(host, m.library_entry_review_conflict_review()).click());
    expect(host.querySelector('[data-entry-state-review-card]')?.textContent).toContain('Completed');
    expect(saves).toHaveLength(2);

    active.active = false;
    await render({
      entry: { ...entry, revision: 9, incarnationId: 'incarnation-c' },
      originKey: 'entry-a4',
      lifetime: lifetime('entry-a4'),
    });
    expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();
    expect(host.textContent).not.toContain('Paused');
    expect(saves).toHaveLength(2);
  } finally {
    await close();
  }
});

test('quick actions change only a different activated state and keep management separate from conflict review', async () => {
  const currentLife = lifetime('quick');
  const entry = { subjectId: subject.id, state: 'planned', revision: 3, incarnationId: 'entry-a' };
  let visits = 0;
  const { host, saves, render, choose, close } = scenario({
    entry,
    receivedLabel: 'Planned',
    lifetime: currentLife,
    conflict: {
      state: 'paused',
      stateLabel: 'Paused',
      stateLabelLanguage: 'en',
      hasAcceptedBasis: true,
      acceptedEntry: entry,
      originKey: 'reader',
    },
    onManage: () => {
      visits++;
    },
  });
  try {
    await render();
    const trigger = selectTrigger(host);
    const manage = m.library_entry_management_reading({}, { locale: 'en' });
    expect(host.querySelector('[data-entry-state-conflict]')).toBeNull();
    expect((await selectOptions(trigger)).map((option) => option.textContent?.trim())).toEqual([
      m.library_subject_entry_visibility() + m.library_visibility_private(),
      ...choices.map(({ label }) => label.text),
      manage,
    ]);
    await choose('Planned');
    await act(async () => {
      trigger.focus();
      trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    });
    await choose(manage);
    expect(visits).toBe(1);
    expect(saves).toHaveLength(0);
    await choose('Removed state');
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({
      state: 'remove',
      stateLabel: 'Removed state',
      basis: entry,
      lifetime: currentLife,
    });
    expect(host.querySelector('[data-entry-state-review-card]')).toBeNull();
  } finally {
    await close();
  }
});

test('management requires a changed choice, retires stale drafts and rechecks the accepted conflict before saving', async () => {
  const currentLife = lifetime('manage');
  let entry = { subjectId: subject.id, state: 'planned', revision: 3, incarnationId: 'entry-a' };
  const { host, saves, render, choose, close } = scenario({
    mode: 'manage',
    entry,
    receivedLabel: 'Planned',
    originKey: 'manage',
    lifetime: currentLife,
  });
  const save = () => button(host, m.library_entry_management_save());
  try {
    await render();
    expect(save().disabled).toBe(true);
    await choose('Completed');
    expect(save().disabled).toBe(false);
    expect(saves).toHaveLength(0);
    await choose('Planned');
    expect(save().disabled).toBe(true);
    await choose('Paused');
    entry = { ...entry, revision: 4, incarnationId: 'entry-b' };
    await render({ entry });
    expect(save().disabled).toBe(true);
    expect(selectTrigger(host).textContent).toContain('Planned');
    const conflict = {
      state: 'completed',
      stateLabel: 'Completed',
      stateLabelLanguage: 'en',
      hasAcceptedBasis: false,
      originKey: 'manage',
    };
    await render({ conflict });
    expect(selectTrigger(host).disabled).toBe(true);
    await render({ conflict: { ...conflict, hasAcceptedBasis: true, acceptedEntry: entry } });
    await act(async () => button(host, m.library_entry_review_conflict_review()).click());
    expect(selectTrigger(host).textContent).toContain('Completed');
    expect(saves).toHaveLength(0);
    await act(async () => save().click());
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ state: 'completed', basis: entry, originKey: 'manage', lifetime: currentLife });
    expect(save().disabled).toBe(true);
  } finally {
    await close();
  }
});

test('changing just the audience preserves the entry and later state selections use its saved audience', async () => {
  const entry = {
    subjectId: subject.id,
    state: 'planned',
    audience: 'private' as const,
    revision: 3,
    incarnationId: 'entry-a',
  };
  const { host, saves, render, choose, close } = scenario({ mode: 'quick', entry, receivedLabel: 'Planned' });
  try {
    await render();
    expect(host.querySelectorAll('[role=combobox]')).toHaveLength(1);
    await choose(m.library_subject_entry_visibility() + m.library_visibility_private());
    const panel = window.document.querySelector('[role=dialog]') as unknown as HTMLElement;
    await chooseSelect(selectTrigger(panel, 1), m.library_visibility_public());
    expect(saves).toHaveLength(0);
    await act(async () => button(panel, m.library_subject_entry_save_public()).click());
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({
      state: 'planned',
      audience: 'public',
      basis: { revision: 3, incarnationId: 'entry-a' },
    });
    await render({ entry: { ...entry, audience: 'public', revision: 4 } });
    await choose('Completed');
    expect(saves).toHaveLength(1);
    const review = window.document.querySelector('[role=dialog]') as unknown as HTMLElement;
    await act(async () => button(review, m.library_subject_entry_save_public()).click());
    expect(saves[1]).toMatchObject({ state: 'completed', audience: 'public', basis: { revision: 4 } });
  } finally {
    await close();
  }
});
