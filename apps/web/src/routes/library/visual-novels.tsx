import { createFileRoute } from '@tanstack/react-router';
import { prepareExposure } from '../../kernel/exposure';
import { useLibraryApplication, useLibraryWorkspaceAdmission, useSession } from '../../library/application';
import { VisualNovelShelf } from '../../library/game-backlog/visual-novels';
import { LibraryPageStatus, LibrarySignInLink } from '../../library/page-status';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/library/visual-novels')({
  beforeLoad: async ({ context }) => {
    await prepareExposure(context.queryClient);
  },
  head: ({ match }) =>
    pageHead(
      { title: m.library_playlog_visual_novels(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: VisualNovelLibrary,
});

const operations = ['library_entry.list', 'progress_session.list'] as const;

function VisualNovelLibrary() {
  const locale = getLocale();
  const session = useSession();
  const location = useLibraryApplication().useReaderAddress(null, undefined, locale);
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const viewer = value.subject;
  const credential = session.csrfToken;
  const address = `/${locale}/library/visual-novels`;
  if (
    !viewer ||
    !credential ||
    session.state !== 'signed-in' ||
    viewer !== session.subject ||
    !operations.every((operation) => store.allowed(operation))
  ) {
    return (
      <LibraryPageStatus title={m.library_playlog_visual_novels()} locale={locale}>
        {session.state === 'signed-out' ? (
          <LibrarySignInLink pathname={address} />
        ) : (
          <p role="status">
            {session.state === 'unknown' ? m.library_dynamic_retry_pending() : m.library_dynamic_unavailable()}
          </p>
        )}
      </LibraryPageStatus>
    );
  }
  return (
    <VisualNovelShelf
      key={JSON.stringify([address, location.key, value.viewer, value.observation?.id, value.dispatch])}
      viewer={viewer}
      credential={credential}
      current={() =>
        location.isCurrent() && store.read() === value && store.headers(viewer)?.['x-csrf-token'] === credential
      }
    />
  );
}
