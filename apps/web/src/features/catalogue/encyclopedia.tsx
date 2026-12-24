import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { useRouter } from '@tanstack/react-router';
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
import { useId, useRef, useState, type MouseEvent } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import type { locales } from '../../paraglide/runtime.js';
import { SubjectMeta } from '../../search/results';
import { searchPageHref } from '../../search/search-address';
import { suggestionErrorState, validSuggestionText } from '../../search/typeahead';
import { useOperation } from '../../session/reader';
import { PageHeading } from '../../shell/page-heading';
import { ShellPathLink } from '../../shell/path-link';
import { subjectHref, subjectViewHref } from '../../subject/subject-href';
import { CatalogueLists } from '../pages/home-catalogue';
import type { RoutePageLoad } from '../pages/route';
import { usePageVisitHost } from '../pages/visit-host-port';
import { EncyclopediaCitations } from './encyclopedia-citations';
import { EncyclopediaLabels } from './encyclopedia-labels';
import { encyclopediaSearchHref, lookupEntries } from './encyclopedia-lookup';

type Locale = (typeof locales)[number];

const action =
  'inline-flex ui-touch-target min-h-9 min-w-0 max-w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm font-medium wrap-anywhere whitespace-normal hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-4 [&_svg]:shrink-0';
const primary = cn(buttonVariants({ size: 'sm' }), 'ui-control-sm');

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
  const router = useRouter({ warn: false });
  const [hit, setHit] = useState<EntityPickerSubject>();
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const label = useId();
  const picker = useRef<HTMLDivElement>(null);
  const returnToLookup = () => picker.current?.querySelector('input')?.focus();
  const options = { locale };
  const selection = editor && { ...editor, id: hit?.id, locale, current, returnToLookup };
  const entry = !disabled && hit && { id: hit.id, label: hit.title };
  const href = disabled || !draft.trim() ? searchPageHref(locale) : encyclopediaSearchHref(locale, draft);
  const prefix = draft.trim();
  const status = disabled
    ? m.search_suggestions_unavailable({}, options)
    : prefix && !href
      ? m.search_query_limit_error({}, options)
      : prefix && !validSuggestionText(prefix)
        ? m.search_suggestions_invalid({}, options)
        : notice;
  function guardVisit(event: MouseEvent) {
    if (!current()) event.preventDefault();
  }
  return (
    <section
      className="min-w-0 space-y-3"
      aria-labelledby={label}
      onClickCapture={guardVisit}
      onAuxClickCapture={guardVisit}
      onContextMenuCapture={guardVisit}
    >
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_fit-content(55%)] items-center gap-x-2 gap-y-1">
        <h2 id={label} className="flex min-h-11 items-center text-lg font-semibold wrap-anywhere">
          {m.wikidesk_find({}, options)}
        </h2>
        {!disabled && (
          <div
            ref={picker}
            className="col-span-full row-start-2 min-w-0"
            onChange={(event) => {
              if (!(event.target instanceof HTMLInputElement) || !current()) return;
              // The picker owns its input. Retire old destinations immediately, before its next debounced read.
              setHit(undefined);
              setNotice('');
              setDraft(event.target.value);
            }}
          >
            <EntityPicker
              label={m.wikidesk_find({}, options)}
              placeholder={m.wikidesk_placeholder({}, options)}
              src={coverSrc}
              search={async (text, signal) => {
                if (!current() || signal.aborted) return [];
                setNotice('');
                try {
                  const rows = await lookupEntries(text, locale, signal, current);
                  if (current() && !signal.aborted) setNotice(rows.length ? '' : m.search_no_suggestions({}, options));
                  return rows;
                } catch (error) {
                  if (current() && !signal.aborted) {
                    const failure = suggestionErrorState(error);
                    setNotice(
                      failure === 'credentials'
                        ? m.search_suggestions_credentials({}, options)
                        : failure === 'closed'
                          ? m.discovery_closed({}, options)
                          : m.search_suggestions_unavailable({}, options),
                    );
                  }
                  throw error;
                }
              }}
              onValueChange={([selected]) => {
                if (!current()) return;
                setHit(selected);
                if (selected) {
                  setDraft(selected.title);
                  setNotice('');
                }
              }}
            />
          </div>
        )}
        {href && (
          <a
            className={cn(action, 'col-start-2 row-start-1 text-primary underline underline-offset-4')}
            href={href}
            onClick={(event) => {
              if (
                !router ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey
              )
                return;
              event.preventDefault();
              void router.navigate({ href });
            }}
          >
            {disabled || draft.trim() ? m.header_search_global({}, options) : m.search_heading({}, options)}
          </a>
        )}
      </div>
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {entry && hit ? (
        <nav aria-labelledby={label} className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
          <SubjectMeta
            type={{ text: hit.typeLabel }}
            year={hit.year ?? undefined}
            locale={locale}
            className="w-full text-sm text-muted-foreground wrap-anywhere"
          />
          <a className={primary} href={subjectHref(entry, locale).href}>
            <BookOpen aria-hidden="true" />
            {m.wikidesk_read({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'discussion')}>
            <MessagesSquare aria-hidden="true" />
            {m.subject_discussion({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'changes')}>
            <History aria-hidden="true" />
            {m.changes_title({}, options)}
          </a>
          <a className={action} href={subjectViewHref(entry, locale, 'sources')}>
            <TextQuote aria-hidden="true" />
            {m.subject_sources({}, options)}
          </a>
          {signedIn && (
            <a className={action} href={subjectViewHref(entry, locale, 'details') + '#candidate-review'}>
              <ListChecks aria-hidden="true" />
              {m.candidate_entry({}, options)}
            </a>
          )}
        </nav>
      ) : null}
      {selection && (
        <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
          <EncyclopediaCitations {...selection} />
          <EncyclopediaLabels {...selection} />
        </div>
      )}
    </section>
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
    <nav
      className="grid min-w-0 content-start gap-0.5 border-t border-border pt-3 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0"
      aria-label={m.contribute_title({}, options)}
    >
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
      <GuideLink locale={locale} />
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
        {!signedIn && <GuideLink locale={locale} />}
      </div>
      <div
        className={cn(
          'grid min-w-0 items-start gap-4',
          signedIn && 'lg:grid-cols-[minmax(0,1fr)_minmax(14rem,32%)] lg:gap-8',
        )}
      >
        <EntryLookup
          key={JSON.stringify([locale, session.state, visit.reader, visit.generation, signedIn, lookup.current.id])}
          locale={locale}
          signedIn={signedIn}
          editor={signedIn && session.csrfToken ? { reader: visit.reader, csrfToken: session.csrfToken } : null}
          disabled={!signedIn && (session.state !== 'signed-out' || !!visit.reader)}
          current={visit.current}
        />
        {signedIn && <EditorialLinks locale={locale} />}
      </div>
      <CatalogueLists directory result={result} locale={locale} hostHref={`/${locale}/catalogue`} />
    </div>
  );
}
