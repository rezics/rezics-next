import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { mainCoverage } from '../../scripts/main-coverage.ts';
import { mainAction, mainOperation } from '../../src/command/main-operations.ts';

test('only the selected reading operations map to Main, including commands named differently on HTTP', async () => {
  const contract = new URL('../../../../contracts/openapi.json', import.meta.url);
  const report = mainCoverage(JSON.parse(await readFile(contract, 'utf8')), true);
  const routes = report.operations.filter(({ protocol }) => protocol !== 'outside');
  expect(routes).toHaveLength(18);
  expect(routes.filter(({ command }) => command)).toHaveLength(9);
  for (const route of routes) {
    if (route.command) expect(mainAction(route.command)).toBe(route.action as string);
    else expect(route.method).toBe('GET');
  }
  expect(routes.find((row) => row.operationId === 'progress_session_journal.update')?.command).toBe(
    'progress_session.journal',
  );
  expect(report.operations.find((row) => row.operationId === 'progress_session.episodes')?.protocol).toBe('outside');
  expect(report.paths.find(({ journey }) => journey === 'reader')?.outside).toContain('library_entry.put');
  const read = {
    operationId: 'hosted_reading.get',
    'x-action': 'progress_session:list',
    'x-exposure': 'gate:reading_progress',
  };
  expect(mainOperation('POST', read)).toBeUndefined();
  expect(mainOperation('GET', { ...read, 'x-action': 'progress_session:update' })).toBeUndefined();
  expect(mainOperation('GET', { ...read, 'x-exposure': 'public' })).toBeUndefined();
});
