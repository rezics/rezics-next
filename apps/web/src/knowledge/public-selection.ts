import { useState } from 'react';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { sameKnowledgeRequest, type KnowledgeReadRequest } from './public-read';

type Reading = { request: KnowledgeReadRequest; expected?: string };

/** A product menu closes before the reader can choose Stay. Its trigger remains available. */
export function selectionFallbackFocus() {
  return document.querySelector<HTMLButtonElement>('[data-product-switcher]');
}

function sameOrder(current: readonly Reading[], saved: readonly Reading[]) {
  return (
    current.length === saved.length &&
    saved.every(({ request, expected }, index) => {
      const next = current[index]!.request;
      // Starting from the editor only supplies a publication ID until the first anonymous read.
      if (expected && next.citation?.publicationId === expected)
        return next.documentId === request.documentId && next.revisionId === request.revisionId;
      return sameKnowledgeRequest(next, request);
    })
  );
}

/** Call the returned function only after copying a link for the entire current selection. */
export function usePublicSelectionDeparture(current: readonly Reading[], initial: readonly Reading[] | null) {
  const [copied, setCopied] = useState<Reading[]>();
  const changed = !sameOrder(current, initial ?? []) && !(copied && sameOrder(current, copied));
  // Retain only the public addresses, never a document body, excerpt or assessment.
  const addresses = current.map(({ request }) => ({ request }));
  useAuthoringDeparture(changed, false, JSON.stringify(addresses));
  return () => setCopied(addresses);
}
