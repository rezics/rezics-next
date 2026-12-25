import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '../shadcn/button.tsx';
import { NativeSelect, NativeSelectOption } from '../shadcn/native-select.tsx';
import { Textarea } from '../shadcn/textarea.tsx';
import { Menu, MenuTriggerSlot, type MenuEntry } from './menu.tsx';
import { settled } from '../stories/support.tsx';
import { ShelfToolbar } from './shelf-toolbar.tsx';

// Review these same outcomes with the viewport and theme toolbar controls.

function Example({ entries, title = 'Actions' }: { entries: MenuEntry[]; title?: string }) {
  return <Menu title={title} backLabel="Back" entries={entries} trigger={<Button>Open menu</Button>} />;
}
function RadioExample({ submenu = false }: { submenu?: boolean }) {
  const [value, setValue] = useState('planned');
  const status: MenuEntry = {
    type: 'radio',
    label: 'Status',
    value,
    onValueChange: setValue,
    options: [
      { value: 'planned', label: 'Planned' },
      { value: 'reading', label: 'Reading' },
      { value: 'completed', label: 'Completed' },
    ],
  };
  if (!submenu) return <Example title="Status" entries={[status]} />;
  return (
    <article className="flex max-w-sm items-center justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold">Kokoro</h2>
        <output className="text-sm text-muted-foreground">
          {status.options.find((option) => option.value === value)?.label}
        </output>
      </div>
      <Menu
        title="Book actions"
        sheetDescription="Kokoro"
        backLabel="Back"
        entries={[{ type: 'submenu', label: 'Status', entries: [status] }]}
        trigger={<Button aria-label="Actions for Kokoro">Actions</Button>}
      />
    </article>
  );
}
const meta = { title: 'Overlays/Menu', component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
const sheetPresentation = () =>
  window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
const plain: MenuEntry[] = [
  { type: 'item', label: 'Open', onSelect: () => {} },
  { type: 'link', label: 'Visit subject', href: '/subjects/example' },
  { type: 'separator' },
  { type: 'item', label: 'Copy link', onSelect: () => {} },
];
export const PlainEntries: Story = {
  args: { entries: plain },
  play: async () => {
    const trigger = await screen.findByRole('button', { name: 'Open menu' });
    await userEvent.click(trigger);
    const panel = await screen.findByRole(sheetPresentation() ? 'dialog' : 'menu');
    await waitFor(() => expect(panel).toBeVisible());
    const rows = [...panel.querySelectorAll('[data-slot="menu-entry-label"]')];
    await expect(rows.map((label) => label.textContent?.trim())).toEqual(['Open', 'Visit subject', 'Copy link']);
    for (const label of rows) {
      const control = label.closest<HTMLElement>('button, a, [role="menuitem"]')!;
      await expect(control).toBeVisible();
      await expect(control.offsetHeight).toBeGreaterThanOrEqual(sheetPresentation() ? 44 : 36);
    }
    if (!sheetPresentation()) {
      await userEvent.click(trigger);
      await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'false'));
      await userEvent.click(trigger);
      await waitFor(() => expect(screen.getByRole('menu')).toBeVisible());
    }
  },
};

function LibraryItem() {
  return (
    <a className="ui-menu-row" href="#library">
      Library
    </a>
  );
}

export const CustomList: Story = {
  args: { entries: [] },
  render: () => (
    <Menu
      title="Account"
      triggerSlot
      trigger={<Button className="ui-control">Open account</Button>}
      content={
        <div className="ui-menu-list">
          <LibraryItem />
          <details>
            <summary className="ui-menu-row">Preferences</summary>
            <button type="button" className="ui-menu-row" disabled>
              Synchronize preferences
            </button>
          </details>
        </div>
      }
    >
      <MenuTriggerSlot />
    </Menu>
  ),
  play: async () => {
    const trigger = await screen.findByRole('button', { name: 'Open account' });
    await userEvent.click(trigger);
    const panel = await settled(await screen.findByRole('dialog', { name: 'Account' }));
    const link = within(panel).getByRole('link', { name: 'Library' });
    await expect(link).toHaveAttribute('href', '#library');
    if (!sheetPresentation()) await expect(getComputedStyle(panel).paddingInlineStart).toBe('4px');
    const summary = within(panel).getByText('Preferences');
    for (const row of [link, summary]) {
      await expect(row.offsetHeight).toBeGreaterThanOrEqual(sheetPresentation() ? 44 : 36);
    }
    summary.focus();
    await userEvent.keyboard('{Enter}');
    await expect(within(panel).getByRole('button', { name: 'Synchronize preferences' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const SubmenuPage: Story = {
  args: { entries: [] },
  render: () => <RadioExample submenu />,
  play: async () => {
    const sheet = sheetPresentation();
    const trigger = () => screen.getByRole('button', { name: 'Actions for Kokoro' });
    const status = () => screen.findByRole(sheet ? 'button' : 'menuitem', { name: 'Status' });
    const role = sheet ? 'radio' : 'menuitemradio';
    await userEvent.click(trigger());
    await userEvent.click(await status());
    await expect(await screen.findByRole(role, { name: 'Planned' })).toBeChecked();
    if (sheet) {
      await expect(screen.getByRole('dialog', { name: 'Status' })).toHaveAccessibleDescription('Kokoro');
      await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    } else {
      await userEvent.keyboard('{Escape}');
    }
    await userEvent.click(await status());
    await userEvent.click(await screen.findByRole(role, { name: 'Reading' }));
    await waitFor(() => expect(trigger()).toHaveFocus());
    await expect(screen.getByRole('status')).toHaveTextContent('Reading');
  },
};
export const BrowserBack: Story = {
  args: {
    entries: [
      { type: 'submenu', label: 'Status', entries: [{ type: 'item', label: 'Completed', onSelect: () => {} }] },
    ],
  },
  play: async () => {
    const trigger = await screen.findByRole('button', { name: 'Open menu' });
    const route = window.location.href;
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole(sheetPresentation() ? 'button' : 'menuitem', { name: 'Status' }));
    if (!sheetPresentation()) {
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByText('Completed')).not.toBeInTheDocument());
      await userEvent.keyboard('{Escape}');
      await expect(trigger).toHaveFocus();
      await expect(window.location.href).toBe(route);
      return;
    }
    window.history.back();
    await waitFor(() => expect(screen.queryByText('Completed')).not.toBeInTheDocument());
    await expect(screen.getByRole('button', { name: 'Status' })).toBeVisible();
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await expect(window.location.href).toBe(route);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open menu' })).toHaveFocus());
  },
};
export const RadioEntries: Story = {
  args: { entries: [] },
  render: () => <RadioExample />,
  play: async () => {
    const role = sheetPresentation() ? 'radio' : 'menuitemradio';
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    await expect(await screen.findByRole(role, { name: 'Planned' })).toBeChecked();
    const panel = screen.getByRole(sheetPresentation() ? 'dialog' : 'menu');
    await userEvent.click(await screen.findByRole(role, { name: 'Reading' }));
    await waitFor(() => expect(panel).not.toBeVisible());
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    await expect(await screen.findByRole(role, { name: 'Reading' })).toBeChecked();
  },
};
export const DestructiveEntry: Story = {
  args: { entries: [{ type: 'destructive', label: 'Remove', onSelect: () => {} }] },
  play: async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    const remove = await screen.findByRole(sheetPresentation() ? 'button' : 'menuitem', { name: 'Remove' });
    await expect(remove).toHaveClass(/text-destructive/);
  },
};

export const DisabledCurrentLink: Story = {
  args: {
    entries: [
      { type: 'link', label: 'Current destination', href: '#menu-disabled-destination', current: true, disabled: true },
      { type: 'link', label: 'Available destination', href: '#menu-enabled-destination' },
    ],
  },
  render: ({ entries }) => (
    <Menu title="Destinations" entries={entries} closeOnNavigation trigger={<Button>Open menu</Button>} />
  ),
  play: async () => {
    const route = window.location.href;
    const sheet = sheetPresentation();
    try {
      await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
      const panel = await screen.findByRole(sheet ? 'dialog' : 'menu');
      const disabled = within(panel).getByRole(sheet ? 'link' : 'menuitem', { name: 'Current destination' });
      const enabled = within(panel).getByRole(sheet ? 'link' : 'menuitem', { name: 'Available destination' });
      await expect(disabled).toHaveAttribute('aria-disabled', 'true');
      await expect(disabled).toHaveAttribute('aria-current', 'page');
      await expect(disabled).toHaveAttribute('tabindex', '-1');
      await expect(disabled).not.toHaveAttribute('href');
      await waitFor(() => expect(disabled.querySelector('[data-slot="menu-current-indicator"]')).toBeVisible());
      await expect(getComputedStyle(disabled).opacity).toBe('0.5');
      await userEvent.pointer(
        { target: disabled, keys: sheet ? '[TouchA]' : '[MouseLeft]' },
        { pointerEventsCheck: 0 },
      );
      await userEvent.pointer({ target: disabled, keys: '[MouseMiddle]' }, { pointerEventsCheck: 0 });
      await userEvent.keyboard('{Control>}');
      await userEvent.click(disabled, { pointerEventsCheck: 0 });
      await userEvent.keyboard('{/Control}');
      disabled.focus();
      await userEvent.keyboard('{Enter} ');
      await expect(panel).toBeVisible();
      await expect(window.location.href).toBe(route);
      await expect(enabled).toHaveAttribute('href', '#menu-enabled-destination');
      // Observe native link activation without navigating Vitest's test iframe.
      const activate = fn((event: MouseEvent) => event.preventDefault());
      enabled.addEventListener('click', activate, { once: true });
      enabled.focus();
      await userEvent.keyboard('{Enter}');
      await expect(activate).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(panel).not.toBeVisible());
    } finally {
      window.history.replaceState(window.history.state, '', route);
    }
    await userEvent.click(await screen.findByRole('button', { name: 'Open menu' }));
    await waitFor(() => expect(screen.getByRole(sheet ? 'dialog' : 'menu')).toBeVisible());
  },
};

const localizedLabels = {
  item: 'Meine derzeitige Sammlung mit allen vorgemerkten Veröffentlichungen und persönlichen Leseempfehlungen',
  link: '目前所在的收藏目的地，包含已閱讀、計劃閱讀以及朋友推薦的所有作品與完整的本地化說明',
  submenu: 'Parcourir les autres destinations de votre bibliothèque et toutes les collections enregistrées',
  nestedItem:
    'SammlungsnavigationOhneWorttrennungMitVollständigenVeröffentlichungsempfehlungenUndLesezeichenFürAlleSprachen',
  nestedLink: '現在のコレクションに保存されたすべての作品と、これから読みたい作品の詳しい一覧を表示する',
  radio: 'Zuletzt aktualisierte Veröffentlichungen mit vollständigen übersetzten Titeln zuerst anzeigen',
};
const selectLocalizedEntry = fn();

export const CurrentAndLocalizedEntries: Story = {
  args: {
    entries: [
      { type: 'item', label: localizedLabels.item, current: true, onSelect: () => {} },
      { type: 'link', label: localizedLabels.link, current: true, href: '#current-destination' },
      {
        type: 'submenu',
        label: localizedLabels.submenu,
        entries: [
          { type: 'item', label: localizedLabels.nestedItem, current: true, onSelect: () => {} },
          { type: 'link', label: localizedLabels.nestedLink, current: true, href: '#nested-current-destination' },
        ],
      },
      {
        type: 'radio',
        label: 'Reihenfolge',
        value: 'recent',
        options: [{ value: 'recent', label: localizedLabels.radio }],
        onValueChange: () => {},
      },
      { type: 'item', label: 'Unavailable', disabled: true, onSelect: () => {} },
      { type: 'destructive', label: 'Remove', onSelect: () => {} },
      { type: 'item', label: 'Öffnen', onSelect: selectLocalizedEntry },
    ],
  },
  play: async () => {
    selectLocalizedEntry.mockClear();
    const sheet = sheetPresentation();
    const role = sheet ? 'button' : 'menuitem';
    const trigger = await screen.findByRole('button', { name: 'Open menu' });
    const expectCurrent = async (name: string, link = false) => {
      const row = await screen.findByRole(sheet && link ? 'link' : role, { name });
      await expect(row).toHaveAttribute('aria-current', 'page');
      await expect(row).toHaveAccessibleName(name);
      await expect(row).not.toHaveAttribute('aria-checked');
      const marker = row.querySelector('[data-slot="menu-current-indicator"]');
      await waitFor(() => expect(marker).toBeVisible());
      await expect(marker).toHaveAttribute('aria-hidden', 'true');
      return row;
    };
    const expectLabelsToFit = async (panel: HTMLElement) => {
      await expectPanelInViewport(panel);
      await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth + 1);
      for (const label of panel.querySelectorAll<HTMLElement>('[data-slot="menu-entry-label"]')) {
        await expect(label).toBeVisible();
        await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth + 1);
        const row = label.parentElement!.getBoundingClientRect();
        const text = label.getBoundingClientRect();
        await expect(text.top).toBeGreaterThanOrEqual(row.top - 1);
        await expect(text.bottom).toBeLessThanOrEqual(row.bottom + 1);
      }
    };
    await userEvent.click(trigger);
    const panel = await screen.findByRole(sheet ? 'dialog' : 'menu');
    await expectCurrent(localizedLabels.item);
    await expectCurrent(localizedLabels.link, true);
    await expectLabelsToFit(panel);
    await expect(screen.getByRole(sheet ? 'radio' : 'menuitemradio', { name: localizedLabels.radio })).toBeChecked();
    await userEvent.click(screen.getByRole(role, { name: localizedLabels.submenu }));
    const nested = await expectCurrent(localizedLabels.nestedItem);
    await expectCurrent(localizedLabels.nestedLink, true);
    await expectLabelsToFit(nested.closest<HTMLElement>(sheet ? '[role="dialog"]' : '[role="menu"]')!);
    if (sheet) await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    else await userEvent.keyboard('{Escape}');
    await userEvent.click(await screen.findByRole(role, { name: 'Öffnen' }));
    await expect(selectLocalizedEntry).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(panel).not.toBeVisible());
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};
const toolbarLabels = {
  sort: 'Sort by the most recently updated items in your personal collection',
  direction: 'Choose the direction for ordering the complete collection',
  ascending: 'Oldest or alphabetically first items before everything else',
  descending: 'Newest or alphabetically last items before everything else',
  filter: 'Filter by an especially long list of translated statuses and categories',
  clearFilters: 'Clear every selected filter from this collection',
  removeFilter: 'Remove this selected filter from the current collection',
  layout: 'Choose the presentation layout for the collection',
  grid: 'Cover grid presentation',
  list: 'Detailed list presentation',
  table: 'Tabular collection presentation',
  display: 'Display density and presentation preferences',
  density: 'Choose the amount of information shown for each item',
  small: 'Small amount of detail',
  medium: 'Medium amount of detail',
  large: 'Large amount of detail',
  select: 'Select items in this collection',
  view: 'View sorting, filtering, and display controls',
  items: 'items in this collection',
};

const extraCriteria =
  'Include items with a long translated status description and a category label that wraps across multiple lines';

function FilterFields({
  expanded,
  onExpandedChange,
  onUnmount,
}: {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onUnmount: () => void;
}) {
  return (
    <div className="grid min-w-0 gap-3">
      <label className="grid min-w-0 gap-1 break-words text-sm">
        <span>Filter by language and translated publication status</span>
        <NativeSelect
          aria-label="Filter by language and translated publication status"
          className="w-full min-w-0 max-w-full"
        >
          <NativeSelectOption>All languages and statuses</NativeSelectOption>
          <NativeSelectOption>Localized status with a very long translated name</NativeSelectOption>
        </NativeSelect>
      </label>
      <label className="grid min-w-0 gap-1 break-words text-sm">
        <span>Notes for this filter</span>
        <Textarea aria-label="Notes for this filter" rows={2} className="min-w-0 max-w-full" />
      </label>
      <Button variant="outline" onClick={() => onExpandedChange(!expanded)}>
        {expanded ? 'Hide additional filter criteria' : 'Load additional filter criteria'}
      </Button>
      {expanded && (
        <fieldset className="grid min-w-0 gap-2">
          <legend className="break-words font-medium">Additional translated filter criteria</legend>
          {Array.from({ length: 48 }, (_, index) => (
            <label key={index} className="flex min-w-0 items-start gap-2 break-words text-sm">
              <input type="checkbox" />
              <span>
                {index + 1}. {extraCriteria}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <Button variant="ghost" onClick={onUnmount}>
        Unmount ShelfToolbar
      </Button>
    </div>
  );
}

function ShelfToolbarFormStory() {
  const [mounted, setMounted] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [sort, setSort] = useState('recent');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [layout, setLayout] = useState<'grid' | 'list' | 'table'>('grid');
  const [density, setDensity] = useState<'small' | 'medium' | 'large'>('medium');
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <Button variant="outline">Outside control</Button>
      <nav aria-label="Primary navigation">
        <a href="#menu-primary-navigation" target="_self">
          Primary navigation destination
        </a>
      </nav>
      {mounted ? (
        <ShelfToolbar
          labels={toolbarLabels}
          sorts={[
            { value: 'recent', label: 'Most recently updated item in the full collection' },
            { value: 'title', label: 'Alphabetical title order for every collection item' },
          ]}
          sort={sort}
          direction={direction}
          onSortChange={(nextSort, nextDirection) => {
            setSort(nextSort);
            setDirection(nextDirection);
          }}
          filters={
            <FilterFields expanded={expanded} onExpandedChange={setExpanded} onUnmount={() => setMounted(false)} />
          }
          active={[{ key: 'status', label: 'A long translated selected status filter that wraps across the panel' }]}
          onRemoveFilter={() => {}}
          onClearFilters={() => {}}
          layout={layout}
          onLayoutChange={setLayout}
          density={density}
          onDensityChange={setDensity}
          onSelect={() => {}}
          count={128}
        />
      ) : (
        <Button onClick={() => setMounted(true)}>Mount ShelfToolbar</Button>
      )}
    </div>
  );
}

type TriggerRect = { left: number; top: number; width: number; height: number };

function setTriggerRect(
  button: HTMLElement,
  rect: TriggerRect,
  original: Map<HTMLElement, PropertyDescriptor | undefined>,
) {
  if (!original.has(button)) original.set(button, Object.getOwnPropertyDescriptor(button, 'getBoundingClientRect'));
  Object.defineProperty(button, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(rect.left, rect.top, rect.width, rect.height),
  });
}

async function expectPanelInViewport(panel: HTMLElement) {
  await waitFor(() => {
    const rect = panel.getBoundingClientRect();
    const viewport = panel.ownerDocument.defaultView!;
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
    expect(rect.left).toBeGreaterThanOrEqual(-1);
    expect(rect.top).toBeGreaterThanOrEqual(-1);
    expect(rect.right).toBeLessThanOrEqual(viewport.innerWidth + 1);
    expect(rect.bottom).toBeLessThanOrEqual(viewport.innerHeight + 1);
  });
}

const customFormRegression: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const document = canvasElement.ownerDocument;
  const browser = document.defaultView!;
  if (within(canvasElement).queryByRole('button', { name: new RegExp(toolbarLabels.view) })) {
    await viewForms(canvasElement);
    return;
  }
  if (browser.matchMedia('(max-width: 767px), (pointer: coarse)').matches) {
    const trigger = canvas.getByRole('button', { name: toolbarLabels.sort });
    await userEvent.click(trigger);
    const sheet = await settled(await screen.findByRole('dialog', { name: toolbarLabels.sort }));
    await expect(within(sheet).getByRole('combobox', { name: toolbarLabels.sort })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    return;
  }
  const originalHref = browser.location.href;
  const matchMediaDescriptor = Object.getOwnPropertyDescriptor(browser, 'matchMedia');
  const triggerRects = new Map<HTMLElement, PropertyDescriptor | undefined>();
  const originalMatchMedia = browser.matchMedia.bind(browser);
  const restoreMatchMedia = () => {
    if (matchMediaDescriptor) Object.defineProperty(browser, 'matchMedia', matchMediaDescriptor);
    else Reflect.deleteProperty(browser, 'matchMedia');
  };

  try {
    expect(originalMatchMedia('(max-width: 767px)').matches).toBe(false);
    expect(originalMatchMedia('(pointer: coarse)').matches).toBe(false);

    const sortTrigger = canvas.getByRole('button', { name: new RegExp(toolbarLabels.sort) });
    setTriggerRect(
      sortTrigger,
      { left: browser.innerWidth - 120, top: browser.innerHeight - 52, width: 104, height: 36 },
      triggerRects,
    );
    await userEvent.click(sortTrigger);
    const sortPanel = await screen.findByRole('dialog', { name: toolbarLabels.sort });
    const sortControl = within(sortPanel).getByRole('combobox', { name: toolbarLabels.sort });
    await expect(sortControl).toHaveFocus();
    await expectPanelInViewport(sortPanel);
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('listbox');
    await userEvent.keyboard('{End}{Enter}');
    await expect(sortControl).toHaveTextContent('Alphabetical title order for every collection item');
    await waitFor(() => expect(sortControl).toHaveFocus());
    await userEvent.tab();
    await expect(within(sortPanel).getByRole('combobox', { name: toolbarLabels.direction })).toHaveFocus();

    const initialSortRect = sortPanel.getBoundingClientRect();
    setTriggerRect(sortTrigger, { left: 36, top: 52, width: 104, height: 36 }, triggerRects);
    browser.dispatchEvent(new Event('resize'));
    browser.dispatchEvent(new Event('scroll'));
    await waitFor(() => {
      const next = sortPanel.getBoundingClientRect();
      expect(Math.abs(next.left - initialSortRect.left) + Math.abs(next.top - initialSortRect.top)).toBeGreaterThan(12);
    });
    await expectPanelInViewport(sortPanel);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.sort })).not.toBeInTheDocument());
    await expect(sortTrigger).toHaveFocus();

    const filterTrigger = canvas.getByRole('button', { name: new RegExp(toolbarLabels.filter) });
    setTriggerRect(
      filterTrigger,
      { left: browser.innerWidth - 120, top: browser.innerHeight - 52, width: 104, height: 36 },
      triggerRects,
    );
    await userEvent.click(filterTrigger);
    const filterPanel = await screen.findByRole('dialog', { name: toolbarLabels.filter });
    await expect(getComputedStyle(filterPanel).paddingInlineStart).toBe('16px');
    const filterSelect = within(filterPanel).getByRole('combobox', {
      name: 'Filter by language and translated publication status',
    });
    const notes = within(filterPanel).getByRole('textbox', { name: 'Notes for this filter' });
    await expect(filterSelect).toHaveFocus();
    await userEvent.tab();
    await expect(notes).toHaveFocus();
    await userEvent.type(notes, 'Keep this native textarea focused during layout changes.');
    const loadCriteria = within(filterPanel).getByRole('button', { name: 'Load additional filter criteria' });
    await userEvent.click(loadCriteria);
    await waitFor(() => expect(filterPanel.scrollHeight).toBeGreaterThan(filterPanel.clientHeight));
    await expect(getComputedStyle(filterPanel).overflowY).toBe('auto');
    const nestedScrollOwners = [...filterPanel.querySelectorAll<HTMLElement>('*')].filter((node) => {
      if (node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement) return false;
      const style = getComputedStyle(node);
      return (style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight;
    });
    await expect(nestedScrollOwners).toEqual([]);
    await expectPanelInViewport(filterPanel);
    await expect(loadCriteria).toHaveFocus();

    const initialFilterRect = filterPanel.getBoundingClientRect();
    setTriggerRect(filterTrigger, { left: 28, top: 88, width: 104, height: 36 }, triggerRects);
    browser.dispatchEvent(new Event('resize'));
    browser.dispatchEvent(new Event('scroll'));
    await waitFor(() => {
      const next = filterPanel.getBoundingClientRect();
      expect(Math.abs(next.left - initialFilterRect.left) + Math.abs(next.top - initialFilterRect.top)).toBeGreaterThan(
        12,
      );
    });
    await expectPanelInViewport(filterPanel);
    await expect(loadCriteria).toHaveFocus();

    const initialHash = browser.location.hash;
    await userEvent.click(canvas.getByRole('link', { name: 'Primary navigation destination' }));
    await expect(browser.location.hash).not.toBe(initialHash);
    await expect(screen.getByRole('dialog', { name: toolbarLabels.filter })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.filter })).not.toBeInTheDocument());
    await waitFor(() => expect(filterTrigger).toHaveFocus());

    const displayTrigger = canvas.getByRole('button', { name: new RegExp(toolbarLabels.display) });
    await userEvent.click(displayTrigger);
    const displayPanel = await settled(await screen.findByRole('dialog', { name: toolbarLabels.display }));
    const largeDensity = within(displayPanel).getByRole('button', { name: toolbarLabels.large });
    await userEvent.click(largeDensity);
    await expect(largeDensity).toHaveAttribute('aria-pressed', 'true');
    await expect(displayPanel).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.display })).not.toBeInTheDocument());
    await waitFor(() => expect(displayTrigger).toHaveFocus());

    const coarseMatchMedia = (query: string) => {
      if (query === '(pointer: coarse)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() {
            return true;
          },
        } as MediaQueryList;
      }
      return originalMatchMedia(query);
    };
    Object.defineProperty(browser, 'matchMedia', { configurable: true, writable: true, value: coarseMatchMedia });
    await userEvent.click(sortTrigger);
    const phoneSheet = await settled(await screen.findByRole('dialog', { name: toolbarLabels.sort }));
    await expect(within(phoneSheet).getByRole('combobox', { name: toolbarLabels.sort })).toBeVisible();
    // Let the sheet finish ignoring the pointer that opened it.
    await new Promise<void>((resolve) =>
      browser.requestAnimationFrame(() => browser.requestAnimationFrame(() => resolve())),
    );
    await userEvent.click(within(phoneSheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.sort })).not.toBeInTheDocument());
    restoreMatchMedia();

    await userEvent.click(filterTrigger);
    const beforeUnmount = await screen.findByRole('dialog', { name: toolbarLabels.filter });
    await userEvent.click(within(beforeUnmount).getByRole('button', { name: 'Unmount ShelfToolbar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.filter })).not.toBeInTheDocument());
    const escapeAfterUnmount = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escapeAfterUnmount);
    await expect(escapeAfterUnmount.defaultPrevented).toBe(false);

    await userEvent.click(canvas.getByRole('button', { name: 'Mount ShelfToolbar' }));
    const freshSortTrigger = canvas.getByRole('button', { name: new RegExp(toolbarLabels.sort) });
    await userEvent.click(freshSortTrigger);
    const freshPanel = await settled(await screen.findByRole('dialog', { name: toolbarLabels.sort }));
    await expect(within(freshPanel).getByRole('combobox', { name: toolbarLabels.sort })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: toolbarLabels.sort })).not.toBeInTheDocument());

    await userEvent.click(canvas.getByRole('button', { name: new RegExp(toolbarLabels.filter) }));
    const reopenedFilter = await screen.findByRole('dialog', { name: toolbarLabels.filter });
    const outsideControl = canvas.getByRole('button', { name: 'Outside control' });
    await userEvent.click(outsideControl);
    await waitFor(() => expect(reopenedFilter).not.toBeInTheDocument());
    // Check after any deferred return to the opener has had time to run.
    await new Promise<void>((resolve) => browser.requestAnimationFrame(() => resolve()));
    await expect(outsideControl).toHaveFocus();
  } finally {
    for (const [button, descriptor] of triggerRects) {
      if (descriptor) Object.defineProperty(button, 'getBoundingClientRect', descriptor);
      else Reflect.deleteProperty(button, 'getBoundingClientRect');
    }
    restoreMatchMedia();
    browser.history.replaceState(browser.history.state, '', originalHref);
  }
};

export const ShelfToolbarFormRecovery: Story = {
  args: { entries: [] },
  render: () => <ShelfToolbarFormStory />,
  play: customFormRegression,
};

async function viewForms(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const openView = async () => {
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(toolbarLabels.view) }));
    return screen.findByRole('dialog', { name: toolbarLabels.view });
  };
  const view = await openView();
  const controls = within(view);
  const sort = controls.getByRole('combobox', { name: toolbarLabels.sort });
  await userEvent.click(sort);
  const title = 'Alphabetical title order for every collection item';
  await userEvent.click(await screen.findByRole('option', { name: title }));
  await expect(sort).toHaveTextContent(title);

  const showFilter = async (panel: HTMLElement) =>
    userEvent.click(within(panel).getByRole('tab', { name: new RegExp(toolbarLabels.filter) }));
  await showFilter(view);
  await expect(
    controls.getByRole('combobox', { name: 'Filter by language and translated publication status' }),
  ).toBeVisible();
  const notes = controls.getByRole('textbox', { name: 'Notes for this filter' });
  const note = 'Retain the filter while opening additional criteria.';
  await userEvent.type(notes, note);
  await userEvent.click(controls.getByRole('button', { name: 'Load additional filter criteria' }));
  await expect(notes).toHaveValue(note);
  await expectPanelInViewport(view);

  await userEvent.click(controls.getByRole('tab', { name: toolbarLabels.display }));
  const density = controls.getByRole('group', { name: toolbarLabels.density });
  const large = within(density).getByRole('button', { name: toolbarLabels.large });
  await userEvent.click(large);
  await expect(large).toHaveAttribute('aria-pressed', 'true');
  const layout = controls.getByRole('combobox', { name: toolbarLabels.layout });
  await userEvent.click(layout);
  await expect(screen.queryByRole('option', { name: toolbarLabels.table })).not.toBeInTheDocument();
  await userEvent.click(await screen.findByRole('option', { name: toolbarLabels.list }));
  await expect(layout).toHaveTextContent(toolbarLabels.list);
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(view).not.toBeInTheDocument());

  const reopened = await openView();
  await showFilter(reopened);
  await userEvent.click(within(reopened).getByRole('button', { name: 'Unmount ShelfToolbar' }));
  await waitFor(() => expect(reopened).not.toBeInTheDocument());
  await userEvent.click(canvas.getByRole('button', { name: 'Mount ShelfToolbar' }));
  await expect(await openView()).toBeVisible();
  await userEvent.keyboard('{Escape}');
}

export const ShelfToolbarViewForms: Story = {
  args: { entries: [] },
  render: () => <ShelfToolbarFormStory />,
  async play({ canvasElement }) {
    if (window.matchMedia('(width < 40rem)').matches) {
      await viewForms(canvasElement);
      return;
    }
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('combobox', { name: toolbarLabels.layout })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: new RegExp(toolbarLabels.view) })).not.toBeInTheDocument();
  },
};
