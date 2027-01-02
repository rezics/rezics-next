import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { recordedBookState } from '../../../kernel/fake/library-entry-states';
import { reviewBooks } from '../../../kernel/fixtures/collection-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { readerStateText } from '../../../shell/reader-facts';
import { bookShelfState } from '../../support/book-shelf';
import { chooseSelectValue } from '../../support/select-option';

/** Garden starts without an entry. Returning must wait for its own batch, even as the public hits reappear. */
export async function bookShelfVisit({ canvasElement }: { canvasElement: HTMLElement }) {
  const atlas = reviewBooks[0]!;
  const garden = reviewBooks[1]!;
  const row = () => canvasElement.querySelector<HTMLElement>(`[data-search-hit="${garden.id}"]`);
  const shelf = () => row()?.querySelector<HTMLAnchorElement>('[data-slot="feed-library-action"]');
  const planned = recordedBookState('planned')!;
  const label = readerStateText('schema:Book', planned, getLocale())!;
  const link = await waitFor(
    () => {
      const result = shelf();
      expect(result).toBeVisible();
      return result!;
    },
    { timeout: 15000 },
  );
  await expect(link.textContent).toBe('');
  await expect(link.querySelector('svg')).toBeVisible();
  await expect(link).toHaveAccessibleName(expect.stringContaining(m.feed_action_library()));
  const target = new URL(link.href);
  await expect(target.pathname).toContain('/subjects/' + garden.id + '/');
  await expect(target.searchParams.get('slot')).toBe('collections');

  const original = globalThis.fetch;
  const gate = Promise.withResolvers<void>();
  const writes: string[] = [];
  const batches: string[][] = [];
  const observe = (async (input, init) => {
    const request = input instanceof Request ? input.clone() : new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === storyKernelOrigin) {
      if (url.pathname.startsWith('/v1/libraryEntries/') && request.method !== 'GET')
        writes.push(request.method + ' ' + url.pathname);
      if (url.pathname === '/v1/libraryEntryStates' && request.method === 'POST') {
        const { subjectIds } = (await request.json()) as { subjectIds: string[] };
        if (subjectIds.includes(garden.id)) {
          batches.push(subjectIds);
          await gate.promise;
        }
      }
    }
    return original(input, init);
  }) as typeof fetch;
  globalThis.fetch = observe;
  try {
    link.focus();
    await userEvent.keyboard('{Enter}');
    const trigger = await bookShelfState({ canvasElement });
    await expect(trigger).toHaveTextContent(m.library_subject_add());
    await userEvent.click(trigger);
    await expect(writes).toEqual([]);
    await chooseSelectValue(trigger, planned);
    const receipt = await within(canvasElement).findByText(m.library_subject_state_saved({ state: label }));
    await expect(receipt.closest('[role="status"]')).toHaveTextContent(m.library_visibility_private());
    await expect(writes).toEqual(['PUT /v1/libraryEntries/' + garden.id]);

    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(
      () => {
        expect(row()?.querySelector('[data-shelf-pending]')).toBeInTheDocument();
        expect(shelf()).toBeNull();
        expect(batches).toHaveLength(1);
        expect(batches[0]).toContain(atlas.id);
      },
      { timeout: 10000 },
    );
    gate.resolve();
    await waitFor(
      () => {
        expect(shelf()).toHaveFocus();
        expect(shelf()?.textContent).toBe(label);
        expect(shelf()?.href).toBe(target.href);
        expect(batches).toHaveLength(1);
      },
      { timeout: 10000 },
    );
  } finally {
    gate.resolve();
    if (globalThis.fetch === observe) globalThis.fetch = original;
  }
}
