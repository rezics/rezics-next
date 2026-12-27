import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { act } from 'react';
import type { RealmPublicationCategory } from '../src/community/contract/visit';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { CategoryReference, LinkedSubjectReference } =
  await import('../src/community/realm-community/discovery-reference');
const { m } = await import('../src/paraglide/messages.js');
const host = document.createElement('main');
document.body.append(host);
const named = '/zh-Hant/realms/by-address/Reading_club-2';
const byId = '/en/realms/0192f3a0-6c1e-7b2a-9d4e-000000000050';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000052';
let root: ReturnType<typeof createRoot>;
let admitted: boolean;
const current = () => admitted;
const writes: string[] = [];

function clipboard(write: () => Promise<void>) {
  Object.defineProperty(dom.window.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText(url: string) {
        writes.push(url);
        return write();
      },
    },
  });
}

beforeEach(() => {
  admitted = true;
  writes.length = 0;
  clipboard(async () => {});
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
});
afterAll(async () => {
  host.remove();
  await dom.restore();
});

async function show(path: string, id = subjectId) {
  await act(async () =>
    root.render(<LinkedSubjectReference type="skos:Concept" path={path} id={id} current={current} />),
  );
}

async function showCategory(path: string, category: RealmPublicationCategory) {
  await act(async () => root.render(<CategoryReference path={path} category={category} current={current} />));
}

async function copy() {
  const button = host.querySelector('button')!;
  expect(button.textContent).toBe(m.realm_link_copy());
  await act(async () => button.click());
}

test('only the disclosed Subject is copied on either localized Realm home route', async () => {
  for (const path of [byId, named]) {
    await show(`${path}?subject=${other}&directoryCursor=A&threadCursor=B&filter=notes&viewer=reader#part`);
    await copy();
    expect(writes.at(-1)).toBe(`https://site.test${path}?view=classification&type=skos%3AConcept&subject=${subjectId}`);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.realm_link_copied());
    expect(host.querySelector('input')).toBeNull();
  }
  expect(writes).toHaveLength(2);
});

test('category links open the localized shelf heading without a row, position or filter', async () => {
  for (const path of [byId, named]) {
    for (const category of ['characters', 'works', 'concepts'] as const) {
      await showCategory(
        `${path}?node=publications&cursor=private&filter=notes&address=other&subject=${subjectId}#realm-publication-${other}`,
        category,
      );
      await copy();
      expect(writes.at(-1)).toBe(`https://site.test${path}?node=${category}#realm-${category}-heading`);
      expect(host.querySelector('[role="status"]')?.textContent).toBe(m.realm_link_copied());
    }
  }
  expect(writes).toHaveLength(6);
});

test('unsupported origins, locales, identities and nested routes offer no action', async () => {
  for (const path of [
    `https://other.test${named}`,
    `//other.test${byId}`,
    `/xx${byId.slice(3)}`,
    '/en/realms/readers',
    '/en/realms/by-address/a%2Fb',
    '/en/realms/by-address/../by-address/readers',
    `${byId}/manage`,
  ]) {
    await show(path);
    expect(host.childElementCount).toBe(0);
    await showCategory(path, 'characters');
    expect(host.childElementCount).toBe(0);
  }
  await show(named, 'not-a-concept-id');
  expect(host.childElementCount).toBe(0);
  for (const key of ['publications', 'classification', 'works&cursor=private', 'constructor']) {
    await showCategory(named, key as RealmPublicationCategory);
    expect(host.childElementCount).toBe(0);
  }
});

test('category fallback selects only the canonical URL and retires on replacement or read loss', async () => {
  clipboard(async () => {
    throw new Error('Denied');
  });
  await showCategory(`${named}?node=works&cursor=private#realm-work-${other}`, 'works');
  await copy();
  const input = host.querySelector('input')!;
  expect(input.readOnly).toBe(true);
  expect(input.getAttribute('aria-label')).toBe(m.guide_url());
  expect(host.querySelector('[role="status"]')?.textContent).toBe(m.link_copy_manual());
  expect(input.value).toBe(`https://site.test${named}?node=works#realm-works-heading`);
  expect(writes).toEqual([input.value]);
  await act(async () => input.focus());
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(input.value.length);
  await showCategory(named, 'concepts');
  expect(host.querySelector('input')).toBeNull();
  await copy();
  const replacement = host.querySelector('input')!;
  expect(replacement.value).toBe(`https://site.test${named}?node=concepts#realm-concepts-heading`);
  admitted = false;
  expect(replacement.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true }))).toBe(false);
  await copy();
  expect(writes).toHaveLength(2);
  await showCategory(named, 'concepts');
  expect(host.childElementCount).toBe(0);
});

test('clipboard denial leaves the same link selectable until the read retires', async () => {
  clipboard(async () => {
    throw new Error('Denied');
  });
  await show(named);
  await copy();
  expect(host.querySelector('[role="status"]')?.textContent).toBe(m.link_copy_manual());
  const input = host.querySelector('input')!;
  expect(input.readOnly).toBe(true);
  expect(input.getAttribute('aria-label')).toBe(m.realm_linked_copy_label());
  expect(input.value).toBe(`https://site.test${named}?view=classification&type=skos%3AConcept&subject=${subjectId}`);
  expect(writes).toEqual([input.value]);
  await act(async () => input.focus());
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(input.value.length);
  admitted = false;
  expect(input.dispatchEvent(new Event('copy', { bubbles: true, cancelable: true }))).toBe(false);
  await copy();
  expect(writes).toHaveLength(1);
  await show(named);
  expect(host.childElementCount).toBe(0);
});

test('late feedback cannot follow a replacement selection or a withdrawn read', async () => {
  const pending = Promise.withResolvers<void>();
  clipboard(() => pending.promise);
  await show(byId);
  await copy();
  await copy();
  expect(writes).toHaveLength(1);
  await show(byId, other);
  await show(byId);
  await act(async () => pending.reject(new Error('Denied')));
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('[role="status"]')?.textContent).toBe('');

  const next = Promise.withResolvers<void>();
  clipboard(() => next.promise);
  await copy();
  admitted = false;
  await act(async () => next.resolve());
  expect(host.childElementCount).toBe(0);
});
