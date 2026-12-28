import type { KernelClient } from '@rezics/client';
import { requestLocale } from '../kernel/client';
import { assertPublicCacheReadAllowed } from '../security/page-cache';
import type { SessionEnv } from '../session/client';
import { readCollections } from './subject-collection-journey/chooser-read';
import { publicCountOf, type ChooserCollectionRow } from './subject-collection-journey/model';
import { readPublicCollections } from './subject-collection-journey/public-read';
import { readSubjectLabelAssignments, type SubjectLabel } from './subject-label-results';
import { readSubjectSlotSession } from './subject-slot';
import type {
  SubjectLabelDocument,
  SubjectLabelUndo,
  SubjectLibrarySlotData,
  SubjectLibrarySlotResult,
  SubjectSlotEntry,
} from './subject-slot-contract';
import { presentSubjectSlotEntry, readSlotExposure, readSubjectSlotEntry } from './subject-slot-entry';

async function readSlotLabels(
  client: KernelClient,
  subjectId: string,
  authorization: string,
  exposure = readSlotExposure(client, authorization),
) {
  const { admitted } = await exposure;
  const labels = admitted.includes('library_label.assignment_list')
    ? await readSubjectLabelAssignments(client, subjectId, authorization).catch(() => null)
    : null;
  return { admitted, labels };
}

function labelPresentation(labels: SubjectLabel[] | null, result?: string, undo?: SubjectLabelUndo, undoKey?: string) {
  const labelResult: SubjectLibrarySlotResult | undefined =
    result === 'label-capacity' ||
    result === 'label-restore-stale' ||
    result === 'label-restore-expired' ||
    result === 'label-restore-occupied' ||
    result === 'label-restore-capacity' ||
    result === 'label-removed' ||
    result === 'closed' ||
    result === 'unavailable'
      ? result
      : undefined;
  return {
    labels,
    labelRemoveKeys: Object.fromEntries((labels ?? []).map((label) => [label.id, crypto.randomUUID()])),
    labelCreateKey: crypto.randomUUID(),
    labelAssignKey: crypto.randomUUID(),
    labelUndoKey: undoKey ?? crypto.randomUUID(),
    ...(undo ? { labelUndo: undo } : {}),
    ...(labelResult ? { labelResult } : {}),
  };
}

/** The private canonical document serves only the label controls needed by ordinary forms. */
export async function loadSubjectLabelDocument(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  subjectId: string,
  result?: string,
  undo?: SubjectLabelUndo,
  undoKey?: string,
): Promise<SubjectLabelDocument | undefined> {
  assertPublicCacheReadAllowed(request, 'Subject label document');
  const identity = await readSubjectSlotSession(request, sessionEnv);
  if (identity.state !== 'signed-in') return undefined;
  const { admitted, labels } = await readSlotLabels(client, subjectId, identity.authorization);
  if (!admitted.includes('library_label.assignment_list')) return undefined;
  return {
    admitted: admitted.filter((operation) => operation.startsWith('library_label.')),
    data: {
      session: 'signed-in',
      csrfToken: identity.csrfToken,
      entryAvailable: false,
      entry: null,
      publicCollections: null,
      publicCollectionsNext: null,
      collectionsLoaded: false,
      collections: null,
      ...labelPresentation(
        labels,
        result,
        admitted.includes('library_label.unassign') && undoKey ? undo : undefined,
        undoKey,
      ),
    },
  };
}

/** Reads the entry and public collection page alongside the subject template read. */
export async function loadSubjectLibrarySlot(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  subjectId: string,
  {
    locale = requestLocale(request) ?? 'en',
    loadCollections = false,
    labelResult,
    labelUndo,
    subjectType,
  }: {
    locale?: string;
    loadCollections?: boolean;
    labelResult?: string | undefined;
    labelUndo?: SubjectLabelUndo | undefined;
    subjectType?: string | undefined;
  } = {},
): Promise<SubjectLibrarySlotData> {
  const identityPromise = readSubjectSlotSession(request, sessionEnv).then((identity) =>
    identity.state === 'signed-in'
      ? { ...identity, exposure: readSlotExposure(client, identity.authorization) }
      : identity,
  );
  const publicPromise = readPublicCollections(client, subjectId).then(
    (page) => ({ available: true as const, ...page }),
    () => ({
      available: false as const,
      collections: null,
      next: null,
      count: publicCountOf(undefined),
    }),
  );
  const [identity, publicResult] = await Promise.all([identityPromise, publicPromise]);
  let entryAvailable = false;
  let entry: SubjectSlotEntry | null = null;
  let presentation: Pick<SubjectLibrarySlotData, 'provenance' | 'stateOptions' | 'entryStateLabel'> = {
    stateOptions: [],
  };
  let collections: ChooserCollectionRow[] | null = null;
  let collectionsNext: string | null = null;
  let collectionsLoaded = false;
  let labels: SubjectLabel[] | null = null;
  if (identity.state === 'signed-in') {
    const entryPromise = readSubjectSlotEntry(client, subjectId, identity.authorization, {
      exposure: identity.exposure,
    });
    const collectionPromise =
      loadCollections && identity.subject
        ? readCollections(
            client,
            identity.subject,
            identity.authorization,
            undefined,
            {
              subjectId,
              ...(subjectType ? { subjectType } : {}),
            },
            locale,
          ).then(
            (value) => ({ loaded: true as const, value }),
            () => ({ loaded: false as const, value: null }),
          )
        : Promise.resolve({ loaded: false as const, value: null });
    const labelsPromise = readSlotLabels(client, subjectId, identity.authorization, identity.exposure);
    const [entryResult, collectionResult, labelsResult] = await Promise.all([
      entryPromise,
      collectionPromise,
      labelsPromise,
    ]);
    entryAvailable = entryResult.state === 'ready';
    entry = entryResult.value;
    presentation = await presentSubjectSlotEntry(
      identity,
      subjectId,
      entry,
      subjectType ?? entryResult.value?.subject?.type,
      locale,
    );
    collectionsLoaded = collectionResult.loaded;
    collections = collectionResult.value?.collections ?? null;
    collectionsNext = collectionResult.value?.next ?? null;
    labels = labelsResult.labels;
  }
  return {
    session: identity.state,
    csrfToken: identity.csrfToken,
    ...presentation,
    entryAvailable,
    entry,
    publicCollections: publicResult.available ? publicResult.collections : null,
    publicCollectionsNext: publicResult.next,
    publicCollectionsCount: publicResult.available ? publicResult.count : publicCountOf(undefined),
    collectionsLoaded,
    collections,
    collectionsNext,
    ...labelPresentation(labels, labelResult, labelUndo),
  };
}
