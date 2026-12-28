import type { KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
import type { Actor } from '../request/access.ts';
import { readDocumentMediaPresentations } from './media-presentation.ts';
import type { MediaDependencies } from './media.ts';

export { claimKnowledgeMedia } from './knowledge-media-claim.ts';
export { publishKnowledgeMedia } from './knowledge-media-publication.ts';
export type { KnowledgeMediaSelection } from '@rezics/definitions/knowledge-media';
export { parseKnowledgeMediaQuery as knowledgeMediaSelectionFromQuery } from '@rezics/definitions/knowledge-media';

/** Public projection and owner publication preview reuse ordinary Media admission.
 * The returned IDs carry no bytes, signing capability, or persisted read grant.
 */
export async function readKnowledgeMediaAvailability(
  deps: MediaDependencies,
  actor: Actor,
  ids: readonly string[],
  selection: KnowledgeMediaSelection,
  deadline: number,
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return new Set();
  const page = await readDocumentMediaPresentations(deps, actor, ids, { deadline, knowledge: selection });
  return new Set(page.images.map((image) => image.id));
}
