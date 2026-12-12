import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act, type ReactNode } from 'react';
import * as sharedAlertDialog from '@rezics/ui/shadcn/alert-dialog';
import type { ProviderDecision, ProviderReading } from '../src/features/import-review/provider-review-actions';
import type { ProviderReviewTransport } from '../src/features/import-review/provider-review-actions-view';

// Keep the decision component and confirmation controls mounted while isolating Base UI's browser portal.
const DialogPart = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
const dialogExports = { ...sharedAlertDialog };
mock.module('@rezics/ui/shadcn/alert-dialog', () => ({
  ...dialogExports,
  AlertDialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <section role="alertdialog">{children}</section> : null,
  AlertDialogContent: DialogPart,
  AlertDialogDescription: DialogPart,
  AlertDialogFooter: DialogPart,
  AlertDialogHeader: DialogPart,
  AlertDialogTitle: DialogPart,
}));

test('Provider results show only attempts that still need attention without changing sealed retries', async () => {
  const window = new Window({ url: 'https://site.test/en/imports/review' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    Element: window.Element,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    Document: window.Document,
    ShadowRoot: window.ShadowRoot,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    FocusEvent: window.FocusEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const host = window.document.createElement('div');
  window.document.body.append(host);

  let root: import('react-dom/client').Root | undefined;
  try {
    const { createRoot } = await import('react-dom/client');
    const { default: userEvent } = await import('@testing-library/user-event');
    const { waitFor, within } = await import('@testing-library/dom');
    const { ProviderReviewActions } = await import('../src/features/import-review/provider-review-actions-view');
    const { providerReviewFixture } = await import('../src/kernel/fake/provider-review-actions');
    const { m } = await import('../src/paraglide/messages.js');
    const { page: sample } = providerReviewFixture('partial', 'en');
    const labels = ['Completed', 'Concealed', 'Stale', 'Unread', 'Uncertain'];
    const rows = sample.rows.slice(0, labels.length).map((row, index) => {
      if (!row.reading?.ok) throw new Error('Missing fixture current observation');
      const subject = `00000000-0000-4000-8000-${String(501 + index).padStart(12, '0')}`;
      const current = { ...row.reading.current, subject: { ...row.reading.current.subject, id: subject } };
      return { ...row, subject, label: labels[index]!, reading: { ok: true as const, current } };
    });
    const [completed, concealed, stale, unread, uncertain] = rows;
    const page = { ...sample, rows };
    const calls: ProviderDecision[] = [];
    const readbacks: ProviderDecision[][] = [];
    let refreshes = 0;
    const transport: ProviderReviewTransport = {
      confirm: async (command) => {
        calls.push(command);
        if (command.candidate === uncertain!.candidate.id && refreshes === 0)
          return { ok: false, reason: 'unavailable' };
        return command.candidate === stale!.candidate.id && refreshes === 0
          ? { ok: false, reason: 'stale' }
          : { ok: true, kind: 'accepted' };
      },
      refresh: async (batch) => {
        refreshes++;
        readbacks.push(batch.attempts.map(({ command }) => command));
        return {
          queue: { ok: true, page },
          readings: rows.map(({ subject, reading }, index): ProviderReading => ({
            subject,
            result:
              refreshes === 1 && index === 1
                ? { ok: false, reason: 'denied' }
                : refreshes === 1 && index === 3
                  ? { ok: false, reason: 'unavailable' }
                  : reading,
          })),
        };
      },
    };
    const locale = { locale: 'en' as const };
    const canvas = within(host as unknown as HTMLElement);
    const user = userEvent.setup({ document: window.document as unknown as Document });
    const button = (name: string) => canvas.getByRole('button', { name });
    const results = () => host.querySelector(`[aria-label="${m.provider_results({}, locale)}"]`)!;
    const headings = () =>
      [...results().querySelectorAll('ul[aria-live=polite] > li > h3')].map((heading) => heading.textContent);
    const press = (name: string) => act(async () => user.click(button(name)));
    const filter = m.provider_attention_only({}, locale);

    root = createRoot(host as unknown as HTMLElement);
    await act(async () =>
      root!.render(<ProviderReviewActions page={page} locale="en" transport={transport} onRefresh={() => {}} />),
    );
    const checkboxes = canvas.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(rows.length);
    for (const checkbox of checkboxes) {
      await act(async () => user.click(checkbox));
      expect(checkbox.getAttribute('aria-checked')).toBe('true');
    }
    const accept = button(m.candidate_accept({}, locale));
    expect((accept as HTMLButtonElement).disabled).toBe(false);
    await act(async () => user.click(accept));
    const dialog = await canvas.findByRole('alertdialog');
    await act(async () =>
      user.click(within(dialog).getByRole('button', { name: m.provider_confirm_accept({}, locale) })),
    );
    await waitFor(() => expect(results()?.getAttribute('aria-busy')).toBe('false'));

    const hidden = m.provider_missing({}, locale);
    expect(headings()).toEqual([completed!.label, hidden, stale!.label, unread!.label, uncertain!.label]);
    expect(results().textContent).not.toContain(concealed!.candidate.id);
    expect(results().textContent).not.toContain(concealed!.label);
    expect(button(filter).getAttribute('aria-pressed')).toBe('false');

    await press(filter);
    expect(headings()).toEqual([hidden, stale!.label, unread!.label, uncertain!.label]);
    expect(results().textContent).not.toContain(concealed!.candidate.id);
    expect(button(filter).getAttribute('aria-pressed')).toBe('true');
    await press(filter);
    expect(headings()).toEqual([completed!.label, hidden, stale!.label, unread!.label, uncertain!.label]);
    expect(calls).toHaveLength(5);
    expect(refreshes).toBe(1);

    await press(filter);
    const jump = (number: number) => m.rwdecisionretry_number({ number }, locale);
    const retry = (number: number) => m.rwdecisionretry_retry({ number }, locale);
    for (const number of [1, 2, 4]) expect(canvas.queryByRole('button', { name: jump(number) })).toBeNull();
    for (const number of [1, 2, 3, 4]) expect(canvas.queryByRole('button', { name: retry(number) })).toBeNull();
    expect(results().textContent).toContain(m.rwdecisionretry_included({ numbers: '3 and 5' }, locale));
    await press(jump(5));
    const target = window.document.activeElement!;
    expect(target.querySelector('h3')?.textContent).toBe(uncertain!.label);
    expect(target.textContent).toContain(m.prq_uncertain({}, locale));
    expect(target.textContent).toContain(uncertain!.candidate.id);
    expect(canvas.queryByRole('button', { name: m.provider_finish({}, locale) })).toBeNull();
    expect(calls).toHaveLength(5);
    await press(retry(5));
    expect(calls).toHaveLength(6);
    expect(calls[5]).toEqual(calls[4]!);
    expect(refreshes).toBe(2);
    expect(readbacks[1]).toEqual(readbacks[0]!);
    expect(headings()).toEqual([stale!.label]);
    expect(results().textContent).toContain(m.rwdecisionretry_included({ numbers: '3' }, locale));
    expect(canvas.queryByRole('button', { name: retry(5) })).toBeNull();
    expect(window.document.activeElement?.textContent).toBe(m.provider_results({}, locale));
    await press(m.provider_retry_failed({}, locale));
    expect(calls).toHaveLength(7);
    expect(calls[6]).toEqual(calls.find((call) => call.candidate === stale!.candidate.id));
    expect(refreshes).toBe(3);
    expect(readbacks[2]).toEqual(readbacks[0]!);
    expect(headings()).toEqual([]);
    expect(results().textContent).toContain(m.provider_attention_empty({}, locale));
    expect(button(filter).getAttribute('aria-pressed')).toBe('true');
  } finally {
    await act(async () => root?.unmount());
    await window.happyDOM.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
