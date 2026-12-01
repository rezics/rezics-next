import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourceRecordList } from '../src/features/catalogue/source-record-list';

test('source records display licence and attribution independently and link only web destinations', () => {
  const html = renderToStaticMarkup(
    <SourceRecordList
      sources={[
        { name: 'Release notes', url: 'https://example.test/release', attribution: 'Archive contributors' },
        {
          name: 'File catalogue',
          url: 'urn:catalogue:file',
          licence: { id: 'CC0-1.0', url: 'https://example.test/cc0' },
        },
      ]}
      empty="No sources"
      rel="nofollow"
    />,
  );
  expect(html).toContain('href="https://example.test/release" rel="nofollow"');
  expect(html).toContain('Archive contributors');
  expect(html).toContain('<span>File catalogue</span>');
  expect(html).toContain('href="https://example.test/cc0" rel="nofollow"');
  expect(html).toContain('CC0-1.0');
  expect(html).not.toContain('href="urn:catalogue:file"');
  expect(html).not.toContain('No sources');
  expect(renderToStaticMarkup(<SourceRecordList sources={[]} empty="No sources" />)).toContain('No sources');
});
