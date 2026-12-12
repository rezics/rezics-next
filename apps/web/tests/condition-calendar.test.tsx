import { chooseSelect, selectTrigger, selectValue } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { type FilterDocument } from '@rezics/filter';
import recording from '../src/kernel/recorded/definitions-release.json';
import { ConditionEditor } from '../src/search/condition-editor';
import {
  CONDITION_POINTER,
  conditionAdmission,
  conditionMetadata,
  conditionSearchState,
} from '../src/search/condition-editor-model';
import { discoverySearchHref, searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest } from '../src/search/search-request';
import { PredicateDescription, rangeDescription } from '../src/search/search-context/predicate';
import { m } from '../src/paraglide/messages.js';
import { locales } from '../src/paraglide/runtime.js';

// Mount the receiving editor in its real native form boundary; request/URL assertions use existing adapters.
test('author, combine, repair, apply and reopen precise calendar conditions; semantic replacements retire drafts', async () => {
  const { host, root, window, close } = await mountDiscovery('/en/search');
  try {
    const form = document.createElement('form');
    host.before(form);
    form.append(host);
    const metadata = conditionMetadata(recording.release);
    let value: FilterDocument | undefined = { statement: { property: '', in: [''] } };
    let requestIdentity = 'first';
    const render = () =>
      root.render(
        createElement(ConditionEditor, {
          value,
          metadata,
          requestIdentity,
          locale: 'en',
          onChange: (next) => {
            value = next;
            render();
          },
        }),
      );
    const field = (suffix: string) =>
      host.querySelector(`[data-condition-field-pointer="${CONDITION_POINTER}${suffix}"]`)!;
    const change = async (element: HTMLInputElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(element, value);
        element.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    const button = (text: string) =>
      Array.from(host.querySelectorAll('button')).find((node) => node.textContent === text)!;
    const click = async (text: string) => act(async () => button(text).click());
    const mode = () => {
      const label = [...host.querySelectorAll('label')].find((item) => item.textContent === m.condition_range_mode())!;
      return document.getElementById(label.htmlFor)!;
    };
    const bound = (name = 'gte', path = '') => field(`${path}/statement/range/${name}`).querySelector('input')!;
    await act(async () => render());
    await chooseSelect(selectTrigger(field('/statement/property')), 'publication date');
    expect(value).toEqual({ statement: { property: 'schema:datePublished', range: {} } });
    await chooseSelect(mode(), m.condition_range_calendar_mode());
    expect(selectValue(mode())).toBe('year');
    await click(m.condition_range_replace_confirm());
    expect(selectValue(mode())).toBe('calendar');
    expect(form.checkValidity()).toBe(false);
    await change(bound(), '2024-02');
    await change(bound('lte'), '2024-03-01');
    expect(form.checkValidity()).toBe(true);
    expect(host.textContent).toContain(m.condition_calendar_month());
    expect(host.textContent).toContain(m.condition_calendar_day());
    // Wrapping the occurrence preserves raw repair state and every sibling predicate.
    const lastExecutable = value;
    await change(bound(), '2024-02-30');
    expect(form.checkValidity()).toBe(false);
    expect(value).toBe(lastExecutable);
    await chooseSelect(selectTrigger(field('')), m.condition_and());
    expect(bound('gte', '/and/0').value).toBe('2024-02-30');
    await click(m.condition_add_type());
    await chooseSelect(selectTrigger(field('/and/1/type/in/0')), 'book');
    const combined = value;
    for (const raw of ['2023-02-29', '2024-0', ' 2024', '2025']) {
      await change(bound('gte', '/and/0'), raw);
      expect(bound('gte', '/and/0').value).toBe(raw);
      expect(bound('gte', '/and/0').getAttribute('aria-invalid')).toBe('true');
      expect(form.checkValidity()).toBe(false);
      expect(value).toBe(combined);
    }
    await act(async () => render());
    expect(bound('gte', '/and/0').value).toBe('2025');
    await change(bound('gte', '/and/0'), '2024-02');
    expect(form.checkValidity()).toBe(true);
    let applied = '';
    form.addEventListener('submit', (event: Event) => {
      event.preventDefault();
      applied = host.querySelector<HTMLInputElement>('input[name="condition"]')!.value;
    });
    await click(m.search_apply());
    expect(JSON.parse(applied)).toEqual(value);
    const state = conditionSearchState(searchLoaderDeps({ q: 'books', cursor: 'old' }), value);
    expect(conditionAdmission(metadata)(value, state)).toEqual([]);
    const url = new URL(discoverySearchHref('en', state), 'https://site.test');
    expect(url.searchParams.has('cursor')).toBe(false);
    const restored = searchLoaderDeps(Object.fromEntries(url.searchParams));
    expect(restored.condition).toEqual(value);
    expect(discoveryRequest(restored, ['en']).filter).toEqual({ and: [value] });
    await act(async () => {
      value = restored.condition;
      render();
    });
    expect(bound('gte', '/and/0').value).toBe('2024-02');
    expect(bound('lte', '/and/0').value).toBe('2024-03-01');
    await change(bound('gte', '/and/0'), ''); // One-sided calendar ranges stay typed.
    expect(form.checkValidity()).toBe(true);
    const open = value;
    await change(bound('lte', '/and/0'), '');
    expect(form.checkValidity()).toBe(false);
    expect(value).toBe(open);
    applied = '';
    await click(m.search_apply());
    expect(applied).toBe('');
    await change(bound('lte', '/and/0'), '+012345-06');
    expect(form.checkValidity()).toBe(true);
    const extendedOpen = JSON.parse(JSON.stringify(value));
    await act(async () => {
      value = extendedOpen;
      render();
    });
    expect(bound('gte', '/and/0').value).toBe('');
    expect(bound('lte', '/and/0').value).toBe('+012345-06');
    await change(bound('gte', '/and/0'), '-0044');
    expect(form.checkValidity()).toBe(true);
    await change(bound('gte', '/and/0'), '-');
    await act(async () => {
      requestIdentity = 'replacement';
      render();
    });
    expect(bound('gte', '/and/0').value).toBe('-0044');
    expect(form.checkValidity()).toBe(true);
    // A compatible property keeps its authored bounds but cannot revive a retired raw edit on return.
    metadata.properties['ex:calendarDate'] = { ...metadata.properties['schema:datePublished']! };
    metadata.types['schema:Book']!.facets = [...(metadata.types['schema:Book']!.facets ?? []), 'ex:calendarDate'];
    await act(async () => render());
    await change(bound('gte', '/and/0'), '2024-02-');
    await chooseSelect(selectTrigger(field('/and/0/statement/property')), 'publication date (ex:calendarDate)');
    expect(bound('gte', '/and/0').value).toBe('-0044');
    await chooseSelect(selectTrigger(field('/and/0/statement/property')), 'publication date (schema:datePublished)');
    expect(bound('gte', '/and/0').value).toBe('-0044');
    expect(form.checkValidity()).toBe(true);
    // Existing numeric years are untouched by mounting, rerendering, or a cancelled transition.
    const numeric: FilterDocument = { statement: { property: 'schema:datePublished', range: { gte: -44, lte: 2024 } } };
    await act(async () => {
      value = numeric;
      render();
    });
    await act(async () => render());
    expect(value).toBe(numeric);
    await chooseSelect(mode(), m.condition_range_calendar_mode());
    await click(m.condition_property_change_cancel());
    expect(value).toBe(numeric);
    expect(bound().value).toBe('-44');
    await chooseSelect(mode(), m.condition_range_calendar_mode());
    await click(m.condition_range_replace_confirm());
    expect(bound().value).toBe('');
    expect(value).toEqual({ statement: { property: 'schema:datePublished', range: { type: 'time' } } });
    expect(form.checkValidity()).toBe(false);
    await change(bound(), '2024-02-');
    await chooseSelect(selectTrigger(field('/statement/property')), 'word count');
    expect(bound().value).toBe('');
    expect(host.textContent).not.toContain(m.condition_calendar_incomplete());
  } finally {
    await close();
  }
});

test('applied coverage preserves inclusive open endpoints and independently localized precision and overlap meaning', () => {
  const range = { type: 'time' as const, gte: '2024-02', lte: '2024-02-29' };
  for (const locale of locales) {
    const options = { locale };
    const description = rangeDescription(range, locale);
    expect(description).toContain(`≥ 2024-02 (${m.condition_calendar_month({}, options)})`);
    expect(description).toContain(`≤ 2024-02-29 (${m.condition_calendar_day({}, options)})`);
    expect(description).toContain(m.condition_calendar_overlap({}, options));
    expect(rangeDescription({ type: 'time', lte: '-0044' }, locale)).toContain(m.condition_calendar_open({}, options));
    const markup = renderToStaticMarkup(
      createElement(PredicateDescription, {
        value: { statement: { property: 'schema:datePublished', range } },
        locale,
        presentation: {
          property: () => 'Publication date',
          catalogueType: (id) => id,
          discoveryType: (id) => id,
          value: (_property, id) => id,
          conceptScheme: (id) => id,
        },
      }),
    );
    expect(markup).toContain('Publication date');
    expect(markup).toContain(m.condition_range_calendar_mode({}, options));
  }
  expect(rangeDescription({ gte: 1900, lte: 2024 })).toBe('≥ 1900 ≤ 2024');
});
