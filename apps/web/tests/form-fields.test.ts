import { expect, test } from 'bun:test';
import { operationIsAdmitted } from '../src/kernel/exposure';
test('progress form admission fails closed for missing and unknown groups', () => {
  expect(operationIsAdmitted('progress_session.create', undefined)).toBe(false);
  expect(operationIsAdmitted('progress_session.create', [])).toBe(false);
  expect(operationIsAdmitted('progress_session.create', ['unrelated'])).toBe(false);
  expect(operationIsAdmitted('progress_session.create', ['reading_progress'])).toBe(true);
});
