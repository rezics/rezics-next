import { afterAll, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { DocumentBody, type DocumentImageOccurrence } from '@rezics/editor/reader';

const reader = new Window();
afterAll(() => reader.happyDOM.close());

// Parse only the server output. SSR still runs without browser globals.
function rendered(html: string) {
  const host = reader.document.createElement('div');
  host.innerHTML = html;
  return (selector: string) => {
    const matches = host.querySelectorAll(selector);
    expect(matches.length, selector).toBe(1);
    return matches[0]!;
  };
}

const snapshot = (content: DocumentSnapshot['doc']['content']): DocumentSnapshot => ({
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: { type: 'doc', content },
});

test('DocumentBody leaves paragraphs and their ancestors selectable in reader markup', () => {
  const document = snapshot([
    {
      type: 'heading',
      attrs: { id: 'heading', level: 2 },
      content: [{ type: 'text', text: 'Reading tools' }],
    },
    {
      type: 'blockquote',
      attrs: { id: 'quote' },
      content: [
        {
          type: 'bulletList',
          attrs: { id: 'list' },
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  attrs: { id: 'paragraph', lang: 'fr' },
                  content: [{ type: 'text', text: 'Le carnet' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ]);
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      headingAttributes: () => ({ id: 'reader-heading', tabIndex: -1, ref: () => {} }),
    }),
  );

  const find = rendered(html);
  expect(find('h2#reader-heading').textContent).toBe('Reading tools');
  expect(
    find('blockquote[data-block-id="quote"] ul[data-block-id="list"] p[data-block-id="paragraph"][lang="fr"]')
      .textContent,
  ).toBe('Le carnet');
  expect(html).not.toContain('draggable=');
});

test('DocumentBody links references to an accessible, initially closed footnote disclosure', () => {
  const document = snapshot([
    {
      type: 'paragraph',
      attrs: { id: 'body' },
      content: [
        { type: 'text', text: 'Read this ' },
        { type: 'footnoteReference', attrs: { label: 'source' } },
      ],
    },
    {
      type: 'footnoteDefinition',
      attrs: { id: 'definition', label: 'source' },
      content: [{ type: 'paragraph', attrs: { id: 'note' }, content: [{ type: 'text', text: 'Supplied source' }] }],
    },
  ]);
  const html = renderToStaticMarkup(createElement(DocumentBody, { document }));

  const find = rendered(html);
  const summary = find('section[aria-label="Footnotes"] details:not([open]) summary[id]');
  expect(summary.textContent).toBe('Footnote source');
  expect(find('a[aria-label="Go to footnote source"]').getAttribute('href')).toBe('#' + summary.id);
  expect(html).not.toContain('Supplied source');
  expect(html).not.toContain('data-footnote-definition');
});

const code = (attrs: DocumentNode['attrs'] = {}) =>
  ({
    type: 'codeBlock',
    attrs: { language: 'typescript', ...attrs },
    content: [{ type: 'text', text: 'same code' }],
  }) satisfies DocumentNode;
const table = (text: string, id: string, lang: string, dir: string, header = true) =>
  ({
    type: 'table',
    attrs: { id, lang, dir },
    content: [
      {
        type: 'tableRow',
        content: [
          {
            type: header ? 'tableHeader' : 'tableCell',
            ...(header ? { attrs: { id: `${id}-header`, lang, dir } } : {}),
            content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
          },
        ],
      },
    ],
  }) satisfies DocumentNode;

test('DocumentBody preserves common attributes through default output and defaultContent callbacks', () => {
  const document = snapshot([
    code({ id: 'code-one', lang: 'ar', dir: 'rtl' }),
    code({ id: 'code-two', lang: 'fr', dir: 'ltr' }),
    code(),
    table('First table', 'table-one', 'ar', 'rtl'),
    table('Second table', 'table-two', 'fr', 'ltr'),
  ]);
  const codeOccurrences: { occurrence: number; id: unknown; language: unknown }[] = [];
  const tableOccurrences: { occurrence: number; id: unknown; lang: unknown; dir: unknown }[] = [];
  const plain = renderToStaticMarkup(createElement(DocumentBody, { document }));
  const withCallbacks = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      renderCodeBlock: (node, _children, defaultContent, occurrence) => {
        codeOccurrences.push({ occurrence, id: node.attrs?.id, language: node.attrs?.language });
        return defaultContent;
      },
      renderTable: (node, _children, defaultContent, occurrence) => {
        tableOccurrences.push({ occurrence, id: node.attrs?.id, lang: node.attrs?.lang, dir: node.attrs?.dir });
        return defaultContent;
      },
    }),
  );

  expect(codeOccurrences).toEqual([
    { occurrence: 0, id: 'code-one', language: 'typescript' },
    { occurrence: 1, id: 'code-two', language: 'typescript' },
    { occurrence: 2, id: null, language: 'typescript' },
  ]);
  expect(tableOccurrences).toEqual([
    { occurrence: 0, id: 'table-one', lang: 'ar', dir: 'rtl' },
    { occurrence: 1, id: 'table-two', lang: 'fr', dir: 'ltr' },
  ]);
  expect(withCallbacks).toBe(plain);
  const find = rendered(plain);
  for (const [suffix, lang, dir, title] of [
    ['one', 'ar', 'rtl', 'First table'],
    ['two', 'fr', 'ltr', 'Second table'],
  ] as const) {
    const locale = `[lang="${lang}"][dir="${dir}"]`;
    const pre = find(`[data-block-id="code-${suffix}"]`);
    expect(pre.matches('pre' + locale)).toBe(true);
    const header = find(`[data-block-id="table-${suffix}"]${locale} [data-block-id="table-${suffix}-header"]${locale}`);
    expect(header.textContent).toBe(title);
  }
  const anonymous = find('pre:not([data-block-id]) code[data-language="typescript"]');
  expect(anonymous.getAttribute('data-document-code-language')).toBe('"typescript"');
  expect(anonymous.textContent).toBe('same code');
});

test('custom block mappings preserve common attributes and accessible document affordances', () => {
  const document = snapshot([
    {
      type: 'image',
      attrs: { src: 'private-image', alt: 'A mountain', id: 'image-anchor', lang: 'ar', dir: 'rtl' },
    },
    { type: 'image', attrs: { src: 'another-private-image', alt: '' } },
    {
      type: 'media',
      attrs: {
        src: 'private-audio',
        kind: 'audio',
        caption: 'An authored caption',
        id: 'media-anchor',
        lang: 'ja',
        dir: 'ltr',
      },
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true, id: 'task-anchor', lang: 'ar', dir: 'rtl' },
          content: [{ type: 'paragraph' }],
        },
      ],
    },
    {
      type: 'horizontalRule',
      attrs: { id: 'rule-anchor', lang: 'he', dir: 'rtl' },
    },
    {
      type: 'extensionBlock',
      attrs: { definition: 'unknown-block', fallback: '', id: 'extension-anchor', lang: 'zh-Hant', dir: 'ltr' },
    },
    {
      type: 'paragraph',
      content: [
        { type: 'extensionInline', attrs: { definition: 'unknown-inline', fallback: '', id: 'inline-anchor' } },
        { type: 'text', text: 'The ending', marks: [{ type: 'spoiler' }] },
      ],
    },
  ]);
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      labels: {
        imageUnavailable: 'Image indisponible',
        taskStatus: 'État de la tâche',
        embeddedComponent: 'Composant intégré',
        revealSpoiler: 'Afficher le spoiler',
      },
    }),
  );
  expect(html).not.toContain('<img');
  expect(html).not.toContain('/media/');
  expect(html).not.toContain('private-image');
  expect(html).not.toContain('private-audio');
  const find = rendered(html);
  const image = find('[data-block-id="image-anchor"][lang="ar"][dir="rtl"] [role="img"][aria-label="A mountain"]');
  expect(image.textContent).toContain('Image indisponible — A mountain');
  find('[role="img"][aria-label="Image indisponible"]');
  const media = find('[data-block-id="media-anchor"][lang="ja"][dir="ltr"] figure[data-occurrence-id="media-anchor"]');
  expect(media.querySelector('figcaption')?.textContent).toBe('An authored caption');
  expect(media.querySelector('[aria-label="Media unavailable"]')).not.toBeNull();
  const task = 'li[data-type="taskItem"][data-block-id="task-anchor"][data-checked="true"][lang="ar"][dir="rtl"]';
  find(`${task} > input[aria-label="État de la tâche"][checked][disabled]`);
  find(`${task} > div > p`);
  expect(
    find('[data-document-component="unknown-block"][data-block-id="extension-anchor"][lang="zh-Hant"][dir="ltr"]')
      .textContent,
  ).toBe('Composant intégré');
  expect(find('[data-document-component="unknown-inline"][data-block-id="inline-anchor"]').textContent).toBe(
    'Composant intégré',
  );
  find('hr[data-block-id="rule-anchor"][lang="he"][dir="rtl"]');
  find('[aria-label="Afficher le spoiler"]');
});

test('caller renderers keep authored common attributes on replacement output', () => {
  const document = snapshot([
    code({ id: 'custom-code', lang: 'ar', dir: 'rtl' }),
    table('Custom table', 'custom-table', 'fr', 'ltr', false),
  ]);
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      renderCodeBlock: (_node, children) => createElement('aside', null, children),
      renderTable: (_node, children) =>
        createElement('section', null, createElement('table', null, createElement('tbody', null, children))),
    }),
  );

  const find = rendered(html);
  expect(find('[data-block-id="custom-code"][lang="ar"][dir="rtl"] aside').textContent).toBe('same code');
  const replacement = find('[data-block-id="custom-table"]');
  expect(replacement.matches('[lang="fr"][dir="ltr"]')).toBe(true);
  expect(replacement.querySelector('section table p')?.textContent).toBe('Custom table');
});

test('partial document labels keep English defaults and authored extension fallbacks stay independent', () => {
  const document = snapshot([
    { type: 'image', attrs: { src: 'private-image' } },
    {
      type: 'taskList',
      content: [{ type: 'taskItem', content: [{ type: 'paragraph' }] }],
    },
    { type: 'extensionBlock', attrs: { definition: 'block', fallback: 'Authored block text' } },
    { type: 'extensionBlock', attrs: { definition: 'empty', fallback: '' } },
    {
      type: 'paragraph',
      content: [{ type: 'extensionInline', attrs: { definition: 'inline', fallback: 'Authored inline text' } }],
    },
  ]);
  const html = renderToStaticMarkup(createElement(DocumentBody, { document, labels: { revealSpoiler: 'Show' } }));
  const find = rendered(html);
  find('[role="img"][aria-label="Image unavailable"]');
  find('[aria-label="Task status"]');
  expect(find('[data-document-component="block"]').textContent).toBe('Authored block text');
  expect(find('[data-document-component="inline"]').textContent).toBe('Authored inline text');
  expect(find('[data-document-component="empty"]').textContent).toBe('Embedded component');
});

test('image renderers receive only revealed occurrences of a shared source and can decline the preview', () => {
  const document = normalizeDocument(
    snapshot([
      {
        type: 'image',
        attrs: {
          src: 'media-id',
          alt: 'A mountain',
          id: 'image-anchor',
          lang: 'ar',
          dir: 'rtl',
          title: 'An authored title',
          width: 320,
          height: 160,
          conceal: false,
        },
      },
      {
        type: 'image',
        attrs: {
          id: 'concealed',
          src: 'media-id',
          alt: 'Hidden description',
          title: 'Hidden title',
          width: 160,
          height: 80,
          conceal: true,
        },
      },
    ]),
  );
  const calls: DocumentImageOccurrence[] = [];
  const html = renderToStaticMarkup(
    createElement(DocumentBody, {
      document,
      renderImage: (image) => {
        calls.push(image);
        return createElement('span', { 'data-authorized-image': image.mediaId }, 'Owner-rendered image');
      },
    }),
  );
  expect(calls).toEqual([
    {
      id: 'image-anchor',
      src: 'media-id',
      mediaId: 'media-id',
      alt: 'A mountain',
      title: 'An authored title',
      width: 320,
      height: 160,
      conceal: false,
    },
  ]);
  const find = rendered(html);
  const image = find('[data-block-id="image-anchor"][lang="ar"][dir="rtl"] [data-occurrence-id="image-anchor"]');
  expect(image.getAttribute('title')).toBe('An authored title');
  expect(image.querySelector('[data-authorized-image="media-id"]')?.textContent).toBe('Owner-rendered image');
  expect(html).not.toContain('/media/');
  expect(html).not.toContain('Image unavailable');
  expect(find('[data-occurrence-id="concealed"] button').textContent).toBe('Reveal image');
  expect(html).not.toContain('Hidden description');
  expect(html).not.toContain('Hidden title');
  const unavailable = renderToStaticMarkup(createElement(DocumentBody, { document, renderImage: () => null }));
  expect(unavailable).toContain('Image unavailable — A mountain');
  rendered(unavailable)('[role="img"][aria-label="A mountain"]');
  expect(unavailable).not.toContain('src=');
  expect(unavailable).not.toContain('/media/');
});
