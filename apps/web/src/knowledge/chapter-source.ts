import { parseDocument, type DocumentSnapshot } from '@rezics/document';
import { parseCanonicalChapterHref } from '../books/reader/address';
import { visitReferenceNodes } from './reference-model';

/** A reader destination, never a Knowledge revision or a private passage bookmark. */
export function chapterSource(value: unknown) {
  return typeof value === 'string' && parseCanonicalChapterHref(value) ? value : undefined;
}

export function pastedChapter(address: string, origin: string) {
  const href = address.trim();
  return chapterSource(href.startsWith(origin + '/') ? href.slice(origin.length) : href);
}

export function containsChapter(body: DocumentSnapshot, href: string) {
  let found = false;
  visitReferenceNodes(body.doc, (node) => {
    if (node.marks?.some((mark) => mark.type === 'link' && mark.attrs?.href === href)) found = true;
  });
  return found;
}

export function appendChapter(body: DocumentSnapshot, chapter: string, origin: string, label: string) {
  if (!chapterSource(chapter)) return body;
  const href = origin + chapter;
  if (containsChapter(body, href)) return body;
  return parseDocument({
    ...body,
    doc: {
      ...body.doc,
      content: [
        ...(body.doc.content ?? []),
        {
          type: 'paragraph',
          attrs: { id: crypto.randomUUID() },
          content: [{ type: 'text', text: label, marks: [{ type: 'link', attrs: { href } }] }],
        },
      ],
    },
  });
}
