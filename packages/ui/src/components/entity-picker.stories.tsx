import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { act, useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { storyCover, coverSrc } from '../../../../scripts/storybook/media.ts';
import { settled, withSurface } from '../stories/support.tsx';
import { focusForTyping } from '../test/focus.ts';
import {
  EntityPicker,
  entityPickerDistinctions,
  type EntityPickerProps,
  type EntityPickerSearch,
  type EntityPickerSubject,
} from './entity-picker.tsx';

const subject = (id: string, title: string, typeLabel: string, year: number | undefined, cover = true) =>
  ({
    id,
    title,
    types: ['creative-work'],
    typeLabel,
    year,
    cover: cover ? storyCover(id).cover : null,
  }) satisfies EntityPickerSubject;

const catalogue: EntityPickerSubject[] = [
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa01', 'The Three-Body Problem', 'Novel', 2008),
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa02', '三体', '小说', 2008),
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa03', 'Three Days of Happiness', 'Light novel', 2017),
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa04', 'Thursday Next', 'Novel', 2001),
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa05', 'Three-Body', 'Anime series', 2023),
  subject('urn:rezics:0192f3a1-7c1e-7b52-9d34-aa06', '銀河英雄伝説', 'アニメ', 1988),
];

const odd: EntityPickerSubject[] = [
  subject(
    'long-cjk',
    '《银河英雄传说：新月之梦》——关于自由行星同盟与银河帝国之间漫长战争的叙事诗集与未发表手稿合订本',
    '小说',
    2019,
  ),
  subject(
    'long-latin',
    'Supercalifragilisticexpialidocious-Adventures-of-an-Extraordinarily-Long-Unbroken-Title',
    'Novel',
    undefined,
  ),
  subject('bare', 'Untitled', '', undefined, false),
  subject('no-cover', '無題の物語', 'Visual novel', 2011, false),
];

interface FakeSearch {
  delay?: number;
  /** While `value` is true every search fails, as with no connection. */
  offline?: { value: boolean };
  spy?: ReturnType<typeof fn>;
  pool?: EntityPickerSubject[];
}

/** A search over the catalogue that honours its signal, as a fetch does. */
const fakeSearch =
  ({ delay = 0, offline, spy, pool = catalogue }: FakeSearch = {}): EntityPickerSearch =>
  (text, signal) => {
    spy?.(text, signal);
    if (offline?.value) return Promise.reject(new Error('offline'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => resolve(pool.filter((entry) => entry.title.toLowerCase().includes(text.toLowerCase()))),
        delay,
      );
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
  };

const meta = {
  title: 'Forms/Entity Picker',
  component: EntityPicker,
  tags: ['autodocs'],
  args: { label: 'Subject', placeholder: 'Search the catalogue', src: coverSrc, search: fakeSearch(), debounce: 40 },
  parameters: {
    docs: {
      description: {
        component:
          'Search for a subject by title. Results use illustrative artwork and show the type and year. Namesakes with the same visible details get a short reference. Choosing a result keeps the complete subject for the form.',
      },
    },
  },
  decorators: [
    withSurface,
    (Story) => (
      <div className="min-h-[34rem] max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EntityPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

// Use the shared phone (390px), desktop (1280px), theme and locale globals for every state.
export const Empty: Story = {
  args: { placeholder: '' },
  async play({ canvasElement }) {
    await expect(within(canvasElement).getByRole('combobox', { name: 'Subject' })).toHaveValue('');
  },
};

export const Selected: Story = {
  args: { multiple: true, defaultValue: odd.slice(0, 2) },
  async play({ canvasElement }) {
    const list = within(canvasElement).getByRole('list', { name: 'Selected' });
    await expect(within(list).getAllByRole('button')).toHaveLength(2);
    await expect(list).toHaveTextContent(odd[0]!.title);
    await expect(list).toHaveTextContent(odd[1]!.title);
  },
};

const slowSearch: EntityPickerSearch = (query, signal) => {
  if (query === 'three') return fakeSearch()(query, signal);
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
};

export const SlowSearch: Story = {
  args: {
    multiple: true,
    defaultValue: odd.slice(0, 1),
    search: slowSearch,
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'three');
    await enabled(/The Three-Body Problem/);
    await settled(await screen.findByRole('listbox', { name: 'Subject' }));
    await expect(input).toHaveFocus();
    await userEvent.keyboard('x');
    await waitFor(() => {
      expect(input).toHaveValue('threex');
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('Searching…');
      expect(status).toBeVisible();
      expect(screen.getByRole('option', { name: /The Three-Body Problem/ })).toHaveAttribute('aria-disabled', 'true');
    });
    const selected = canvas.getByRole('list', { name: 'Selected' });
    await expect(selected).toHaveTextContent(odd[0]!.title);
    await expect(within(selected).getByRole('button', { name: `Remove ${odd[0]!.title}` })).toBeEnabled();
  },
};

const options = () => screen.findAllByRole('option');
const enabled = (name: RegExp | string) =>
  waitFor(() => {
    const option = screen.getByRole('option', { name });
    expect(option).toBeVisible();
    expect(option).not.toHaveAttribute('aria-disabled', 'true');
    return option;
  });

const typed = fn();
const highlightedIndex = () =>
  screen.queryAllByRole('option').findIndex((option) => option.hasAttribute('data-highlighted'));

/** Moves the highlight to the named option with the arrow key. */
const highlight = async (name: RegExp | string) => {
  // Choosing a subject closes the list; the arrow key opens it again.
  const input = screen.getByRole('combobox');
  await focusForTyping(input);
  if (input.getAttribute('aria-expanded') !== 'true') {
    await userEvent.keyboard('{ArrowDown}');
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'true'));
  }
  const target = await enabled(name);
  const want = screen.getAllByRole('option').indexOf(target);
  // A list that is still opening drops keys, so press again until the highlight arrives.
  await waitFor(async () => {
    if (highlightedIndex() === want) return;
    await userEvent.keyboard('{ArrowDown}');
    throw new Error(`Expected highlight on ${String(name)} at index ${want}, got ${highlightedIndex()}`);
  });
};

/** Highlights the option, presses Enter, and waits for the list to close, which a choice always does. */
const choose = async (name: RegExp | string) => {
  await highlight(name);
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false'));
};

const sameTitle = Array.from({ length: 9 }, (_, i) =>
  subject('018943aa-abc' + (i + 1) + '-4abc-9abc-0123456789ab', 'Night Train', 'Novel', 2019, false),
);

export const AllMatches: Story = {
  name: 'Find a namesake beyond the suggestions',
  args: {
    search: fakeSearch({ pool: sameTitle.slice(0, 8) }),
    searchPage: async (_text, _signal, cursor) => {
      if (cursor === 'gap') return { items: [], next: 'later' };
      return cursor === 'later'
        ? { items: sameTitle.slice(8), next: null }
        : { items: sameTitle.slice(0, 8), next: 'gap' };
    },
    onValueChange: fn(),
  },
  async play({ canvas, args }) {
    const input = canvas.getByRole('combobox');
    await userEvent.type(input, 'Lake');
    await expect(await screen.findByText('No suggestions.')).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Search all matches' })).toBeEnabled();
    await userEvent.clear(input);
    await userEvent.type(input, 'Night');
    const more = await screen.findByRole('button', { name: 'Search all matches' });
    await expect(screen.getAllByRole('option')).toHaveLength(8);
    await userEvent.tab();
    await expect(more).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Next page' });
    await expect(input).toHaveFocus();
    await userEvent.keyboard('{PageDown}');
    const ninth = /018943aa-abc9-/;
    await enabled(ninth);
    await userEvent.keyboard('{PageUp}');
    await enabled(/018943aa-abc1-/);
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    await choose(ninth);
    await expect(args.onValueChange).toHaveBeenLastCalledWith([expect.objectContaining({ id: sameTitle[8]!.id })]);
    await expect(canvas.getByText(sameTitle[8]!.id)).toBeVisible();
  },
};

export const SparsePages: Story = {
  name: 'Retry the interrupted search after an empty page',
  args: { inlineResults: true },
  render: function SparseSearch(args) {
    const failed = useRef(false);
    return (
      <EntityPicker
        {...args}
        search={{
          page: async (_text, _signal, cursor) => {
            if (!cursor && failed.current) throw new Error('Expected a retry at the interrupted page');
            if (!cursor) return { items: [], next: 'later' };
            if (!failed.current) {
              failed.current = true;
              throw Object.assign(new Error('Results pending'), { resultsPending: true });
            }
            return { items: sameTitle.slice(8), next: null };
          },
        }}
      />
    );
  },
  async play({ canvas }) {
    const input = canvas.getByRole('combobox');
    await userEvent.type(input, 'Night');
    const retry = await canvas.findByRole('button', { name: 'Try again' });
    await expect(canvas.getByRole('status')).toHaveTextContent('Results are not ready yet. Your search is unchanged.');
    await userEvent.click(retry);
    await enabled(/018943aa-abc9-/);
    await expect(input).toHaveValue('Night');
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('button', { name: 'Previous page' })).toBeNull();
  },
};

export const SearchAsYouType: Story = {
  name: 'Subject search as you type',
  args: { search: fakeSearch({ spy: typed }), debounce: 600 },
  async play({ canvasElement }) {
    typed.mockClear();
    const input = within(canvasElement).getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'three');
    const option = await enabled(/The Three-Body Problem/);
    // One search for the finished word, not one per keystroke.
    await expect(typed).toHaveBeenCalledTimes(1);
    await expect(typed.mock.calls[0]![0]).toBe('three');
    await expect(option).toHaveTextContent('Novel · 2008');
    await expect(option.querySelector('picture img')).not.toBeNull();
    await expect(await options()).toHaveLength(3);
    await expect(screen.queryByRole('option', { name: /Thursday/ })).toBeNull();
  },
};

const suggested = fn();
export const SearchSuggestedTitle: Story = {
  args: {
    suggestedSearch: { query: 'Three Days', label: 'Search detected title' },
    search: fakeSearch({ spy: suggested }),
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Subject' });
    await expect(input).toHaveValue('');
    await expect(suggested).not.toHaveBeenCalled();
    canvas.getByRole('button', { name: 'Search detected title' }).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await enabled(/Three Days of Happiness/)).toBeVisible();
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue('Three Days');
    await expect(suggested).toHaveBeenCalledTimes(1);
    await expect(suggested).toHaveBeenCalledWith('Three Days', expect.any(AbortSignal));
    await choose(/Three Days of Happiness/);
    await expect(input).toHaveValue('Three Days of Happiness');
  },
};

const stale = fn();
export const StaleSearchIsCancelled: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  args: { search: fakeSearch({ spy: stale, delay: 1500 }), debounce: 20 },
  async play({ canvasElement }) {
    stale.mockClear();
    const input = within(canvasElement).getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'th');
    await waitFor(() => expect(stale).toHaveBeenCalledTimes(1));
    const first = stale.mock.calls[0]![1] as AbortSignal;
    await expect(first.aborted).toBe(false);
    await userEvent.type(input, 'ree');
    await waitFor(() => expect(first.aborted).toBe(true));
    // Only the newer search answers: “th” alone would also have found Thursday Next.
    await enabled(/The Three-Body Problem/);
    await expect(screen.queryByRole('option', { name: /Thursday/ })).toBeNull();
    await expect(stale.mock.calls.at(-1)![0]).toBe('three');
  },
};

function KeyboardSelection(args: EntityPickerProps) {
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const current = selection[0];
  function change(next: EntityPickerSubject[]) {
    setSelection(next);
    args.onValueChange?.(next);
  }
  return (
    <div ref={container} className="grid gap-4">
      <div className="flex items-center justify-between gap-3 border-b pb-4">
        <output className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Selected subject</span>
          {current ? (
            <>
              <strong>{current.title}</strong>
              <span>
                {current.typeLabel} · {current.year}
              </span>
            </>
          ) : (
            'None'
          )}
        </output>
        {current && (
          <Button
            type="button"
            variant="outline"
            disabled={args.disabled}
            onClick={() => {
              change([]);
              container.current?.querySelector('input')?.focus();
            }}
          >
            Clear
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Search for “three” to compare titles. Use ↑ and ↓ to move, Enter to select or Esc to close the list.
      </p>
      <EntityPicker {...args} multiple={false} preserveSelectionOnSearch value={selection} onValueChange={change} />
    </div>
  );
}

export const SelectWithKeyboard: Story = {
  name: 'Select subject by keyboard',
  render: (args) => <KeyboardSelection {...args} />,
  args: { onValueChange: fn() },
  async play({ canvasElement, args }) {
    const input = within(canvasElement).getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'three');
    await choose(/Three Days of Happiness/);
    await waitFor(() => expect(args.onValueChange).toHaveBeenCalledTimes(1));
    await expect(args.onValueChange).toHaveBeenCalledWith([
      expect.objectContaining({ title: 'Three Days of Happiness' }),
    ]);
    await waitFor(() => expect(input).toHaveValue('Three Days of Happiness'));
    // Picking a subject writes its title into the box without starting another search.
    await waitFor(() => expect(screen.queryByRole('option')).toBeNull());
  },
};

function ReplaceSelection(args: EntityPickerProps) {
  const [value, setValue] = useState<readonly EntityPickerSubject[]>([catalogue[0]!]);
  return (
    <form className="grid gap-4" onSubmit={(event) => event.preventDefault()}>
      <EntityPicker {...args} name="subject" required value={value} onValueChange={setValue} />
      <Button type="button" disabled={!value.length}>
        Review choice
      </Button>
    </form>
  );
}

export const EditSingleChoice: Story = {
  name: 'Change a selection before reviewing',
  render: (args) => <ReplaceSelection {...args} />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const input = canvas.getByRole<HTMLInputElement>('combobox');
    const review = canvas.getByRole('button', { name: 'Review choice' });
    const form = input.closest('form')!;
    const submitted = () => new FormData(form).getAll('subject');
    await expect(submitted()).toEqual([catalogue[0]!.id]);
    await expect(review).toBeEnabled();
    // A replacement can arrive in one edit without passing through an empty value.
    await userEvent.type(input, 'Thur', { initialSelectionStart: 0, initialSelectionEnd: input.value.length });
    await enabled(/Thursday Next/);
    await expect(review).toBeDisabled();
    await expect(form.checkValidity()).toBe(false);
    await expect(submitted()).toEqual(['']);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(input).toHaveValue(''));
    await expect(review).toBeDisabled();
    await userEvent.type(input, 'Thur');
    await choose(/Thursday Next/);
    await waitFor(() => expect(input).toHaveValue('Thursday Next'));
    await expect(review).toBeEnabled();
    await expect(form.checkValidity()).toBe(true);
    await expect(submitted()).toEqual([catalogue[3]!.id]);
  },
};

export const SelectSeveral: Story = {
  args: { multiple: true, onValueChange: fn() },
  async play({ canvasElement, args }) {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'three');
    await choose(/The Three-Body Problem/);
    const list = await canvas.findByRole('list', { name: 'Selected' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    await choose(/Three Days of Happiness/);
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    await expect(list).toHaveTextContent('The Three-Body Problem');
    await expect(list).toHaveTextContent('Three Days of Happiness');
    await expect(list.querySelectorAll('picture img')).toHaveLength(2);
    const remove = canvas.getByRole('button', { name: 'Remove The Three-Body Problem' });
    await expect(remove.tabIndex).toBe(0);
    await userEvent.click(remove);
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    await expect(args.onValueChange).toHaveBeenLastCalledWith([expect.objectContaining({ typeLabel: 'Light novel' })]);
  },
};

export const NothingMatches: Story = {
  async play({ canvasElement }) {
    await userEvent.type(within(canvasElement).getByRole('combobox', { name: 'Subject' }), 'zzzz');
    const status = await screen.findByText('Nothing matches “zzzz”.');
    await waitFor(() => expect(status).toBeVisible());
    await expect(screen.queryByRole('option')).toBeNull();
    // An empty result is a sentence, not a spinner that never ends.
    await expect(screen.queryByText('Searching…')).toBeNull();
  },
};

const offline = { value: true };
export const SearchFailed: Story = {
  name: 'Retry a failed subject search',
  args: { search: fakeSearch({ offline }) },
  async play({ canvasElement }) {
    offline.value = true;
    const input = within(canvasElement).getByRole('combobox', { name: 'Subject' });
    await userEvent.type(input, 'three');
    const failure = await screen.findByText('The search failed.');
    await waitFor(() => expect(failure).toBeVisible());
    await expect(screen.queryByText(/offline/)).toBeNull();
    const retry = screen.getByRole('button', { name: 'Try again' });
    await userEvent.tab();
    await expect(retry).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(input).toHaveFocus();
    await userEvent.tab();
    await expect(retry).toHaveFocus();
    offline.value = false;
  },
};

export const KeyboardRetry: Story = {
  ...SearchFailed,
  args: { ...SearchFailed.args, multiple: true, defaultValue: odd.slice(0, 1) },
  name: 'Keyboard retry restores focus',
  tags: ['!dev', '!autodocs', 'interaction'],
  async play(context) {
    await SearchFailed.play!(context);
    const input = within(context.canvasElement).getByRole('combobox', { name: 'Subject' });
    await userEvent.keyboard('{Enter}');
    await enabled(/The Three-Body Problem/);
    await expect(input).toHaveFocus();
    await expect(screen.queryByText('The search failed.')).toBeNull();
  },
};

const namesakes = [
  subject('0192f3a1-7c1e-7b52-9d34-232880452204', 'Night Train', 'Novel', 1994, false),
  subject('0192f3a1-7c1e-7b52-9d35-232880452204', 'Night Train', 'Film', 1994, false),
  subject('0192f3a1-7c1e-7b52-9d36-232880452204', 'Night Train', 'Novel', 2018, false),
  subject('0192f3a1-7c1e-7b52-9d37-232880452204', 'Night Train', 'Novel', 2018, false),
];

function ReviewSelection(args: EntityPickerProps) {
  const [selection, setSelection] = useState<EntityPickerSubject[]>([]);
  // Returning from review rebuilds the input with the single chosen suggestion.
  return <EntityPicker key={selection[0]?.id} {...args} value={selection} onValueChange={setSelection} />;
}

export const SameTitle: Story = {
  name: 'Choose a particular edition of Night Train',
  render: (args) => <ReviewSelection {...args} />,
  args: {
    search: async () => {
      const distinctions = entityPickerDistinctions(namesakes);
      return namesakes.map((item) => ({ ...item, distinction: distinctions.get(item.id)! }));
    },
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const field = canvas.getByRole('combobox', { name: 'Subject' });
    await userEvent.type(field, 'Night');
    const results = await screen.findAllByRole('option');
    await expect(results).toHaveLength(4);
    for (const item of results.slice(0, 2)) await expect(item.querySelector('code')).toBeNull();
    const first = results[2]!.querySelector('code')!.textContent;
    const second = results[3]!.querySelector('code')!.textContent!;
    await expect(first).not.toBe(second);
    await userEvent.click(results[3]!);
    const restored = canvas.getByRole('combobox', { name: 'Subject' });
    await expect(restored).not.toBe(field);
    await expect(restored).toHaveValue('Night Train');
    await expect(canvas.getByText(second)).toBeVisible();
    await expect(canvas.queryByText(namesakes[3]!.id)).toBeNull();
  },
};

export const DistinctResultsNeedNoReference: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  args: { multiple: true },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Subject' }), 'three');
    await choose(/The Three-Body Problem/);
    await canvas.findByRole('list', { name: 'Selected' });
    const visible = [document.body.textContent ?? '']
      .concat(
        [...document.querySelectorAll('[aria-label], [title], [placeholder]')].flatMap((element) =>
          ['aria-label', 'title', 'placeholder'].map((name) => element.getAttribute(name) ?? ''),
        ),
      )
      .join('\n');
    for (const entry of catalogue) await expect(visible).not.toContain(entry.id);
    await expect(visible).not.toContain('0192f3a1');
  },
};

export const LongTitlesAndMissingData: Story = {
  args: { search: async () => odd, multiple: true },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Subject' }), 'a');
    const rows = await screen.findAllByRole('option');
    await waitFor(() => expect(rows).toHaveLength(4));
    for (const row of rows) {
      await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    }
    // The shared Cover contract uses its image icon at xs; only the title and metadata remain visible beside it.
    const untitled = screen.getByRole('option', { name: /Untitled/ });
    await expect(untitled).toHaveTextContent('Untitled');
    await expect(untitled.querySelector('[data-slot="cover-placeholder-icon"]')).not.toBeNull();
    await expect(screen.getByRole('option', { name: /無題の物語/ })).toHaveTextContent('Visual novel · 2011');
  },
};

export const MultipleLongTitles: Story = {
  args: { multiple: true, search: async () => odd.slice(0, 2) },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('combobox', { name: 'Subject' }), 'a');
    const listbox = await settled(await screen.findByRole('listbox', { name: 'Subject' }));
    const { left, right } = listbox.getBoundingClientRect();
    await expect(left).toBeGreaterThanOrEqual(0);
    await expect(right).toBeLessThanOrEqual(window.innerWidth + 1);
    for (const subject of odd.slice(0, 2)) await choose(new RegExp(subject.title));
    const selected = await canvas.findByRole('list', { name: 'Selected' });
    for (const row of within(selected).getAllByRole('listitem')) {
      await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      await expect(within(row).getByRole('button', { name: /^Remove / })).toBeVisible();
    }
  },
};

interface DeferredSearch {
  query: string;
  signal: AbortSignal;
  resolve?: (items: readonly EntityPickerSubject[]) => void;
  reject?: (reason: unknown) => void;
}

interface EntityPickerJourney {
  calls: DeferredSearch[];
  changes: EntityPickerSubject[][];
}

let connectedJourney: EntityPickerJourney | null = null;

function journeyResult(query: string): EntityPickerSubject[] {
  if (query === 'multi') {
    return [
      subject('journey-multi-a', 'Multi A', 'Novel', 2020, false),
      subject('journey-multi-b', 'Multi B', 'Novel', 2021, false),
    ];
  }
  return [subject(`journey-result-${query}`, `Result for ${query}`, 'Novel', 2024, false)];
}

function resolveJourneyQuery(query: string) {
  const call = connectedJourney?.calls.findLast((entry) => entry.query === query);
  call?.resolve?.(journeyResult(query));
}

function rejectJourneyQuery(query: string) {
  const call = connectedJourney?.calls.findLast((entry) => entry.query === query);
  call?.reject?.(new Error('temporary search failure'));
}

function ConnectedJourneyHarness() {
  const [value, setValue] = useState<EntityPickerSubject[]>([
    subject('journey-seed', 'Seed subject', 'Novel', 2020, false),
  ]);
  const [disabled, setDisabled] = useState(false);
  const [multiple, setMultiple] = useState(false);
  const [mounted, setMounted] = useState(true);
  const [throwNext, setThrowNext] = useState(false);
  const [responseQuery, setResponseQuery] = useState('');
  const [, setRevision] = useState(0);
  const [journey] = useState<EntityPickerJourney>(() => ({ calls: [], changes: [] }));
  connectedJourney = journey;

  // Deliberately create a wrapper on each parent render. It must not restart an admitted query by identity alone.
  const search: EntityPickerSearch = (query, signal) => {
    const call: DeferredSearch = { query, signal };
    journey.calls.push(call);
    setRevision((current) => current + 1);
    if (throwNext) {
      setThrowNext(false);
      throw new Error('temporary synchronous failure');
    }
    return new Promise<readonly EntityPickerSubject[]>((resolve, reject) => {
      call.resolve = (items) => resolve(items);
      call.reject = (reason) => reject(reason);
    });
  };

  const choose = (items: EntityPickerSubject[]) => {
    journey.changes.push(items);
    // Echo equivalent values through new arrays and subject objects, as a controlled parent commonly does.
    setValue(items.map((item) => ({ ...item })));
  };
  const replacement = subject('journey-replacement', 'Replacement subject', 'Novel', 2022, false);
  const renamed = { ...replacement, title: 'Renamed replacement' };

  return (
    <div className="grid max-w-md gap-4">
      <div role="group" aria-label="Journey controls" className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setValue([replacement])}>
          Replace selection
        </button>
        <button type="button" onClick={() => setValue([])}>
          Clear selection
        </button>
        <button type="button" onClick={() => setValue([renamed])}>
          Refresh title
        </button>
        <button type="button" onClick={() => setDisabled(true)}>
          Disable picker
        </button>
        <button type="button" onClick={() => setDisabled(false)}>
          Enable picker
        </button>
        <button type="button" onClick={() => setMultiple(true)}>
          Use multiple selection
        </button>
        <button type="button" onClick={() => setThrowNext(true)}>
          Throw next search
        </button>
        <button type="button" onClick={() => setRevision((current) => current + 1)}>
          Rerender parent
        </button>
        <button type="button" onClick={() => setMounted(false)}>
          Unmount picker
        </button>
      </div>
      <label className="grid gap-1">
        Response query
        <input value={responseQuery} onChange={(event) => setResponseQuery(event.currentTarget.value)} />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={() => resolveJourneyQuery(responseQuery)}>
          Resolve search
        </button>
        <button type="button" onClick={() => rejectJourneyQuery(responseQuery)}>
          Reject search
        </button>
      </div>
      <output aria-label="Search calls">{journey.calls.length}</output>
      <output aria-label="Selection changes">{journey.changes.length}</output>
      {mounted ? (
        <EntityPicker
          label="Journey subject"
          search={search}
          src={coverSrc}
          value={value}
          multiple={multiple}
          preserveSelectionOnSearch
          disabled={disabled}
          debounce={250}
          onValueChange={choose}
        />
      ) : null}
    </div>
  );
}

function activeJourney(): EntityPickerJourney {
  if (!connectedJourney) throw new Error('The connected EntityPicker harness is not mounted.');
  return connectedJourney;
}

export const ConnectedSelectionLifetime: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => <ConnectedJourneyHarness />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const queryInput = () => canvas.getByRole<HTMLInputElement>('combobox', { name: 'Journey subject' });
    const calls = () => activeJourney().calls;
    const changes = () => activeJourney().changes;
    const waitForCalls = async (length: number) => waitFor(() => expect(calls()).toHaveLength(length));
    // Parent updates and search responses can arrive while the open picker hides the fixture controls.
    const updateParent = (label: string) =>
      act(async () => canvas.getByText<HTMLButtonElement>(label, { selector: 'button' }).click());
    const settleFor = (query: string, action: 'resolve' | 'reject' = 'resolve') =>
      act(async () => (action === 'resolve' ? resolveJourneyQuery(query) : rejectJourneyQuery(query)));
    const typeQuery = async (query: string) => {
      const input = queryInput();
      await userEvent.type(input, query, { initialSelectionStart: 0, initialSelectionEnd: input.value.length });
    };
    const settleAndWait = async (query: string, name: RegExp | string) => {
      await settleFor(query);
      await enabled(name);
    };
    const initialCalls = calls().length;

    await expect(queryInput()).toHaveValue('Seed subject');
    await typeQuery('queued');
    await updateParent('Replace selection');
    await waitFor(() => expect(queryInput()).toHaveValue('Replacement subject'));
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    await expect(calls()).toHaveLength(initialCalls);

    await typeQuery('clear-pending');
    await waitForCalls(initialCalls + 1);
    const clearPending = calls().at(-1)!;
    await updateParent('Rerender parent');
    await expect(clearPending.signal.aborted).toBe(false);
    await expect(calls()).toHaveLength(initialCalls + 1);
    await updateParent('Clear selection');
    await waitFor(() => expect(queryInput()).toHaveValue(''));
    await expect(clearPending.signal.aborted).toBe(true);
    await settleFor('clear-pending');
    await expect(screen.queryByRole('option')).toBeNull();

    await updateParent('Replace selection');
    await typeQuery('title-pending');
    await waitForCalls(initialCalls + 2);
    const titlePending = calls().at(-1)!;
    await updateParent('Refresh title');
    await waitFor(() => expect(queryInput()).toHaveValue('Renamed replacement'));
    await expect(titlePending.signal.aborted).toBe(true);
    await settleFor('title-pending');
    await expect(screen.queryByRole('option')).toBeNull();

    await typeQuery('slow-a');
    await waitForCalls(initialCalls + 3);
    const slowA = calls().at(-1)!;
    await typeQuery('slow-b');
    await waitForCalls(initialCalls + 4);
    await expect(slowA.signal.aborted).toBe(true);
    await settleAndWait('slow-b', /Result for slow-b/);
    await settleFor('slow-a', 'reject');
    await expect(screen.getByRole('option', { name: /Result for slow-b/ })).toBeVisible();
    await expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();

    await typeQuery('slow-c');
    await waitForCalls(initialCalls + 5);
    const slowC = calls().at(-1)!;
    await typeQuery('slow-d');
    await waitForCalls(initialCalls + 6);
    await expect(slowC.signal.aborted).toBe(true);
    await settleAndWait('slow-d', /Result for slow-d/);
    await settleFor('slow-c');
    await expect(screen.getByRole('option', { name: /Result for slow-d/ })).toBeVisible();
    await expect(screen.queryByRole('option', { name: /Result for slow-c/ })).toBeNull();

    await typeQuery('disabled-pending');
    await waitForCalls(initialCalls + 7);
    const disabledPending = calls().at(-1)!;
    const disabledInput = queryInput();
    await updateParent('Disable picker');
    await expect(disabledInput).toBeDisabled();
    await expect(disabledPending.signal.aborted).toBe(true);
    await settleFor('disabled-pending');
    await expect(screen.queryByRole('option')).toBeNull();
    await updateParent('Enable picker');
    await expect(queryInput()).toHaveValue('disabled-pending');
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    await expect(calls()).toHaveLength(initialCalls + 7);
    await userEvent.type(queryInput(), 'x');
    await waitForCalls(initialCalls + 8);
    await expect(calls().at(-1)?.query).toBe('disabled-pendingx');
    await settleAndWait('disabled-pendingx', /Result for disabled-pendingx/);

    await updateParent('Throw next search');
    await typeQuery('retry-me');
    await waitForCalls(initialCalls + 9);
    await expect(await screen.findByText('The search failed.')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitForCalls(initialCalls + 10);
    await expect(calls().at(-1)?.query).toBe('retry-me');
    await settleAndWait('retry-me', /Result for retry-me/);
    const beforeSinglePick = calls().length;
    await choose(/Result for retry-me/);
    await waitFor(() => expect(changes()).toHaveLength(1));
    await expect(queryInput()).toHaveValue('Result for retry-me');
    await expect(calls()).toHaveLength(beforeSinglePick);

    await updateParent('Use multiple selection');
    await expect(queryInput()).toHaveValue('');
    await typeQuery('multi');
    await waitForCalls(initialCalls + 11);
    await settleFor('multi');
    await enabled(/Multi A/);
    const beforeMultiplePicks = calls().length;
    await choose(/Multi A/);
    await waitFor(() => expect(changes()).toHaveLength(2));
    await expect(queryInput()).toHaveValue('multi');
    await choose(/Multi B/);
    await waitFor(() => expect(changes()).toHaveLength(3));
    await expect(queryInput()).toHaveValue('multi');
    const selected = await canvas.findByRole('list', { name: 'Selected' });
    await expect(within(selected).getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(canvas.getByRole('button', { name: 'Remove Multi A' }));
    await waitFor(() => expect(changes()).toHaveLength(4));
    await expect(within(selected).getAllByRole('listitem')).toHaveLength(2);
    await expect(queryInput()).toHaveValue('multi');
    await expect(calls()).toHaveLength(beforeMultiplePicks);

    const input = queryInput();
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!valueSetter) throw new Error('The browser input value setter is unavailable.');
    await act(async () => {
      input.focus();
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      valueSetter.call(input, 'ime-draft');
      input.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          data: 'ime-draft',
          inputType: 'insertCompositionText',
          isComposing: true,
        }),
      );
    });
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    await expect(calls()).toHaveLength(beforeMultiplePicks);
    await act(async () => {
      valueSetter.call(input, 'ime-final');
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'ime-final' }));
    });
    await waitForCalls(initialCalls + 12);
    await expect(calls().at(-1)?.query).toBe('ime-final');
    await settleAndWait('ime-final', /Result for ime-final/);

    await typeQuery('unmount-pending');
    await waitForCalls(initialCalls + 13);
    const beforeUnmount = changes().length;
    const unmounted = calls().at(-1)!;
    await updateParent('Unmount picker');
    await expect(unmounted.signal.aborted).toBe(true);
    await settleFor('unmount-pending');
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    await expect(changes()).toHaveLength(beforeUnmount);
    await expect(canvas.queryByRole('combobox', { name: 'Journey subject' })).toBeNull();
  },
};

export const DismissPendingSearch: Story = {
  tags: ['!dev', '!autodocs', 'interaction'],
  render: () => <ConnectedJourneyHarness />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const input = canvas.getByRole<HTMLInputElement>('combobox', { name: 'Journey subject' });
    await userEvent.type(input, 'first', { initialSelectionStart: 0, initialSelectionEnd: input.value.length });
    await waitFor(() => expect(activeJourney().calls).toHaveLength(1));
    await act(async () => resolveJourneyQuery('first'));
    const row = await enabled(/Result for first/);
    await userEvent.type(input, 'second', { initialSelectionStart: 0, initialSelectionEnd: input.value.length });
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(activeJourney().changes).toHaveLength(0);
    await waitFor(() => expect(activeJourney().calls).toHaveLength(2));

    await userEvent.keyboard('{Escape}');
    await expect(input).toHaveFocus();
    await expect(activeJourney().calls[1]!.signal.aborted).toBe(true);
    await act(async () => resolveJourneyQuery('second'));
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(screen.queryByRole('option')).toBeNull();
    await expect(activeJourney().changes).toHaveLength(0);
  },
};
