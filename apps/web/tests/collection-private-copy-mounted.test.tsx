import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { CollectionCopyCommand } from '../src/library/collections/editor/collection-private-copy';
import { collectionPrivateCopyLabels } from '../src/library/collections/editor/collection-private-copy-labels';
import type { CollectionMember } from '../src/library/reads';

const id = (value: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(value).padStart(12, '0')}`;
const source = { id: id(1), title: 'Public list', revision: 8 };
const subject = { id: id(2), label: 'Repeated book', type: 'Book', types: ['Book'], cover: null };
const members: CollectionMember[] = [
  { id: id(3), subjectId: subject.id, subject, note: 'Secret first note', addedAt: '2026-11-29T00:00:00Z' },
  { id: id(9), subject: null, note: null, addedAt: '2026-11-29T00:00:00Z' },
  {
    id: id(4),
    subjectId: id(5),
    subject: { ...subject, id: id(5) },
    note: null,
    addedAt: '2026-11-29T00:00:00Z',
  },
  { id: id(6), subjectId: subject.id, subject, note: 'Secret second note', addedAt: '2026-11-29T00:00:00Z' },
];
const digest = 'a'.repeat(64);
const previews: unknown[] = [];
const commands: CollectionCopyCommand[] = [];
const viewer = id(7);
const destination = id(8);
mock.module('../src/library/collections/collection-owner-current', () => ({
  useCollectionOwnerCurrent: () => ({
    subject: viewer,
    csrfToken: 'original-csrf',
    lifetime: 'original-viewer-visit',
    isOwnerCurrent: () => true,
    isCurrent: () => true,
    operationCurrent: () => true,
    credential: () => 'original-csrf',
  }),
}));
mock.module('../src/library/collections/editor/collection-private-copy-server', () => ({
  previewCollectionPrivateCopy: async (request: unknown) => {
    previews.push(request);
    return {
      state: 'ready',
      preview: {
        source,
        members: [id(3), id(6)].map((id) => ({ id, target: { family: 'subject', id: subject.id } })),
        previewSha256: digest,
      },
      credential: 'original-sealed-bearer',
    };
  },
  createCollectionPrivateCopy: async (command: CollectionCopyCommand) => {
    commands.push(command);
    return commands.length === 1 ? { state: 'unavailable' } : { state: 'created', id: destination };
  },
}));

const { Window } = await import('happy-dom');
const window = new Window({ url: `https://site.test/en/collections/${source.id}` });
const restoreDomGlobals = installReactGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  getComputedStyle: window.getComputedStyle.bind(window),
});

const { createRoot } = await import('react-dom/client');
const { CollectionPrivateCopy } = await import('../src/library/collections/editor/collection-private-copy-view');
const { collectionItemCount } = await import('../src/shell/collection-item-count');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
setLocale('en', { reload: false });
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('mounted copy preserves exact ordered occurrences and retries the original create after source withdrawal', async () => {
  const labels = collectionPrivateCopyLabels('en');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = (sourceReady: boolean, windowKey: string) =>
    act(async () => {
      root.render(
        <CollectionPrivateCopy
          address="one-source-visit"
          windowKey={windowKey}
          sourceId={source.id}
          revision={source.revision}
          members={sourceReady ? members : []}
          sourceReady={sourceReady}
          isSourceCurrent={() => sourceReady}
        />,
      );
    });
  const click = (control: HTMLElement) => act(async () => control.click());
  const button = (text: string) => [...host.querySelectorAll('button')].find((control) => control.textContent === text);
  const selectAndReview = async () => {
    const checks = host.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect(checks).toHaveLength(3);
    await click(checks[2]!);
    await click(checks[0]!);
    await click(button(labels.preview)!);
  };
  try {
    await render(true, 'first-public-window');
    await click(host.querySelector('summary')!);
    expect(button(labels.preview)?.disabled).toBe(true);
    await selectAndReview();
    expect(previews).toEqual([
      {
        data: { viewer, sourceCollectionId: source.id, sourceRevision: source.revision, memberIds: [id(3), id(6)] },
        headers: { 'X-CSRF-Token': 'original-csrf' },
      },
    ]);
    const preview = host.querySelectorAll('form li');
    expect(preview).toHaveLength(2);
    expect(preview[0]!.textContent).toContain(labels.sourceItem(1));
    expect(preview[1]!.textContent).toContain(labels.sourceItem(4));
    for (const item of preview) expect(item.textContent).toContain(subject.label);
    expect(button(labels.confirm)).toBeDefined();
    expect(commands).toHaveLength(0);

    // Loss of the admissible source before dispatch retires the review.
    await render(false, 'withdrawn-before-create');
    expect(button(labels.confirm)).toBeUndefined();
    expect(commands).toHaveLength(0);
    await render(true, 'second-public-window');
    await click(host.querySelector('summary')!);
    await selectAndReview();
    await click(button(m.editor_cancel())!);
    const checked = host.querySelectorAll('input:checked');
    expect(checked).toHaveLength(2);
    expect(document.activeElement === checked[0]).toBe(true);
    expect(commands).toHaveLength(0);
    await click(button(labels.preview)!);
    const title = host.querySelector<HTMLInputElement>('form input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(title, 'My private list');
      title.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    const form = host.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(commands).toHaveLength(1);
    const original = JSON.stringify(commands[0]);
    const idempotencyKey = commands[0]!.data.idempotencyKey;
    expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(commands[0]!.data).toEqual({
      title: 'My private list',
      sourceCollectionId: source.id,
      sourceRevision: source.revision,
      memberIds: [id(3), id(6)],
      previewSha256: digest,
      credential: 'original-sealed-bearer',
      viewer,
      idempotencyKey,
    });
    expect(original).not.toContain('note');

    // A dispatched request keeps its receipt address even after the window becomes unavailable.
    await render(false, 'withdrawn-after-lost-ack');
    expect(host.textContent).not.toContain(subject.label);
    expect(host.textContent).toContain('My private list');
    expect(host.textContent).toContain(collectionItemCount(2));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.library_collection_create_unknown());
    expect(host.querySelector('a')).toBeNull();
    await click(button(m.library_collection_create_retry())!);
    expect(previews).toHaveLength(3);
    expect(commands).toHaveLength(2);
    expect(JSON.stringify(commands[1])).toBe(original);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(`/en/collections/${destination}`);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
