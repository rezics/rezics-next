import { normalizeDocument, serializeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { prepareScene, sceneIndex, type SceneRange } from './chapter-scene';
import { hostedImportLimits } from './hosted-import-archive';

/** Bound indexing and the complete result, including nested blocks already in the chapter. */
export function fitsHistoryScene(body: DocumentSnapshot) {
  let count = 0;
  function fits(node: DocumentNode, depth: number): boolean {
    return (
      depth <= hostedImportLimits.documentDepth &&
      ++count <= hostedImportLimits.documentNodes &&
      (!node.content || node.content.every((child) => fits(child, depth + 1)))
    );
  }
  return (
    body.profile === 'blocks' &&
    fits(body.doc, 1) &&
    new TextEncoder().encode(serializeDocument(body)).byteLength <= hostedImportLimits.documentBytes
  );
}

/** Zero-based gap in the exact current body. Rebuild from the verified source, never from a preview. */
export function insertHistoryScene(
  current: DocumentSnapshot,
  source: DocumentSnapshot,
  range: SceneRange,
  gap: number,
) {
  const blocks = current.doc.content!;
  if (
    !Number.isSafeInteger(gap) ||
    gap < 0 ||
    gap > blocks.length ||
    current.doc.attrs?.lang !== source.doc.attrs?.lang ||
    !fitsHistoryScene(current) ||
    !fitsHistoryScene(source)
  )
    return null;
  const passage = prepareScene(sceneIndex(source), range);
  if (typeof passage !== 'object') return null;
  const content = [...blocks.slice(0, gap), ...passage.doc.content!, ...blocks.slice(gap)];
  const result = normalizeDocument({ ...current, doc: { ...current.doc, content } });
  return fitsHistoryScene(result) ? result : null;
}
