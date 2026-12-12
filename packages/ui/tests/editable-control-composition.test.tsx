import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { EntityPicker, type EntityPickerSubject } from '../src/components/entity-picker.tsx';
import { LocaleProvider } from '../src/components/locale.tsx';
import { NativeCheckbox } from '../src/components/native-checkbox.tsx';
import { Button } from '../src/shadcn/button.tsx';
import { Input } from '../src/shadcn/input.tsx';
import { Textarea } from '../src/shadcn/textarea.tsx';

function controls(html: string) {
  const matches = new Map<string, Record<string, string>[]>();
  const parser = new HTMLRewriter();
  for (const selector of [
    'input[type=checkbox]',
    'input#name',
    'label[for=name]',
    'label[for=description]',
    'input[role=combobox]',
    'button[aria-label^="Remove "]',
    'button[type=submit]',
    'ul[aria-label=Selected]',
  ]) {
    const elements: Record<string, string>[] = [];
    matches.set(selector, elements);
    parser.on(selector, {
      element(element) {
        elements.push(Object.fromEntries(element.attributes));
      },
    });
  }
  parser.transform(html);
  return (selector: string) => {
    const found = matches.get(selector);
    expect(found, selector).toHaveLength(1);
    return found![0]!;
  };
}

test('a checkbox outside its form keeps its label, submission fields and state before hydration', () => {
  const field = controls(
    renderToStaticMarkup(
      <NativeCheckbox aria-label="Fiction" name="f.genre" value="fiction" form="facet-form" defaultChecked disabled />,
    ),
  );
  expect(field('input[type=checkbox]')).toMatchObject({
    'aria-label': 'Fiction',
    name: 'f.genre',
    value: 'fiction',
    form: 'facet-form',
    checked: '',
    disabled: '',
  });
});

test('empty fields and a selected subject outside the current results retain their form semantics', () => {
  const subject: EntityPickerSubject = {
    id: 'urn:rezics:0192f3a1-7c1e-7b52-9d34-aa01',
    title: 'An extraordinarily long translated title for the selected edition of a collected work',
    types: ['creative-work'],
    typeLabel: 'Collected edition',
    year: 2024,
    cover: null,
  };
  for (const multiple of [false, true]) {
    for (const disabled of [false, true]) {
      const html = renderToStaticMarkup(
        <LocaleProvider locale="en">
          <form>
            <label htmlFor="name">Collection name</label>
            <Input id="name" />
            <label htmlFor="description">Description</label>
            <Textarea id="description" />
            <EntityPicker
              label="Subject"
              search={async () => []}
              src={() => ''}
              defaultValue={[subject]}
              multiple={multiple}
              disabled={disabled}
            />
            <Button type="submit">Save</Button>
          </form>
        </LocaleProvider>,
      );
      expect(html).toMatch(/<textarea[^>]*id="description"[^>]*><\/textarea>/);
      const field = controls(html);
      expect(field('input#name').value ?? '').toBe('');
      field('label[for=name]');
      field('label[for=description]');
      const input = field('input[role=combobox]');
      expect(input['aria-label']).toBe('Subject');
      expect('disabled' in input).toBe(disabled);
      expect(input.value).toBe(multiple ? '' : subject.title);
      if (multiple) {
        field('ul[aria-label=Selected]');
        expect(html).toContain(subject.title);
        expect(html).toContain(subject.typeLabel);
        const remove = field('button[aria-label^="Remove "]');
        expect(remove['aria-label']).toBe(`Remove ${subject.title}`);
        expect('disabled' in remove).toBe(disabled);
      }
      expect(html).not.toContain(subject.id);
      field('button[type=submit]');
    }
  }
});
