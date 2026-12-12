import { Compass } from 'lucide-react';
import type { MyRealmsPage } from '../../community/realm-page-model';
import type { MyRealmsVisit } from '../../community/my-realms-caller';
import { requirePrivatePageAccess } from '../../session/guard';
import { loadPrivatePage } from '../../session/private-page';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute, Link } from '@tanstack/react-router';
import { myRealmsQuery } from '../../community/realm-membership-queries';
import { captureMyRealmsCaller, useMyRealmsInventoryVisit } from '../../community/my-realms-lifetime';
import { MyRealmsCallerHost } from '../../community/my-realms-caller';
import { retireMyRealmsNavigation } from '../../community/my-realms-navigation';
import { ClosedErrorPage } from '../../shell/closed';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/realms/')({
  // A cursor change keeps the inventory visit mounted while the next private caller takes ownership.
  staticData: { publicCache: false, readingWindowSearch: /^cursor$/ },
  beforeLoad: async (context) => ({ sessionAccess: await requirePrivatePageAccess(context) }),
  validateSearch: (search: Record<string, unknown>) =>
    typeof search.cursor === 'string' && search.cursor ? { cursor: search.cursor } : {},
  loaderDeps: ({ search }) => ({ cursor: search.cursor }),
  onLeave: ({ context }) => retireMyRealmsNavigation(context.queryClient),
  loader: async ({ context, deps, abortController }): Promise<{ page: MyRealmsPage; visit: MyRealmsVisit }> =>
    loadPrivatePage(context.sessionAccess, async () => {
      const caller = await captureMyRealmsCaller(context.queryClient, {
        cursor: deps.cursor,
        locale: getLocale(),
        credentialMode: 'session',
      });
      const stopOnAbort = () => caller.retire();
      abortController.signal.addEventListener('abort', stopOnAbort, { once: true });
      try {
        abortController.signal.throwIfAborted();
        const page = await context.queryClient.fetchQuery(myRealmsQuery(deps.cursor, caller));
        abortController.signal.throwIfAborted();
        return { page, visit: caller.acceptLoaderResult(page) };
      } catch (error) {
        caller.retire();
        throw error;
      } finally {
        abortController.signal.removeEventListener('abort', stopOnAbort);
      }
    }),
  head: ({ match }) =>
    pageHead({ title: m.realms_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  errorComponent: MyRealmsErrorPage,
  component: MyRealms,
});

function failureStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const value = error as { status?: unknown; statusCode?: unknown; problem?: { status?: unknown } };
  for (const status of [value.status, value.statusCode, value.problem?.status])
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599) return status;
  return undefined;
}

function canRestartContinuation(error: unknown) {
  if (isPlatformClosedError(error)) return false;
  const status = failureStatus(error);
  return status === undefined || status === 408 || status >= 500;
}

function MyRealmsErrorPage({ error, reset }: { error: unknown; reset?: () => void }) {
  useMyRealmsInventoryVisit();
  const { cursor } = Route.useSearch();
  return (
    <>
      <ClosedErrorPage error={error} {...(reset ? { reset } : {})} />
      {cursor && canRestartContinuation(error) ? (
        <nav aria-label={m.realms_heading()} className="max-w-prose">
          <Link
            to="/realms"
            search={{}}
            className={buttonVariants({
              variant: 'outline',
              className: 'h-auto min-h-7 max-w-full whitespace-normal text-start',
            })}
          >
            {m.realms_first_page()}
          </Link>
        </nav>
      ) : null}
    </>
  );
}

function MyRealms() {
  useMyRealmsInventoryVisit();
  const initial = Route.useLoaderData()! as { page: MyRealmsPage; visit: MyRealmsVisit };
  const { cursor } = Route.useSearch();
  return (
    <div
      data-slot="my-realms-visit"
      className="flex w-full min-w-0 max-w-4xl flex-wrap items-center justify-between gap-x-4 gap-y-2 wrap-anywhere [&>div]:contents [&>div>a]:mb-0 [&>div>a]:min-h-11 [&>div>a]:text-sm [&>div>a]:font-medium"
    >
      <Link
        to="/realms/directory"
        search={{ view: 'all' }}
        preload={false}
        className={buttonVariants({
          variant: 'ghost',
          className: 'h-auto min-h-11 max-w-full whitespace-normal text-start',
        })}
      >
        <Compass aria-hidden="true" />
        {m.realm_directory_heading()}
      </Link>
      <MyRealmsCallerHost key={initial.visit.id} initial={initial} cursor={cursor} />
    </div>
  );
}
