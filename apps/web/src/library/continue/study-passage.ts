import { blockParagraphsWithoutSpoilers, type DocumentNode } from '@rezics/document';
import { nativeBookSelection } from '../../books/reader/languages';
import type { HostedCatalogueApi } from '../../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../../books/reader/native-mapper';
import type { resolvePassage } from '../../books/reader/passage-resolution';
import { answerLimit } from './study-window';

type Admitted = Extract<Awaited<ReturnType<typeof resolvePassage>>, { state: 'ready' }>;

// Do not turn a concealed ancestor, alternate story branch or media fallback into a study answer.
function* visibleBlocks(node: DocumentNode, only?: string): Generator<{ id: string; text: string }> {
  if (node.attrs?.conceal || node.marks?.some((mark) => mark.type === 'spoiler') || node.type === 'extensionBlock')
    return;
  if (['paragraph', 'heading', 'codeBlock'].includes(node.type)) {
    const id = node.attrs?.id;
    if (typeof id !== 'string' || !id || id.length > 128 || (only && id !== only)) return;
    const text = blockParagraphsWithoutSpoilers(node).join('\n').trim();
    if (text) yield { id, text };
    return;
  }
  for (const child of node.content ?? []) yield* visibleBlocks(child, only);
}

function shorten(text: string) {
  if (text.length <= answerLimit) return text;
  const excerpt = Array.from(text.slice(0, 2 * answerLimit + 1))
    .slice(0, answerLimit)
    .join('');
  return excerpt.length < text.length ? excerpt + '…' : excerpt;
}

// Offsets refer only to the visible projection. Avoid expanding a whole chapter into an array.
async function studySection(text: string, address: Admitted['address'], start: number) {
  let total = 0;
  let excerpt = '';
  for (const point of text) {
    if (total >= start && total < start + answerLimit) excerpt += point;
    total++;
  }
  const bytes = new TextEncoder().encode(JSON.stringify([address, text]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const fingerprint = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { excerpt, section: { start, total, fingerprint } };
}

export type StudySection = { start: number; total: number; fingerprint: string };

export type PassageSteps = {
  previous: string | null;
  next: string | null;
  index: number;
  total: number;
  bookmark: string;
};

/** Only an explicit preview or reveal reads one exact chapter. Keep the bytes on the server. */
export async function studyPassage(
  api: HostedCatalogueApi,
  { address, publication, row }: Admitted,
  comparison?: { blockId?: string },
  start = 0,
): Promise<{ excerpt: string; section?: StudySection; steps?: PassageSteps } | undefined> {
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
  if (!document) return;
  const bookmark = documentPosition.blockId;
  const selected = comparison?.blockId ?? bookmark;
  let foundBookmark = false;
  let excerpt: string | undefined;
  let previous: string | null = null;
  let next: string | null = null;
  let index = 0;
  let total = 0;
  for (const { id, text } of visibleBlocks(document.doc, comparison ? undefined : bookmark)) {
    total++;
    if (id === bookmark) foundBookmark = true;
    if (id === selected) {
      if (!comparison) return studySection(text, address, start);
      excerpt = shorten(text);
      index = total;
    } else if (!index) previous = id;
    else if (!next) next = id;
  }
  if (!foundBookmark || !excerpt) return;
  return { excerpt, steps: { previous, next, index, total, bookmark } };
}
