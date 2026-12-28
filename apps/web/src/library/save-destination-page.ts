import type { KernelClient } from '@rezics/client';
import { loadSubjectLibraryCollections } from './subject-collection-journey/chooser-read';
import { privateReaderFingerprint } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';

/** One active owner page from the Library chooser. Never open the Collections or copy their members. */
export async function loadSaveDestinationPage(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  subject: string,
  cursor?: string,
  subjectId?: string,
  title?: string,
) {
  const search = subjectId || title ? { ...(subjectId ? { subjectId } : {}), ...(title ? { title } : {}) } : undefined;
  const page = await loadSubjectLibraryCollections(client, request, env, cursor, search);
  if (!page.provenance || page.provenance.viewer !== subject || !page.provenance.csrfToken)
    return { state: 'failed' } as const;
  if (page.state === 'expired') return { state: 'expired' } as const;
  if (page.state !== 'loaded' || !page.collections || (cursor && cursor === page.next))
    return { state: 'failed' } as const;

  return {
    state: 'loaded' as const,
    readerOrigin: { subject, csrfFingerprint: await privateReaderFingerprint(page.provenance.csrfToken) },
    destinations: page.collections.flatMap(
      ({ curatorAccountId, membershipKind, builtinKind, id, title, visibility, previewSubjectId }) => {
        if (curatorAccountId !== subject || membershipKind !== 'curated' || builtinKind !== undefined || !visibility)
          return [];
        // The Library chooser substitutes the ID when there is no title. Leave localization to the dialog.
        return [
          {
            id,
            visibility,
            title: title === id || !title.trim() ? '' : title,
            ...(subjectId && previewSubjectId === subjectId ? { included: true as const } : {}),
          },
        ];
      },
    ),
    next: page.next ?? null,
  };
}
