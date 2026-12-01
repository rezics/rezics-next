import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const routes = readFileSync(new URL('../../src/library/personal-routes.ts', import.meta.url), 'utf8');

test('mounted loan list rechecks owner admission after both optional enrichments', () => {
  const start = routes.indexOf(".get(\n      '/v1/copy-loans',");
  const end = routes.indexOf(".post(\n      '/v1/copy-loans',", start);
  const list = routes.slice(start, end);
  const projector = routes.slice(routes.indexOf('const presentLoanItems ='), start);
  const people = projector.indexOf('await loanPeopleDisplay');
  const copies = projector.indexOf('await attachCopyListContext');
  const presentation = list.indexOf('await presentLoanItems');
  const response = list.indexOf('const response = {');
  const admission = list.indexOf('await assertCurrentOwner();');
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  expect(people).toBeGreaterThanOrEqual(0);
  expect(copies).toBeGreaterThan(people);
  expect(presentation).toBeGreaterThan(response);
  expect(admission).toBeGreaterThan(presentation);
  expect(admission).toBeLessThan(list.indexOf('return response;'));
  expect(list).toContain('loans().assertCurrentOwner(actor, job.deadline)');
});
