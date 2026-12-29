import { CommunityRouteNotFound, readCommunityRoute } from '../../community/protected-route';
import { cachedBrowserSession } from '../../session/browser-state';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { threadPageQuery } from '../../threads/thread-queries';
import { mixedFeedSubjectId } from '../../features/pages/subject-community-navigation';
import { threadPageHead } from '../../threads/thread-head';
import {
  rememberThreadSlug,
  rememberedThreadSlug,
  sameThreadSlug,
  slugMatches,
  threadLocation,
  threadSearch,
  threadTitle,
} from '../../threads/thread-href';
import { runThreadPageQuery, ThreadPageCaller, type ThreadPageRouteIdentity } from '../../threads/thread-page-caller';
import { ThreadPage, ThreadPostOrigin, ThreadRouteError } from '../../threads/thread-page-view';
import { useInboxPostReturn } from '../../inbox/inbox-post-return';
import { UnavailableInboxPost } from '../../threads/thread-page-error';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/threads/$id_/$slug')({
  staticData: { publicCache: true },
  validateSearch: threadSearch,
  loaderDeps: ({ search }) => threadSearch(search),
  loader: ({ params, deps, context }) => {
    const browserSession =
      context.credentialMode === 'anonymous' && typeof window !== 'undefined'
        ? cachedBrowserSession(context.queryClient)
        : undefined;
    const subject = browserSession?.state === 'signed-in' ? (browserSession.subject ?? undefined) : undefined;
    const credentialMode = subject ? 'session' : context.credentialMode;
    return readCommunityRoute(context.queryClient, credentialMode, async (mode, reader = subject) => {
      const known = rememberedThreadSlug(params.id);
      const expectedSlug = known !== undefined && slugMatches(params.slug, known) ? undefined : params.slug;
      const feedSubjectId = mixedFeedSubjectId(deps.subjectReturn, getLocale(), params.id);
      const query = threadPageQuery(
        params.id,
        deps.cursor,
        mode,
        expectedSlug,
        deps.post,
        reader,
        deps.sort,
        feedSubjectId,
      );
      const identity: ThreadPageRouteIdentity = {
        id: params.id,
        ...(deps.cursor === undefined ? {} : { cursor: deps.cursor }),
        ...(deps.sort ? { sort: deps.sort } : {}),
        ...(deps.post === undefined ? {} : { post: deps.post }),
        slug: params.slug,
        locale: getLocale(),
        credentialMode: mode,
      };
      const caller = ThreadPageCaller.capture(context.queryClient, identity, expectedSlug, query.queryKey);
      const page = await runThreadPageQuery(context.queryClient, caller, query, (guarded) =>
        feedSubjectId
          ? context.queryClient.fetchQuery({ ...guarded, staleTime: 0 })
          : context.queryClient.ensureQueryData(guarded),
      );
      caller.assertReadCurrent();
      if ('redirect' in page) {
        if (mode === 'anonymous') rememberThreadSlug(page.redirect.id, page.redirect.title);
        caller.assertReadCurrent();
        const href = threadLocation(
          getLocale(),
          page.redirect,
          deps.cursor,
          deps.post,
          {
            ...(deps.historyReturn ? { token: deps.historyReturn } : {}),
            ...(deps.historyRevision ? { revisionId: deps.historyRevision } : {}),
          },
          deps.placeReturn,
          deps.pollReturn,
          deps.subjectReturn,
          deps.sort,
          deps.board,
          deps.video,
        );
        caller.assertReadCurrent();
        caller.retireFromRouteChange();
        throw redirect(
          mode === 'anonymous'
            ? { href, statusCode: 301 }
            : { href, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } },
        );
      }
      const title = threadTitle(page.thread);
      caller.assertReadCurrent();
      if (mode === 'anonymous') rememberThreadSlug(page.thread.id, title);
      caller.assertReadCurrent();
      if (!sameThreadSlug(params.slug, title)) {
        const href = threadLocation(
          getLocale(),
          { id: page.thread.id, title },
          deps.cursor,
          deps.post,
          {
            ...(deps.historyReturn ? { token: deps.historyReturn } : {}),
            ...(deps.historyRevision ? { revisionId: deps.historyRevision } : {}),
          },
          deps.placeReturn,
          deps.pollReturn,
          deps.subjectReturn,
          deps.sort,
          deps.board,
          deps.video,
        );
        caller.assertReadCurrent();
        caller.retireFromRouteChange();
        throw redirect(
          mode === 'anonymous'
            ? { href, statusCode: 301 }
            : { href, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } },
        );
      }
      return {
        ...page,
        callerAdmission: caller.admission,
        indexable:
          mode === 'anonymous' &&
          !deps.sort &&
          deps.cursor === undefined &&
          deps.post === undefined &&
          deps.pollReturn === undefined &&
          page.thread.availability === 'available' &&
          page.thread.firstPost.availability === 'available',
      };
    });
  },
  head: ({ loaderData }) =>
    loaderData?.callerAdmission.identity.credentialMode === 'anonymous'
      ? threadPageHead(loaderData)
      : { meta: [{ name: 'robots', content: 'noindex, follow' }] },
  notFoundComponent: function ThreadNotFound(props) {
    const control = useInboxPostReturn();
    const { post } = Route.useSearch();
    if (control && post)
      return (
        <CommunityRouteNotFound {...props}>
          <UnavailableInboxPost back={control} title={m.thread_post_notice_discussion_unavailable()} />
        </CommunityRouteNotFound>
      );
    return (
      <>
        {control}
        <CommunityRouteNotFound {...props} />
      </>
    );
  },
  component: function Thread() {
    const { post } = Route.useSearch();
    const control = useInboxPostReturn();
    return (
      <ThreadPostOrigin value={post && control ? { postId: post, control } : null}>
        <ThreadPage />
      </ThreadPostOrigin>
    );
  },
  errorComponent: function ThreadError(props) {
    const control = useInboxPostReturn();
    return (
      <>
        {control}
        <ThreadRouteError {...props} fromInbox={Boolean(control)} />
      </>
    );
  },
});
