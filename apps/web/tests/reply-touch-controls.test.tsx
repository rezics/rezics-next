import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReplyButton, ReplyContext, ReplyParentReader } from '../src/threads/reply-context';

function expectResponsiveHitArea(markup: string) {
  expect(markup).toContain('min-h-11');
  expect(markup).toContain('sm:min-h-8');
}

test('the per-post reply trigger keeps a responsive hit area when disabled', () => {
  for (const disabled of [false, true]) {
    const markup = renderToStaticMarkup(<ReplyButton disabled={disabled} onReply={() => {}} />);
    expectResponsiveHitArea(markup);
    expect(markup.includes('disabled=""')).toBe(disabled);
  }
});

test('the off-page parent preview has a responsive hit area and does not load until opened', () => {
  let reads = 0;
  const reader = new ReplyParentReader('thread', async () => {
    reads++;
    return { state: 'unavailable' };
  });
  const markup = renderToStaticMarkup(<ReplyContext parentId="parent" parents={new Map()} reader={reader} />);
  expectResponsiveHitArea(markup);
  expect(markup).toContain('aria-expanded="false"');
  expect(reads).toBe(0);
});
