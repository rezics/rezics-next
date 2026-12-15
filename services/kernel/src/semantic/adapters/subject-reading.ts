import type { Pool } from 'pg';
import type { ContentQueryClient } from '../contract/domain-ports.ts';
import { readPageContext } from '../context.ts';
import { activeRelease, layeredRelease, readRelease, readSubjectRevisionReleases } from '../definition-release-read.ts';
import {
  readCurrentContentDocument,
  type CurrentContentDocumentRuntime,
} from '../../content/adapters/subject-document.ts';
import { nativeContentLifecycle } from './content-lifecycle.ts';
import { readCharacterPublicDocuments } from '../character-public-reading-documents.ts';
import type { Item } from '../item.ts';
import { createSubjectReadingApplication, type SubjectReadingPorts } from '../subject-reading-application.ts';
import type { SubjectReadingApplication } from '../subject-reading-application.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../contract/subject-values.ts';
import { readAnchoredFences, readCurrentSourceFences } from '../fences.ts';
import { readBookDisplayPoint } from '../book-detail-display.ts';
import { readBookRelatedReference } from '../related-subject-read.ts';

/** Native Content and Semantic producers used by the ordinary Subject reading composition. */
export function createNativeSubjectReadingPort(): SubjectReadingPorts {
  const content = nativeContentLifecycle();
  return Object.freeze({
    readBookRelatedReference,
    readBookDisplayPoint,
    async readContextSnapshot(connection, context) {
      if (context === GLOBAL_SUBJECT_CONTEXT) return null;
      return (await readPageContext(connection as Pool, context))?.context ?? null;
    },
    async readPublishedBookSummary(runtime, original, languages, digest, prepareDecisions) {
      const { readPublishedBookSummary } = await import('../book-card-publication-store.ts');
      return readPublishedBookSummary(
        { ...runtime, coLocatedHomes: true },
        original,
        languages,
        digest,
        prepareDecisions,
      );
    },
    async readActiveRelease(connection) {
      const active = await activeRelease(connection as Parameters<typeof activeRelease>[0]);
      return active ? { digest: active.digest, release: active.release } : null;
    },
    readRelease(connection, digest) {
      return readRelease(connection as Parameters<typeof readRelease>[0], digest);
    },
    readSubjectRevisionReleases(connection, digest, context, includeActive, observedGlobalHeads) {
      return readSubjectRevisionReleases(
        connection as Parameters<typeof readSubjectRevisionReleases>[0],
        digest,
        context,
        includeActive,
        observedGlobalHeads,
      );
    },
    layerRelease(connection, release, context) {
      return layeredRelease(connection as Parameters<typeof layeredRelease>[0], release, context);
    },
    readCurrentDocument(runtime, document) {
      const contentRuntime: CurrentContentDocumentRuntime = {
        pool: runtime.pool,
        access: runtime.access,
        routeKey: runtime.routeKey,
        now: () => runtime.clock().getTime(),
      };
      return readCurrentContentDocument(contentRuntime, {
        id: document,
        actor: runtime.actor,
        deadline: runtime.deadline,
      });
    },
    readCharacterDocuments(runtime, subject, release, locale) {
      return readCharacterPublicDocuments(
        {
          pool: runtime.pool,
          access: runtime.access,
          routeKey: runtime.routeKey,
          now: () => runtime.clock().getTime(),
        },
        subject as Item,
        release,
        { actor: runtime.actor, deadline: runtime.deadline },
        locale,
      );
    },
    checkCover(connection, media) {
      return content.checkCover(connection as ContentQueryClient, media);
    },
    checkCovers(connection, media) {
      return content.checkCovers(connection as ContentQueryClient, media);
    },
    readCoverFences(connection, tuples) {
      return readCurrentSourceFences(connection as ContentQueryClient, tuples);
    },
    readAnchoredCoverFences(connection, partition, tuples) {
      return readAnchoredFences(connection as Pool, partition, tuples);
    },
    importedTupleRoute(routeKey, source, externalId) {
      return content.importedTupleRoute(routeKey, source, externalId);
    },
  });
}

let installedApplication: SubjectReadingApplication | undefined;

export function isInstalledSubjectReadingApplication(application: SubjectReadingApplication): boolean {
  return application === installedApplication;
}

/** Install the process's native reading application once for compatibility clients and composed hosts. */
export function installNativeSubjectReadingApplication(
  create: () => SubjectReadingApplication,
): SubjectReadingApplication {
  installedApplication ??= create();
  return installedApplication;
}

/** Compatibility clients share the application installed by composition, creating it lazily for old hosts. */
export function nativeSubjectReadingApplication(): SubjectReadingApplication {
  return installNativeSubjectReadingApplication(() =>
    createSubjectReadingApplication(createNativeSubjectReadingPort()),
  );
}
