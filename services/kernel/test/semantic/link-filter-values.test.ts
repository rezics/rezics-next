import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { linkChangeEvents, linkChanges } from '../../src/semantic/link-changes.ts';
import { dateOrderKey, positionKey } from '../../src/semantic/link-keys.ts';
import { newId } from '../../src/route/route.ts';

test('exact link keys keep decimal prefixes, years and their date suffixes in order', () => {
  const positions = [
    '-100',
    '-1.01',
    '-1',
    '-0.001',
    '0',
    '0.001',
    '1',
    '1.01',
    '100',
    '9007199254740992',
    '9007199254740993',
  ];
  const keys = [...positions, 'unknown'].map(positionKey);
  expect(keys.every((key, i) => i === 0 || keys[i - 1]! < key)).toBe(true);
  expect(positionKey({ amount: '+001.000' })).toBe(positionKey('1'));
  expect(positionKey('-0.00')).toBe(positionKey('0'));

  const dates = ['-2001-12-31', '-2000-01-01', '+2000-12-31', '+2001-01-01', '+2001-01-02'];
  const ordered = dates.map((time) => dateOrderKey({ time: time + 'T00:00:00Z' }));
  expect(ordered.every((key, i) => i === 0 || ordered[i - 1]! < key)).toBe(true);
});

test('one positioned credit per member of a 32-Context page fits one link event', () => {
  const subject = newId(160);
  const fact = {
    kind: 'statement',
    operation: 'assert',
    property: 'schema:author',
    statement_id: newId(160),
    body: {
      rank: 'normal',
      value: { type: 'value', content: newId(176) },
      qualifiers: [{ property: 'schema:position', value: { type: 'value', content: '1' } }],
    },
  };
  const metadata = { subject, type: 'schema:Book', release: bundledRelease };
  const changes = linkChanges([fact], [], { 'schema:author': 'wikibase-item' }, metadata);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ order_key: positionKey('1'), outbound_order_key: positionKey('1') });
  const pins = Array.from({ length: 32 }, () => ({ ...changes[0]!, context_id: newId(192), suppressed: false }));
  expect(linkChangeEvents(subject, 18000, 1, pins).map((event) => event.data.changes.length)).toEqual([32]);
});

const nil = '00000000-0000-0000-0000-000000000000';
test('filter projections deduplicate values across two qualifiers and retract obsolete rows', () => {
  const subject = newId(160);
  const target = newId(176);
  const role = newId(192);
  const arc = newId(208);
  const statement = newId(160);
  const fact = (values: [string, unknown][]) => ({
    kind: 'statement',
    operation: 'assert',
    property: 'schema:character',
    statement_id: statement,
    body: {
      rank: 'normal',
      value: { type: 'value', content: target },
      qualifiers: values.map(([property, content]) => ({ property, value: { type: 'value', content } })),
    },
  });
  const before = [
    fact([
      ['wdt:P3831', role],
      ['wdt:P518', arc],
      ['wdt:P518', arc],
      ['wdt:P518', role],
      ['wdt:P518', 'not-a-subject'],
      ['wdt:P1932', newId(224)],
    ]),
  ];
  const metadata = { subject, type: 'schema:TVSeries', release: bundledRelease };
  const dataTypes = { 'schema:character': 'wikibase-item' };
  const projected = linkChanges([], before, dataTypes, metadata);
  expect(projected.map((row) => row.filter_value).sort()).toEqual([nil, role, arc].sort());
  expect(projected.every((row) => row.present && row.project_outbound)).toBe(true);
  const after = [fact([['wdt:P3831', role]])];
  expect(linkChanges(before, after, dataTypes, metadata)).toEqual([
    { ...projected.find((row) => row.filter_value === arc)!, present: false },
  ]);
  expect(
    linkChanges(after, [], dataTypes, metadata)
      .map((row) => [row.filter_value, row.present])
      .sort(),
  ).toEqual(
    [
      [nil, false],
      [role, false],
    ].sort(),
  );
});
