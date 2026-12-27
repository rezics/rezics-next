import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import { CommunityNativePresentation } from '../src/features/pages/subject-community-card-view';
import type { CommunityNativeCard } from '../src/features/pages/subject-community-card';

const card = (comments: CommunityNativeCard['comments']): CommunityNativeCard => ({
  author: null,
  presentation: { state: 'current', language: 'en', spoiler: false },
  comments,
  media: [],
});

function render(comments: CommunityNativeCard['comments']) {
  return renderToStaticMarkup(
    <CommunityNativePresentation
      card={card(comments)}
      summary="A current discussion preview."
      locale="en"
      now="2026-11-04T00:05:00.000Z"
      href="/en/threads/one"
      retryHref="/en/subjects/book/discussion"
    />,
  );
}

test('Subject card previews preserve activity time and retry without repeating the action bar count', () => {
  const zero = render({
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
    source: { epoch: 1, position: '1' },
  });
  expect(zero).not.toContain('Replies: 0');
  expect(zero).not.toContain('<time');

  const lowerBound = render({
    state: 'current',
    cohort: 'public',
    count: { kind: 'lower-bound', value: 10_000 },
    lastActivityAt: '2026-11-04T00:00:00.000Z',
    source: { epoch: 1, position: '2' },
  });
  expect(lowerBound).not.toContain('10,000');
  expect(lowerBound).toMatch(/<time\b[^>]*datetime="2026-11-04T00:00:00\.000Z"/iu);

  const withheld = render({ state: 'withheld' });
  expect(withheld).toContain('role="status"');
  expect(withheld).toContain(m.board_thread_activity_unavailable());
  expect(withheld).toContain('href="/en/subjects/book/discussion"');
  expect(withheld).not.toContain('10,000');
});
