import { returnToShelf } from '../../library/shelf/shelf-return';
import { createFileRoute, useLocation, useRouter } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { useRef } from 'react';
import { prepareExposure, useOperationAdmission } from '../../kernel/exposure';
import { readLibraryEntryVisit } from '../../library/entry-server';
import { libraryEntryTitle } from '../../library/entry-title';
import { LibraryPageStatus, LibrarySignInLink } from '../../library/page-status';
import { PersonalToolReturn, personalToolLink } from '../../library/personal-tool-return';
import { validateShelfSearch, type ShelfSearch } from '../../library/shelf/shelf-params';
import { rowRatio, SubjectCover } from '../../library/subject-row';
import { subjectSlotReturnTo } from '../../library/subject-slot-return-context';
import { SubjectLibrarySlot } from '../../library/subject-slot-view';
import { displayLibraryTitle, LibraryTitle } from '../../library/title';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { requireSignedIn } from '../../session/guard';
import { useReaderCurrentOrigin } from '../../session/reader';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';
import { ShellPathLink } from '../../shell/path-link';

declare module '@tanstack/react-router' {
  interface HistoryState {
    libraryShelfReturn?: { viewer: string; subjectId: string; locale: string; view: ShelfSearch };
    librarySubjectReturnTo?: string;
  }
}

const entryReads = ['library_entry.get'] as const;

export const Route = createFileRoute('/library/entries/$subjectId')({
  beforeLoad: async (args) => {
    await requireSignedIn(args);
    await prepareExposure(args.context.queryClient);
  },
  loader: ({ params, abortController }) =>
    readLibraryEntryVisit({
      data: { subjectId: params.subjectId, locale: getLocale() },
      signal: abortController.signal,
    }),
  staleTime: 0,
  gcTime: 0,
  head: ({ match, loaderData }) =>
    pageHead(
      {
        title:
          loaderData?.state === 'ready'
            ? libraryEntryTitle(loaderData.subject.type, loaderData.locale)
            : m.library_entry_management_generic(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  component: EntryRoute,
});

function EntryRoute() {
  const loaded = Route.useLoaderData();
  const { subjectId } = Route.useParams();
  const locale = getLocale();
  const location = useLocation();
  const router = useRouter();
  const path = `/library/entries/${subjectId}`;
  const provenance = loaded.state === 'ready' ? loaded.data.provenance : undefined;
  const origin = useReaderCurrentOrigin(path, entryReads, provenance?.viewer);
  const admission = useOperationAdmission('library_entry.get');
  const accepted = useRef<{ readId: string; lifetime: string } | null>(null);
  const session = origin.session;
  const signedOut = session.state === 'signed-out' || loaded.state === 'signed-out';
  const address = `/${locale}${path}`;
  const requested = location.pathname.replace(/\/$/, '');
  const sameViewer =
    session.state === 'signed-in' &&
    session.subject === provenance?.viewer &&
    session.csrfToken === provenance?.csrfToken;
  const loading =
    (requested !== path && requested !== address) ||
    (origin.hydrated && !signedOut && (session.state === 'unknown' || (sameViewer && admission === 'unknown')));

  // A retained match must not revive this read after an account switch or a revoked gate.
  const lifetime = origin.lifetime(0);
  if (origin.hydrated && provenance && accepted.current?.readId !== provenance.readId && origin.allowed[0]) {
    accepted.current = { readId: provenance.readId, lifetime };
  }
  if (
    loading ||
    signedOut ||
    loaded.state !== 'ready' ||
    loaded.subject.id !== subjectId ||
    loaded.locale !== locale ||
    !provenance?.readId ||
    provenance.subjectId !== subjectId ||
    provenance.viewer !== origin.subject ||
    (origin.hydrated &&
      (!sameViewer || admission !== 'available' || !origin.allowed[0] || accepted.current?.lifetime !== lifetime))
  ) {
    return (
      <LibraryPageStatus title={m.library_entry_management_generic()} locale={locale}>
        {loading ? (
          <p role="status">{m.library_rich_entry_loading()}</p>
        ) : signedOut ? (
          <LibrarySignInLink pathname={address} />
        ) : (
          <>
            <p role="alert">
              {loaded.state === 'closed' || admission === 'denied'
                ? m.library_subject_closed()
                : m.library_rich_entry_unavailable()}
            </p>
            <a href={address} className={personalToolLink}>
              {m.library_entry_management_refresh()}
            </a>
          </>
        )}
      </LibraryPageStatus>
    );
  }

  const { subject, data } = loaded;
  const work = { id: subjectId, type: subject.type, label: displayLibraryTitle(subject.label, locale).text };
  const source = origin.hydrated ? location.state : undefined;
  const shelf = source?.libraryShelfReturn;
  const fromShelf =
    shelf && shelf.viewer === origin.subject && shelf.subjectId === subjectId && shelf.locale === locale && shelf.view
      ? validateShelfSearch(shelf.view)
      : undefined;
  const returnTo = subjectSlotReturnTo(
    typeof source?.librarySubjectReturnTo === 'string' ? source.librarySubjectReturnTo : undefined,
    work,
    locale,
  );
  const target = new URL(returnTo, 'https://rezics.invalid');
  const workLink = {
    href: returnTo,
    path: target.pathname.startsWith(`/${locale}/`)
      ? (target.pathname.slice(locale.length + 1) as `/${string}`)
      : undefined,
    search: Object.fromEntries(target.searchParams),
  };
  return (
    <section aria-labelledby="entry-title" className="mx-auto w-full min-w-0 max-w-2xl space-y-6 pb-12">
      {fromShelf && shelf ? (
        <PersonalToolReturn
          locale={locale}
          view={fromShelf}
          onClick={(event) => returnToShelf(router, shelf.viewer, event)}
        />
      ) : null}
      <header className="flex min-w-0 items-center gap-4 sm:gap-6">
        <SubjectCover subject={subject} ratio={rowRatio([subject])} priority />
        <div className="min-w-0 space-y-1">
          <ShellPathLink {...workLink} className={`${personalToolLink} max-w-full text-base`}>
            {!fromShelf && (
              <>
                <ArrowLeftIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
                <span className="sr-only">{m.library_entry_management_back()} </span>
              </>
            )}
            <span className="min-w-0 wrap-anywhere">
              <LibraryTitle label={subject.label} locale={locale} />
            </span>
          </ShellPathLink>
          <PageHeading id="entry-title">{libraryEntryTitle(subject.type, locale)}</PageHeading>
        </div>
      </header>
      <SubjectLibrarySlot key={subjectId} presentation="manage" subject={work} locale={locale} data={data} />
    </section>
  );
}
