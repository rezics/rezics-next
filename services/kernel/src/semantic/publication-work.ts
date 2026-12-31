import { startPageService, type WorkContext } from '../work/registry.ts';
import type { SubjectPagePublication } from './subject-page-publication.ts';

/** The native claim, lease and checkpoint own recovery. Stop between pages
 * without putting an observer or a second copy of the work in the SDK. */
export function registerSubjectPagePublicationWork(context: WorkContext, publication: SubjectPagePublication) {
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'semantic_subject_page_repair', activeMs: 1, idleMs: 100, retryMs: 1_000 },
      async () => !(await publication.step({ limit: 32 })).done,
    ),
  );
}
