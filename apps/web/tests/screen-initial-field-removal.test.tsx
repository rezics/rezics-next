import { chooseSelect } from './support/select';
import { QueryClient } from '@tanstack/react-query';
import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { Release } from '@rezics/definitions';
import type { ScreenRow } from '../src/features/catalogue/screen-profile-fields';
import definitions from '../src/kernel/recorded/definitions-release.json';

test('Screen initial facts recover removals and focus only current keyboard additions', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/catalogue/screen' });
  const globals: Record<string, unknown> = { IS_REACT_ACT_ENVIRONMENT: true, window, document: window.document };
  for (const key of [
    'navigator',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLTextAreaElement',
    'HTMLButtonElement',
    'Element',
    'Node',
    'Text',
    'NodeFilter',
    'Document',
    'ShadowRoot',
    'Event',
    'KeyboardEvent',
    'FocusEvent',
    'MouseEvent',
    'PointerEvent',
    'CSS',
    'DocumentFragment',
    'DOMParser',
    'MutationObserver',
    'ResizeObserver',
    'Range',
    'DOMRect',
  ])
    globals[key] = Reflect.get(window, key);
  for (const key of ['getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
    globals[key] = Reflect.get(window, key).bind(window);
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  mock.module('cloudflare:workers', () => ({ env: {} }));
  const { createRoot } = await import('react-dom/client');
  const { PageVisitQueryProvider } = await import('./helpers/page-visit');
  const { catalogueEditor } = await import('../src/features/catalogue/editor-lifetime');
  const {
    ScreenInitialFields: ScreenFields,
    screenCreationControl,
    screenRowId,
  } = await import('../src/features/catalogue/screen-profile-fields');
  const ScreenInitialFields = catalogueEditor(ScreenFields);
  const { screenName } = await import('../src/features/catalogue/screen-profile');
  const { m } = await import('../src/paraglide/messages.js');
  const storybook = dirname(Bun.resolveSync('storybook/test', import.meta.dir));
  const { within } = await import(Bun.resolveSync('@testing-library/dom', storybook));
  const { default: userEvent } = await import(Bun.resolveSync('@testing-library/user-event', storybook));
  const user = userEvent.setup({ document: window.document });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(host),
    release = definitions.release as Release;
  const row = (key: string, content = ''): ScreenRow => ({
    key,
    statement: {
      property: { id: 'schema:inLanguage' },
      value: { type: 'value', content },
      qualifiers: [],
      references: [],
      rank: 'normal',
    },
  });
  const complete = row('complete', 'ja');
  complete.statement.qualifiers = [{ property: { id: 'schema:position' }, value: { type: 'value', content: '2' } }];
  complete.statement.references = ['first', 'second'].map((name) => ({
    parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: `https://example.org/${name}` } }],
  }));
  let rows: ScreenRow[] = [],
    disabled = false,
    changes = 0,
    deferredRows: ScreenRow[] | undefined,
    deferRows = false;
  const paint = () =>
    root.render(
      <PageVisitQueryProvider client={client}>
        <form>
          <input aria-label="Name" defaultValue="Sibling terms" />
          <ScreenInitialFields
            type="schema:Movie"
            rows={rows}
            release={release}
            locale="en"
            search={async () => []}
            disabled={disabled}
            change={(next) => {
              changes++;
              if (deferRows) deferredRows = next;
              else {
                rows = next;
                paint();
              }
            }}
          />
        </form>
      </PageVisitQueryProvider>,
    );
  const render = () => act(async () => paint());
  const region = (item: ScreenRow) => window.document.getElementById(screenRowId(item))! as unknown as HTMLElement;
  const remove = (item: ScreenRow) =>
    within(region(item)).getAllByRole('button', { name: m.relation_remove() }).at(-1)!;
  const click = (button: HTMLElement) => act(async () => user.click(button));
  const control = (index: number, path: string) =>
    screenCreationControl(`/statements/schema:inLanguage/${index}${path}`, rows, release, 'en')!.id;
  try {
    for (const selected of [
      complete,
      {
        ...complete,
        key: 'qualifier',
        statement: { ...complete.statement, value: row('').statement.value, references: [] },
      },
      {
        ...complete,
        key: 'citation',
        statement: { ...complete.statement, value: row('').statement.value, qualifiers: [] },
      },
    ]) {
      const sibling = { ...complete, key: 'sibling' };
      rows = [selected, sibling];
      await render();
      const siblingSection = region(sibling);
      const paths = ['/value/content', '/qualifiers/0/value/content', '/references/1/parts/0/value/content'];
      const ids = paths.map((path) => control(1, path));
      const nodes = ids.map((id) => window.document.getElementById(id));
      const value = window.document.getElementById(ids[0]!)! as unknown as HTMLElement;
      await act(async () => {
        await user.clear(value);
        await user.type(value, 'fr');
      });
      const snapshot = structuredClone(rows);
      await click(remove(selected));
      const cancel = within(region(selected)).getByRole('button', { name: m.candidate_cancel() });
      expect(window.document.activeElement).toBe(cancel);
      await click(cancel);
      expect(rows).toEqual(snapshot);
      expect(window.document.activeElement).toBe(remove(selected));
      await click(remove(selected));
      rows = [rows[1]!, rows[0]!];
      await render();
      await click(remove(selected));
      expect(rows).toEqual([snapshot[1]!]);
      expect(region(sibling)).toBe(siblingSection);
      expect(paths.map((path) => control(0, path))).toEqual(ids);
      expect(ids.map((id) => window.document.getElementById(id))).toEqual(nodes);
      expect(window.document.activeElement).toBe(remove(sibling));
      expect(within(host).getByRole('textbox', { name: 'Name' }).value).toBe('Sibling terms');
    }
    rows = [complete];
    await render();
    await click(remove(complete));
    const sealed = structuredClone(rows),
      before = changes;
    disabled = true;
    await render();
    expect(remove(complete).disabled).toBe(true);
    await click(remove(complete));
    expect(rows).toEqual(sealed);
    expect(changes).toBe(before);
    disabled = false;
    await render();
    await act(async () => user.keyboard('{Escape}'));
    expect(within(host).queryByRole('button', { name: m.candidate_cancel() })).toBeNull();
    expect(window.document.activeElement).toBe(remove(complete));
    const empty = row('empty');
    rows = [empty, complete];
    await render();
    await click(remove(empty));
    expect(rows).toEqual([complete]);
    expect(region(complete).contains(window.document.activeElement as unknown as Node)).toBe(true);
    rows = [empty];
    await render();
    await click(remove(empty));
    expect(rows).toEqual([]);
    expect(window.document.activeElement).toBe(within(host).getByRole('combobox', { name: m.character_add_fact() }));

    rows = [complete];
    await render();
    const completeSection = region(complete);
    const selectGenre = () =>
      chooseSelect(
        within(host).getByRole('combobox', { name: m.character_add_fact() }),
        screenName(release, 'schema:genre', 'en').text,
      );
    await selectGenre();
    const addFact = () =>
      within(host)
        .getAllByRole('button', { name: m.correction_add() })
        .find((control) => !control.closest('section'))!;
    const keyboardAdd = addFact();
    await act(async () => {
      keyboardAdd.focus();
      await user.keyboard('{Enter}');
    });
    const keyboardRow = rows.at(-1)!;
    expect(keyboardRow.statement.property.id).toBe('schema:genre');
    expect(window.document.activeElement).toBe(region(keyboardRow).querySelector('input'));
    expect(region(complete)).toBe(completeSection);

    await selectGenre();
    const pointerAdd = addFact();
    await click(pointerAdd);
    const pointerRow = rows.at(-1)!;
    expect(pointerRow.statement.property.id).toBe('schema:genre');
    expect(window.document.activeElement).toBe(pointerAdd);

    deferRows = true;
    deferredRows = undefined;
    await selectGenre();
    const deferredAdd = addFact();
    const siblingInput = within(host).getByRole('textbox', { name: 'Name' });
    await act(async () => {
      deferredAdd.focus();
      await user.keyboard('{Enter}');
    });
    expect(deferredRows?.at(-1)?.statement.property.id).toBe('schema:genre');
    await act(async () => siblingInput.focus());
    rows = deferredRows!;
    deferRows = false;
    await render();
    expect(window.document.activeElement).toBe(siblingInput);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    window.happyDOM.abort();
    for (const [key, descriptor] of previous)
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    mock.restore();
  }
});
