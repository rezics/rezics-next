import type { LiveHead } from './backlinks-read';
import type { QueryClient } from '@tanstack/react-query';
import { viewerExposureQuery, type ViewerExposure } from '../kernel/viewer-exposure';
import { browserObservation } from '../reader/lifetime/index';
import type { AuthoringLocation } from '../threads/authoring-departure';
import { knowledgeOwnerExposureRevision } from './navigation-return';
import { isKnowledgeId, type KnowledgePrivateAddress, type KnowledgePrivateHead } from './private-knowledge';
import type { KnowledgeReference, KnowledgeReferenceTarget } from './reference-model';

type ExactTarget = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;

export type ReferenceRepairSelection = Readonly<{
  address: KnowledgePrivateAddress;
  sourceRevisionId: string;
  sourceSha256: string;
  referenceId: string;
  role: KnowledgeReference['role'];
  sourceBlockId?: string;
  target: Omit<ExactTarget, 'blockId'>;
}>;

export type BacklinkSelection =
  | ReferenceRepairSelection
  | (Omit<ReferenceRepairSelection, 'target'> & {
      target: { kind: 'document'; documentId: string; observed: LiveHead };
    });

type Expected = { viewer: string; csrfToken: string };
type Handoff = {
  token: string;
  selection: ReferenceRepairSelection;
  expected: Expected;
  sessionRevision: number;
  exposureObservation: number;
  locale: string;
  expiresAt: number;
};
const selections = new WeakMap<QueryClient, Handoff>();
const handoffLifetime = 15 * 60 * 1000;

function observationForRepair(client: QueryClient, viewer: string | null) {
  const current = browserObservation(client).getSnapshot();
  return current.state === 'signed-in' && current.observation.subject === viewer ? current.observation : null;
}

export function referenceRepairExposure(client: QueryClient, viewer: string | null): string | null {
  const observation = observationForRepair(client, viewer);
  if (!observation) return null;
  const state = client.getQueryState<ViewerExposure>(viewerExposureQuery(observation).queryKey);
  const proof = state?.data;
  if (state?.status !== 'success' || !proof || proof.subject !== viewer || (proof.state && proof.state !== 'ready'))
    return null;
  return knowledgeOwnerExposureRevision(observation, state);
}

export function rememberReferenceRepair(
  client: QueryClient,
  handoff: Omit<Handoff, 'expiresAt' | 'exposureObservation'>,
): boolean {
  const observation = observationForRepair(client, handoff.expected.viewer);
  if (!observation) return false;
  selections.set(client, { ...handoff, exposureObservation: observation.id, expiresAt: Date.now() + handoffLifetime });
  return true;
}

export function readReferenceRepair(
  client: QueryClient,
  token: string,
  address: KnowledgePrivateAddress,
  expected: Expected,
  sessionRevision: number,
  locale: string,
): ReferenceRepairSelection | null {
  const handoff = selections.get(client);
  if (!handoff) return null;
  if (
    handoff.expected.viewer !== expected.viewer ||
    handoff.expected.csrfToken !== expected.csrfToken ||
    handoff.sessionRevision !== sessionRevision ||
    handoff.exposureObservation !== observationForRepair(client, expected.viewer)?.id ||
    handoff.locale !== locale ||
    handoff.expiresAt <= Date.now()
  ) {
    selections.delete(client);
    return null;
  }
  return handoff.token === token &&
    handoff.selection.address.notebookId === address.notebookId &&
    handoff.selection.address.documentId === address.documentId
    ? handoff.selection
    : null;
}

export function referenceRepairToken(value: unknown): string | null {
  return isKnowledgeId(value) ? value : null;
}

export function referenceRepairNavigationContext({ pathname, search }: AuthoringLocation): string {
  const token = referenceRepairToken(search.referenceRepair);
  return token ? JSON.stringify([pathname, token]) : pathname;
}

/** The admitted source head owns the locator, including the old target block. */
export function selectedSourceReference(
  selection: BacklinkSelection,
  viewer: string,
  head: KnowledgePrivateHead,
): KnowledgeReference | null {
  if (
    head.accountId !== viewer ||
    head.notebookId !== selection.address.notebookId ||
    head.documentId !== selection.address.documentId ||
    head.revisionId !== selection.sourceRevisionId ||
    head.sha256 !== selection.sourceSha256
  )
    return null;
  const reference = head.references?.find((candidate) => candidate.id === selection.referenceId);
  const target = reference?.target;
  if (!reference || reference.role !== selection.role || reference.sourceBlockId !== selection.sourceBlockId)
    return null;
  if (selection.target.kind === 'document')
    return target?.kind === 'document' && target.documentId === selection.target.documentId ? reference : null;
  return target?.kind === 'revision' &&
    target.documentId === selection.target.documentId &&
    target.revisionId === selection.target.revisionId &&
    target.sha256 === selection.target.sha256
    ? reference
    : null;
}

export function sameExactReferenceTarget(left: KnowledgeReference['target'], right: ExactTarget): boolean {
  return (
    left?.kind === 'revision' &&
    left.documentId === right.documentId &&
    left.revisionId === right.revisionId &&
    left.sha256 === right.sha256 &&
    left.blockId === right.blockId
  );
}

export function replaceReferenceTarget(
  references: readonly KnowledgeReference[],
  referenceId: string,
  target: ExactTarget,
): KnowledgeReference[] {
  return references.map((reference) => (reference.id === referenceId ? { ...reference, target } : reference));
}
