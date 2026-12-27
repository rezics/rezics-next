import { blockParagraphsWithoutSpoilers, type DocumentNode } from '@rezics/document';
import { nativeBookSelection } from '../../books/reader/languages';
import type { HostedCatalogueApi } from '../../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../../books/reader/native-mapper';
import type { resolvePassage } from '../../books/reader/passage-resolution';

type Admitted = Extract<Awaited<ReturnType<typeof resolvePassage>>, { state: 'ready' }>;

// Do not turn a concealed ancestor, alternate story branch or media fallback into a study answer.
function visibleBlock(node: DocumentNode, id: string): string | undefined {
  if (node.attrs?.conceal || node.marks?.some((mark) => mark.type === 'spoiler')) return;
  if (node.attrs?.id === id) {
    if (!['paragraph', 'heading', 'codeBlock'].includes(node.type)) return;
    const text = blockParagraphsWithoutSpoilers(node).join('\n').trim();
    if (text.length <= 1200) return text;
    const excerpt = Array.from(text.slice(0, 2401)).slice(0, 1200).join('');
    return excerpt.length < text.length ? excerpt + '…' : excerpt;
  }
  if (node.type === 'extensionBlock') return;
  for (const child of node.content ?? []) {
    const found = visibleBlock(child, id);
    if (found) return found;
  }
}

/** Only an explicit preview or reveal reads one exact chapter. Keep the bytes on the server. */
export async function studyPassage(api: HostedCatalogueApi, { address, publication, row }: Admitted) {
  const { catalogueId, publicationRevisionId, occurrenceId, documentPosition } = address;
  const selection = bookSelectionFromNative(row, catalogueId);
  if (!selection || !api.body) return;
  const body = await api.body(catalogueId, occurrenceId, {
    kind: 'publication',
    revisionId: publicationRevisionId,
    ...nativeBookSelection(selection),
  });
  if (body.state !== 'ready') return;
  const exact = body.value;
  if (
    exact.kind !== 'publication' ||
    exact.catalogueId !== catalogueId ||
    exact.revisionId !== publicationRevisionId ||
    exact.sourceRevisionId !== publication.structureRevisionId
  )
    return;
  const document = await decodeHostedBookDocument(exact, selection);
  return document && visibleBlock(document.doc, documentPosition.blockId);
}
