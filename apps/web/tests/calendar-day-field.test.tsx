import { afterAll, afterEach, describe, expect, it, mock } from 'bun:test';
import { Window } from 'happy-dom';
import { act, type ReactNode } from 'react';
const browser = new Window({ url: 'https://site.test/en/library' });
const globals = {
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  Document: browser.Document,
  Node: browser.Node,
  Element: browser.Element,
  MutationObserver: browser.MutationObserver,
  ResizeObserver: browser.ResizeObserver,
  getComputedStyle: browser.getComputedStyle.bind(browser),
  requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
  cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  matchMedia: browser.matchMedia.bind(browser),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, value });
afterAll(async () => {
  await browser.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});
const { createRoot } = await import('react-dom/client');
const { screen, within } = await import('@testing-library/dom');
const { default: userEvent } = await import('@testing-library/user-event');
const { CalendarDayField, calendarDayDate, calendarDayText } = await import('../src/library/calendar-day-field');
const { getLocale } = await import('../src/paraglide/runtime.js');
let mounted: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => mounted?.unmount());
  mounted = undefined;
  document.body.replaceChildren();
});
async function render(content: ReactNode) {
  const root = (mounted = createRoot(document.body.appendChild(document.createElement('main'))));
  const rerender = (value: ReactNode) => act(async () => root.render(value));
  await rerender(content);
  return { rerender };
}
function visitor() {
  const user = userEvent.setup({ document });
  return {
    click: (element: HTMLElement) => act(async () => user.click(element)),
    keyboard: (keys: string) => act(async () => user.keyboard(keys)),
  };
}

function dayName(value: string): string {
  const date = calendarDayDate(value);
  if (!date) throw new Error(`Invalid test calendar day: ${value}`);
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'full' }).format(date);
}

function monthName(value: string): string {
  const date = calendarDayDate(value);
  if (!date) throw new Error(`Invalid test calendar day: ${value}`);
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(date);
}

function shift(value: string, amount: number): string {
  const date = calendarDayDate(value);
  if (!date) throw new Error(`Invalid test calendar day: ${value}`);
  date.setDate(date.getDate() + amount);
  return calendarDayText(date);
}

function localeWeekStart(): number {
  const first = (new Intl.Locale(getLocale()) as Intl.Locale & { weekInfo?: { firstDay?: number } }).weekInfo?.firstDay;
  return first === 7 ? 0 : typeof first === 'number' ? first : 0;
}

function dayButton(grid: HTMLElement, value: string): HTMLButtonElement {
  return within(grid).getByRole('button', { name: dayName(value) });
}

async function openField(user: ReturnType<typeof visitor>, label: string) {
  await user.click(screen.getByRole('button', { name: label }));
  const dialog = await screen.findByRole('dialog', { name: label });
  return { dialog, grid: within(dialog).getByRole('grid') };
}

describe('CalendarDayField', () => {
  it('moves one focused day across months, leap day and the locale week', async () => {
    const user = visitor();
    await render(<CalendarDayField id="date" label="Date" value="2024-01-31" onChange={mock(() => {})} />);
    const { dialog, grid } = await openField(user, 'Date');

    await user.keyboard('{PageDown}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-02-29'));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-03-01'));
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-02-29'));

    const leapDay = calendarDayDate('2024-02-29')!;
    const offset = (leapDay.getDay() - localeWeekStart() + 7) % 7;
    const start = shift('2024-02-29', -offset);
    const end = shift(start, 6);
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(dayButton(grid, start));
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(dayButton(grid, end));
    await user.keyboard('{PageUp}');
    expect(dialog.querySelector<HTMLElement>('[aria-live="polite"]')!.textContent).toContain(
      new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(calendarDayDate('2024-02-01')!),
    );
    expect([...grid.querySelectorAll('button')].filter((button) => button.tabIndex === 0)).toHaveLength(1);
  });

  it('starts within bounds, skips blocked days and selects the inclusive last day once', async () => {
    const user = visitor();
    const onChange = mock(() => {});
    await render(
      <CalendarDayField
        id="bounded"
        label="Bounded date"
        value="2024-01-31"
        min="2024-02-28"
        max="2024-03-01"
        onChange={onChange}
      />,
    );
    const { dialog, grid } = await openField(user, 'Bounded date');
    expect(document.activeElement).toBe(dayButton(grid, '2024-02-28'));
    expect((dayButton(grid, '2024-02-27') as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-02-28'));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-02-29'));
    await user.keyboard('{PageDown}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-03-01'));
    expect((within(dialog).getByRole('button', { name: monthName('2024-04-01') }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(dayButton(grid, '2024-03-01'));
    await user.keyboard('{Enter}');
    expect(await screen.queryByRole('dialog', { name: 'Bounded date' })).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('2024-03-01');
  });

  it('clears an optional selected day and keeps a required selected day', async () => {
    const user = visitor();
    const optionalChange = mock(() => {});
    const requiredChange = mock(() => {});
    await render(
      <>
        <CalendarDayField id="optional" label="Optional" value="2024-02-29" onChange={optionalChange} />
        <CalendarDayField id="required" label="Required" value="2024-02-29" required onChange={requiredChange} />
      </>,
    );

    await openField(user, 'Optional');
    await user.keyboard(' ');
    expect(optionalChange).toHaveBeenCalledTimes(1);
    expect(optionalChange).toHaveBeenCalledWith('');
    expect(screen.queryByRole('dialog', { name: 'Optional' })).toBeNull();

    await openField(user, 'Required');
    await user.keyboard(' ');
    expect(requiredChange).toHaveBeenCalledTimes(1);
    expect(requiredChange).toHaveBeenCalledWith('2024-02-29');
    expect(screen.queryByRole('dialog', { name: 'Required' })).toBeNull();
  });

  it('returns focus on Escape and ends the visit when the field becomes disabled', async () => {
    const user = visitor();
    const onChange = mock(() => {});
    const enabled = <CalendarDayField id="date" label="Date" value="2024-02-29" onChange={onChange} />;
    const { rerender } = await render(enabled);
    const trigger = screen.getByRole('button', { name: 'Date' });
    await openField(user, 'Date');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Date' })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    await user.click(trigger);
    const opened = await screen.findByRole('dialog', { name: 'Date' });
    expect(document.activeElement).toBe(dayButton(within(opened).getByRole('grid'), '2024-02-29'));
    await rerender(<CalendarDayField id="date" label="Date" value="2024-02-29" disabled onChange={onChange} />);
    expect((trigger as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Date' })).toBeNull();
    await user.keyboard('{Enter}');
    expect(onChange).not.toHaveBeenCalled();
    await rerender(enabled);
    expect(screen.queryByRole('dialog', { name: 'Date' })).toBeNull();
  });

  it('keeps the strict local date text at the supported year edges', () => {
    for (const value of ['0001-01-01', '9999-12-31']) {
      expect(calendarDayText(calendarDayDate(value)!)).toBe(value);
    }
    expect(calendarDayDate('0000-12-31')).toBeUndefined();
    expect(calendarDayDate('10000-01-01')).toBeUndefined();
    expect(calendarDayDate('2024-02-30')).toBeUndefined();
  });
});
