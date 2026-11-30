import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import { DocumentBody } from '../../document-body';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';

type ChapterPrintProps = Readonly<{
  title: string;
  publicationTitle: string;
  byline: string;
  licence: string;
  chapterHref: string;
  locale: Locale;
  language: string | null;
  document: DocumentSnapshot;
  nonce: string;
}>;

const stylesheet = `
@page { margin: 18mm; }
:root { color-scheme: light; color: #181818; background: #fff; }
body { box-sizing: border-box; max-width: 46rem; margin: 0 auto; padding: 2rem; font: 1.05rem/1.6 Georgia, serif; overflow-wrap: anywhere; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; break-after: avoid; }
p, li { orphans: 3; widows: 3; }
header, [data-print-footnotes] { border-bottom: 1px solid #777; padding-block-end: .7rem; margin-block-end: 1rem; }
header p { margin: .25rem 0; }
a { color: inherit; }
pre { white-space: pre-wrap; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #777; padding: .2em .4em; text-align: start; }
figure { margin-inline: 0; }
.document-spoiler { border: 0; background: none; padding: 0; font: inherit; color: inherit; }
.document-spoiler > span[aria-hidden="true"] { display: none; }
.document-spoiler::after { content: "[" attr(aria-label) "]"; }
@media print {
  body { color: #000; margin: 0; padding: 0; max-width: none; font-size: 11pt; }
  [data-print-actions] { display: none; }
  [data-print-source]::after { content: " (" attr(href) ")"; font-size: .85em; }
}
`;

// The print-only image callback emits authored descriptions without resolving a media resource.
function imageDescriptions(node: DocumentNode): DocumentNode {
  if (node.type === 'image' && node.attrs?.conceal === true)
    return { ...node, attrs: { ...node.attrs, conceal: false } };
  return node.content?.length ? { ...node, content: node.content.map(imageDescriptions) } : node;
}

function printFootnotes(document: DocumentSnapshot) {
  const prose: DocumentNode[] = [];
  const notes = new Map<string, DocumentNode>();
  const labels = new Set<string>();
  const visit = (node: DocumentNode): void => {
    if (node.marks?.some((mark) => mark.type === 'spoiler')) return;
    if (node.type === 'footnoteReference' && typeof node.attrs?.label === 'string') labels.add(node.attrs.label);
    for (const child of node.content ?? []) visit(child);
  };
  for (const block of document.doc.content ?? []) {
    if (block.type === 'footnoteDefinition' && typeof block.attrs?.label === 'string') {
      notes.set(block.attrs.label, block);
    } else {
      prose.push(block);
      visit(block);
    }
  }
  return {
    prose: { ...document, doc: { ...document.doc, content: prose } },
    notes: Array.from(labels).flatMap((label) => {
      const definition = notes.get(label);
      return definition?.content?.length ? [{ label, definition, content: definition.content }] : [];
    }),
  };
}

/** Use the released document renderer for chapter prose and plain-text note bodies. */
export function ChapterPrint({
  title,
  publicationTitle,
  byline,
  licence,
  chapterHref,
  locale,
  language,
  document,
  nonce,
}: ChapterPrintProps) {
  const options = { locale };
  const { prose, notes } = printFootnotes(document);
  const body = (snapshot: DocumentSnapshot) => (
    <DocumentBody
      document={{ ...snapshot, doc: imageDescriptions(snapshot.doc) }}
      locale={locale}
      renderImage={({ alt, title: imageTitle }) =>
        alt || imageTitle ? (
          <figure>
            <figcaption>{alt || imageTitle}</figcaption>
          </figure>
        ) : null
      }
      renderMedia={() => <span />}
    />
  );
  return (
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <style nonce={nonce}>{stylesheet}</style>
      </head>
      <body>
        <main>
          <p data-print-actions>
            <a href={chapterHref}>{m.book_reader_return_chapter({}, options)}</a>
            {' · '}
            {m.book_reader_print_instruction({}, options)}
          </p>
          <article lang={language ?? ''} dir="auto">
            <header>
              <h1>{title}</h1>
              <p>
                <bdi>{publicationTitle}</bdi> · <bdi>{byline}</bdi>
              </p>
              <p lang={locale}>
                <a href={chapterHref} data-print-source>
                  {m.book_reader_chapter({}, options)}
                </a>{' '}
                · {licence}
              </p>
            </header>
            {body(prose)}
            {notes.length ? (
              <section data-print-footnotes aria-labelledby="print-footnotes">
                <h2 id="print-footnotes" lang={locale}>
                  {m.document_footnotes({}, options)}
                </h2>
                <ol>
                  {notes.map(({ label, definition, content }) => (
                    <li key={label}>
                      <p>
                        <strong>
                          {m.document_footnote({}, options)} {label}
                        </strong>
                      </p>
                      <div
                        lang={typeof definition.attrs?.lang === 'string' ? definition.attrs.lang : undefined}
                        dir={
                          definition.attrs?.dir === 'rtl' || definition.attrs?.dir === 'ltr'
                            ? definition.attrs.dir
                            : 'auto'
                        }
                      >
                        {body({ ...document, doc: { ...document.doc, content } })}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </article>
        </main>
      </body>
    </html>
  );
}
