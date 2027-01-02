import { pageButton } from './support/visited-page';
import { chooseSelect } from './support/select';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { act, createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FilterDocument } from '@rezics/filter';
import { m } from '../src/paraglide/messages.js';
import recording from '../src/kernel/recorded/definitions-release.json';
import { ConditionEditor } from '../src/search/condition-editor';
import {
  CONDITION_POINTER,
  conditionAdmission,
  conditionMetadata,
  conditionTreeAdmission,
} from '../src/search/condition-editor-model';
import { editConditionTree } from '../src/search/condition-tree-edit';
import { searchLoaderDeps } from '../src/search/search-params';

const metadata = conditionMetadata(recording.release);
const book: FilterDocument = { type: { in: ['schema:Book'] } };
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const nextRealmId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const collectionId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const realm = { realm: { id: realmId } } as FilterDocument;
const collection = { collection: { id: collectionId } } as FilterDocument;

test('Search admits only canonical request resource leaves while saved/public construction stays closed', () => {
  const tree = { and: [book, { or: [realm, { not: collection }] }] } as FilterDocument;
  const state = searchLoaderDeps({ q: 'books' });

  expect(conditionTreeAdmission(metadata)(tree)).toBe(false);
  expect(conditionTreeAdmission(metadata, { requestResources: true })(tree)).toBe(true);
  expect(conditionAdmission(metadata)(tree, state)).toEqual([]);
  expect(conditionAdmission(metadata)({ realm: { id: 'unfinished' } } as FilterDocument, state)).toEqual([
    { pointer: `${CONDITION_POINTER}/realm/id`, code: 'invalid_format' },
  ]);
  expect(conditionAdmission(metadata)({ collection: {} } as FilterDocument, state)).toEqual([
    { pointer: `${CONDITION_POINTER}/collection/id`, code: 'required' },
  ]);
});

test('tree editing nests, negates and removes resource leaves without dropping catalogue siblings', () => {
  const base = { and: [book, realm] } as FilterDocument;
  const nested = editConditionTree(base, ['and', 1], { type: 'operator', operator: 'or' });
  expect(nested.accepted).toBe(true);
  if (!nested.accepted) return;

  const withCollection = editConditionTree(nested.value, ['and', 1], { type: 'append', value: collection });
  expect(withCollection.accepted).toBe(true);
  if (!withCollection.accepted) return;
  const deniedLeaf = editConditionTree(withCollection.value, ['and', 1, 'or', 0], {
    type: 'operator',
    operator: 'not',
  });
  expect(deniedLeaf).toEqual({
    accepted: true,
    value: { and: [book, { or: [{ not: realm }, collection] }] },
  });
  if (!deniedLeaf.accepted) return;
  expect(editConditionTree(deniedLeaf.value, ['and', 1, 'or', 0], { type: 'remove' })).toEqual({
    accepted: true,
    value: { and: [book, { or: [collection] }] },
  });
});

test('Search submits only confirmed named resources, retaining an earlier choice while a link is reviewed', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/search' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
  });

  const { createRoot } = await import('react-dom/client');
  const { within } = await import('@testing-library/dom');
  const { default: userEvent } = await import('@testing-library/user-event');
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const canvas = within(document.body);
  const user = userEvent.setup({ document: window.document, delay: null });
  const initial = { and: [book] } as FilterDocument;
  const labelOptions = { locale: 'en' as const };
  let authored: FilterDocument | undefined = initial;
  const realmPages: (string | undefined)[] = [];

  function Harness() {
    const [value, setValue] = useState<FilterDocument | undefined>(initial);
    return createElement(ConditionEditor, {
      value,
      metadata,
      locale: 'en',
      requestResources: {
        realms: {
          async page(_, cursor) {
            realmPages.push(cursor);
            if (!cursor) return { realms: [{ realmId, title: 'Civic Realm', address: null }], next: '1' };
            return { realms: [], next: cursor === '10' ? '8' : String(Number(cursor) + 1) };
          },
          async find(_, query) {
            return query.realmId === nextRealmId
              ? { realmId: nextRealmId, title: 'Another Realm', address: null }
              : null;
          },
        },
        collections: {
          async page() {
            return { collections: [{ id: collectionId, title: 'Summer reading', detail: null }], next: null };
          },
          async find() {
            return null;
          },
        },
      },
      onChange: (next) => {
        authored = next;
        setValue(next);
      },
    });
  }

  const click = (name: string) => act(async () => user.click(canvas.getByRole('button', { name })));
  try {
    await act(async () => root.render(createElement(Harness)));
    await click(`${m.condition_add({}, labelOptions)}: ${m.realm_resource_label({}, labelOptions)}`);
    const chooseRealm = canvas.getByRole('button', { name: m.realm_picker_choose({}, labelOptions) });
    await act(async () => {
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    });
    const added = chooseRealm.closest('[data-condition-pointer]')!;
    expect(added.getAttribute('data-condition-pointer')).toBe(`${CONDITION_POINTER}/and/1`);
    expect(added.contains(window.document.activeElement)).toBe(true);
    expect(window.document.activeElement).toBe(
      added.querySelector('button:not(:disabled),input:not([type=hidden]):not(:disabled)'),
    );
    await act(async () => user.click(chooseRealm));
    const move = async (direction: 'next' | 'previous' | 'first') => {
      await act(async () => user.click(pageButton(document.body, direction, labelOptions)!));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
    };
    await move('next');
    expect(realmPages).toEqual([undefined, '1', '2', '3', '4']);
    await move('next');
    await move('next');
    expect(canvas.getByText(m.member_window_cycle({}, labelOptions))).toBeTruthy();
    expect(pageButton(document.body, 'next', labelOptions)).toBeUndefined();
    await move('previous');
    expect(realmPages.at(-1)).toBe('8');
    await move('first');
    expect(realmPages).toEqual([undefined, '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '8', undefined]);
    await chooseSelect(canvas.getByLabelText(m.realm_picker_browse({}, labelOptions)), realmId);
    expect(authored).toEqual({ and: [book, { realm: { id: '' } }] });
    await click(m.home_realm_select({}, labelOptions));
    expect(canvas.getByText('Civic Realm')).toBeTruthy();

    await click(`${m.condition_add({}, labelOptions)}: ${m.library_following_kind_collection({}, labelOptions)}`);
    await click(m.feeds_choose_collection({}, labelOptions));
    await chooseSelect(canvas.getByLabelText(m.collection_discovery_heading({}, labelOptions)), collectionId);
    await click(m.collection_picker_use({}, labelOptions));
    await act(async () => user.click(chooseRealm));
    const input = canvas.getByLabelText(m.realm_picker_input({}, labelOptions));
    await act(async () => user.type(input, `/en/realms/${nextRealmId}`));
    await click(m.home_realm_lookup({}, labelOptions));
    expect(authored).toEqual({ and: [book, realm, collection] });
    expect(canvas.getByText('Another Realm')).toBeTruthy();
    await click(m.home_realm_select({}, labelOptions));

    const expected = { and: [book, { realm: { id: nextRealmId } }, { collection: { id: collectionId } }] };
    expect(authored).toEqual(expected);
    expect(window.document.activeElement).toBe(chooseRealm);
    expect((host.querySelector('input[name="condition"]') as HTMLInputElement).value).toBe(JSON.stringify(expected));
    expect(canvas.getByText('Summer reading')).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    window.happyDOM.abort();
  }
});

test('native denial under NOT or true OR stays on the resource chooser and does not prune the authored condition', () => {
  const tree = { or: [book, { not: realm }] } as FilterDocument;
  const pointer = `${CONDITION_POINTER}/or/1/not/realm/id`;
  const options = { locale: 'en' as const };
  const html = renderToStaticMarkup(
    createElement(ConditionEditor, {
      value: tree,
      metadata,
      locale: 'en',
      issues: [{ pointer, code: 'unavailable' }],
      onChange() {},
    }),
  );

  expect(html).toContain(`data-error-pointer="${pointer}"`);
  expect(html).toContain(`data-condition-field-pointer="${pointer}"`);
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain(
    m.search_reader_condition_unsupported({ field: m.realm_resource_label({}, options) }, options),
  );
  expect(html).toContain(`name="condition" value="${renderToStaticMarkup(JSON.stringify(tree))}"`);
});
