import { chooseSelect, selectOptions, selectTrigger, selectValue } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { expect, test } from 'bun:test';
import { act, createElement, useState } from 'react';
import type { FilterDocument } from '@rezics/filter';
import recording from '../src/kernel/recorded/definitions-release.json';
import { ConditionEditor } from '../src/search/condition-editor';
import {
  CONDITION_POINTER,
  conditionChoiceLabels,
  conditionMetadata,
  conditionSearchState,
} from '../src/search/condition-editor-model';
import { localizedLabel } from '../src/search/results';
import { searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest } from '../src/search/search-request';
import { m } from '../src/paraglide/messages.js';

test('translated type collisions preserve exact operands and link the error to its editable choice', async () => {
  const metadata = conditionMetadata(recording.release);
  const before = JSON.stringify(metadata);
  const tree: FilterDocument = {
    and: [
      { type: { in: ['bf:Instance'] } },
      { or: [{ not: { type: { in: ['wd:Q20631656'] } } }, { type: { in: ['retired:Type'] } }] },
    ],
  };
  const pointer = `${CONDITION_POINTER}/and/1/or/0/not/type/in/0`;
  const locale = 'zh-Hans';
  const options = { locale };
  const { host, root, close } = await mountDiscovery('/zh-Hans/search');
  try {
    await act(() =>
      root.render(
        createElement(ConditionEditor, {
          value: tree,
          metadata,
          locale,
          issues: [{ pointer, code: 'unsupported' }],
          onChange() {},
        }),
      ),
    );
    const at = (path: string) => selectTrigger(host.querySelector(`[data-condition-field-pointer="${path}"]`)!);
    const invalid = at(pointer);
    expect(invalid.getAttribute('aria-invalid')).toBe('true');
    const error = document.getElementById(invalid.getAttribute('aria-describedby')!);
    expect(error?.textContent).toBe(
      m.search_reader_condition_unsupported({ field: m.condition_value({ number: 1 }, options) }, options),
    );
    await act(() => host.querySelector<HTMLButtonElement>(`[data-error-pointer="${pointer}"] button`)!.click());
    expect(document.activeElement).toBe(invalid);
    expect(selectValue(invalid)).toBe('wd:Q20631656');
    expect(selectValue(at(`${CONDITION_POINTER}/and/0/type/in/0`))).toBe('bf:Instance');
    expect(selectValue(at(`${CONDITION_POINTER}/and/1/or/1/type/in/0`))).toBe('retired:Type');
    const labels = (await selectOptions(invalid)).map((option) => option.textContent);
    expect(labels).toHaveLength(Object.keys(metadata.types).length + 1);
    expect(labels).toContain('版本 (bf:Instance)');
    expect(labels).toContain('版本 (wd:Q20631656)');
    expect(labels).toContain('书籍');
    const limits = host.querySelector('details')!;
    expect(limits.open).toBe(false);
    expect(limits.querySelector('summary')?.textContent).toBe(m.search_reader_condition_limits_title({}, options));
    expect(JSON.stringify(metadata)).toBe(before);
  } finally {
    await close();
  }

  const state = searchLoaderDeps({ q: 'Mira', language: ['ja'], condition: JSON.stringify(tree), cursor: 'old' });
  const edited = conditionSearchState(state, tree);
  expect(edited).toEqual({ ...state, cursor: undefined });
  expect(discoveryRequest(edited, ['en']).filter).toEqual({ and: [tree] });
});

test('choice labels use generic native IDs only for collisions and retain unique labels and missing-label fallbacks', () => {
  const choices = [
    { value: 'ex:first', label: 'Shared' },
    { value: 'ex:second', label: 'Shared' },
    { value: 'ex:unique', label: 'Unique' },
    { value: 'ex:missing', label: '' },
    { value: 'ex:collision', label: 'ex:missing' },
  ];
  expect(conditionChoiceLabels(choices)).toEqual([
    { value: 'ex:first', label: 'Shared (ex:first)' },
    { value: 'ex:second', label: 'Shared (ex:second)' },
    { value: 'ex:unique', label: 'Unique' },
    { value: 'ex:missing', label: 'ex:missing' },
    { value: 'ex:collision', label: 'ex:missing (ex:collision)' },
  ]);
  const metadata = conditionMetadata(recording.release);
  const english = Object.entries(metadata.types).map(([value, definition]) => ({
    value,
    label: localizedLabel(definition.labels ?? {}, 'en').text,
  }));
  const labeled = conditionChoiceLabels(english);
  expect(labeled.find(({ value }) => value === 'bf:Instance')?.label).toBe('edition');
  expect(labeled.find(({ value }) => value === 'wd:Q20631656')?.label).toBe('game release');
});

test('choosing inverse on a released relation keeps its operand and same-statement qualifier', async () => {
  const metadata = conditionMetadata(recording.release);
  const [property, definition] = Object.entries(metadata.properties).find(
    ([, entry]) =>
      entry.datatype === 'wikibase-item' &&
      entry.relation &&
      entry.qualifiers?.some((property) => metadata.properties[property]?.datatype === 'wikibase-item'),
  )!;
  const qualifier = definition.qualifiers!.find((id) => metadata.properties[id]?.datatype === 'wikibase-item')!;
  const operand = '018f0000-0000-7000-8000-00a000000020';
  const qualifierValue = '018f0000-0000-7000-8000-00a000000021';
  const initial: FilterDocument = {
    statement: { property, in: [operand], qualifiers: [{ property: qualifier, in: [qualifierValue] }] },
  };
  const values = { [property]: [{ value: operand, labels: { en: 'Selected work' } }] };
  let current = initial;
  function Harness() {
    const [value, setValue] = useState<FilterDocument>(initial);
    current = value;
    return createElement(ConditionEditor, { value, metadata, locale: 'en', values, onChange: setValue });
  }
  const { host, root, close } = await mountDiscovery('/en/search');
  try {
    await act(() => root.render(createElement(Harness)));
    const direction = selectTrigger(
      host.querySelector(`[data-condition-field-pointer="${CONDITION_POINTER}/statement/inverse"]`)!,
    );
    expect(selectValue(direction)).toBe('direct');
    const label = localizedLabel(definition.labels ?? {}, 'en').text || property;
    const operands = { property: label, values: 'Selected work' };
    expect(direction.textContent).toContain(m.condition_relation_direct(operands));
    await chooseSelect(direction, m.condition_relation_inverse(operands));
    expect(selectValue(direction)).toBe('inverse');
    expect(current).toEqual({
      statement: {
        property,
        inverse: true,
        in: [operand],
        qualifiers: [{ property: qualifier, in: [qualifierValue] }],
      },
    });
  } finally {
    await close();
  }
});
