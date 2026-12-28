import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { productAnchor } from '../../product-entry-navigation';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  BookMarked,
  BookOpen,
  ChevronRight,
  FilePlus2,
  History,
  LibraryBig,
  ListChecks,
  MessagesSquare,
  RotateCcw,
  TextQuote,
} from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import type { locales } from '../../paraglide/runtime.js';
import { SubjectMeta, localizedLabel } from '../../search/results';
import { hitCalendarDate } from '../../search/release-search-date';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import type { HeaderSearchPreset, ListSearch } from '../../search/header-search/types';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../../shell/history-return-focus';
import { useOperation } from '../../session/reader';
import { PageHeading } from '../../shell/page-heading';
import { ShellPathLink } from '../../shell/path-link';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { CatalogueLists } from '../pages/home-catalogue';
import type { RoutePageLoad } from '../pages/route';
import { usePageVisitHost } from '../pages/visit-host-port';
import { catalogueIsbn } from '../../books/catalogue/isbn-intake';
import { IsbnComparison } from './encyclopedia-isbn';
import { EncyclopediaCitations } from './encyclopedia-citations';
import { EncyclopediaLabels } from './encyclopedia-labels';
import { subjectSearchHref, lookupEntries } from '../../search/header-search/subject-lookup';

type Locale = (typeof locales)[number];

const action =
  'inline-flex ui-touch-target min-h-9 min-w-0 max-w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm font-medium wrap-anywhere whitespace-normal hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-4 [&_svg]:shrink-0';
const primary = cn(buttonVariants({ size: 'sm' }), 'ui-control-sm');

type ChosenEntry = { id: string; label: string; type: string; year: number | undefined };
type EntryOrigin = { key: string; href: string; current(): boolean; entry: ChosenEntry };
const origins = new WeakMap<AnyRouter, EntryOrigin>();

function EntryLookup({
  locale,
  signedIn,
  editor,
  disabled,
  current,
}: {
  locale: Locale;
  signedIn: boolean;
  editor: { reader: string; csrfToken: string } | null;
  disabled: boolean;
  current: () => boolean;
}) {
  const router = useRouter();
  const owner = editor?.reader;
  const [entry, setEntry] = useState<ChosenEntry | undefined>(() => {
    const origin = origins.get(router);
    const here = router.state.location;
    return !disabled && origin?.current() && origin.key === here.state.__TSR_key && origin.href === here.publicHref
      ? origin.entry
      : undefined;
  });
  const [query, setQuery] = useState(entry?.label ?? '');
  const [comparison, setComparison] = useState<{ isbn: string; query: string; key: number }>();
  const submission = useRef(0);
  const [exact, setExact] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const actions = useRef<HTMLElement>(null);
  const read = useRef<HTMLAnchorElement>(null);
  const chose = useRef(false);
  const options = { locale };

  const remember = useCallback(
    (hit: ChosenEntry) => {
      const { state, publicHref } = router.state.location;
      if (state.__TSR_key) origins.set(router, { key: state.__TSR_key, href: publicHref, current, entry: hit });
    },
    [router, current],
  );

  useLayoutEffect(() => {
    origins.delete(router);
    if (!entry || !actions.current || !current()) return;
    if (chose.current) read.current?.focus();
    else restoreHistoryReturnFocus(router, 'encyclopedia', actions.current, owner);
    chose.current = false;
  }, [router, entry, current, owner]);

  useRegisterHeaderSearchPreset(
    useMemo<HeaderSearchPreset>(
      () => ({
        isCurrent: current,
        list: {
          query,
          disabled,
          label: m.wikidesk_find({}, { locale }),
          scopeLabel: m.wikidesk_title({}, { locale }),
          placeholder: m.wikidesk_placeholder({}, { locale }),
          // Exact lookups only run on submit. Keep pasted source addresses out of prefix search.
          ...(!exact && {
            subjects: {
              load: lookupEntries,
              select(hit, types) {
                if (!current()) return;
                setComparison(undefined);
                const next = {
                  id: hit.id,
                  label: localizedLabel(hit.labels, locale).text,
                  type: localizedLabel(types[hit.type] ?? {}, locale).text,
                  year: hitCalendarDate(hit.facts)?.year ?? undefined,
                };
                if (!signedIn) {
                  const href = subjectHref(next, locale).href;
                  if (rememberHistoryReturnTarget(router, 'encyclopedia', href, owner)) remember(next);
                  void router.navigate({ href });
                  return;
                }
                chose.current = true;
                setQuery(next.label);
                setEntry(next);
              },
            } satisfies NonNullable<ListSearch['subjects']>,
          }),
          onDraftChange(draft, field) {
            setExact(!!field && catalogueIsbn(draft) !== undefined);
            input.current = field;
            setComparison((prior) => (field && draft === prior?.query ? prior : undefined));
            setEntry((selected) => (field && draft === selected?.label ? selected : undefined));
          },
          onSubmit(text) {
            if (!current()) return;
            const isbn = catalogueIsbn(text);
            if (isbn !== undefined) {
              setEntry(undefined);
              setQuery(text);
              setComparison({ isbn: isbn ?? '', query: text, key: ++submission.current });
              return;
            }
            setComparison(undefined);
            if (!text.trim()) {
              setEntry(undefined);
              setQuery('');
              return;
            }
            const href = subjectSearchHref(locale, text);
            if (href) void router.navigate({ href });
          },
        },
      }),
      [locale, query, exact, current, disabled, router, signedIn, owner, remember],
    ),
  );
  const selection = editor && {
    ...editor,
    id: entry?.id,
    locale,
    current,
    returnToLookup: () => input.current?.focus(),
  };
  function guardVisit(event: MouseEvent) {
    if (!current()) event.preventDefault();
  }
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!entry || !rememberHistoryReturnFocus(router, 'encyclopedia', event, owner)) return;
    event.preventDefault();
    remember(entry);
    void router.navigate({ href: event.currentTarget.getAttribute('href')! });
  }
  function destination(href: string) {
    const target = productAnchor(router, href);
    if (target !== href) return { href: target };
    return { href, 'data-history-return-key': href, onClick: open };
  }
  return (
    <div
      className="min-w-0 space-y-3 empty:hidden"
      onClickCapture={guardVisit}
      onAuxClickCapture={guardVisit}
      onContextMenuCapture={guardVisit}
    >
      {comparison && !disabled && (
        <IsbnComparison
          key={comparison.key}
          isbn={comparison.isbn}
          locale={locale}
          guest={!signedIn}
          reader={owner ?? null}
          csrf={editor?.csrfToken ?? ''}
          current={current}
        />
      )}
      {entry && (
        <nav ref={actions} aria-label={m.wikidesk_find({}, options)} className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-xl font-semibold wrap-anywhere">
              <bdi>{entry.label}</bdi>
            </h2>
            <SubjectMeta
              type={{ text: entry.type }}
              year={entry.year}
              locale={locale}
              className="text-sm text-muted-foreground wrap-anywhere"
            />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <a ref={read} className={primary} {...destination(subjectHref(entry, locale).href)}>
              <BookOpen aria-hidden="true" />
              {m.wikidesk_read({}, options)}
            </a>
            <a className={action} {...destination(subjectViewHref(entry, locale, 'discussion'))}>
              <MessagesSquare aria-hidden="true" />
              {m.subject_discussion({}, options)}
            </a>
            <a className={action} {...destination(subjectViewHref(entry, locale, 'changes'))}>
              <History aria-hidden="true" />
              {m.changes_title({}, options)}
            </a>
            <a className={action} {...destination(subjectViewHref(entry, locale, 'sources'))}>
              <TextQuote aria-hidden="true" />
              {m.subject_sources({}, options)}
            </a>
            {signedIn && (
              <a className={action} {...destination(subjectViewHref(entry, locale, 'details') + '#candidate-review')}>
                <ListChecks aria-hidden="true" />
                {m.candidate_entry({}, options)}
              </a>
            )}
          </div>
        </nav>
      )}
      {selection && (
        <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
          <EncyclopediaCitations {...selection} />
          <EncyclopediaLabels {...selection} />
        </div>
      )}
    </div>
  );
}

function GuideLink({ locale }: { locale: Locale }) {
  return (
    <ShellPathLink className={action} href={`/${locale}/catalogue/definitions`} path="/catalogue/definitions">
      <BookOpen aria-hidden="true" />
      {m.guide_title({}, { locale })}
    </ShellPathLink>
  );
}

function EditorialLinks({ locale }: { locale: Locale }) {
  const create = useOperation('subject.create');
  const review = useOperation('provider_review.list');
  const following = useOperation('follow.list');
  const options = { locale };
  return (
    <nav className="flex min-w-0 flex-wrap gap-x-2 gap-y-1" aria-label={m.contribute_title({}, options)}>
      {following && (
        <a className={action} href={`/${locale}/library/following?kind=subject`}>
          <BookMarked aria-hidden="true" />
          {m.rwfollowdesk_title({}, options)}
        </a>
      )}
      {review && (
        <ShellPathLink className={action} href={`/${locale}/imports/review`} path="/imports/review">
          <ListChecks aria-hidden="true" />
          {m.prq_title({}, options)}
          <ChevronRight className="ms-auto rtl:rotate-180" aria-hidden="true" />
        </ShellPathLink>
      )}
      {create && (
        <ShellPathLink className={action} href={`/${locale}/catalogue/new`} path="/catalogue/new">
          <FilePlus2 aria-hidden="true" />
          {m.contribute_create({}, options)}
        </ShellPathLink>
      )}
      <ShellPathLink className={action} href={`/${locale}/my/contexts`} path="/my/contexts">
        <LibraryBig aria-hidden="true" />
        {m.ctxw_title({}, options)}
      </ShellPathLink>
      <ShellPathLink className={action} href={`/${locale}/my/withdrawn-proposals`} path="/my/withdrawn-proposals">
        <RotateCcw aria-hidden="true" />
        {m.proposal_recovery_find({}, options)}
      </ShellPathLink>
    </nav>
  );
}

/** The chooser is ephemeral. Public lists survive a change of visitor, search results do not. */
export function Encyclopedia({ locale, result }: { locale: Locale; result: RoutePageLoad }) {
  const host = usePageVisitHost();
  const session = host.useSessionObservation();
  const visit = host.useBrowserObservation();
  const signedIn = session.state === 'signed-in' && !!visit.reader && visit.reader === session.subject;
  // Anonymous observations share generation zero. A replacement still retires the draft and any selected row.
  const lookup = useRef({ isCurrent: visit.current, id: 0 });
  if (lookup.current.isCurrent !== visit.current && !lookup.current.isCurrent())
    lookup.current = { isCurrent: visit.current, id: lookup.current.id + 1 };
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <PageHeading>{m.wikidesk_title({}, { locale })}</PageHeading>
        <GuideLink locale={locale} />
      </div>
      <EntryLookup
        key={JSON.stringify([locale, session.state, visit.reader, visit.generation, signedIn, lookup.current.id])}
        locale={locale}
        signedIn={signedIn}
        editor={signedIn && session.csrfToken ? { reader: visit.reader, csrfToken: session.csrfToken } : null}
        disabled={!signedIn && (session.state !== 'signed-out' || !!visit.reader)}
        current={visit.current}
      />
      {signedIn && <EditorialLinks locale={locale} />}
      <CatalogueLists directory result={result} locale={locale} hostHref={`/${locale}/catalogue`} />
    </div>
  );
}
