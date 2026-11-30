import { NewThreadComposition } from '../../threads/new-thread-composition';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import type { QueryClient } from '@tanstack/react-query';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { readNewThreadPage } from '../../threads/reads';
import {
  observeThreadCreationReader,
  threadCreationReaderObservationMatches,
  threadCreationPreset,
  type ThreadCreationReaderAdmission,
} from '../../threads/thread-creation-lifetime';

export const Route = createFileRoute('/boards/$id_/new')({
  beforeLoad: requireSignedIn,
  loader: ({ params, context }) =>
    loadAdmittedNewThreadPage(context.queryClient, params.id, (expectedReaderSubject) =>
      readNewThreadPage({ data: { id: params.id, expectedReaderSubject } }),
    ),
  validateSearch: threadCreationPreset,
  head: ({ loaderData, match }) =>
    pageHead(
      { title: loaderData?.board.title ?? m.thread_new_heading(), robots: 'noindex, nofollow' },
      pageHeadContext(match.pathname),
    ),
  component: NewThreadPage,
});

export async function loadAdmittedNewThreadPage(
  client: QueryClient,
  id: string,
  read: (expectedReaderSubject: string) => Promise<Awaited<ReturnType<typeof readNewThreadPage>>>,
): Promise<Awaited<ReturnType<typeof readNewThreadPage>> & { readerAdmission: ThreadCreationReaderAdmission }> {
  const observation = observeThreadCreationReader(client);
  if (!observation) throw notFound();
  const page = await read(observation.subject);
  if (
    page.board.id !== id ||
    page.readerSubject !== observation.subject ||
    !threadCreationReaderObservationMatches(client, observation, page.readerSubject)
  )
    throw notFound();
  return { ...page, readerAdmission: { observation, actualSubject: page.readerSubject } };
}

function NewThreadPage() {
  const { board, idempotencyKey, readerAdmission } = Route.useLoaderData();
  const { subject: presetSubject, subjectTitle: presetSubjectTitle, returnTo } = Route.useSearch();
  return (
    <NewThreadComposition
      board={board}
      idempotencyKey={idempotencyKey}
      readerAdmission={readerAdmission}
      {...(returnTo ? { returnTo } : {})}
      {...(presetSubject ? { presetSubject } : {})}
      {...(presetSubjectTitle ? { presetSubjectTitle } : {})}
    />
  );
}
