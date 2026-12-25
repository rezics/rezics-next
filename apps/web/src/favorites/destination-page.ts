import type { KernelClient } from '@rezics/client';
import { loadSubjectLibraryCollections } from '../library/subject-slot';
import { privateReaderFingerprint } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';

/** One active owner page from the Library chooser. Never open the Collections or copy their members. */
export async function loadSaveDestinationPage(
  client: KernelClient,
  request: Request,
  env: Partial<SessionEnv>,
  subject: string,
  cursor?: string,
) {
  const page = await loadSubjectLibraryCollections(client, request, env, cursor);
  if (!page.provenance || page.provenance.viewer !== subject || !page.provenance.csrfToken)
    return { state: 'failed' } as const;
  if (page.state === 'expired') return { state: 'expired' } as const;
  if (page.state !== 'loaded' || !page.collections || (cursor && cursor === page.next))
    return { state: 'failed' } as const;

  return {
    state: 'loaded' as const,
    readerOrigin: { subject, csrfFingerprint: await privateReaderFingerprint(page.provenance.csrfToken) },
    destinations: page.collections.flatMap(
      ({ curatorAccountId, membershipKind, builtinKind, id, title, visibility }) => {
        if (curatorAccountId !== subject || membershipKind !== 'curated' || builtinKind !== undefined || !visibility)
          return [];
        // The Library chooser substitutes the ID when there is no title. Leave localization to the dialog.
        return [{ id, visibility, title: title === id || !title.trim() ? '' : title }];
      },
    ),
    next: page.next ?? null,
  };
}
