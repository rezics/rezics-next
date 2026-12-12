import { expect, test } from 'bun:test';
import { withoutIO } from './growth.ts';
import { checkBatchWrite } from '@rezics/definitions/bulk';
import { ConversionError } from '../src/index.ts';
import { converter_revision, convertVndb, vndbLimits } from '../src/vndb.ts';

const context = { subjectId: '00000000-0000-4000-8000-000000000001' };
// One seed grows actual permitted title fields; unknown catalogue/history state is inaccessible.
function seed(fields: number, title = 'Harbor') {
  const record = {
    vn: { id: 'v123', olang: 'en' },
    entry_meta: { id: 'v123', revision: 7 },
    vn_titles: Array.from({ length: fields }, (_, i) => ({
      id: 'v123',
      lang: `en-x-t${i}`,
      official: true,
      title: `${title} ${i}`,
      latin: null,
    })),
  };
  return {
    input: { external_id: 'v123', record_revision: '7', record },
    record,
  };
}

// Whole-return byte slopes and unrelated conversions are proved in logical-growth.test.ts.
test('native title caps preserve valid proposals and assets', () => {
  for (const fields of [1, 8, 64]) {
    const generated = seed(fields);
    const output = convertVndb(generated.input, context);
    expect(checkBatchWrite({ commands: output.proposals })).toEqual([]);
    expect(output.proposals).toHaveLength(fields + 2);
    expect(output.assets).toEqual([]);
    expect(Buffer.byteLength(JSON.stringify(generated.record))).toBeLessThan(vndbLimits.recordBytes);
  }
  expect(vndbLimits.maxTitles).toBe(64);
  expect(() => convertVndb(seed(vndbLimits.maxTitles + 1).input, context)).toThrow(ConversionError);
  expect(() => convertVndb(seed(1, 'x'.repeat(vndbLimits.stringBytes + 1)).input, context)).toThrow(ConversionError);
  expect(() => convertVndb(seed(64, 'x'.repeat(2048)).input, context)).toThrow(ConversionError);
});

test('fixed conversion performs zero SQL network or file I/O across unrelated populations', () => {
  withoutIO(() => {
    const fixed = seed(8);
    const baseline = convertVndb(fixed.input, context);
    for (const n of [1, 8, 64]) {
      const polluted = {
        ...fixed.input,
        record: {
          ...fixed.record,
          catalogue: Array.from({ length: n }, () => ({ private: 'PRIVATE_SENTINEL' })),
          history: Array.from({ length: n * n }, () => 'PRIVATE_SENTINEL'),
        },
      };
      expect(convertVndb(polluted, context)).toEqual(baseline);
    }
  });
});

test('source scalars determine digest while native bindings and trusted registration do not', () => {
  const generated = seed(8);
  const first = convertVndb(generated.input, context);
  expect(convertVndb(generated.input, context)).toEqual(first);
  expect(convertVndb(seed(8, 'Changed').input, context).digest).not.toBe(first.digest);
  const bootstrap = convertVndb(generated.input);
  expect(bootstrap.digest).toBe(first.digest);
  expect(bootstrap.proposals).toHaveLength(1);
  const registered = convertVndb(generated.input, context, { converterRevision: 'registered-next' });
  expect(registered.digest).toBe(first.digest);
  expect(registered.converter_revision).toBe('registered-next');
  expect(first.converter_revision).toBe(converter_revision);
  expect(registered.proposals.map((command) => command.key)).not.toEqual(first.proposals.map((command) => command.key));
  const rebound = convertVndb(
    { external_id: first.external_id, record_revision: first.record_revision, record: first.normalizedRecord },
    context,
  );
  expect(rebound).toEqual(first);
});

test('invalid grouped rows fail safely and ignored private accessors are never read', () => {
  const generated = seed(1);
  const record = generated.record;
  Object.defineProperty(record, 'reviews', {
    get() {
      throw new Error('PRIVATE_SENTINEL');
    },
  });
  expect(() => convertVndb({ ...generated.input, record }, context)).not.toThrow();
  for (const changed of [
    { ...record, entry_meta: undefined },
    { ...record, vn_titles: [{ ...record.vn_titles[0], id: 'v999' }] },
    { ...record, vn_titles: [{ ...record.vn_titles[0], official: 'yes' }] },
    { ...record, vn_titles: [{ ...record.vn_titles[0], title: '\ud800PRIVATE_SENTINEL' }] },
  ]) {
    try {
      convertVndb({ ...generated.input, record: changed }, context);
      throw new Error('Expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(ConversionError);
      expect(String(error)).not.toContain('PRIVATE_SENTINEL');
    }
  }
});
