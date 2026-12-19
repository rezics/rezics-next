import { expect, test } from 'bun:test';
import { availableCategories, readerRequest } from './server.ts';

const subject = '0193ba00-0000-7000-8000-000000000001';

test('the example requests one specific book only when reading_status is declared in the scope', () => {
  expect(readerRequest('openid')).toEqual({ scope: 'openid' });
  expect(readerRequest('openid profile email')).toEqual({ scope: 'openid profile email' });
  for (const scope of [
    'openid reading_status',
    'openid profile reading_status',
    'openid email reading_status',
    'openid profile email reading_status',
  ]) {
    expect(readerRequest(scope, subject)).toEqual({ scope, subject_id: subject });
  }
  expect(() => readerRequest('openid', subject)).toThrow();
  expect(() => readerRequest('openid reading_status reading_status', subject)).toThrow();
  for (const id of [
    undefined,
    '',
    subject.toUpperCase(),
    subject.replace('-7000-', '-9000-'),
    subject.replace('-8000-', '-c000-'),
    subject + '&subject_id=' + subject,
  ]) {
    expect(() => readerRequest('openid reading_status', id)).toThrow();
  }
});

test('the reader accepts an omitted snapshot, exposes only categories and rejects a changed book or extra fields', () => {
  const status = { subject_id: subject, subject_type: 'bf:Instance', state: 'private-state' };
  expect(availableCategories({}, subject)).toEqual([]);
  expect(availableCategories({ reading_status: status }, subject)).toEqual(['reading_status']);
  expect(
    availableCategories({ name: 'Reader', reading_status: { ...status, subject_type: 'schema:Book' } }, subject),
  ).toEqual(['profile', 'reading_status']);
  expect(() => availableCategories({ reading_status: status })).toThrow();
  for (const reading_status of [
    null,
    { ...status, subject_id: '0193ba00-0000-7000-8000-000000000002' },
    { ...status, subject_type: 'schema:BookSeries' },
    { ...status, title: 'private' },
    { ...status, state: ' ' },
    { ...status, state: 'hidden\u202evalue' },
    { ...status, state: 'x'.repeat(129) },
  ]) {
    expect(() => availableCategories({ reading_status }, subject)).toThrow();
  }
});
