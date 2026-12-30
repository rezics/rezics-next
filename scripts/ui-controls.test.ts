import { expect, test } from 'bun:test';
import { controlFindings, newFindings } from './ui-controls.ts';

const file = 'packages/ui/src/components/example.tsx';

test('browser disclosures need a shared trigger in both products and examples', () => {
  const source = `const example = '<summary>'; // <details>
    const raw = <details><summary>Chapters</summary></details>;
    const unnamed = <details>{/* no control */}<p>Notes</p></details>;
    const composed = <details><NativeDisclosureSummary>Notes</NativeDisclosureSummary></details>;`;
  expect(controlFindings('apps/web/src/notes.stories.tsx', source)).toEqual([
    { control: 'disclosure', token: '<summary>', line: 2 },
    { control: 'disclosure', token: '<details>', line: 3 },
  ]);
  expect(controlFindings('packages/ui/src/patterns/native-disclosure.tsx', source)).toEqual([]);
});

test('a raw select needs a browser form owner, even without imports or in a story', () => {
  const source = `const example = '<select>'; // <select>
    export function GetChoiceField() { return <select name="sort" /> }
    const editor = <select />;`;
  expect(controlFindings('apps/web/src/search/get-choice-field.tsx', source).map((item) => item.line)).toEqual([3]);
  expect(controlFindings('packages/ui/src/components/editor.stories.tsx', source).map((item) => item.line)).toEqual([
    2, 3,
  ]);
  const alias = `import { NativeSelect as Field } from '../shadcn/native-select'; const example = <Field />;`;
  expect(controlFindings(file, alias).map((item) => item.token)).toEqual(['NativeSelect']);
});

const imports = `import { Button as Action, buttonVariants as link } from '../shadcn/button.tsx';
import { Input } from '@rezics/ui/shadcn/input';
import { SelectTrigger } from '@rezics/ui/shadcn/select';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';`;

test('review targets imported controls and composed link classes, including conditional styles', () => {
  const findings = controlFindings(
    file,
    `${imports}
    const compact = 'md:h-7!';
    const view = <>
      <Action className={cn('w-full', dense && compact)} />
      <a className={cn(link({ size: 'sm', className: 'rounded-md' }), 'min-h-7')} />
      <Input style={{ height: 30 }} />
      <SelectTrigger className="h-[31px]" />
      <Toggle className={on ? 'aria-pressed:font-bold' : ''} />
      <ToggleGroup className="rounded-none">
        <ToggleGroupItem className="data-[state=on]:bg-primary" />
      </ToggleGroup>
    </>;`,
  );
  expect(findings.map(({ control, token }) => [control, token])).toEqual([
    ['Button', 'md:h-7!'],
    ['buttonVariants', 'rounded-md'],
    ['buttonVariants', 'min-h-7'],
    ['Input', 'height: 30'],
    ['SelectTrigger', 'h-[31px]'],
    ['Toggle', 'aria-pressed:font-bold'],
    ['ToggleGroup', 'rounded-none'],
    ['ToggleGroupItem', 'data-[state=on]:bg-primary'],
  ]);
});

test('layout, wrapping, interaction, touch targets and unrelated elements stay local', () => {
  const source = `${imports}
    const view = <>
      <Button className="rounded-sm h-7" />
      <Action size="sm" variant="ghost" aria-pressed={on}
        className="ui-control-sm w-full hover:bg-muted focus-visible:ring-2 [&_svg]:size-4 before:rounded-lg">
        <span className="rounded-full h-4">h-6</span>
      </Action>
      <a className={link({ className: 'h-auto min-h-9 whitespace-normal wrap-anywhere' })} />
      <Input className="ui-touch-target min-h-11 md:h-auto" />
      <Toggle className="size-[44px] active:scale-95" />
    </>;`;
  expect(controlFindings(file, source)).toEqual([]);
});

test('moving a finding keeps its allowance but copying it adds one diagnostic', () => {
  const action = '<Action className="h-7" />';
  const before = controlFindings(file, `${imports}\n${action}`);
  const after = controlFindings(file, `${imports}\n<>\n${action}\n${action}\n</>`);
  expect(newFindings(before, after)).toEqual([{ control: 'Button', token: 'h-7', line: 8 }]);
});
