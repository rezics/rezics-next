import { expect, test } from 'bun:test';
import { confirmWriterHomeAdvance } from '../../src/search/fenced-writer-proof.ts';

test('only a confirmed active same-epoch advance permits rewinding the held Subject page', async () => {
  const before = { epoch: 8, position: 120n };
  const observed = { epoch: 8, position: 121n };
  const current = { epoch: 8, position: 122n, writeState: 'active' } as const;
  let reads = 0;
  const read = async () => {
    reads++;
    return current;
  };

  expect(await confirmWriterHomeAdvance(before, { ...observed, epoch: 9 }, read)).toBe(false);
  expect(await confirmWriterHomeAdvance(before, before, read)).toBe(false);
  expect(reads).toBe(0);
  expect(await confirmWriterHomeAdvance(before, observed, read)).toBe(true);
  expect(reads).toBe(1);
  expect(await confirmWriterHomeAdvance(before, observed, async () => null)).toBe(false);
  expect(await confirmWriterHomeAdvance(before, observed, async () => ({ ...current, epoch: 9 }))).toBe(false);
  expect(await confirmWriterHomeAdvance(before, observed, async () => ({ ...current, position: 120n }))).toBe(false);
  expect(await confirmWriterHomeAdvance(before, observed, async () => ({ ...current, writeState: 'moved' }))).toBe(
    false,
  );
});
