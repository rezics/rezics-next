import { chooseSelect, selectTrigger } from './support/select';
import { mountDiscovery } from './support/discovery-dom';
import { expect, test } from 'bun:test';
import { act, createElement } from 'react';
import type { FilterDocument } from '@rezics/filter';
import recording from '../src/kernel/recorded/definitions-release.json';
import { ConditionEditor } from '../src/search/condition-editor';
import { CONDITION_POINTER, conditionMetadata } from '../src/search/condition-editor-model';
import { m } from '../src/paraglide/messages.js';

test('range drafts follow surviving occurrences, retire on removal, and reset on replacement', async () => {
  const { host, root, window, close } = await mountDiscovery('/en/search');
  try {
    const form = document.createElement('form');
    host.before(form);
    form.append(host);
    const metadata = conditionMetadata(recording.release);
    metadata.properties['compatible'] = { ...metadata.properties['schema:wordCount']! };
    metadata.types = { test: { bases: [], facets: ['schema:wordCount', 'compatible', 'schema:datePublished'] } };
    const range = (): FilterDocument => ({
      statement: { property: 'schema:wordCount', range: { gte: 12, lte: 20, unit: '1' } },
    });
    const shared = range();
    const initial: FilterDocument = { and: [shared, shared, shared] };
    let committed: FilterDocument | undefined = initial;
    const replace = (value: FilterDocument | undefined) => {
      committed = value;
      root.render(
        createElement(ConditionEditor, {
          value: committed,
          metadata,
          locale: 'en',
          onChange: replace,
        }),
      );
    };
    await act(async () => replace(initial));
    const node = (path: string) => host.querySelector(`[data-condition-pointer="${CONDITION_POINTER}${path}"]`)!;
    const input = (path: string, bound = 'gte') =>
      host.querySelector<HTMLInputElement>(
        `[data-condition-field-pointer="${CONDITION_POINTER}${path}/statement/range/${bound}"] input`,
      )!;
    const change = async (element: HTMLInputElement, value: string) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(element, value);
        element.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    const operator = (path: string, label: string) => chooseSelect(selectTrigger(node(path)), label);
    const property = (path: string, label: string) =>
      chooseSelect(
        selectTrigger(node(path).querySelector('[data-condition-field-pointer$="/statement/property"]')!),
        label,
      );
    const remove = async (path: string) =>
      act(async () => {
        Array.from(node(path).querySelectorAll('button'))
          .find((button) => button.textContent === m.condition_remove())!
          .click();
      });
    const assertDraft = (path: string, raw: string, invalid = true, bound = 'gte') => {
      expect(input(path, bound).value).toBe(raw);
      expect(input(path, bound).validity.customError).toBe(invalid);
    };
    await change(input('/and/1'), '1e+');
    await change(input('/and/2'), '-');
    expect(committed).toBe(initial);
    expect(form.checkValidity()).toBe(false);
    await remove('/and/0');
    assertDraft('/and/0', '1e+');
    assertDraft('/and/1', '-');
    await remove('/and/0');
    assertDraft('/and/0', '-');
    await operator('/and/0', m.condition_not());
    assertDraft('/and/0/not', '-');
    await operator('/and/0', m.condition_and()); // Wrap NOT, preserving its operand.
    assertDraft('/and/0/and/0/not', '-');
    await operator('/and/0', m.condition_or());
    assertDraft('/and/0/or/0/not', '-');
    await operator('/and/0/or/0', m.condition_unwrap());
    assertDraft('/and/0/or/0', '-');
    await property('/and/0/or/0', 'word count (compatible)');
    assertDraft('/and/0/or/0', '-');
    // A sibling field edit must not remount the unfinished lower bound.
    await change(input('/and/0/or/0', 'lte'), '25');
    assertDraft('/and/0/or/0', '-');
    expect(JSON.stringify(committed)).toContain('"lte":25');
    await change(input('/and/0/or/0'), '15');
    expect(form.checkValidity()).toBe(true);
    await change(input('/and/0/or/0'), '1e309');
    await property('/and/0/or/0', 'publication date');
    await act(async () =>
      Array.from(host.querySelectorAll('button'))
        .find((button) => button.textContent === m.condition_property_change_confirm())!
        .click(),
    );
    assertDraft('/and/0/or/0', '', false);
    await act(async () => replace(initial)); // Reuse the original document, not just a fresh clone.
    assertDraft('/and/0', '12', false);
    expect(form.checkValidity()).toBe(true);
    await change(input('/and/0'), '-');
    await remove('/and/0');
    assertDraft('/and/0', '12', false);
    expect(form.checkValidity()).toBe(true);
    await act(async () =>
      Array.from(node('').querySelectorAll('button'))
        .find((button) => button.textContent === m.condition_add_statement())!
        .click(),
    );
    await property('/and/2', 'word count (schema:wordCount)');
    assertDraft('/and/2', '', false);
  } finally {
    await close();
  }
});
