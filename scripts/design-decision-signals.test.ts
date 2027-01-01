import { expect, test } from 'bun:test';
import { decisionInventory } from './design-decision-inventory';
import { decisionSignals } from './design-decision-signals';

test('trace a distant message in its own workspace without copying private wording', () => {
  const files = new Map([
    ['apps/one/messages/en.json', JSON.stringify({ pending: 'Check again for the private report.' })],
    ['apps/two/messages/en.json', JSON.stringify({ pending: 'Report ready.' })],
    ['apps/one/src/report.tsx', 'return m.pending\n  ();'],
    ['apps/two/src/report.tsx', 'return m.pending();'],
  ]);
  const { tsv } = decisionInventory(
    new Set(files.keys()),
    (file) => files.get(file)!,
    (file) => file.split('/').slice(0, 2).join('/'),
  );
  expect(tsv).toContain('apps/one/src/report.tsx\t1\tapps/one\tsource\tpoll\tpending\t');
  expect(tsv).not.toContain('apps/two');
  expect(tsv).not.toContain('private report');
});

test('a repeated control survives a wait but a second receiver or navigation starts a new interaction', () => {
  const lines = [
    'await left.getByRole("button", {name: label}).click();',
    'await right.getByRole("button", {name: label}).click();',
    'await settled();',
    'await right',
    '  .getByRole("button", {name: label})',
    '  .click();',
    'await page.reload();',
    'await right.getByRole("button", {name: label}).click();',
  ];
  expect(decisionSignals(lines.join('\n'), new Map())).toEqual([{ line: 6, kind: 'repeat-click' }]);
});

test('a split continuation label and an instruction outside a control keep their own source lines', () => {
  const source = [
    '<Button>Continue',
    ' checking</Button>',
    'When the upload finishes, refresh the results.',
    'const state = "retry";',
    '<Button>Continue reading</Button>',
  ];
  expect(decisionSignals(source.join('\n'), new Map())).toEqual([
    { line: 1, kind: 'resume' },
    { line: 3, kind: 'recovery' },
  ]);
});
