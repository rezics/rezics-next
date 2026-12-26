import { expect, test } from 'bun:test';
import { homeFeedViewer } from '../src/features/pages/home-feed-read';
import { operationGroups, operationIsAdmitted } from '../src/kernel/exposure';

test('Home requires a known session and never grants unrelated Library operations', () => {
  expect(operationIsAdmitted('library_continue.list', ['personal_library', 'reading_progress'])).toBe(false);
  expect(operationIsAdmitted('library_continue.list', ['library_continue.list'])).toBe(true);
  expect(operationGroups['progress_session.list']).toBe('reading_progress');
  for (const operation of ['library_label.list', 'library_entry.restore'] as const)
    expect(operationIsAdmitted(operation, ['personal_library', 'reading_progress'])).toBe(false);

  for (const state of ['unknown', 'signed-out', 'unavailable', 'signed-in']) {
    for (const subject of [undefined, null, 'viewer']) {
      for (const csrfToken of [null, 'csrf']) {
        expect(homeFeedViewer({ state, subject, csrfToken }) !== null).toBe(
          state === 'signed-in' && Boolean(subject) && Boolean(csrfToken),
        );
      }
    }
  }
});
