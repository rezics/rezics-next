import * as v from 'valibot';
import type { HostedOutlineWindowPage, HostedOwnerBook } from '../../../studio/hosted-contract';
import {
  releaseSelectionBatch,
  releaseStartBody,
  type ReleaseProgress,
} from '../../../studio/hosted-release-preparation-contract';

/** Prepare the story's in-memory outline in bounded steps. Sealing stays separate from publication. */
export function manuscriptPreparations(
  items: HostedOutlineWindowPage['items'],
  inspectRelease: (selected: string[], entry: string) => Response | undefined,
  nextId: () => string,
) {
  const stages = new Map<string, { progress: ReleaseProgress; selected: Set<string> }>();
  const stale = () => Response.json({}, { status: 412 });
  const missing = () => Response.json({}, { status: 404 });
  return async (request: Request, operation: string, book: HostedOwnerBook) => {
    const { catalogueId, headRevisionId, publicationId } = book;
    if (operation === ':prepareRelease') {
      const { stageId, expectedRevisionId, expectedPublicationId, mode, gamebookEntryId } = v.parse(
        releaseStartBody,
        await request.json(),
      );
      if (expectedRevisionId !== headRevisionId || expectedPublicationId !== publicationId) return stale();
      const existing = stages.get(stageId);
      if (existing) return Response.json(existing.progress);
      const progress: ReleaseProgress = {
        catalogueId,
        stageId,
        stage: {
          locator: { catalogueId, stageId },
          state: mode === 'whole' ? 'building' : 'collecting',
          mode,
          sourceRevisionId: headRevisionId,
          expectedHeadRevisionId: headRevisionId,
          expectedPublicationId,
          ...(gamebookEntryId ? { gamebookEntryId } : {}),
          inputVersion: '0',
          inputCount: '0',
          settledInputCount: '0',
          candidateCount: '0',
          sourceFrontier: '-1',
          sourceExhausted: false,
          closureFrontier: '-1',
          closureCheckedCount: '0',
          closureMissingCount: '0',
          failure: null,
        },
        candidate: null,
        candidateReady: false,
      };
      const selected = new Set(mode === 'whole' ? items.map((item) => item.occurrenceId) : []);
      stages.set(stageId, { progress, selected });
      return Response.json(progress, { status: 202 });
    }
    const [stageId, action] = operation.slice('/publicationPreparations/'.length).split(':');
    const retained = stageId && stages.get(stageId);
    if (!retained) return missing();
    const { progress, selected } = retained;
    const { stage } = progress;
    if (action === 'progress') {
      const { checkOccurrenceIds } = (await request.json()) as { checkOccurrenceIds?: string[] };
      return Response.json(
        checkOccurrenceIds && stage.state === 'collecting'
          ? {
              ...progress,
              savedOccurrenceIds: checkOccurrenceIds.filter((id) => selected.has(id)),
            }
          : progress,
      );
    }
    if (stage.expectedHeadRevisionId !== headRevisionId || stage.expectedPublicationId !== publicationId)
      return stale();
    if (action === 'appendSelectionBatch' && stage.state === 'collecting') {
      const { occurrenceIds, expectedInputCount } = v.parse(releaseSelectionBatch, await request.json());
      if (expectedInputCount !== stage.inputCount) return stale();
      const firstInputPosition = stage.inputCount;
      for (const id of occurrenceIds) selected.add(id);
      stage.inputVersion = String(Number(stage.inputVersion) + 1);
      stage.inputCount = String(Number(stage.inputCount) + occurrenceIds.length);
      return Response.json({
        ...progress,
        batch: {
          replayed: false,
          inputVersion: stage.inputVersion,
          firstInputPosition,
          itemCount: occurrenceIds.length,
        },
      });
    }
    const placements = items.filter((item) => selected.has(item.occurrenceId));
    if (action === 'freezeSelection' && stage.state === 'collecting' && selected.size) {
      if (((await request.json()) as { expectedInputCount: string }).expectedInputCount !== stage.inputCount)
        return stale();
      stage.state = 'building';
    } else if (action === 'advance' && stage.state === 'building') {
      stage.candidateCount = String(placements.length);
      stage.settledInputCount = stage.inputCount;
      stage.sourceFrontier = String(items.length - 1);
      stage.sourceExhausted = true;
      if (stage.mode === 'selection') {
        const missingParents = placements.filter((item) => item.parentId && !selected.has(item.parentId));
        stage.closureCheckedCount = stage.candidateCount;
        stage.closureMissingCount = String(missingParents.length);
        if (stage.inputCount !== stage.candidateCount) stage.failure = 'selection_invalid';
        else if (missingParents.length) stage.failure = 'missing_ancestor';
      }
      stage.state = stage.failure ? 'failed' : 'ready';
    } else if (action === 'advance' && stage.state === 'ready') {
      if (stage.gamebookEntryId) {
        const problem = inspectRelease([...selected], stage.gamebookEntryId);
        if (problem) return problem;
      }
      stage.state = 'sealed';
      progress.candidate = {
        candidateId: nextId(),
        generationId: nextId(),
        afterSourceOrder: stage.sourceFrontier,
        placementCount: String(placements.length),
        rootCount: String(placements.filter((item) => !item.parentId).length),
        chapterCount: String(placements.filter((item) => item.kind === 'chapter').length),
        coverageComplete: true,
        sealed: false,
      };
    } else if (action === 'seal' && progress.candidate) {
      progress.candidate.sealed = true;
      progress.candidateReady = true;
    } else if (action === 'cancel' && !progress.candidateReady) {
      stage.state = 'cancelled';
      progress.candidate = null;
    } else return missing();
    return Response.json(progress);
  };
}
