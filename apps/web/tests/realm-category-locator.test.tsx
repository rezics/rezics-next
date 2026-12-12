import { afterAll, afterEach, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import type { RealmPublicationCategory } from '../src/community/contract/visit';
import type { PublishedSubject } from '../src/community/realm-page-model';

const href = 'https://site.test/en/realms/by-address/readers?node=works&cursor=next#realm-works-heading';
const browser = new Window({ url: href });
const globals = {
  window: browser,
  ...Object.fromEntries(
    'document navigator location HTMLElement Element Node Document DocumentFragment HTMLButtonElement HTMLInputElement Event KeyboardEvent MutationObserver ResizeObserver'
      .split(' ')
      .map((key) => [key, browser[key as keyof typeof browser]]),
  ),
  getComputedStyle: browser.getComputedStyle.bind(browser),
  requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
  cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(async () => {
  await browser.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const { createRoot } = await import('react-dom/client');
const { CategoryLocator } = await import('../src/community/realm-community/category-locator');
const { CategoryRow } = await import('../src/community/realm-community/category-row');
const { m } = await import('../src/paraglide/messages.js');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
function entry(n: number, title: string): PublishedSubject {
  return { id: id(n), labels: { en: title }, label: null, types: ['schema:Book'], cover: null };
}

const rows = [entry(1, 'North Wind'), entry(2, 'Island'), entry(3, 'North Wind')];
const host = document.body.appendChild(document.createElement('div'));
let root: ReturnType<typeof createRoot> | undefined;
let current = true;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  current = true;
});

async function paint(items: PublishedSubject[], category: RealmPublicationCategory = 'works', locale = 'en') {
  root ??= createRoot(host);
  const application = { locale, publicationHref: () => '/discussion', coverSrc: () => '' };
  await act(async () => {
    root!.render(
      <section data-slot={`realm-community-${category}`}>
        <CategoryLocator items={items} current={() => current} category={category} locale={locale} />
        <ul>
          {items.map((subject) => (
            <CategoryRow
              key={subject.id}
              category={category}
              application={application}
              realmId={id(7)}
              subject={subject}
              itemRef={undefined}
              back={href}
              current={() => current}
            />
          ))}
        </ul>
      </section>,
    );
  });
}

const field = () => host.querySelector<HTMLInputElement>('input[type="search"]')!;
const button = (label: string) =>
  [...host.querySelectorAll('button')].find((element) => element.getAttribute('aria-label') === label)!;
async function enter(value: string) {
  await act(async () => {
    field().focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), value);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function press(key: string, isComposing = false) {
  await act(async () => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'isComposing', { value: isComposing });
    field().dispatchEvent(event);
  });
}

test('a local jump keeps equal titles distinct and preserves the rows, cursor and address through append', async () => {
  for (const length of [0, 1, 2]) {
    await paint(rows.slice(0, length));
    expect(field()).toBeNull();
  }
  await paint(rows);
  expect(field().getAttribute('aria-label')).toBe(m.rwcatlocate_find());
  const initial = [...host.querySelectorAll('li')];
  await enter(' ＮORTH ');
  await press('ArrowDown');
  await paint([...rows, entry(4, 'North Star')]);
  expect(field().value).toBe(' ＮORTH ');
  expect(host.querySelector('[role="status"]')?.textContent).toContain(
    m.reader_find_position({ position: 2, count: 3 }),
  );
  await press('Enter', true);
  expect(document.activeElement).toBe(field());
  await press('Enter');
  expect(document.activeElement).toBe(initial[2]!);
  expect(document.activeElement?.id).toBe(`realm-work-${id(3)}`);
  await act(async () => button(m.reader_find_next()).click());
  await act(async () => button(m.rwcatlocate_jump({ title: 'North Star' })).click());
  expect(document.activeElement?.id).toBe(`realm-work-${id(4)}`);
  initial.forEach((row, index) => expect(host.querySelectorAll('li')[index]).toBe(row));
  expect(location.href).toBe(href);
});

test('only displayed localized titles match and focus cannot escape a retired shelf', async () => {
  const localized = [{ ...rows[0]!, labels: { en: 'Hidden translation', ja: '北風' } }, ...rows.slice(1)];
  const characters = localized.map((item) => ({ ...item, types: ['wd:Q95074'] }));
  const concepts = localized.map((item) => ({ ...item, types: ['skos:Concept'] }));
  await paint(characters, 'characters', 'ja');
  for (const hidden of ['Hidden translation', id(1), 'wd:Q95074']) {
    await enter(hidden);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.rwcatlocate_empty());
    await press('Enter');
    expect(document.activeElement).toBe(field());
  }
  await enter('北風');
  await press('Enter');
  expect(document.activeElement?.id).toBe(`realm-character-${id(1)}`);
  await paint(concepts, 'concepts', 'ja');
  expect(field().value).toBe('');
  await enter('北風');
  await press('Enter');
  expect(document.activeElement?.id).toBe(`realm-concept-${id(1)}`);
  await paint(concepts.map((item) => ({ ...item })), 'concepts', 'ja');
  expect(field().value).toBe('');
  await enter('Island');
  await press('Escape');
  expect(field().value).toBe('');
  await enter('Island');
  current = false;
  await press('Enter');
  expect(document.activeElement).toBe(field());
  await paint(concepts, 'concepts', 'ja');
  expect(field()).toBeNull();
  current = true;
  await paint(concepts, 'concepts', 'ja');
  expect(field().value).toBe('');
});
