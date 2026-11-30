import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { StageReviewPreview } from '../src/threads/thread-review-context/stage-preview';

const edition = { id: 'edition', label: 'Exact Edition', publicationRevisionId: 'revision' };
const preview = {
  editionId: edition.id,
  publicationRevisionId: edition.publicationRevisionId,
  chapterTitle: '最初の章',
  bodyLanguage: 'ja',
  fromOffset: 10,
  throughOffset: 20,
  opinion: 'A quiet opening <worth reading>.',
};

test('the stage panel displays only the supplied exact Edition opinion', () => {
  const html = renderToStaticMarkup(<StageReviewPreview edition={edition} preview={preview} />);
  expect(html).toContain('Exact Edition');
  expect(html).toContain('<bdi lang="ja">最初の章</bdi>');
  expect(html).toContain('10–20');
  expect(html).toContain('A quiet opening &lt;worth reading&gt;.');
  for (const other of [
    null,
    { ...preview, publicationRevisionId: 'different' },
    { ...preview, editionId: 'different' },
  ]) {
    expect(renderToStaticMarkup(<StageReviewPreview edition={edition} preview={other} />)).toBe('');
  }
});
