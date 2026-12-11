import { expect, test } from 'bun:test';
import { needsSessionRead } from '../src/shell/session-reread';

test('only an explicitly prepared visit for the signed-in reader can avoid a repeated session read', () => {
  const prepared = { sessionReader: 'alice' };
  expect(needsSessionRead('unless-prepared', prepared, 'alice')).toBe(false);
  expect(needsSessionRead('unless-prepared', prepared, 'bob')).toBe(true);
  expect(needsSessionRead('unless-prepared', prepared, null)).toBe(true);
  expect(needsSessionRead('unless-prepared', {}, 'alice')).toBe(true);
  expect(needsSessionRead('unless-prepared', undefined, 'alice')).toBe(true);
  expect(needsSessionRead('unless-prepared', Object.create(prepared), 'alice')).toBe(true);
  expect(needsSessionRead('unless-prepared', { sessionReader: '' }, '')).toBe(true);
  expect(needsSessionRead(true, prepared, 'alice')).toBe(true);
  expect(needsSessionRead(false, prepared, 'alice')).toBe(false);
  expect(needsSessionRead(undefined, undefined, 'alice')).toBe(false);
});
