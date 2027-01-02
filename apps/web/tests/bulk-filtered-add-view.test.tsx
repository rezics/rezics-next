import { controlledReadTimers } from './support/controlled-read-timers';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import collection from '../src/kernel/recorded/library-collection.json';
import type { FilteredAddOperation } from '../src/library/bulk-filtered-add-native';
import { captureFilteredAdd } from '../src/library/bulk-filtered-add';

const destination = { ...collection.collection, visibility: 'unlisted' as const };
let authority = true;
const previews: unknown[] = [];
let reads = 0;
let confirmations = 0;
mock.module('../src/library/collections/collection-owner-current', () => ({
  useCollectionOwnerCurrent: () => ({
    subject: destination.curatorAccountId,
    admitted: true,
    lifetime: 'origin',
    isOwnerCurrent: () => authority,
    isCurrent: () => authority,
    operationCurrent: () => authority,
    credential: () => 'csrf',
  }),
}));
mock.module('../src/library/collections/editor/collection-move-chooser', () => ({
  CollectionMoveChooser: ({ onChange }: { onChange: (choice: { destination: typeof destination }) => void }) => (
    <button type="button" onClick={() => onChange({ destination })}>
      Choose destination
    </button>
  ),
}));
mock.module('../src/library/bulk-filtered-add-server', () => ({
  filteredAddPort: {
    capture: async (capture: unknown) => ({ state: 'captured', command: { capture } }),
    preview: async (command: unknown) => {
      previews.push(command);
      return previews.length === 1 ? { state: 'preparing' } : { state: 'ready', operation: native };
    },
    confirm: async () => {
      confirmations++;
      return { state: 'ready', operation: { ...native, phase: 'queued' } };
    },
  },
  filteredAddReader: () => async () => {
    if (!confirmations) return { state: 'ready', operation: native, page: { outcomes: [], next: null } };
    reads++;
    return {
      state: 'ready',
      operation: {
        ...native,
        phase: reads === 1 ? 'applying' : 'completed_with_errors',
        counts: reads === 1 ? native.counts : { ...native.counts, pending: 0, applied: 41, failed: 1 },
      },
      page: { outcomes: [], next: null },
    };
  },
}));
const source = { id: destination.id };
const captured = captureFilteredAdd(source, destination);
if (!captured.ok) throw new Error('Expected admitted input');
const native = {
  id: destination.id,
  action: 'add_to_collection',
  selectionKind: 'query',
  collectionId: destination.id,
  destinationVisibility: destination.visibility,
  selectionSource: { id: source.id, filter: null, sort: 'id', sourceDigest: 'a'.repeat(64), selectedSubjects: 42 },
  phase: 'preview',
  selectionComplete: true,
  occurrencesComplete: true,
  counts: {
    targets: 42,
    selectedSubjects: 42,
    applied: 0,
    no_effect: 0,
    conflict: 0,
    denied: 0,
    failed: 0,
    cancelled: 0,
    pending: 42,
    reconciling: 0,
  },
  expiresAt: '2099-11-05T00:00:00Z',
  reason: null,
} as FilteredAddOperation;
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/collections/source' });
const previous = new Map<string, PropertyDescriptor | undefined>();
for (const name of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Element',
  'Node',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
]) {
  previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: name === 'IS_REACT_ACT_ENVIRONMENT' ? true : window[name as keyof typeof window],
  });
}
const { createRoot } = await import('react-dom/client');
const { BulkFilteredAdd } = await import('../src/library/bulk-filtered-add-view');
const { m } = await import('../src/paraglide/messages.js');
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [name, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});
const settle = (action: () => void) =>
  act(async () => {
    action();
    await Bun.sleep(10);
  });

test('explicit destination and exact whole-population preview precede confirmation; preparing is not ready', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await settle(() => root.render(<BulkFilteredAdd source={source} address="source" />));
  const button = (text: string) => [...host.querySelectorAll('button')].find((value) => value.textContent === text);
  expect(button(m.library_filtered_add_preview())?.disabled).toBe(true);
  await settle(() => button('Choose destination')!.click());
  const clock = controlledReadTimers(0, 1000);
  try {
    await settle(() => button(m.library_filtered_add_preview())!.click());
    expect(host.textContent).toContain(m.library_filtered_add_preparing());
    expect(button(m.library_filtered_add_confirm())).toBeUndefined();
    await settle(() => button(m.library_bulk_pause_updates())!.click());
    expect(clock.timers.size).toBe(0);
    await settle(() => button(m.library_bulk_resume_updates())!.click());
    await clock.fireNext();
    expect(previews).toHaveLength(2);
    expect(previews[1]).toBe(previews[0]);
    expect(host.textContent).toContain(m.library_filtered_add_destination({ title: destination.title }));
    expect(host.textContent).toContain(
      m.library_bulk_collection_preview_audience({ visibility: m.library_visibility_unlisted() }),
    );
    expect(host.textContent).toContain(m.library_filtered_add_count({ count: 42 }));
    await clock.fireNext();
    expect(confirmations).toBe(0);
    await settle(() => button(m.library_filtered_add_confirm())!.click());
    expect(confirmations).toBe(1);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(`/en/library/operations/${native.id}`);
    await clock.fireNext();
    expect(reads).toBe(1);
    await clock.fireNext();
    expect(reads).toBe(2);
    expect(host.textContent).toContain(
      m.library_filtered_add_progress({ added: 41, skipped: 0, failed: 1, pending: 0 }),
    );
    expect(confirmations).toBe(1);
    expect(clock.timers.size).toBe(0);
  } finally {
    clock.restore();
    await settle(() => root.unmount());
    host.remove();
  }
});
