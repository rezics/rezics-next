import { expect, test } from 'bun:test';
import { inlineStatements } from './support/sql-placement.ts';

const source = new URL('../src/', import.meta.url).pathname;

test('kernel source sends no SQL text but transaction control; every statement is a typed .sql file', async () => {
  expect(await inlineStatements(source)).toEqual([]);
});
