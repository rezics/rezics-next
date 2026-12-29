import { documentVersion, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';
import { memoChange } from '../../../knowledge/memo';
import type { Locale } from '../../../paraglide/runtime.js';
import { formatBibliography } from './format';
import type { Row } from './project';

// Even an empty native paragraph takes space in the 2 MiB memo. Bound expansion before rendering.
const maxBlocks = 32_768;

export type WritingSection = { heading: string; note: string; rows: Row[] };
export type OutlineBlock = { level?: 2 | 3; text: string };

/** Rebuild both halves of this excerpt together. Never copy project numbering into a smaller document. */
export function outline(
  sections: WritingSection[],
  title: string,
  bibliography: string,
  locale: Locale,
  origin: string,
  locations: boolean,
  authors: boolean,
) {
  const uses = sections.flatMap((section) => section.rows);
  const rows = uses.map(({ authors: names, video, ...row }) => ({
    ...row,
    location: locations ? row.location : '',
    ...(locations && video && { video }),
    ...(authors && names && { authors: names }),
  }));
  const checked = formatBibliography(rows, locale, origin, false);
  if (!checked) return;
  const { markers, text, shortened } = checked.inline;
  const blocks: OutlineBlock[] = [{ level: 2, text: title.trim() }];
  let position = 0;
  for (const section of sections) {
    blocks.push({ level: 3, text: section.heading });
    if (section.note.trim()) {
      for (const paragraph of section.note.trim().split('\n')) blocks.push({ text: paragraph });
    }
    for (let i = 0; i < section.rows.length; i++) blocks.push({ text: markers[position++]!.text });
  }
  blocks.push({ level: 3, text: bibliography });
  // Inputs are text, including apparent links, markdown and commands in a saved location.
  for (const paragraph of text.split('\n')) {
    if (blocks.length >= maxBlocks) return null;
    blocks.push({ text: paragraph });
  }
  return { blocks, shortened, citations: markers.length, sources: checked.sources.length };
}

/** Only the reviewed text and its headings become native editable blocks. */
export function outlineChange(blocks: OutlineBlock[]) {
  if (!blocks[0]?.text.trim() || blocks.length > maxBlocks) throw new Error('Invalid outline');
  const content: DocumentNode[] = blocks.map(({ level, text }) => ({
    ...(level ? { type: 'heading' as const, attrs: { level } } : { type: 'paragraph' as const }),
    ...(text && { content: [{ type: 'text', text }] }),
  }));
  const body = normalizeDocument({
    version: documentVersion,
    profile: 'text',
    doc: withDocumentIds({ type: 'doc', content }),
  });
  return memoChange({ kind: 'create', body });
}
