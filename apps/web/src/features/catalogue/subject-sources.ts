import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { synopsisVisit } from '../pages/subject-summary-reading/visit';
import {
  selectedSynopsisMatchesCurrent,
  selectedSynopsisQuery,
  selectedSynopsisResponse,
} from './selected-synopsis-source';
import { actionState } from './source-concept-explorer';
import { explainSourcePage, type SourceDefinitions, type SourceRead, type SourcesPageData } from './source-explanation';

export { synopsisVisit };
export type { SourceDefinitions, SourcesPageData } from './source-explanation';
export type { SourcePart, SourceFact, SourceField } from './source-fields';
export type SourcesFailure = { kind: 'denied' | 'missing' | 'invalid' | 'conflict' | 'unsupported' | 'unavailable' };
export type SourcesResult = SourcesFailure | { kind: 'ready'; page: SourcesPageData };

/** Only the current native subject read is input. Definition labels never confer disclosure or authority. */
export function explainSubjectSources(
  read: SourceRead,
  locale: string,
  definitions?: SourceDefinitions,
): SourcesPageData {
  return explainSourcePage(read, locale, definitions, actionState);
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(status: number): SourcesFailure {
  return {
    kind:
      status === 404
        ? 'missing'
        : status === 401 || status === 403
          ? 'denied'
          : status === 400 || status === 422
            ? 'invalid'
            : status === 409
              ? 'conflict'
              : 'unavailable',
  };
}

/** The generated client retains Kernel session tokens. No bearer, candidate overlay or history is requested. */
export async function readSubjectSources(
  client: KernelClient,
  id: string,
  locale: string,
  definitions?: SourceDefinitions | Promise<SourceDefinitions | undefined>,
  includeViewerActions = false,
  returnTo?: string,
): Promise<SourcesResult> {
  if (!uuid.test(id)) return { kind: 'missing' };
  const visit = synopsisVisit(returnTo, id, locale);
  if (visit.kind === 'invalid') return { kind: 'invalid' };
  const selection = visit.kind === 'selected' ? visit.selection : undefined;
  if (selection && (!selection.subjectRelease || selection.realm || selection.context !== PAGE_GLOBAL_CONTEXT))
    return { kind: 'unsupported' };
  const selectedSynopsis = selection ? selectedSynopsisQuery(selection) : undefined;
  if (selection && !selectedSynopsis) return { kind: 'invalid' };
  try {
    const query = { language: locale, includeViewerActions, ...(selectedSynopsis ? { selectedSynopsis } : {}) };
    let current = await client.subjects({ id }).get({ query, fetch: { redirect: 'manual', cache: 'no-store' } });
    let expected = id;
    if (current.status === 308 && selection) return { kind: 'conflict' };
    if (current.status === 308) {
      const body = current.data ?? current.error?.value;
      const moved = body && 'redirect' in body ? body.redirect : undefined;
      if (!moved || moved.from !== id || !uuid.test(moved.to) || moved.to === id) return { kind: 'unavailable' };
      expected = moved.to;
      current = await client
        .subjects({ id: expected })
        .get({ query, fetch: { redirect: 'manual', cache: 'no-store' } });
    }
    if (current.status !== 200 || !current.data) return failure(current.status);
    if (current.data.subject.id !== expected) return { kind: 'unavailable' };
    if (selection) {
      const exact: unknown = current.data.selectedSynopsis;
      if (!selectedSynopsisResponse(exact, selection)) return { kind: 'unavailable' };
      if (
        exact.kind === 'matched' &&
        (exact.fact.id !== selection.candidateId ||
          exact.context !== selection.context ||
          exact.release !== selection.subjectRelease ||
          !selectedSynopsisMatchesCurrent(current.data, selection, exact))
      )
        return { kind: 'unavailable' };
    }
    const page = explainSubjectSources(current.data, locale, await definitions);
    if (selection && new TextEncoder().encode(JSON.stringify({ returnTo, page })).byteLength > 262144)
      return { kind: 'unavailable' };
    if (includeViewerActions && page.viewer) page.viewer.state = 'signed-in';
    return { kind: 'ready', page };
  } catch {
    return { kind: 'unavailable' };
  }
}
