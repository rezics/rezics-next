import { expect, test } from 'bun:test';
import { editorRoot } from './helpers/editor-dom.ts';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseDocument, serializeDocument, withDocumentIds, type DocumentSnapshot } from '@rezics/document';
import { DocumentBody } from '../src/components/document-body.tsx';
import { DocumentSpoiler } from '../src/components/document-spoiler.tsx';

test('independently serialized document snapshots keep SSR semantics and standalone spoilers stay compatible', () => {
  const document: DocumentSnapshot = {
    version: 'rezics-document-v1',
    profile: 'text',
    doc: withDocumentIds({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Server rendered secret', marks: [{ type: 'spoiler' }] }],
        },
      ],
    }),
  };
  const serialized = serializeDocument(document);
  const parsed = parseDocument(JSON.parse(serialized));
  const first = renderToStaticMarkup(
    createElement(DocumentBody, { document, labels: { revealSpoiler: 'Show secret' } }),
  );
  const second = renderToStaticMarkup(
    createElement(DocumentBody, { document: parsed, labels: { revealSpoiler: 'Show secret' } }),
  );

  expect(second).toBe(first);
  expect(first).toContain('aria-label="Show secret"');
  expect(first).toContain('aria-hidden="true"');
  expect(first).toContain('Server rendered secret');

  const standalone = renderToStaticMarkup(createElement(DocumentSpoiler, { children: 'Standalone secret' }));
  expect(standalone).toContain('<button');
  expect(standalone).toContain('aria-label="Reveal spoiler"');
  expect(standalone).toContain('Standalone secret');
  expect(standalone).toContain('aria-hidden="true"');
});

test('renderer-supported extension snapshots need no producer fallback to render', () => {
  const document: DocumentSnapshot = {
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: { type: 'doc', content: [{ type: 'extensionBlock', attrs: { definition: 'future', fallback: null } }] },
  };
  expect(() => serializeDocument(document)).toThrow();
  expect(renderToStaticMarkup(createElement(DocumentBody, { document }))).toContain(
    'data-document-component="future">Embedded component</div>',
  );
});

test('footnote disclosures belong to their reader and retire on document or visit replacement', () =>
  editorRoot(async (host, root) => {
    const documentWithNote = (body: string): DocumentSnapshot =>
      parseDocument({
        version: 'rezics-document-v1',
        profile: 'text',
        doc: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              attrs: { id: 'reading' },
              content: [
                { type: 'text', text: 'Read ' },
                { type: 'footnoteReference', attrs: { label: 'source' } },
              ],
            },
            {
              type: 'footnoteDefinition',
              attrs: { id: 'definition', label: 'source' },
              content: [{ type: 'paragraph', attrs: { id: 'note' }, content: [{ type: 'text', text: body }] }],
            },
          ],
        },
      });
    const first = documentWithNote('First supplied source');
    const disclosures = () => {
      const controls = [...host.querySelectorAll('details')];
      expect(controls).toHaveLength(2);
      return controls;
    };
    const view = (document: DocumentSnapshot, visitKey: string) =>
      createElement(
        'div',
        null,
        createElement(DocumentBody, { document, visitKey }),
        createElement(DocumentBody, { document, visitKey }),
      );
    const open = async (details: HTMLDetailsElement) =>
      act(async () => {
        details.open = true;
        details.dispatchEvent(new window.Event('toggle'));
      });

    await act(async () => root.render(view(first, 'visit-a')));
    let details = disclosures();
    const summaries = [...host.querySelectorAll('summary')];
    const references = [...host.querySelectorAll('a[aria-label^="Go to footnote"]')];
    expect(summaries[0]!.id).not.toBe(summaries[1]!.id);
    expect(references[0]!.getAttribute('href')).toBe(`#${summaries[0]!.id}`);
    expect(references[1]!.getAttribute('href')).toBe(`#${summaries[1]!.id}`);
    await open(details[0]!);
    details = disclosures();
    expect(details[0]!.open).toBe(true);
    expect(details[1]!.open).toBe(false);
    expect(host.textContent).toContain('First supplied source');

    const equalFirst = parseDocument(JSON.parse(serializeDocument(first)));
    await act(async () => root.render(view(equalFirst, 'visit-a')));
    details = disclosures();
    expect(details[0]!.open).toBe(true);
    expect(details[1]!.open).toBe(false);

    const changed = documentWithNote('Changed supplied source');
    await act(async () => root.render(view(changed, 'visit-a')));
    details = disclosures();
    expect(details.every((item) => !item.open)).toBe(true);
    expect(host.textContent).not.toContain('Changed supplied source');

    await open(details[0]!);
    const equalBytes = parseDocument(JSON.parse(serializeDocument(changed)));
    await act(async () => root.render(view(equalBytes, 'visit-b')));
    details = disclosures();
    expect(details.every((item) => !item.open)).toBe(true);
    expect(host.textContent).not.toContain('Changed supplied source');
    expect(host.textContent).not.toContain('First supplied source');

    await open(details[1]!);
    await act(async () => root.render(view(first, 'visit-a')));
    details = disclosures();
    expect(details.every((item) => !item.open)).toBe(true);
    expect(host.textContent).not.toContain('First supplied source');
  }));
