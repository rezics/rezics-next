import { selectTrigger } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { ConditionLanguages } from '../src/search/condition-languages';
import { m } from '../src/paraglide/messages.js';

const { host, window, root, close } = await mountDiscovery('/en/search');
afterAll(close);
const held = { languages: ['en-GB', 'EN', 'xx-unsup'] };
const render = () =>
  root.render(
    <ConditionLanguages
      languages={held.languages}
      locale="en"
      onChange={(languages) => {
        held.languages = languages;
        render();
      }}
    />,
  );
const tags = () => [...host.querySelectorAll('li code')].map((node) => node.textContent);
const row = (tag: string) =>
  [...host.querySelectorAll('li')].find((item) => item.querySelector('code')?.textContent === tag)!;
const control = (scope: ParentNode, name: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.getAttribute('aria-label') === name,
  )!;
const press = async (button: HTMLButtonElement) =>
  act(() => {
    button.focus();
    button.click();
  });

test('keyboard reorder and removal keep focus on the surviving control with exact authored order', async () => {
  await act(() => render());
  expect(tags()).toEqual(held.languages);

  await press(control(row('EN'), m.condition_languages_move_down({ language: 'EN' })));
  expect(tags()).toEqual(['en-GB', 'xx-unsup', 'EN']);
  expect(document.activeElement).toBe(control(row('EN'), m.condition_languages_move_up({ language: 'EN' })));

  await press(control(row('EN'), m.condition_languages_move_up({ language: 'EN' })));
  expect(tags()).toEqual(['en-GB', 'EN', 'xx-unsup']);
  expect(document.activeElement).toBe(control(row('EN'), m.condition_languages_move_up({ language: 'EN' })));

  const focused = document.activeElement;
  held.languages = [...held.languages];
  await act(() => render());
  expect(document.activeElement).toBe(focused);
  expect(tags()).toEqual(['en-GB', 'EN', 'xx-unsup']);

  await press(control(row('en-GB'), m.condition_languages_remove({ language: 'en-GB' })));
  expect(tags()).toEqual(['EN', 'xx-unsup']);
  expect(document.activeElement).toBe(control(row('EN'), m.condition_languages_remove({ language: 'EN' })));

  await press(control(row('xx-unsup'), m.condition_languages_remove({ language: 'xx-unsup' })));
  expect(tags()).toEqual(['EN']);
  expect(document.activeElement).toBe(control(row('EN'), m.condition_languages_remove({ language: 'EN' })));

  await press(control(row('EN'), m.condition_languages_remove({ language: 'EN' })));
  expect(tags()).toEqual([]);
  expect(document.activeElement).toBe(selectTrigger(host));
});

test('adding a valid non-interface BCP 47 preference keeps its exact tag and moves focus into the new row', async () => {
  held.languages = ['en'];
  await act(() => render());
  const input = host.querySelector<HTMLInputElement>('input[id$="-custom"]')!;
  const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  await act(() => {
    setValue.call(input, 'PT-br');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const add = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent === m.condition_languages_add_custom({}, { locale: 'en' }),
  )!;
  await press(add);
  expect(tags()).toEqual(['en', 'pt-BR']);
  expect(document.activeElement).toBe(control(row('pt-BR'), m.condition_languages_move_up({ language: 'pt-BR' })));
});
