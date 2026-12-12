import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NativeCheckbox } from '../src/components/native-checkbox.tsx';

test('a checkbox outside its form keeps its label, submission fields and state before hydration', () => {
  const html = renderToStaticMarkup(
    createElement(NativeCheckbox, {
      'aria-label': 'Fiction',
      name: 'f.genre',
      value: 'fiction',
      form: 'facet-form',
      defaultChecked: true,
      disabled: true,
    }),
  );
  const input = html.match(/<input\b[^>]*>/)?.[0];
  expect(input).toContain('type="checkbox"');
  expect(input).toContain('aria-label="Fiction"');
  expect(input).toContain('form="facet-form"');
  expect(input).toContain('name="f.genre"');
  expect(input).toContain('value="fiction"');
  expect(input).toContain('checked=""');
  expect(input).toContain('disabled=""');
});
